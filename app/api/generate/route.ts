import { waffoOnline, waffoOnlineReady } from "@/lib/waffo";
import {
  creemOnline,
  creemSpendReady,
  online,
  paused,
  reviewAllowed,
  reviewedModel,
} from "@/lib/service";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  ALLOWED_DURATIONS,
  allowedFpsForModel,
  aspectsForModel,
  creditCostFor,
  isResolutionSupported,
  MODELS,
  resolutionsForModel,
  type AspectRatio,
  type Duration,
  type Fps,
  type ModelKey,
  type Resolution,
} from "@/lib/credits";
import { binding, principal, site } from "@/lib/creem";
import { start } from "@/lib/jobs";
import { requireReviewedImages, reviewed } from "@/lib/stills";

const ALLOWED_FPS: Fps[] = [24, 25, 48, 50];
const VALID_MODEL_KEYS = new Set<string>(MODELS.map((m) => m.key));
const MAX_PROMPT_CHARS = 1000;

export async function POST(req: NextRequest) {
  const wallet = req?.url ? new URL(req.url).searchParams.get("wallet") : null;
  const useW = wallet === "waffo";
  const wReady =
    typeof waffoOnlineReady === "function" ? waffoOnlineReady() : true;
  const cReady =
    typeof creemSpendReady === "function" ? creemSpendReady() : online();
  if (
    (wallet !== null && !["creem", "waffo"].includes(wallet)) ||
    (useW ? !wReady : !cReady)
  )
    return paused();
  if (req.headers.get("origin") !== site)
    return new Response(null, { status: 403 });
  const user = principal(await auth());
  if (!user)
    return Response.json({ error: "Verified login required" }, { status: 401 });
  const cAllowed =
    typeof creemOnline === "function"
      ? creemOnline(user.id)
      : reviewAllowed(user.id);
  if (useW ? !waffoOnline(user.id) : !cAllowed) return paused();
  const id = req.headers.get("idempotency-key");
  if (
    !id ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      id,
    )
  )
    return Response.json({ error: "Missing job identifier" }, { status: 400 });
  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body) throw Error();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // ── Param parsing & validation ───────────────────────────────────────────
  const mode = body.mode;
  const imageUrl = body.image_url;
  const endImageUrl = body.end_image_url;
  const prompt =
    body.prompt === undefined ||
    (typeof body.prompt === "string" && !body.prompt.trim())
      ? "Slow camera movement through the supplied scene."
      : body.prompt;
  const modelKey = body.model as ModelKey | undefined;
  const aspectRaw = (body.aspect_ratio as AspectRatio) ?? "auto";
  const resolutionRaw = (body.resolution as Resolution) ?? "1080p";
  const durationSeconds = Number(body.duration_seconds);
  const fpsRaw = body.fps;
  const generateAudio =
    typeof body.generate_audio === "boolean" ? body.generate_audio : true;

  if (mode !== "i2v") {
    return NextResponse.json(
      { error: "Only i2v is supported in this release" },
      { status: 400 },
    );
  }
  if (!modelKey || !VALID_MODEL_KEYS.has(modelKey)) {
    return NextResponse.json(
      {
        error: `Unknown model. Must be one of ${[...VALID_MODEL_KEYS].join(", ")}`,
      },
      { status: 400 },
    );
  }
  if (
    !reviewedModel(modelKey) ||
    endImageUrl != null ||
    typeof imageUrl !== "string"
  )
    return Response.json(
      { error: "Unsupported model or image" },
      { status: 400 },
    );
  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    return NextResponse.json({ error: "prompt is required" }, { status: 400 });
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    return NextResponse.json(
      { error: `prompt must be at most ${MAX_PROMPT_CHARS} characters` },
      { status: 400 },
    );
  }
  // Aspect must be supported by the chosen model.
  const allowedAspects = aspectsForModel(modelKey);
  if (!allowedAspects.includes(aspectRaw)) {
    return NextResponse.json(
      {
        error: `Aspect ratio '${aspectRaw}' is not supported by ${modelKey}. Allowed: ${allowedAspects.join(", ")}`,
      },
      { status: 400 },
    );
  }
  // Match the browser quote even for template requests without FPS.
  const fps: Fps = fpsRaw === undefined ? 25 : (Number(fpsRaw) as Fps);
  const allowedFps =
    typeof allowedFpsForModel === "function"
      ? allowedFpsForModel(modelKey)
      : ALLOWED_FPS;
  if (!allowedFps.includes(fps)) {
    return NextResponse.json(
      {
        error: `fps must be one of ${allowedFps.join(", ")} for ${modelKey}`,
      },
      { status: 400 },
    );
  }
  if (!ALLOWED_DURATIONS.includes(durationSeconds as Duration)) {
    return NextResponse.json(
      {
        error: `duration_seconds must be one of ${ALLOWED_DURATIONS.join(", ")}`,
      },
      { status: 400 },
    );
  }
  // Resolution must be supported by the chosen model (per_second families
  // differ: LTX 2.5 Pro caps at 1080p, LTX 2.5 Fast goes up to 4K). 22B
  // ignores resolution at the fal layer but we still validate for bookkeeping.
  const allowedResolutions = resolutionsForModel(modelKey);
  if (!isResolutionSupported(modelKey, resolutionRaw)) {
    return NextResponse.json(
      {
        error: `Resolution '${resolutionRaw}' is not supported by ${modelKey}. Allowed: ${allowedResolutions.join(", ")}`,
      },
      { status: 400 },
    );
  }
  const resolution: Resolution = resolutionRaw;

  // ── Cost + deduction ────────────────────────────────────────────────────
  // Always calculate the quote here, including for replays.

  const cost = creditCostFor({
    model: modelKey,
    durationSeconds: durationSeconds as Duration,
    resolution,
    fps,
    aspect: aspectRaw,
  });

  try {
    if (!(await reviewed(imageUrl))) {
      const strict =
        typeof requireReviewedImages === "function" && requireReviewedImages();
      return Response.json(
        {
          error: strict
            ? "Unapproved image"
            : "Please upload a valid JPEG or PNG image up to 2 MiB.",
        },
        { status: strict ? 403 : 400 },
      );
    }
    const row = useW ? { account: "waffo" } : await binding(user);
    if (!row)
      return Response.json(
        { error: "Generation wallet required" },
        { status: 402 },
      );
    return await start(
      id,
      user,
      row.account,
      {
        model: modelKey,
        imageUrl,
        prompt: prompt.trim(),
        resolution,
        durationSeconds: durationSeconds as Duration,
        aspect: aspectRaw,
        fps,
        generateAudio,
      },
      cost,
      useW,
    );
  } catch {
    return paused();
  }
}
