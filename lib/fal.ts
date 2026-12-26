// Thin wrapper over fal.ai's queue API. Server-only — never exposes FAL_KEY.
//
// fal queue protocol:
//   POST https://queue.fal.run/{model_id}      → { request_id, status_url, response_url, ... }
//   GET  status_url                             → { status: IN_QUEUE | IN_PROGRESS | COMPLETED | ERROR, ... }
//   GET  response_url                           → final result payload
//
// IMPORTANT: fal returns the EXACT status_url / response_url to use. They
// don't always equal `${FAL_BASE}/{model_id}/requests/{id}/...` because
// fal routes status/result on the bare app id, not the sub-route used at
// submit time. Always use the URLs fal hands back.
//
// Auth is `Authorization: Key {FAL_KEY}` (note: "Key", not "Bearer").
//
// Two parameter shapes coexist:
//   • per_second models (Fast/Pro): aspect_ratio + resolution + duration
//   • per_megapixel models (22B):   video_size + num_frames + fps

import "server-only";
import { reviewedModel } from "./service";

import {
  aspectTo22BVideoSize,
  getModel,
  type AspectRatio,
  type Duration,
  type Fps,
  type ModelKey,
  type Resolution,
} from "./credit-cost";

const FAL_BASE = "https://queue.fal.run";

export type FalI2VModel =
  | "fal-ai/ltx-2.3/image-to-video"
  | "fal-ai/ltx-2.3/image-to-video/fast"
  | "fal-ai/ltx-2.3-22b/distilled/image-to-video"
  | "fal-ai/ltx-2.3-22b/image-to-video"
  | "lightricks/ltx-2.5/image-to-video/fast"
  | "lightricks/ltx-2.5/image-to-video/pro";

export type FalQueueStatus = "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED" | "ERROR";

// What `getStatusByUrl` returns after categorizing the HTTP response.
// `fatal` means the worker rejected the job permanently (e.g. fal returns 422
// when content moderation flags the input). We must stop polling and refund.
// `transient` is a network blip / 5xx we expect to recover from.
export type StatusFetchResult =
  | { kind: "ok"; status: FalStatusResponse }
  | { kind: "fatal"; httpStatus: number; message: string }
  | { kind: "transient"; httpStatus: number; message: string };

export type FalSubmitResponse = {
  request_id: string;
  status_url: string;
  response_url: string;
  cancel_url?: string;
};

export type FalStatusResponse = {
  status: FalQueueStatus;
  request_id?: string;
  error?: string | null;
  queue_position?: number;
  logs?: { message: string; timestamp?: string }[];
};

export type FalI2VResult = {
  video?: { url: string; content_type?: string; file_size?: number };
  seed?: number;
  prompt?: string;
};

function falKey(): string {
  const key = process.env.FAL_KEY;
  if (!key) throw new Error("FAL_KEY env var is not set");
  return key;
}

export function endpointForModel(model: ModelKey): FalI2VModel {
  const endpoints: Record<ModelKey, FalI2VModel> = {
    "ltx-2.3-fast": "fal-ai/ltx-2.3/image-to-video/fast",
    "ltx-2.3-22b-distilled": "fal-ai/ltx-2.3-22b/distilled/image-to-video",
    "ltx-2.3-pro": "fal-ai/ltx-2.3/image-to-video",
    "ltx-2.3-22b": "fal-ai/ltx-2.3-22b/image-to-video",
    "ltx-2.5-fast": "lightricks/ltx-2.5/image-to-video/fast",
    "ltx-2.5-pro": "lightricks/ltx-2.5/image-to-video/pro",
  };
  return endpoints[model];
}

export type SubmitI2VParams = {
  model: ModelKey;
  imageUrl: string;
  prompt: string;
  durationSeconds: Duration;
  aspect: AspectRatio;
  fps: Fps;
  resolution: Resolution;
  generateAudio: boolean;
  endImageUrl?: string;
};

