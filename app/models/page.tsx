import VramMatcher from "@/components/VramMatcher";
import FileFinder from "@/components/FileFinder";
import type { Metadata } from "next";
import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { MODELS } from "@/lib/models";

export const metadata: Metadata = {
  title: "LTX 2.5 & LTX 2.3 ComfyUI Models — Choose by VRAM (16–48 GB)",
  description: "Pick the right LTX 2.5 or LTX 2.3 model for your GPU. Grouped by VRAM tier, with GGUF quants, IC-LoRAs, Gemma text encoders, and per-file install paths. Hugging Face sources on each model page.",
  alternates: { canonical: "https://ltxworkflow.com/models" },
  openGraph: {
    title: "LTX 2.5 & LTX 2.3 ComfyUI Models — Choose by VRAM",
    description: "Pick the right LTX 2.5 or LTX 2.3 model for your GPU. Compare GGUF, INT8 and BF16 files. Plus IC-LoRAs and Gemma text encoders.",
    url: "https://ltxworkflow.com/models",
    type: "website",
  },
};

const LTX_25_GROUPS = [
  {
    id: "25-16gb",
    label: "LTX 2.5 · 16GB VRAM — Community GGUF (offload candidate)",
    ids: [
      "ltx25-unsloth-distilled-ud-q4kxl",
      "ltx25-unsloth-distilled-q4km",
      "ltx25-distilled-gguf-q3ks",
      "ltx25-distilled-gguf-q4km",
      "ltx25-gemma4-gguf-q5km",
      "ltx25-gemma4-gguf-q4km",
      "ltx25-gemma4-gguf-q2k",
    ],
    note: "Unsloth (unsloth/LTX-2.5-GGUF — UD-Q4_K_XL recommended by Unsloth) and Abiray transformers are public. The elix3r projected encoders are gated. Use Unet Loader (GGUF) and CLIPLoaderGGUF (ltxv) respectively. Check the Gemma 4 patch and allow for offload. Local GPU benchmarks are unverified.",
  },
  {
    id: "25-24gb",
    label: "LTX 2.5 · 24–32GB planning · INT8, NVFP4 and GGUF alternatives",
    ids: [
      "ltx25-dev-int8",
      "ltx25-distilled-int8",
      "ltx25-distilled-nvfp4",
      "ltx25-gemma4-int8",
      "ltx25-unsloth-distilled-q5km",
      "ltx25-unsloth-distilled-q8",
      "ltx25-distilled-gguf-q6k",
      "ltx25-distilled-gguf-q8",
    ],
    note: "The I2V export uses distilled INT8 and projected INT8 Gemma 4. Plan for offloading. NVFP4 requires runtime support. Unsloth and Abiray GGUF files require manual ComfyUI-GGUF loader swaps (Unet Loader (GGUF)).",
  },
  {
    id: "25-32gb",
    label: "LTX 2.5 · BF16 · staged loading on 32–48GB",
    ids: ["ltx25-dev-bf16", "ltx25-distilled-bf16", "ltx25-gemma4-bf16"],
    note: "The BF16 transformer and encoder total about 68 GB on disk. They cannot stay together in 48 GB of VRAM. Try INT8 first at 32 GB.",
  },
  {
    id: "25-components",
    label: "LTX 2.5 · Required & Optional Components",
    ids: [
      "ltx25-video-vae",
      "ltx25-video-vae-conv",
      "ltx25-audio-vae",
      "ltx25-distilled-lora-450",
      "ltx25-spatial-upscaler-x2",
      "ltx25-temporal-upscaler-x2",
      "ltx25-duration-head",
    ],
    note: "Video VAE is required for every setup. Duration head and video-vae-conv are new in 2.5, with no LTX 2.3 equivalent. Lightricks/LTX-2.5 is gated — sign in to HuggingFace and accept the license before downloading.",
  },
  {
    id: "25-creative-lab",
    label: "LTX 2.5 · Official IC-LoRAs & Creative Lab LoRAs — Control, Upscale, HDR, VFX & Restoration (Lightricks)",
    ids: [
      "ltx25-ic-lora-layout-to-render",
      "ltx25-ic-lora-refine-details",
      "ltx25-ic-lora-alpha-gen",
      "ltx25-ic-lora-restore",
      "ltx25-ic-lora-sdr-to-hdr",
      "ltx25-ic-lora-sdr-to-hdr-emb",
      "ltx25-ic-lora-ingredients",
      "ltx25-ic-lora-clean-plate",
      "ltx25-ic-lora-deblur",
      "ltx25-ic-lora-decompression",
      "ltx25-ic-lora-colorization",
      "ltx25-ic-lora-water-simulation",
      "ltx25-ic-lora-day-to-night",
      "ltx25-ic-lora-pixel-upscaler-x2",
      "ltx25-lora-cinemagraph",
      "ltx25-lora-slow-motion-control",
    ],
    note: "Official Lightricks LTX 2.5 IC-LoRAs and LoRAs — each lives in its own gated Hugging Face repository (click Agree and Access per repo). Includes 3D Layout to Render, tiled Refine Details, Alpha Gen matting, archive Restore, SDR-to-HDR (+ required scene-emb companion), plus Creative Lab restoration/VFX/relighting adapters. LTX 2.3 LoRAs generally do not work on 2.5 (Restore is the card-verified exception). Place in models/loras/.",
  },
  {
    id: "25-community-loras",
    label: "LTX 2.5 · Community Multi-Reference & Audio LoRAs (ComfyUI)",
    ids: ["ltx25-licon-msr-v2"],
    note: "Public Apache-2.0 community multi-subject LoRA from LiconStudio/LTX-2.5-Multiple-Subject-Reference. V2 (2.22 GB) adds dual-speaker voice references (audio_ref1/audio_ref2 via native LTXV Audio VAE Encode) alongside up to 5 visual references (pic1–pic4 + background), superseding image-only V1 (1.31 GB). Requires ComfyUI-LTX2.5-MSR custom nodes plus base LTX 2.5 transformer, Gemma 4, and VAEs. Place in models/loras/.",
  },
  {
    id: "25-diffusers-torchao",
    label: "LTX 2.5 · Diffusers / PyTorch (torchao) Quants — Not for ComfyUI UNETLoader (Unsloth)",
    ids: [
      "ltx25-unsloth-int8-convrot-diffusers",
      "ltx25-unsloth-fp8-diffusers",
    ],
    note: "Public weights from unsloth/LTX-2.5-FP8 (LTX-2.x Community License) quantized from Lightricks/LTX-2.5-Diffusers in torchao flattened safetensors layout for Diffusers LTX2VideoTransformer3DModel (PyTorch 2.13 / torchao 0.18). Do NOT drop these into ComfyUI's stock UNETLoader — ComfyUI users should use Lightricks' comfy-int8-convrot or unsloth/LTX-2.5-GGUF instead. Unrotated INT8 (higher LPIPS at 25.11 GB) and the undocumented Diffusers text encoder (without ComfyUI's bundled projection) are intentionally omitted.",
  },
];

