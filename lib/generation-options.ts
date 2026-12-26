export type Resolution = "720p" | "1080p" | "1440p" | "2160p";
export type Fps = 24 | 25 | 48 | 50;

// User-facing aspect ratios.
// • Per-second models (Fast/Pro): auto / 16:9 / 9:16 only.
// • 22B family: full set including 4:3 / 3:4 / 1:1 (square_hd).
// UI shows only the subset valid for the selected model.
export type AspectRatio = "auto" | "16:9" | "9:16" | "4:3" | "3:4" | "1:1";

// Allowed durations (seconds). Common subset across Fast/Standard/22B.
export const ALLOWED_DURATIONS = [6, 8, 10] as const;
export type Duration = (typeof ALLOWED_DURATIONS)[number];

export type ModelKey =
  | "ltx-2.3-fast"
  | "ltx-2.3-pro"
  | "ltx-2.3-22b-distilled"
  | "ltx-2.3-22b"
  | "ltx-2.5-fast"
  | "ltx-2.5-pro";

export type ModelInfo = {
  key: ModelKey;
  label: string;
  shortDescription: string;
  pricingType: "per_second" | "per_megapixel";
  badge?: string;
};

// Ordered newest generation first (LTX 2.5 Fast / Pro), followed by LTX 2.3
// options ordered by credit cost. The UI defaults to the first entry so the
// latest LTX 2.5 Fast model is preselected.
export const MODELS: ModelInfo[] = [
  {
    key: "ltx-2.5-fast",
    label: "LTX 2.5 Fast",
    shortDescription:
      "Latest generation — native audio, sharper motion, up to 4K.",
    pricingType: "per_second",
    badge: "Latest",
  },
  {
    key: "ltx-2.5-pro",
    label: "LTX 2.5 Pro",
    shortDescription:
      "Latest generation, quality-optimized. Slower, highest fidelity.",
    pricingType: "per_second",
    badge: "Latest",
  },
  {
    key: "ltx-2.3-fast",
    label: "LTX 2.3 Fast",
    shortDescription: "Fastest and lowest cost. Great for quick tests.",
    pricingType: "per_second",
  },
  {
    key: "ltx-2.3-22b-distilled",
    label: "LTX 2.3 22B Distilled",
    shortDescription:
      "22B model, distilled — premium quality at moderate cost.",
    pricingType: "per_megapixel",
  },
  {
    key: "ltx-2.3-pro",
    label: "LTX 2.3 Pro",
    shortDescription: "Higher quality / finer motion. Slower.",
    pricingType: "per_second",
  },
  {
    key: "ltx-2.3-22b",
    label: "LTX 2.3 22B Full",
    shortDescription: "Full 22B weights — highest fidelity, highest cost.",
    pricingType: "per_megapixel",
  },
];

export function getModel(key: ModelKey): ModelInfo {
  const m = MODELS.find((x) => x.key === key);
  if (!m) throw new Error(`Unknown model: ${key}`);
  return m;
}

// ─── Aspect support per model family ────────────────────────────────────────
const PER_SECOND_ASPECTS: AspectRatio[] = ["auto", "16:9", "9:16"];
const PER_MEGAPIXEL_ASPECTS: AspectRatio[] = [
  "auto",
  "16:9",
  "9:16",
  "4:3",
  "3:4",
  "1:1",
];

export function aspectsForModel(key: ModelKey): AspectRatio[] {
  return getModel(key).pricingType === "per_megapixel"
    ? PER_MEGAPIXEL_ASPECTS
    : PER_SECOND_ASPECTS;
}

export function isAspectSupported(key: ModelKey, aspect: AspectRatio): boolean {
  return aspectsForModel(key).includes(aspect);
}

// ─── Resolution support per model ───────────────────────────────────────────
// fal's LTX 2.5 endpoints support a different resolution set per variant
// (Pro caps at 1080p; Fast goes up to 4K). 22B models take resolution from
// the aspect-derived video_size instead, so they aren't listed here.
const PER_SECOND_RESOLUTIONS: Record<
  "ltx-2.3-fast" | "ltx-2.3-pro" | "ltx-2.5-fast" | "ltx-2.5-pro",
  Resolution[]
> = {
  "ltx-2.3-fast": ["1080p", "1440p", "2160p"],
  "ltx-2.3-pro": ["1080p", "1440p", "2160p"],
  "ltx-2.5-fast": ["720p", "1080p", "1440p", "2160p"],
  "ltx-2.5-pro": ["720p", "1080p"],
};

export function resolutionsForModel(key: ModelKey): Resolution[] {
  const m = getModel(key);
  if (m.pricingType === "per_megapixel") return ["1080p"];
  return PER_SECOND_RESOLUTIONS[m.key as keyof typeof PER_SECOND_RESOLUTIONS];
}

export function isResolutionSupported(
  key: ModelKey,
  resolution: Resolution,
): boolean {
  return resolutionsForModel(key).includes(resolution);
}

// Per fal.ai OpenAPI schema, lightricks/ltx-2.5/image-to-video/pro accepts
// 24, 25, or 50 fps (not 48). All other models accept [24, 25, 48, 50].
export function allowedFpsForModel(key: ModelKey): Fps[] {
  return key === "ltx-2.5-pro" ? [24, 25, 50] : [24, 25, 48, 50];
}

export type Quotes = Record<string, number>;
export const quoteKey = (
  key: ModelKey,
  duration: Duration,
  resolution: Resolution,
  aspect: AspectRatio,
) => [key, duration, resolution, aspect].join("/");