export type SubmitI2VResult = {
  requestId: string;
  modelId: FalI2VModel;
  statusUrl: string;
  responseUrl: string;
};

/**
 * Submit an image-to-video job. Dispatches the right param shape based on the
 * model's pricing family. Returns the request_id plus the EXACT status/response
 * URLs fal wants us to use — we store those and use them verbatim later.
 */
export const rejected = new Error("Job rejected");
export class FalRejectError extends Error {
  readonly httpStatus: number;
  readonly userMessage: string;
  readonly reason: "provider_balance" | "rate_limit" | "provider_error" | "rejected";
  constructor(
    httpStatus: number,
    userMessage: string,
    reason: "provider_balance" | "rate_limit" | "provider_error" | "rejected",
  ) {
    super(userMessage);
    this.httpStatus = httpStatus;
    this.userMessage = userMessage;
    this.reason = reason;
  }
}
export function isRejected(err: unknown): err is Error {
  return err === rejected || err instanceof FalRejectError;
}
export async function submitI2V(
  params: SubmitI2VParams,
): Promise<SubmitI2VResult> {
  if (!reviewedModel(params.model) || params.endImageUrl !== undefined)
    throw rejected;
  const m = getModel(params.model);
  const modelId = endpointForModel(params.model);

  const body: Record<string, unknown> = {
    image_url: params.imageUrl,
    prompt: params.prompt,
    generate_audio: params.generateAudio,
  };
  // LTX 2.3 endpoints accept an explicit enable_safety_checker boolean;
  // Lightricks LTX 2.5 partner endpoints enforce safety moderation server-side
  // and omit enable_safety_checker from their OpenAPI schema.
  if (!params.model.startsWith("ltx-2.5")) {
    body.enable_safety_checker = true;
  }

  if (m.pricingType === "per_second") {
    body.duration = params.durationSeconds;
    body.resolution = params.resolution;
    body.aspect_ratio = params.aspect;
    body.fps = params.fps;
  } else {
    // Expansion is on by default for 22B. Keep the submitted prompt identical to the screened text.
    body.enable_prompt_expansion = false;
    body.video_size = aspectTo22BVideoSize(params.aspect);
    body.num_frames = Math.round(params.durationSeconds * params.fps);
    body.fps = params.fps;
  }

  const res = await fetch(`${FAL_BASE}/${modelId}`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `Key ${falKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (
      res.status === 402 ||
      (res.status === 403 &&
        /balance|exhausted|locked|billing|payment|credit/i.test(text))
    ) {
      throw new FalRejectError(
        503,
        "Video generation is temporarily unavailable while provider capacity is being topped up. Your credits have been refunded in full.",
        "provider_balance",
      );
    }
    if (res.status === 429) {
      throw new FalRejectError(
        429,
        "Video generation queue is temporarily busy. Your credits have been refunded in full. Please try again shortly.",
        "rate_limit",
      );
    }
    if (res.status >= 500 && res.status < 600) {
      throw new FalRejectError(
        503,
        "Video generation provider encountered a temporary error. Your credits have been refunded in full. Please try again shortly.",
        "provider_error",
      );
    }
    if ([400, 401, 403, 404, 413, 422].includes(res.status)) {
      throw new FalRejectError(
        422,
        "Generation request was rejected by the video provider. Your credits have been refunded in full.",
        "rejected",
      );
    }
    throw Error("Unconfirmed submission");
  }
  const data = (await res.json()) as FalSubmitResponse;
  if (
    typeof data.request_id !== "string" ||
    !/^[A-Za-z0-9_-]{1,160}$/.test(data.request_id) ||
    ![data.status_url, data.response_url].every((url, i) => {
      if (typeof url !== "string") return false;
      const parsed = new URL(url);
      return (
        parsed.origin === FAL_BASE &&
        !parsed.username &&
        !parsed.password &&
        parsed.pathname.endsWith(
          "/requests/" + data.request_id + (i === 0 ? "/status" : ""),
        )
      );
    })
  ) {
    throw new Error("fal submit returned incomplete payload");
  }
  return {
    requestId: data.request_id,
    modelId,
    statusUrl: data.status_url,
    responseUrl: data.response_url,
  };
}

/**
 * Fetch current job status. Pass the EXACT URL fal handed us back at submit.
 *
 * Returns a `StatusFetchResult` so callers can distinguish:
 *   - `ok` → normal status payload (IN_QUEUE / IN_PROGRESS / COMPLETED / ERROR)
 *   - `fatal` → 4xx with a non-retryable error body (worker rejected the job —
 *     e.g. 422 content-moderation rejection). Caller must stop polling, mark
 *     the generation failed, and refund. Documented by fal: 422 is not retryable.
 *   - `transient` → 5xx or network failure that may recover on the next poll.
 */
export async function getStatusByUrl(
  statusUrl: string,
): Promise<StatusFetchResult> {
  let res: Response;
  try {
    if (new URL(statusUrl).origin !== FAL_BASE)
      throw Error("Invalid queue URL");
    res = await fetch(statusUrl, {
      headers: { Authorization: `Key ${falKey()}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    return {
      kind: "transient",
      httpStatus: 0,
      message:
        err instanceof Error ? err.message : "network error contacting fal",
    };
  }

  if (res.ok) {
    const data = (await res.json()) as FalStatusResponse;
    return { kind: "ok", status: data };
  }

  const text = await res.text().catch(() => "");
  const message = extractFalErrorMessage(text) || `fal returned ${res.status}`;

  if (res.status >= 400 && res.status < 500) {
    return { kind: "fatal", httpStatus: res.status, message };
  }
  return { kind: "transient", httpStatus: res.status, message };
}