const VRAM_GROUPS = [
  {
    id: "16gb",
    label: "LTX 2.3 · 16GB VRAM — FP8 / MXFP8 Quantized (RTX 40xx+)",
    ids: [
      "ltx23-dev-fp8-official",
      "ltx23-distilled-fp8-official",
      "ltx23-distilled-11-fp8",
      "ltx23-distilled-11-mxfp8",
      "ltx23-dev-fp8",
      "ltx23-dev-fp8-scaled",
      "ltx23-dev-mxfp8",
      "ltx23-dev-nvfp4",
      "ltx23-distilled-11-int8-convrot",
      "ltx23-dev-int8-convrot",
      "ltx23-distilled-lora-384-11",
      "ltx23-distilled-11-lora",
      "ltx23-distilled-condsafe-lora",
      "ltx23-distilled-lora-dynamic",
      "ltx23-omninft-rl-lora",
    ],
    note: "FP8 scaled requires RTX 40-series or newer. MXFP8 block-32 is an alternative format for compatible GPUs. NVFP4 (21.7 GB) is the official Blackwell / RTX 50xx path. INT8 convrot (Kijai) runs on RTX 30xx Ampere tensor cores. Use v1.1 FP8 Distilled for fastest generation; use Dev FP8 + LoRA v1.1 if applying LoRA weights.",
  },
  {
    id: "24gb",
    label: "LTX 2.3 · 24GB VRAM — Official + Sequential Offloading",
    ids: ["ltx23-distilled-fp8-24gb"],
    note: "Enable sequential offloading in ComfyUI settings (Model Offload or Sequential). Uses latest v1.1 official weights.",
  },
  {
    id: "32gb",
    label: "LTX 2.3 · 32GB VRAM — Official Full Precision (BF16)",
    ids: [
      "ltx23-distilled-11",
      "ltx23-distilled-11-bf16",
      "ltx23-dev",
      "ltx23-dev-bf16",
      "ltx23-distilled-lora-384-11",
      "ltx23-distilled-lora-384",
    ],
    note: "Official Lightricks checkpoints at full bf16 precision. v1.1 Distilled recommended for most use cases (8 steps, CFG=1). BF16 transformer-only variants from Kijai are also available.",
  },
  {
    id: "ic-lora",
    label: "LTX 2.3 · IC-LoRA Control Family — Union, Motion Track, HDR, LipDub (Official Lightricks)",
    ids: [
      "ltx23-ic-lora-union",
      "ltx23-ic-lora-motion-track",
      "ltx23-ic-lora-hdr",
      "ltx23-ic-lora-hdr-emb",
      "ltx23-ic-lora-lipdub",
    ],
    note: "IC-LoRAs (In-Context LoRAs) attach to the dev model for structural control (pose/depth/edges), motion trajectories, 16-bit HDR generation, and lip-dub. Use the official IC-LoRA ComfyUI workflow with LTXICLoRALoaderModelOnly + LTXAddVideoICLoRAGuide at Reference Downscale Factor 0.5. Place in models/loras/. — See Guide step 7 for the full how-to.",
  },
  {
    id: "creative-lab",
    label: "LTX 2.3 · Creative Lab LoRAs — Restoration, VFX, Relighting, Audio (Official Lightricks)",
    ids: [
      "ltx23-ic-lora-ingredients",
      "ltx23-ic-lora-in-outpainting",
      "ltx23-ic-lora-dubit",
      "ltx23-ic-lora-deblur",
      "ltx23-ic-lora-decompression",
      "ltx23-ic-lora-colorization",
      "ltx23-ic-lora-water-simulation",
      "ltx23-ic-lora-day-to-night",
      "ltx23-ic-lora-relight",
      "ltx23-ic-lora-clean-plate",
      "ltx23-ic-lora-instant-shave",
      "ltx23-ic-lora-cross-eyed",
      "ltx23-ic-lora-pixel-upscaler-x2",
      "ltx23-ic-lora-pixel-upscaler-x4",
      "ltx23-lora-cinemagraph",
      "ltx23-lora-foley-v2a",
    ],
    note: "Task-specific video-to-video adapters Lightricks published June–July 2026, each in its own gated repo. Most use a trigger word (DEBLUR, ENHANCE QUALITY, COLORIZE, ADD WATER, REMOVEBEARD, CINEMAGRAPH_MOTION) and a two-part 'Reference shows … / Edited shows …' caption. Run stage-1-only at native resolution — the stage-2 upscaler drops the reference and drifts identity. Place in models/loras/.",
  },
  {
    id: "text-encoders",
    label: "LTX 2.3 · Text Encoders — Gemma 3 12B IT (Required)",
    ids: [
      "ltx23-gemma-fp4",
      "ltx23-gemma-fp8",
      "ltx23-gemma-full",
      "ltx23-text-projection",
    ],
    note: "Every LTX 2.3 ComfyUI workflow needs a Gemma 3 12B text encoder. Use FP4 mixed (9.5 GB) on 16/24 GB cards; the full BF16 file is for 32 GB+. Workflows reference the BF16 file as 'comfy_gemma_3_12B_it.safetensors' — confirm the exact file with the graph author before changing the loader. Place in models/text_encoders/. — See Guide step 5.",
  },
  {
    id: "previous",
    label: "LTX 2.3 · Previous Versions — v1.0 Models",
    ids: [
      "ltx23-distilled",
      "ltx23-distilled-fp8",
      "ltx23-distilled-fp8-v1",
      "ltx23-distilled-fp8-v2",
      "ltx23-distilled-fp8-scaled",
      "ltx23-distilled-mxfp8",
      "ltx23-distilled-bf16",
      "ltx23-dev-fp8-dash",
    ],
    note: "v1.0 variants superseded by v1.1. Listed for reference or compatibility with existing workflows.",
  },
  {
    id: "required",
    label: "LTX 2.3 · Required & Optional Components",
    ids: [
      "ltx23-vae",
      "ltx23-audio-vae",
      "ltx23-video-vae",
      "ltx23-pruna-vae",
      "ltx23-spatial-upscaler-x2-11",
      "ltx23-spatial-upscaler",
      "ltx23-spatial-upscaler-x15",
      "ltx23-temporal-upscaler",
    ],
    note: "taeltx2_3.safetensors is a preview decoder for graphs that request it. Audio VAE enables audio-conditioned workflows. The Pruna VAE is an optional drop-in faster decoder. Upscalers are optional — place in models/latent_upscale_models/.",
  },
];

