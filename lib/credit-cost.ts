import "server-only";
export * from "./generation-options";
import {
  MODELS,
  ALLOWED_DURATIONS,
  aspectsForModel,
  resolutionsForModel,
  quoteKey,
  getModel,
  type Quotes,
  type ModelKey,
  type Fps,
  type Resolution,
  type AspectRatio,
} from "./generation-options";

export function browserQuotes(): Quotes {
  const quotes: Quotes = {};
  for (const { key } of MODELS)
    for (const duration of ALLOWED_DURATIONS)
      for (const resolution of resolutionsForModel(key))
        for (const aspect of aspectsForModel(key)) {
          quotes[quoteKey(key, duration, resolution, aspect)] = creditCostFor({
            model: key,
            durationSeconds: duration,
            resolution,
            aspect,
            fps: 25,
          });
        }
  return quotes;
}
// fal per-second rates ($USD) — keep in sync with fal pricing pages.
// LTX 2.5 Pro has no published 1440p/2160p rate (fal caps Pro i2v at 1080p).
const PER_SECOND_USD: Record<
  "ltx-2.3-fast" | "ltx-2.3-pro" | "ltx-2.5-fast" | "ltx-2.5-pro",
  Partial<Record<Resolution, number>>
> = {
  "ltx-2.3-fast": { "1080p": 0.04, "1440p": 0.08, "2160p": 0.16 },
  "ltx-2.3-pro": { "1080p": 0.06, "1440p": 0.12, "2160p": 0.24 },
  "ltx-2.5-fast": { "720p": 0.09, "1080p": 0.13, "1440p": 0.19, "2160p": 0.3 },
  "ltx-2.5-pro": { "720p": 0.12, "1080p": 0.17 },
};

// fal per-megapixel-frame rates ($USD).
const PER_MP_USD: Record<"ltx-2.3-22b-distilled" | "ltx-2.3-22b", number> = {
  "ltx-2.3-22b-distilled": 0.001205,
  "ltx-2.3-22b": 0.001605,
};

// 22B's `video_size` enum maps to fixed pixel dimensions, used for cost
// estimation. These are CALIBRATED to what fal actually renders, not the
// nominal enum size: fal upscales 22B output to a ~1080p tier. A measured
// `auto` i2v request (022b-distilled, 6s @ 25fps = 150 frames) billed
// 216 MP-frames → 1.44M px/frame, ~2.4× the old 1024×576 estimate. Under-
// estimating here meant we were charging ~3cr for a clip that cost us $0.26.
// Real fal billing uses whatever fal generated; these keep our estimate close.
export type VideoSize22B =
  | "auto"
  | "landscape_16_9"
  | "portrait_16_9"
  | "landscape_4_3"
  | "portrait_4_3"
  | "square_hd";

const VIDEO_SIZE_22B_PIXELS: Record<VideoSize22B, number> = {
  // `auto` lets fal infer from the input image; measured ≈1.44M px/frame.
  auto: 1_440_000,
  landscape_16_9: 1920 * 1080,
  portrait_16_9: 1080 * 1920,
  landscape_4_3: 1440 * 1080,
  portrait_4_3: 1080 * 1440,
  square_hd: 1440 * 1440,
};

/** Convert a UI aspect choice to the fal 22B `video_size` enum. */
export function aspectTo22BVideoSize(aspect: AspectRatio): VideoSize22B {
  switch (aspect) {
    case "16:9":
      return "landscape_16_9";
    case "9:16":
      return "portrait_16_9";
    case "4:3":
      return "landscape_4_3";
    case "3:4":
      return "portrait_4_3";
    case "1:1":
      return "square_hd";
    case "auto":
    default:
      return "auto";
  }
}

const USD_PER_CREDIT = 0.04;

/**
 * Estimate fal-side USD cost for a request. Used for credit conversion and
 * bookkeeping. Real billing comes from fal afterward — for `auto` size on 22B,
 * the actual cost may be slightly higher or lower depending on fal's chosen
 * dimensions.
 */
export function falCostUsd(input: {
  model: ModelKey;
  durationSeconds: number;
  resolution: Resolution;
  fps: Fps;
  aspect: AspectRatio;
}): number {
  const m = getModel(input.model);
  if (m.pricingType === "per_second") {
    const rates = PER_SECOND_USD[m.key as keyof typeof PER_SECOND_USD];
    // Fall back to the highest resolution this model publishes a rate for,
    // in case the caller passes a resolution the model doesn't support
    // (validation should prevent this, but never under-charge silently).
    const rate = rates[input.resolution] ?? Math.max(...Object.values(rates));
    return Number((input.durationSeconds * rate).toFixed(4));
  }
  // 22B per-megapixel
  const videoSize = aspectTo22BVideoSize(input.aspect);
  const pixels = VIDEO_SIZE_22B_PIXELS[videoSize];
  const rate = PER_MP_USD[m.key as "ltx-2.3-22b-distilled" | "ltx-2.3-22b"];
  const usd = ((pixels * input.durationSeconds * input.fps) / 1_000_000) * rate;
  return Number(usd.toFixed(4));
}

/**
 * Credits a generation will cost. Always rounds up so we never under-charge.
 * Margin is preserved automatically because the retail price of a credit
 * already includes a markup over USD_PER_CREDIT.
 */
export function creditCostFor(input: {
  model: ModelKey;
  durationSeconds: number;
  resolution: Resolution;
  fps: Fps;
  aspect: AspectRatio;
}): number {
  return Math.ceil(falCostUsd(input) / USD_PER_CREDIT);
}