/**
 * fal error bodies follow the FastAPI `{ detail: [...] }` shape, sometimes
 * `{ detail: "string" }`, sometimes just `{ error: "..." }`. Pull the
 * most informative human-readable message we can.
 */
function extractFalErrorMessage(body: string): string | null {
  if (!body) return null;
  try {
    const json = JSON.parse(body) as Record<string, unknown>;
    const detail = json.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      const parts = detail
        .map((d) =>
          d && typeof d === "object" && "msg" in d
            ? String((d as { msg: unknown }).msg)
            : null,
        )
        .filter((s): s is string => !!s);
      if (parts.length) return parts.join(" | ");
    }
    if (typeof json.error === "string") return json.error;
    if (typeof json.message === "string") return json.message;
  } catch {
    /* not JSON — fall through */
  }
  return body.slice(0, 300);
}

export type ResultFetchResult =
  | { kind: "ok"; result: FalI2VResult }
  | { kind: "fatal"; httpStatus: number; message: string }
  | { kind: "transient"; httpStatus: number; message: string };

/**
 * Fetch the completed result. Pass the EXACT URL fal handed us back at submit.
 * Categorizes 4xx as fatal (e.g. 422 content-moderation rejection surfacing
 * on response_url) so the caller can mark the job failed.
 */
export async function getResultByUrl(
  responseUrl: string,
): Promise<ResultFetchResult> {
  let res: Response;
  try {
    if (new URL(responseUrl).origin !== FAL_BASE)
      throw Error("Invalid queue URL");
    res = await fetch(responseUrl, {
      headers: { Authorization: `Key ${falKey()}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    return {
      kind: "transient",
      httpStatus: 0,
      message:
        err instanceof Error ? err.message : "network error contacting fal",
    };
  }

  if (res.ok) {
    const data = (await res.json()) as FalI2VResult;
    return { kind: "ok", result: data };
  }

  const text = await res.text().catch(() => "");
  const message = extractFalErrorMessage(text) || `fal returned ${res.status}`;

  if (res.status >= 400 && res.status < 500) {
    return { kind: "fatal", httpStatus: res.status, message };
  }
  return { kind: "transient", httpStatus: res.status, message };
}