export default function ModelsPage() {
  const modelMap = Object.fromEntries(MODELS.map((m) => [m.id, m]));

  return (
    <main className="[overflow-wrap:anywhere] max-w-6xl mx-auto px-4 py-8 space-y-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        "name": "LTX 2.5 & LTX 2.3 Models",
        "applicationCategory": "MultimediaApplication",
        "operatingSystem": "Windows, Linux",
        "offers": {
          "@type": "Offer",
          "price": "0",
          "priceCurrency": "USD"
        },
        "description": "LTX 2.5 and LTX 2.3 AI video generation models for ComfyUI. Includes VAEs, GGUF and FP8 files, Gemma text encoders, and official checkpoints.",
        "downloadUrl": "https://ltxworkflow.com/models",
        "softwareRequirements": "ComfyUI, compatible GPU and workflow-specific memory"
      })}} />
      <Nav activeHref="/models" />

      <section className="space-y-2">
        <h1 className="text-3xl font-extrabold">LTX 2.5 &amp; LTX 2.3 Model Downloads</h1>
        <p className="text-gray-400">
          Download LTX 2.5 and LTX 2.3 model files for ComfyUI with Hugging Face file and repository links — organized by GPU VRAM.
          Review access per file. Official 2.5 weights and some 2.3 adapters require approval. Memory tiers are planning estimates.
        </p>
        <div className="flex gap-3 pt-1 flex-wrap">
          <Link href="#vram" className="text-sm bg-amber-500 hover:bg-amber-400 text-gray-950 px-4 py-2 rounded-lg transition-colors font-semibold inline-flex items-center gap-1.5">
            Choose a setup
          </Link>
          <a href="#ltx25-downloads" className="text-sm bg-amber-600 hover:bg-amber-500 text-white px-4 py-2 rounded-lg transition-colors font-medium">
            LTX 2.5 Models ↓
          </a>
          <a href="#downloads" className="text-sm bg-violet-700 hover:bg-violet-600 text-white px-4 py-2 rounded-lg transition-colors font-medium">
            LTX 2.3 Models ↓
          </a>
          <a href="#guide" className="text-sm bg-gray-800 hover:bg-gray-700 text-gray-200 px-4 py-2 rounded-lg transition-colors font-medium">
            How to Choose ↓
          </a>
        </div>
      </section>

      <FileFinder/>
      <VramMatcher/>
      {/* Quick Start Guide */}
      <div className="bg-gradient-to-r from-violet-900/30 to-purple-900/30 border border-violet-700/50 rounded-xl p-5 space-y-3">
        <h2 className="text-lg font-bold text-violet-300">Quick Start: 3 Steps to Get Running</h2>
        <ol className="space-y-2 text-sm text-gray-300">
          <li className="flex gap-2">
            <span className="text-violet-400 font-bold shrink-0">1.</span>
            <span>Open <Link className="underline" href="/workflows">a matching graph</Link> and inspect its loader list.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-violet-400 font-bold shrink-0">2.</span>
            <span>Choose one model and encoder path. Match the graph version, loader and access requirements.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-violet-400 font-bold shrink-0">3.</span>
            <span>Place files in ComfyUI folders: VAE → <code className="text-green-400 bg-gray-900 px-1.5 py-0.5 rounded">models/vae/</code>, UNETLoader → models/diffusion_models/, full checkpoint → <code className="text-green-400 bg-gray-900 px-1.5 py-0.5 rounded">models/checkpoints/</code></span>
          </li>
        </ol>
      </div>

      {/* LTX 2.5 downloads section */}
      <div id="ltx25-downloads" className="scroll-mt-8 space-y-8">
        <div className="flex items-center gap-2">
          <span className="text-xs bg-amber-600 text-white px-2 py-0.5 rounded-full font-medium">Newest</span>
          <h2 className="text-xl font-extrabold text-gray-100">LTX 2.5</h2>
        </div>
        <p className="text-sm text-gray-300">Tiers are estimates for planning. <Link className="underline text-violet-300" href="/guide/ltx-2-5-vram-requirements">Compare 16–48 GB setups and the reported GGUF test</Link>.</p>
        {LTX_25_GROUPS.map((group) => {
          const models = group.ids.map((id) => modelMap[id]).filter(Boolean);
          return (
            <section key={group.label} id={group.id} className="space-y-3 scroll-mt-8">
              <div>
                <h3 className="text-base font-bold text-gray-100">{group.label}</h3>
                <p className="text-xs text-gray-500 mt-0.5">{group.note}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {models.map((m) => (
                  <div key={m.id} className="bg-gray-900 rounded-xl p-5 flex flex-col gap-2">
                    <div className="flex flex-wrap gap-2 items-start justify-between">
                      <h3 className="font-semibold text-sm">{m.name}</h3>
                      <div className="flex flex-wrap gap-1">
                        {m.isNew && (
                          <span className="text-xs bg-orange-600 text-white px-2 py-0.5 rounded-full">🔥 New</span>
                        )}
                        {m.badge && (
                          <span className="text-xs bg-violet-700 text-violet-100 px-2 py-0.5 rounded-full">{m.badge}</span>
                        )}
                        {m.gated && (
                          <span className="text-xs bg-gray-700 text-gray-200 px-2 py-0.5 rounded-full">🔒 Gated</span>
                        )}
                      </div>
                    </div>
                    <Link
                      href={`/models/${m.id}`}
                      className="text-xs text-green-400 hover:text-green-300 bg-gray-800 hover:bg-gray-750 px-2 py-1 rounded font-mono break-all block transition-colors"
                      title={`View details for ${m.filename}`}
                    >
                      {m.filename}
                    </Link>
                    {m.recommendation && (
                      <p className="text-xs text-gray-300">{m.recommendation}</p>
                    )}
                    <p className="text-xs text-gray-500 flex-1">{m.description}</p>
                    <div className="flex items-center justify-between text-xs text-gray-500">
                      <span>{m.size}</span>
                      <span className="text-violet-400">{m.vram}GB planning tier</span>
                    </div>
                    <div className="flex gap-2 mt-1">
                      <a
                        data-model={m.id} href={m.hfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 text-center text-xs bg-violet-700 hover:bg-violet-600 text-white py-2 rounded-lg transition-colors font-medium"
                      >
                        {m.hfUrl.includes("/blob/") ? "File page →" : "Repository →"}
                      </a>
                      <Link
                        href={`/models/${m.id}`}
                        className="flex-1 text-center text-xs bg-gray-700 hover:bg-gray-600 text-gray-200 py-2 rounded-lg transition-colors font-medium"
                      >
                        Details →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* Downloads section */}
      <div id="downloads" className="scroll-mt-8 space-y-8">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-extrabold text-gray-100">LTX 2.3</h2>
        </div>
        {VRAM_GROUPS.map((group) => {
          const models = group.ids.map((id) => modelMap[id]).filter(Boolean);
          return (
            <section key={group.label} id={group.id} className="space-y-3 scroll-mt-8">
              <div>
                <h2 className="text-base font-bold text-gray-100">{group.label}</h2>
                <p className="text-xs text-gray-500 mt-0.5">{group.note}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {models.map((m) => (
                  <div key={m.id} className="bg-gray-900 rounded-xl p-5 flex flex-col gap-2">
                    <div className="flex flex-wrap gap-2 items-start justify-between">
                      <h3 className="font-semibold text-sm">{m.name}</h3>
                      <div className="flex flex-wrap gap-1">
                        {m.isNew && (
                          <span className="text-xs bg-orange-600 text-white px-2 py-0.5 rounded-full">🔥 New</span>
                        )}
                        {m.badge && (
                          <span className="text-xs bg-violet-700 text-violet-100 px-2 py-0.5 rounded-full">{m.badge}</span>
                        )}
                        {m.gated && (
                          <span className="text-xs bg-gray-700 text-gray-200 px-2 py-0.5 rounded-full">🔒 Gated</span>
                        )}
                      </div>
                    </div>
                    <Link
                      href={`/models/${m.id}`}
                      className="text-xs text-green-400 hover:text-green-300 bg-gray-800 hover:bg-gray-750 px-2 py-1 rounded font-mono break-all block transition-colors"
                      title={`View details for ${m.filename}`}
                    >
                      {m.filename}
                    </Link>
                    {m.recommendation && (
                      <p className="text-xs text-gray-300">{m.recommendation}</p>
                    )}
                    <p className="text-xs text-gray-500 flex-1">{m.description}</p>
                    <div className="flex items-center justify-between text-xs text-gray-500">
                      <span>{m.size}</span>
                      <span className="text-violet-400">{m.vram}GB+ VRAM</span>
                    </div>
                    <div className="flex gap-2 mt-1">
                      <a
                        data-model={m.id} href={m.hfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 text-center text-xs bg-violet-700 hover:bg-violet-600 text-white py-2 rounded-lg transition-colors font-medium"
                      >
                        {m.hfUrl.includes("/blob/") ? "File page →" : "Repository →"}
                      </a>
                      <Link
                        href={`/models/${m.id}`}
                        className="flex-1 text-center text-xs bg-gray-700 hover:bg-gray-600 text-gray-200 py-2 rounded-lg transition-colors font-medium"
                      >
                        Details →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* How to Choose section */}
      <section id="guide" className="scroll-mt-8 bg-gray-900 rounded-xl p-5 space-y-4 border border-gray-800">
        <div className="flex items-center gap-2">
          <span className="text-xs bg-violet-700 text-violet-100 px-2 py-0.5 rounded-full font-medium">Official Guide</span>
          <h2 className="text-base font-bold text-gray-100">How to Choose an LTX 2.3 Model</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-gray-400">
          <div className="space-y-1">
            <p className="font-medium text-gray-200">Distilled vs Dev</p>
            <p><strong className="text-gray-300">Distilled</strong> — 8 steps, CFG=1. Recommended for most users. Fastest generation, high quality. Cannot be fine-tuned.</p>
            <p><strong className="text-gray-300">Dev</strong> — Full model. Use only if you need LoRA training or fine-tuning. Slower, more flexible.</p>
          </div>
          <div className="space-y-1">
            <p className="font-medium text-gray-200">FP8 vs MXFP8 vs BF16</p>
            <p><strong className="text-gray-300">FP8 scaled (Kijai)</strong> — Standard 8-bit float. Runs on 16GB. Requires RTX 40xx+. Slight quality trade-off.</p>
            <p><strong className="text-gray-300">MXFP8 block-32 (Kijai)</strong> — Alternative FP8 format. Try if standard FP8 causes errors on your GPU.</p>
            <p><strong className="text-gray-300">BF16 (Official / Kijai)</strong> — Full precision. Best quality. Needs 32GB+ VRAM.</p>
          </div>
          <div className="space-y-1">
            <p className="font-medium text-gray-200">Quick decision</p>
            <ul className="space-y-0.5">
              <li>→ <strong className="text-gray-300">16GB, RTX 40xx+:</strong> Distilled 1.1 FP8 scaled</li>
              <li>→ <strong className="text-gray-300">16GB, FP8 issues:</strong> Distilled 1.1 MXFP8 block-32</li>
              <li>→ <strong className="text-gray-300">16GB + LoRA:</strong> Dev FP8 + LoRA 1.1</li>
              <li>→ <strong className="text-gray-300">24GB:</strong> Official Distilled 1.1 + offloading</li>
              <li>→ <strong className="text-gray-300">32GB+:</strong> Official Distilled 1.1 (recommended)</li>
            </ul>
          </div>
          <div className="space-y-1">
            <p className="font-medium text-gray-200">Match the VAE loader</p>
            <p><strong className="text-gray-300">taeltx2_3.safetensors</strong> (VAE) — place in <code className="text-green-400">models/vae/</code>. Only use this lightweight preview decoder when specified. For audio-to-video workflows, also download <strong className="text-gray-300">LTX23_audio_vae_bf16.safetensors</strong>.</p>
            <a href="https://github.com/Lightricks/ComfyUI-LTXVideo" target="_blank" rel="noopener noreferrer" className="text-violet-400 hover:text-violet-300 underline">
              Official ComfyUI-LTXVideo README →
            </a>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Link href="/guide" className="bg-gray-900 rounded-xl px-4 py-3 hover:bg-gray-800 transition-colors group">
          <p className="text-sm font-medium text-violet-400 group-hover:text-violet-300">Setup Guide →</p>
          <p className="text-xs text-gray-500 mt-0.5">How to install and configure LTX 2.3 with ComfyUI</p>
        </Link>
        <Link href="/workflows" className="bg-gray-900 rounded-xl px-4 py-3 hover:bg-gray-800 transition-colors group">
          <p className="text-sm font-medium text-violet-400 group-hover:text-violet-300">Workflow Templates →</p>
          <p className="text-xs text-gray-500 mt-0.5">Configure local I2V for LTX 2.5 or 2.3</p>
        </Link>
      </div>

      <Footer />
    </main>
  );
}
