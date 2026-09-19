import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "Release Notes — LTX 2.5 & LTX 2.3 Model & Tool Updates",
  description: "Latest updates to ltx workflow: new LTX 2.5 and LTX 2.3 model variants, ComfyUI node changes, and tool improvements.",
  alternates: { canonical: "https://ltxworkflow.com/changelog" },
};

const entries = [
  {
    date: "2026-09-19",
    title: "Creative Lab LoRAs — 24 Official Lightricks Adapters for LTX 2.3 & 2.5",
    items: [
      "New: 9 LTX 2.5 Creative Lab LoRAs released 2026-09-08..15 — Ingredients (reference-sheet control), Clean Plate, Deblur, Decompression, Colorization, Water Simulation, Day-to-Night, Cinemagraph, and Slow Motion Control (I2V speed knob, ships an official ComfyUI workflow). The LTX 2.3 files don't work on 2.5; these are retrained ports",
      "New: 15 LTX 2.3 Creative Lab LoRAs we'd missed (published June–July 2026, each in its own gated repo) — Ingredients, In/Outpainting, Dub-It, Deblur, Decompression, Colorization, Water Simulation, Day-to-Night, Relight (sun direction), Clean Plate, Instant Shave, Cross-Eyed, Pixel Spatial Upscaler ×2 / ×4, Cinemagraph, Foley V2A (video-to-audio)",
      "Each entry lists the trigger word, recommended LoRA strength, trained resolution bucket, and out-of-scope cases taken from the Lightricks model card",
      "Models page: new 'Creative Lab LoRAs' groups for both families; LTX 2.5 setup guide gets a matching section",
      "Update check now scans every Lightricks repo, not just the main LTX-2.3 / LTX-2.5 ones — that's how this batch slipped through",
    ],
  },
  {
    date: "2026-09-09",
    title: "Pruna Fast VAE for LTX 2.3 + Smaller Gemma 4 GGUF Encoders",
    items: [
      "New: LTX 2.3 Pruna VAE (Kijai, 1.33 GB) — drop-in ComfyUI conversion of Pruna AI's PrunaVAED decoder; ~1.7× faster decode and ~50% lower peak decode VRAM, encoder and latents unchanged. Natively supported in current ComfyUI builds",
      "New: Gemma 4 12B GGUF Q4_K_M (8.41 GB) and Q2_K (5.96 GB) text encoders for LTX 2.5 (elix3r) — 1.1 GB and 3.5 GB smaller than the Q5_K_M that was previously the only GGUF encoder option",
      "LTX 2.5 guides: encoder tables and 16GB recommendations updated for the new quants",
      "Online generator: page copy now reflects LTX 2.5 Fast/Pro alongside LTX 2.3",
    ],
  },
  {
    date: "2026-08-26",
    title: "LTX 2.5 Model Downloads + VRAM Guides",
    items: [
      "New: LTX 2.5 official transformer, Gemma 4 text encoder, VAEs, LoRA, upscalers, and duration-head patch — all from the gated Lightricks/LTX-2.5 repo",
      "New: Community GGUF quants (Abiray, elix3r) for the only sub-24GB LTX 2.5 path",
      "New: /guide/ltx-2-5-comfyui setup guide and /guide/ltx-2-5-vram-requirements VRAM guide",
      "VRAM Adapter: added an LTX 2.5 / LTX 2.3 family toggle",
      "Note: LTX 2.5's official files need 24GB+ VRAM combined (Gemma 4 encoder alone is 15.37GB+) — 16GB cards need the GGUF path",
    ],
  },
  {
    date: "2026-06-15",
    title: "INT8 convrot Variants for RTX 20xx / 30xx",
    items: [
      "New: LTX 2.3 Distilled 1.1 INT8 convrot (Kijai, ~21.5 GB) — rotation-based INT8 that runs on Ampere/Turing INT8 tensor cores, where FP8 matmul is unavailable and MXFP8 only gets BF16-fallback speed",
      "New: LTX 2.3 Dev INT8 convrot (Kijai, ~21.5 GB) — same low-VRAM speedup for the dev/quality + LoRA path",
    ],
  },
  {
    date: "2026-06-03",
    title: "IC-LoRA Family + NVFP4 + Gemma 3 Text Encoder",
    items: [
      "New: IC-LoRA Union Control (Canny + Depth combined) — official Lightricks release",
      "New: IC-LoRA Motion Track Control — guide motion with sparse point trajectories",
      "New: IC-LoRA HDR + scene embeddings — 16-bit HDR generation, SDR→HDR via LogC3",
      "New: IC-LoRA LipDub — joint audio-visual lip-dubbing (JustDubIt research)",
      "New: LTX 2.3 Dev NVFP4 (21.7 GB) — official quantization for Blackwell / RTX 50xx",
      "New: Gemma 3 12B IT text encoder (FP8 13.2 GB + full ~24 GB) from Comfy-Org — required for all ComfyUI workflows",
      "New: Kijai dash-naming FP8 input-scaled variant (alias)",
    ],
  },
  {
    date: "2026-06-01",
    title: "OmniNFT RL Quality LoRA",
    items: [
      "New: LTX 2.3 OmniNFT RL LoRA (Kijai, 617 MB) — reinforcement-learning LoRA that improves audio-video sync, lip-sync, and temporal stability (JavisBench DeSync 0.569 → 0.269)",
    ],
  },
  {
    date: "2026-05-27",
    title: "17 New Model Variants — Audio VAE, MXFP8 & More",
    items: [
      "New: LTX23 Audio VAE (Kijai) — enables audio-conditioned video generation workflows",
      "New: LTX23 Video VAE BF16 and Text Projection BF16 components (Kijai)",
      "New: Spatial Upscaler x2 v1.1 — updated upscaler from Lightricks",
      "New: Distilled LoRA rank-384 v1.0 (Official) and Dynamic LoRA rank-105 (Kijai)",
      "New: Distilled 1.1 BF16 and MXFP8 transformer-only variants (Kijai)",
      "New: Dev BF16, FP8 Scaled, and MXFP8 transformer-only variants (Kijai)",
      "New: Distilled v1.0 BF16, FP8 v1/v2/Scaled, and MXFP8 transformer-only variants (Kijai)",
    ],
  },
  {
    date: "2026-04-27",
    title: "New Models & One-time Payment Option",
    items: [
      "New Models: Added official Lightricks FP8 variants for dev and distilled models (29.1GB / 29.5GB)",
      "New Models: Added Spatial Upscaler x1.5 and Temporal Upscaler x2 for two-stage pipelines",
      "New Models: Added official LoRA rank-384 v1.1 from Lightricks",
      "Pricing: Added one-time payment option ($4.99 for 30 days Pro access, no auto-renewal)",
      "Pricing: Updated currency display to USD ($)",
      "Video Tutorials: Added 3 Bilibili video tutorials to the Guide page",
    ],
  },
  {
    date: "2026-04-21",
    title: "Pro Subscription & Content Library Launch",
    items: [
      "Pro Plan: Subscribe for ¥2.99/month to unlock unlimited prompt enhancements and workflow generations (free users get 3 uses per day)",
      "Content Library: Added 13+ new resources including tutorials, community discussions, showcase examples, research papers, and tool guides",
      "Navigation: Renamed 'Models' to 'Downloads' for clarity",
      "VRAM Adapter: Added quick download button to jump directly to model downloads",
      "Payment Policy: Clear no-refund policy displayed on pricing and success pages",
      "Workflows Page: Removed subscription card for cleaner layout - visit Pricing page to subscribe",
    ],
  },
  {
    date: "2026-04-16",
    title: "Blog System & Site Improvements",
    items: [
      "Blog: Published 4 new articles (taeltx2_3 guide, LTX 2.3 release, model comparison, LoRA training deep dive)",
      "Nav: Added Resources dropdown with Blog and Release Notes sub-items",
      "Nav: Mobile responsive hamburger menu",
      "Nav: Logo now links to homepage with gradient text",
      "Footer: Added to all pages, Feedback link moved to footer",
      "Models: Added Quick Start 3-step guide to Models page",
      "Favicon: Replaced black icon with purple gradient to match site branding",
    ],
  },
  {
    date: "2026-04-13",
    title: "UX Improvements",
    items: [
      "Homepage: Replaced model grid with two-button entry cards (Models / Workflows)",
      "Models page: Added 'How to Choose' official guide (Distilled vs Dev, FP8 vs bf16)",
      "Models page: Separated 16GB/24GB/32GB models with VRAM-specific recommendations",
      "Workflows page: Added 'How to Choose' decision guide with 4 scenario cards",
      "VRAM Adapter: Separated checkpoints from required files (VAE always shown)",
      "All pages: Unified two-button pattern (Download / How to Choose)",
    ],
  },
  {
    date: "2026-04-08",
    title: "Site Launch",
    items: [
      "Launched ltxworkflow.com with LTX 2.3 support",
      "ComfyUI workflow JSON generator with official node names",
      "VRAM Adapter for 16GB / 24GB / 32GB GPUs",
      "AI prompt enhancer",
      "Model downloads: dev, distilled, FP8 (Kijai), VAE, spatial upscaler",
      "Google OAuth + email/password authentication",
      "Cloud workflow save via Supabase",
      "Setup guide, model page, workflow templates",
    ],
  },
  {
    date: "2026-04-01",
    title: "LTX 2.3 Released by Lightricks",
    items: [
      "Official LTX 2.3 (22B parameters) released on HuggingFace",
      "Distilled variant: 8 steps, CFG=1, same quality as dev",
      "FP8 quantized variants by Kijai for 16GB VRAM (requires RTX 40xx+)",
      "New ComfyUI nodes: LTXVConditioning, LTXVScheduler, EmptyLTXVLatentVideo",
      "Spatial upscaler x2 for two-stage pipelines",
      "TAE VAE (taeltx2_3.safetensors) required for all workflows",
    ],
  },
];

export default function ChangelogPage() {
  return (
    <main className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      <Nav />

      <section className="space-y-2">
        <h1 className="text-3xl font-extrabold">Release Notes</h1>
        <p className="text-gray-400">Updates to ltx workflow and LTX 2.3 model releases.</p>
      </section>

      <div className="space-y-6">
        {entries.map((e) => (
          <div key={e.date} className="bg-gray-900 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono text-gray-500 bg-gray-800 px-2 py-1 rounded">{e.date}</span>
              <h2 className="font-bold">{e.title}</h2>
            </div>
            <ul className="space-y-1">
              {e.items.map((item) => (
                <li key={item} className="text-sm text-gray-400 flex gap-2">
                  <span className="text-violet-500 shrink-0">+</span>{item}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <Footer />
    </main>
  );
}
