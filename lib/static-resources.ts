import type { ResourceItem, ResourceSection } from "./resources";

const TUTORIAL_OFFICIAL_WORKFLOWS_CONTENT = `> **Editor's Note:** This guide synthesizes the official [ComfyUI LTX-2.5 documentation](https://docs.comfy.org/tutorials/video/ltx/ltx-2-5), the gated [Lightricks/LTX-2.5](https://huggingface.co/Lightricks/LTX-2.5) model card, and our cataloged LTX 2.5 files into one actionable reference for T2V, I2V, FLF2V, and synchronized audio workflows. File sizes below are Hugging Face disk footprints — we do not claim unverified GPU FPS or peak-VRAM benchmarks.

LTX 2.5 is natively integrated into ComfyUI with four built-in workflows — **Text-to-Video (T2V)**, **Image-to-Video (I2V)**, **First-Last-Frame to Video (FLF2V)**, and **Diffusion Fidelity Rendering (DFR)** — all supporting synchronized audio-video generation in a single pass.

If you are migrating from LTX 2.3, the directory layout, text encoder, quantization format, and Hugging Face access flow all changed. Follow the file mapping and decision tables below to get a clean first run without hitting 401 errors or tensor-mismatch crashes.

---

## What Changed in LTX 2.5 vs LTX 2.3

1. **Split, Comfy-aligned weights instead of a single checkpoint monolith:** Official LTX 2.5 ships one \`.safetensors\` file per component under \`diffusion_models/\`, \`text_encoders/\`, \`vae/\`, \`latent_upscale_models/\`, \`loras/\`, and \`model_patches/\`. The official ComfyUI quant format is \`int8-convrot\` (ComfyUI-only, not for \`ltx-pipelines\`) — there is no official FP8 build and no Kijai fork for 2.5.
2. **Native synchronized audio-video and multishot:** Like LTX 2.3, LTX 2.5 generates synchronized dialogue, ambient sound, and sound effects alongside video when the audio VAE is loaded. LTX 2.5 adds native multishot generation so one pass can hold character identity, lighting, environment, and voice across cuts.
3. **Gemma 4 12B text encoder with bundled projection:** LTX 2.5 replaces Gemma 3 12B with a custom **Gemma 4 12B** encoder whose text projection layer is already bundled inside the same file. **Do not** load LTX 2.3's separate \`ltx-2.3_text_projection_bf16.safetensors\` file.
4. **Two compatible video VAEs:** Official templates default to the diffusion video decoder (\`ltx-2.5-video-vae-bf16.safetensors\`, DiffVAE) for sharper faces and on-screen text, and Lightricks ships a lighter convolutional fallback (\`ltx-2.5-video-vae-conv-bf16.safetensors\`) sharing the exact same latent space.
5. **Gated Hugging Face repositories:** Unlike LTX 2.3, \`Lightricks/LTX-2.5\` (and the separate IC-LoRA repositories) are gated under \`ltx-2.x-community-license-agreement\`. You must sign in to Hugging Face and click **Agree and Access** on each gated repository before downloading.

---

## Required Files & Exact \`ComfyUI/models/\` Mapping

Update ComfyUI to the latest release so the native LTX 2.5 templates appear under **Template Library → Video**, then place each file in the exact folder expected by ComfyUI's stock loaders.

| Role | Recommended Official File (ComfyUI INT8) | Disk Size | Target Directory | Loader Node | Access |
| --- | --- | --- | --- | --- | --- |
| Distilled Transformer (DiT) | [\`ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors\`](/models/ltx25-distilled-int8) | 21.50 GB | \`ComfyUI/models/diffusion_models/\` | \`UNETLoader\` | Gated |
| Gemma 4 12B Text Encoder (with projection) | [\`gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors\`](/models/ltx25-gemma4-int8) | 15.37 GB | \`ComfyUI/models/text_encoders/\` | \`CLIPLoader\` (\`type: ltxv\`) | Gated |
| Video VAE (DiffVAE, default) | [\`ltx-2.5-video-vae-bf16.safetensors\`](/models/ltx25-video-vae) | 1.47 GB | \`ComfyUI/models/vae/\` | \`VAELoader\` | Gated |
| Video VAE Conv (lighter fallback) | [\`ltx-2.5-video-vae-conv-bf16.safetensors\`](/models/ltx25-video-vae-conv) | 1.45 GB | \`ComfyUI/models/vae/\` | \`VAELoader\` | Gated |
| Audio VAE + Vocoder | [\`ltx-2.5-audio-vae-bf16.safetensors\`](/models/ltx25-audio-vae) | 364.87 MB | \`ComfyUI/models/vae/\` | \`VAELoader\` | Gated |
| Latent Spatial Upscaler x2 (T2V / I2V / DFR) | [\`ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors\`](/models/ltx25-spatial-upscaler-x2) | 995.78 MB | \`ComfyUI/models/latent_upscale_models/\` | \`LatentUpscaleModelLoader\` | Gated |
| Prompt Enhancer (optional, off by default) | \`gemma4_e2b_it_int8_convrot.safetensors\` | ~5 GB | \`ComfyUI/models/text_encoders/\` | \`CLIPLoader\` (only if \`prompt_enhance\` is on) | Public (\`Comfy-Org/gemma-4\`) |
| Auto Duration Patch (optional) | [\`ltx-2.5-duration-head-bf16.safetensors\`](/models/ltx25-duration-head) | 3.84 MB | \`ComfyUI/models/model_patches/\` | Duration predictor node | Gated |

### Reference Folder Layout

\`\`\`text
ComfyUI/
└── models/
    ├── diffusion_models/
    │   └── ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors
    ├── text_encoders/
    │   ├── gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors
    │   └── gemma4_e2b_it_int8_convrot.safetensors          # optional, only for prompt_enhance
    ├── vae/
    │   ├── ltx-2.5-video-vae-bf16.safetensors               # default DiffVAE
    │   ├── ltx-2.5-video-vae-conv-bf16.safetensors          # optional low-VRAM decode fallback
    │   └── ltx-2.5-audio-vae-bf16.safetensors               # required for synchronized audio
    ├── latent_upscale_models/
    │   └── ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors
    └── model_patches/
        └── ltx-2.5-duration-head-bf16.safetensors           # optional auto duration
\`\`\`

Full-precision BF16 alternatives ([\`ltx-2.5-22b-distilled-transformer-bf16.safetensors\`](/models/ltx25-distilled-bf16), 42.02 GB; [\`gemma4-12b-with-proj-ltx-2.5-bf16.safetensors\`](/models/ltx25-gemma4-bf16), 26.26 GB) and Blackwell NVFP4 ([\`ltx-2.5-22b-distilled-transformer-nvfp4.safetensors\`](/models/ltx25-distilled-nvfp4), 18.72 GB) follow the exact same directories. See the [LTX 2.5 Model Downloads](/models) catalog and [LTX 2.5 ComfyUI Setup Guide](/guide/ltx-2-5-comfyui) for every variant.

---

## Choosing Between the 4 Official ComfyUI Workflows

All four templates live inside ComfyUI under **Template Library → Video** (and in \`Comfy-Org/workflow_templates\`). Across every LTX 2.5 workflow, keep **frame counts on \`8k + 1\`** (such as 49, 65, 97, or 121) and **width/height divisible by 32** (use multiples of 64 when running two-stage 2× latent spatial upscaling).

### 1. Text-to-Video (\`video_ltx2_5_t2v.json\`)

- **Best for:** Creating a scene from scratch with synchronized speech, ambient audio, or multi-shot continuity.
- **Required models:** Distilled INT8 transformer + Gemma 4 12B INT8 + Video VAE + Audio VAE + Latent Spatial Upscaler x2.
- **Key settings & prompting:**
  - Write **one flowing paragraph** covering shot type, subject, action, lighting, and camera movement — Gemma 4 12B holds multi-subject and camera instructions much better than Gemma 3.
  - Explicitly describe **spoken dialogue and background sounds** so the audio VAE synthesizes matching audio on the same pass.
  - \`prompt_enhance\` is **off by default**. Turning it on downloads/loads \`gemma4_e2b_it_int8_convrot.safetensors\` (~5 GB) and adds extra generation time before diffusion starts.

### 2. Image-to-Video (\`video_ltx2_5_i2v.json\`)

- **Best for:** Animating a hero still frame while preserving lighting, identity, and composition, with synchronized audio.
- **Required models:** Identical to T2V (includes the x2 latent spatial upscaler for the two-stage distilled pass).
- **Key settings & prompting:**
  - Describe **what happens next** — subject motion, camera trajectory, and audio cues — instead of re-describing static details already visible in the input image.
  - Anchor continuity explicitly (for example, starting with *"Use the provided start image as the first frame..."*) when writing a continuation.
  - Want a pre-configured starter graph? Export our INT8 I2V preset on the [Workflows](/workflows) page and inspect its file list locally in the [Workflow Checker](/workflow-checker).

### 3. First-Last-Frame to Video — FLF2V (\`video_ltx2_5_flf2v.json\`)

- **Best for:** Bridging a defined start frame and end frame into one continuous shot, or constraining camera drift on static-frame shots.
- **Required models:** Same core set as T2V **without** the latent spatial upscaler (transformer + Gemma 4 12B + Video VAE + Audio VAE).
- **Key settings & official static-camera trick:**
  - Keep both input frames at the **same aspect ratio** so interpolation stays geometrically stable.
  - Describe the transition motion, camera move, and soundscape linking frame 0 to the final frame.
  - **Reducing camera drift on static shots:** Per ComfyUI's official docs, a text prompt alone does not always stop slow camera drift. Load the **same image** as both First Frame and Last Frame, open the \`First & Last Frame to Video (LTX-2.5)\` subgraph, and lower \`strength\` on the \`LTXVAddGuide\` node with \`frame_idx = -1\` from the template default \`0.7\` down to around \`0.3\`. Lowering the end guide's strength lets the subject move freely while anchoring both ends on the same camera framing.

### 4. Diffusion Fidelity Rendering — DFR (\`ltx-2-5-dfr\`)

- **Best for:** Maximum visual detail (faces, fine textures, legible text) using a keyframes-first multi-stage recipe, optionally combined with [\`ltx-2.5-latent-temporal-upscaler-x2-bf16-1.0.safetensors\`](/models/ltx25-temporal-upscaler-x2) for higher frame rates.
- **Extra gated model required:** DFR pairs the distilled transformer with the detailing IC-LoRA [\`ltx-2.5-22b-ic-lora-pixel-spatial-upscaler-x2-1.0.safetensors\`](/models/ltx25-ic-lora-pixel-upscaler-x2) (327.32 MB, hosted in the separately gated \`Lightricks/LTX-2.5-22b-IC-LoRA-Pixel-Spatial-Upscaler\` repository; placed in \`ComfyUI/models/loras/\`).
- **T2V mode:** Toggle \`Switch to T2V\` inside the DFR graph to run the same keyframes-first pipeline from a pure text prompt instead of an input image.

---

## Official INT8 vs Community GGUF Loading Branch

Choose between ComfyUI's stock INT8 path and the community GGUF path based on your VRAM/disk budget and whether you want zero custom-node dependencies.

| Dimension | Official ComfyUI INT8 (\`int8-convrot\`) | Community GGUF (\`ComfyUI-GGUF\`) |
| --- | --- | --- |
| Custom nodes needed | None — works with stock ComfyUI nodes | Requires [\`city96/ComfyUI-GGUF\`](https://github.com/city96/ComfyUI-GGUF) |
| Transformer loader | \`UNETLoader\` | \`UnetLoaderGGUF\` (*Unet Loader (GGUF)*) |
| Text encoder loader | \`CLIPLoader\` (\`type: ltxv\`) | Stock \`CLIPLoader\` (if pairing with INT8 Gemma 4) **or** \`CLIPLoaderGGUF\` (\`type: ltxv\`) for GGUF Gemma 4 |
| Typical transformer + encoder disk size | 21.50 GB + 15.37 GB = **36.87 GB** | E.g. Unsloth [\`UD-Q4_K_XL\`](/models/ltx25-unsloth-distilled-ud-q4kxl) (14.00 GB) or Abiray [\`Q4_K_M\`](/models/ltx25-distilled-gguf-q4km) (15.69 GB) + INT8 Gemma 4 (15.37 GB) or elix3r [\`Q5_K_M\`](/models/ltx25-gemma4-gguf-q5km) (9.51 GB) |
| Hugging Face gating | Single gated repo: \`Lightricks/LTX-2.5\` | Unsloth & Abiray transformers are public; **VAEs still require gated \`Lightricks/LTX-2.5\`**; elix3r Gemma 4 GGUF is separately gated |
| Main tradeoff | Simplest setup, matches official templates 1:1 | Smaller disk footprint and lower-VRAM offload options; manual node swaps required (and check Gemma 4 patch if using \`CLIPLoaderGGUF\`) |

For step-by-step GGUF node swaps and Gemma 4 compatibility checks, read [How to Load LTX 2.5 GGUF in ComfyUI](/guide/ltx-2-5-gguf-comfyui). For 16 GB to 48 GB offload planning and peak-VRAM measurement commands, read [LTX 2.5 VRAM Requirements](/guide/ltx-2-5-vram-requirements).

---

## Common Errors & Fast Troubleshooting

### 1. HTTP 401 Unauthorized When Downloading Weights
- **Cause:** \`Lightricks/LTX-2.5\` and every Lightricks LTX 2.5 IC-LoRA repository are gated. ComfyUI's built-in download pop-up or anonymous \`hf\`/\`curl\` calls fail with 401 until access is granted.
- **Fix:** Sign in to Hugging Face, open each required repository individually, click **Agree and Access**, and authenticate your CLI or browser session before downloading.

### 2. Out of Memory During Video VAE Decode (or Missing Audio VAE)
- **Cause:** The default diffusion decoder (\`ltx-2.5-video-vae-bf16.safetensors\`) runs a learned decode pass that **cannot be offloaded**, holding substantial VRAM on full-size clips. Separately, omitting \`ltx-2.5-audio-vae-bf16.safetensors\` breaks audio decoding in the official templates.
- **Fix:** Keep \`ltx-2.5-audio-vae-bf16.safetensors\` in \`ComfyUI/models/vae/\`. If full-size decode hits OOM, swap \`VAELoader\` to [\`ltx-2.5-video-vae-conv-bf16.safetensors\`](/models/ltx25-video-vae-conv) — it shares the exact same latent space, runs faster and lighter, and trades only a slight softness in faces and small text.

### 3. Shape Mismatch From LTX 2.3 Projection Files or Double Distillation
- **Cause:** Dropping LTX 2.3's \`ltx-2.3_text_projection_bf16.safetensors\`, Gemma 3 12B, or LTX 2.3 LoRAs into an LTX 2.5 graph; or attaching [\`ltx-2.5-22b-distilled-lora-450-bf16.safetensors\`](/models/ltx25-distilled-lora-450) onto an already-distilled LTX 2.5 checkpoint.
- **Fix:** Use only a projected **Gemma 4 12B** encoder with LTX 2.5 VAEs, and apply the rank-450 distillation LoRA **only** to the Dev transformer ([\`ltx-2.5-22b-dev-int8\`](/models/ltx25-dev-int8) or BF16 Dev).

### 4. GGUF File Missing From Dropdown or Fails to Load
- **Cause:** Stock \`UNETLoader\` and \`CLIPLoader\` only read \`.safetensors\` files; renaming \`.gguf\` to \`.safetensors\` does not convert it.
- **Fix:** Install \`ComfyUI-GGUF\`, restart ComfyUI, replace \`UNETLoader\` with \`UnetLoaderGGUF\`, and run your edited JSON through our browser-local [ComfyUI Workflow Checker](/workflow-checker) to catch any leftover stock-loader mismatch before queuing.

---

## Next Steps & Related Site Tools

- **Check your workflow JSON locally:** [ComfyUI Workflow Checker](/workflow-checker) (verifies active vs optional files and flags GGUF/loader mismatches in the browser)
- **Download starter presets:** [LTX 2.5 & 2.3 Workflows](/workflows) and [All LTX 2.5 Model Downloads](/models)
- **Go deeper on specialized V2V & finishing:** [LTX 2.5 Official IC-LoRA Guide: Layout-to-Render, Refine Details, Alpha Gen, Restore & SDR-to-HDR](/resources/tutorials/ltx-2-5-ic-lora-guide-layout-to-render-refine-alpha-restore-hdr)
- **Setup & hardware guides:** [LTX 2.5 ComfyUI Setup Guide](/guide/ltx-2-5-comfyui) · [LTX 2.5 GGUF Loader Guide](/guide/ltx-2-5-gguf-comfyui) · [LTX 2.5 VRAM Requirements](/guide/ltx-2-5-vram-requirements)

---

## Sources

- [ComfyUI Official Docs — LTX-2.5 in ComfyUI: Video, Audio, and Multishot Workflows](https://docs.comfy.org/tutorials/video/ltx/ltx-2-5)
- [Lightricks/LTX-2.5 Official Model Card (Hugging Face)](https://huggingface.co/Lightricks/LTX-2.5)
- [Comfy-Org Official Workflow Templates](https://github.com/Comfy-Org/workflow_templates/tree/main/templates)
- [Unsloth LTX-2.5-GGUF Dynamic 2.0 Repository (Hugging Face)](https://huggingface.co/unsloth/LTX-2.5-GGUF)
`;

const TUTORIAL_IC_LORA_GUIDE_CONTENT = `> **Editor's Note:** Every filename, disk size, sampler parameter, and hard constraint in this guide is verified directly from Lightricks' five official LTX 2.5 IC-LoRA model cards on Hugging Face and our [LTX 2.5 Model Catalog](/models). Because peak VRAM and runtime depend on canvas size, quant choice, and offloading, we do not publish synthetic GPU speed benchmarks.

Lightricks released five specialized production **In-Context LoRAs (IC-LoRAs)** for LTX 2.5 covering 3D look development, tiled 4K detail rebuilding, VFX alpha matting, archive film restoration, and 16-bit SDR-to-HDR mastering.

Unlike regular style LoRAs, IC-LoRAs condition the transformer on a reference video (or positioned reference stills) inside dedicated \`ComfyUI-LTXVideo\` graphs. Dropping them into a generic \`LoraLoader\` without the matching reference-guide workflow will not apply the conditioning.

---

## Shared Prerequisites Before Downloading Any IC-LoRA

1. **Accept each gated repository separately:** Approving [\`Lightricks/LTX-2.5\`](https://huggingface.co/Lightricks/LTX-2.5) does **not** unlock the IC-LoRAs. Each IC-LoRA lives in its own gated Hugging Face repository under the LTX-2.x Community License — sign in and click **Agree and Access** on every repo you need, or downloads will return HTTP 401.
2. **Base inference stack:** All five adapters run on the **LTX 2.5 Distilled transformer** + **LTX 2.5 Video VAE** (place IC-LoRA \`.safetensors\` files in \`ComfyUI/models/loras/\`). Four of them use **Gemma 4 12B**; **SDR-to-HDR does not load Gemma at all** and requires its companion \`scene-emb\` file instead.
3. **Not trained for audio:** All five adapters target visual finishing/control tasks rather than audio synthesis.
4. **Canonical frame geometry:** Frame counts snap to \`8k + 1\` (49, 65, 97, 121, 145). Always verify width/height divisibility (32 or 64 depending on the adapter) before queuing.

---

## Side-by-Side Comparison: All 5 Official LTX 2.5 IC-LoRAs

| IC-LoRA | Exact Filename & Size | Recommended Workflow / Sampler | Critical Hard Constraints | Model Page |
| --- | --- | --- | --- | --- |
| **Layout-to-Render** | \`ltx-2.5-22b-ic-lora-layout-to-render-1.0.safetensors\` (1.31 GB) | \`LTX-2.5_ICLoRA_Layout_To_Render_Two_Stage_Distilled.json\` — Stage 1: 8 steps @ 960×544 → 2× latent upscale → Stage 2: 3 steps @ 1920×1088, CFG 1, \`euler_ancestral\`, LoRA 1.0 | W/H divisible by **64**; 24 fps preferred; 8k+1 frames (72 trims to 65); art-directed Look Still at position \`-1\` (never raw grey clay) | [Layout-to-Render](/models/ltx25-ic-lora-layout-to-render) |
| **Refine Details** | \`ltx-2.5-22b-ic-lora-refine-details-1.0.safetensors\` (1.31 GB) | \`LTX-2.5_V2V_TiledFusion_Upscale.json\` — \`LTXVTiledFusionSampler\`, **1024×576** tiles (0.5 overlap, 0.05 blend), 8 steps, CFG 1.0, LoRA 1.0 | Downscale factor 1 (Lanczos to final canvas ÷ 32, no pre-sharpen/denoise); keep prompt generic about rendering; run **Stage 2 after Restore** on archive clips | [Refine Details](/models/ltx25-ic-lora-refine-details) |
| **Alpha Gen** | \`ltx-2.5-22b-ic-lora-alpha-gen-0.9.safetensors\` (1.31 GB) | Stage-1-only native-resolution IC-LoRA V2V (skip stage-2 upscale), LoRA 1.0, ref strength 1.0, downscale factor 1 | **Empty prompt \`""\` mandatory**; max **145 frames** (\`8n+1\`) or RGB leaks into matte; max **1920×1088** (pad, do not stretch, to ÷ 32) | [Alpha Gen](/models/ltx25-ic-lora-alpha-gen) |
| **Restore** | \`ltx-2.5-22b-ic-lora-restore-1.0.safetensors\` (1.71 GB) | \`LTX-2.5_V2V_TiledFusion_Upscale.json\` — \`LTXVTiledFusionSampler\`, **960×544** tiles (0.5 overlap, 0.05 blend), 8 steps, CFG 1.0, 49/97-frame windows | LoRA strength **exactly 1.0** (0.7 stays monochrome, 1.4 over-tints); deinterlace first; 97-frame streaming or 17-frame prefix hand-off; run **Stage 1 before Refine Details** | [Restore](/models/ltx25-ic-lora-restore) |
| **SDR-to-HDR** (+ companion) | \`ltx-2.5-22b-ic-lora-sdr-to-hdr-1.0.safetensors\` (1.31 GB) + \`ltx-2.5-22b-ic-lora-sdr-to-hdr-scene-emb.safetensors\` (12.61 MB) | Dedicated SDR-to-HDR IC-LoRA workflow (or \`ltx_pipelines.hdr_ic_lora\`) — single 8-step distilled Euler stage, no CFG, LoRA 1.0 | **No Gemma text encoder & no prompt** (requires \`scene-emb\`); seam keyframe strength **0.95** (never \`0.0\`); outputs 16-bit ACEScg EXR + 10-bit HLG BT.2020 | [SDR-to-HDR](/models/ltx25-ic-lora-sdr-to-hdr) & [Scene Emb](/models/ltx25-ic-lora-sdr-to-hdr-emb) |

---

## Deep-Dive Recipes & Pitfall Checklist

### 1. Layout-to-Render (3D Clay Playblast → Finished Shot)

- **Model page:** [LTX 2.5 IC-LoRA Layout to Render](/models/ltx25-ic-lora-layout-to-render)
- **What it solves:** Turns a grey clay viewport render or rough 3D blocking pass from Blender or Unreal into a lit, textured video while keeping camera motion, timing, and object placement locked to your 3D playblast.
- **Official recipe:** Load \`LTX-2.5_ICLoRA_Layout_To_Render_Two_Stage_Distilled.json\` (shipped in the Hugging Face repo) on LTX 2.5 distilled weights + Gemma 4 12B + Video/Audio VAEs + x2 latent spatial upscaler. Stage 1 runs 8 steps at \`960×544\`, followed by 2× latent upscaling and 3 refinement steps at \`1920×1088\` (\`CFG = 1\`, \`euler_ancestral\`, LoRA strength \`1.0\`).
- **Pitfalls to avoid:**
  - **Never pass the raw grey clay first frame as the Look Still:** First restyle or render the first frame of your playblast with an image model, then attach that art-directed frame at **temporal position \`-1\`** (applied on both stages; optional mid and last keyframes help lock materials across long camera moves).
  - **Prompting:** No trigger word is required. Describe the finished photographic look in 1–2 concise sentences and avoid words like *"clay"*, *"3D"*, or *"Unreal"*.
  - **Frame trimming:** Because LTX 2.5 snaps length to \`8k + 1\`, a 72-frame (3 s @ 24 fps) input trims to **65 frames**. Export at 65, 81, or 121 frames when you need exact timeline alignment, and keep width/height divisible by **64**.

---

### 2. Refine Details (Tiled Detail Rebuilding & 4K Upscaling)

- **Model page:** [LTX 2.5 IC-LoRA Refine Details](/models/ltx25-ic-lora-refine-details)
- **What it solves:** Rebuilds sharp photographic texture, edges, and natural grain on soft AI generations or Lanczos-upscaled footage at 1:1 spatial alignment without shifting exposure, framing, or colour.
- **Official recipe:** Run \`LTX-2.5_V2V_TiledFusion_Upscale.json\` from \`ComfyUI-LTXVideo\` on LTX 2.5 distilled + Gemma 4 12B + Video VAE. Lanczos-resize the source clip directly to the final canvas (multiples of 32, \`8n + 1\` frames) with **reference downscale factor 1** and **no pre-sharpening or pre-denoising**. Run \`LTXVTiledFusionSampler\` with **\`1024×576\` tiles** (50% overlap, Gaussian blend \`0.05\`), 8 distilled steps, \`CFG = 1.0\`, and LoRA strength \`1.0\` — even for 1080p canvases. Enable windowed streaming (\`use_streaming\`, \`tile_frames = 97\`) and \`VAEDecodeTiled\` on longer clips.
- **Pitfalls to avoid:**
  - **Do not name specific objects in whole-canvas prompts:** In tiled fusion, every \`1024×576\` tile receives the entire text prompt. Naming a specific person or prop causes unrelated tiles to hallucinate that object. Keep whole-canvas prompts generic about rendering quality (sharp photographic texture, clean edges, natural film grain), or supply positioned per-tile reference crops on an output-sized grey canvas via a second \`LTXAddVideoICLoRAGuide\` at \`frame_idx = -1\` to anchor faces, text, or logos.
  - **Know what is out of scope:** Do not run Refine Details on heavily compressed/B&W archive rips before restoration (see the Restore → Refine ladder below), on pristine cinema RAW (it can smooth sensor grain), or as a single-pass 8K jump (refine to 4K first).

---

### 3. Restore (Archive Video Repair & Colourisation) — and Order With Refine Details

- **Model page:** [LTX 2.5 IC-LoRA Restore](/models/ltx25-ic-lora-restore)
- **What it solves:** Repairs heavily degraded silent/newsreel film scans, sepia or B&W transfers, VHS/broadcast rips, and low-bitrate 240p–360p footage — removing macroblocking, flicker, scratches, and colour casts while reconstructing clean colour. Although trained on LTX 2.3 dev, Lightricks validated and produced all model-card results running it unchanged on **LTX 2.5 distilled + Gemma 4 12B + LTX 2.5 Video VAE**.
- **Official recipe:** Open \`LTX-2.5_V2V_TiledFusion_Upscale.json\`, swap the LoRA to \`ltx-2.5-22b-ic-lora-restore-1.0.safetensors\`, set \`output_size\` to FullHD (\`1440×1088\` for 4:3, \`1920×1088\` for 16:9), and set the \`LTXVTiledFusionSampler\` tile size to **\`960×544\`** (50% overlap, blend \`0.05\`), 8 distilled steps, \`CFG = 1.0\`, and 49- or 97-frame windows.
- **Pitfalls to avoid:**
  - **Lock LoRA strength at exactly \`1.0\`:** Restore behaves like a switch — lowering to \`0.7\` leaves footage monochrome, while pushing to \`1.4\` over-tints colours.
  - **Deinterlace first, never pre-denoise:** Deinterlace telecined/interlaced transfers beforehand, then Lanczos-resize to the working canvas without pre-sharpening or pre-denoising.
  - **Constrain historical era in prompts:** Describe the period, clothing, lighting, and architecture in the positive prompt, and explicitly forbid modern vehicles, logos, signage, lettering, and modern buildings in the negative prompt so empty scan regions do not invent modern clutter.
  - **Prevent colour drift past 97 frames:** Use 97-frame streaming windows or chain chunks by passing the previous window's last **17 restored frames** as prefix conditioning (\`LTXVAddGuide\` at frame 0).
  - **Strict two-stage 4K restoration order:** Always run **Restore (Stage 1) → Lanczos 2× → Refine Details (Stage 2)**. Never run Refine Details first — Refine Details treats heavy codec damage as noise and will smooth or desaturate archive transfers.

---

### 4. Alpha Gen (Green-Screen-Free Video Matting)

- **Model page:** [LTX 2.5 IC-LoRA Alpha Gen](/models/ltx25-ic-lora-alpha-gen)
- **What it solves:** Converts a standard RGB ("beauty") video into a frame-aligned grayscale alpha matte (white = foreground, black = background) with fine semi-transparent edges for hair, fur, smoke, fire, sheer fabric, glass, and water — no green screen, rotoscoping, or mask required.
- **Official recipe:** Run a **stage-1-only** native-resolution IC-LoRA V2V workflow on LTX 2.5 distilled + Gemma 4 12B + LTX 2.5 Video VAE (reference downscale factor \`1\`, LoRA strength \`1.0\`, reference strength \`1.0\`). Skip stage-2 upscaling so reference conditioning remains attached throughout every denoise step. Composite with \`out = rgb * alpha + background * (1 - alpha)\` or export RGBA / ProRes 4444.
- **Hard constraints & pitfalls:**
  - **Empty prompt \`""\` is mandatory:** Alpha Gen was trained exclusively with empty prompts. Typing a subject name does not steer which object gets matted — foreground detection is automatic.
  - **Strict 145-frame ceiling (\`8n + 1\`):** Exceeding 145 frames causes RGB colour and image content to leak into the grayscale alpha matte. Split longer shots into ≤ 145-frame chunks.
  - **Max resolution \`1920×1088\` — pad, never stretch:** Pad non-matching dimensions to multiples of 32 instead of stretching aspect ratio. Per Lightricks' model card, full-HD 145-frame mattes at full precision require data-center-class VRAM (H100/B200) — reduce frame count or resolution on consumer GPUs.

---

### 5. SDR-to-HDR (+ Required \`scene-emb\` Companion)

- **Model pages:** [LTX 2.5 IC-LoRA SDR-to-HDR](/models/ltx25-ic-lora-sdr-to-hdr) · [SDR-to-HDR Scene Embeddings](/models/ltx25-ic-lora-sdr-to-hdr-emb)
- **What it solves:** Converts 8-bit display-referred SDR video (\`srgb_gamma\`) into 16-bit scene-linear **ACEScg EXR** sequences plus a **10-bit HLG BT.2020** master with recovered highlight headroom (based on LumiVid HDR, \`arXiv:2604.11788\`).
- **Official recipe:** Use the dedicated SDR-to-HDR IC-LoRA workflow in \`ComfyUI-LTXVideo\` (or \`python -m ltx_pipelines.hdr_ic_lora\`). Load **only** the LTX 2.5 distilled transformer, LTX 2.5 Video VAE, \`ltx-2.5-22b-ic-lora-sdr-to-hdr-1.0.safetensors\`, and the 12.61 MB precomputed \`ltx-2.5-22b-ic-lora-sdr-to-hdr-scene-emb.safetensors\` file. The pipeline converts SDR input to ACEScct and runs a single 8-step distilled Euler stage with LoRA strength \`1.0\` and no CFG.
- **Hard constraints & pitfalls:**
  - **No Gemma 4 text encoder and no user prompt:** Because the adapter uses one fixed internal caption baked into \`scene-emb\`, you skip loading Gemma 4 completely — saving significant memory — but forgetting the \`scene-emb\` file will prevent the pipeline from running.
  - **Never set seam keyframe strength to \`0.0\`:** Keep seam keyframe strength at the trained default **\`0.95\`**. Setting it to \`0.0\` does not disable keyframes — it turns seam guides into misclassified denoised tokens and causes artifacts. To disable seam keyframes intentionally, use the dedicated flag (\`--no-keyframes\` / \`keyframe_strength=None\`).
  - **VAE decode OOM on long plates:** Full-volume decoding plus seam-keyframe planes typically peaks VRAM during VAE decode rather than denoising. Trim plates into shorter \`8k + 1\` segments at the same resolution and run on an idle GPU so auto-tiling behaves predictably.

---

## Validate Your IC-LoRA Graph Before Running

Before queuing a heavy tiled or two-stage IC-LoRA run, drop your exported ComfyUI workflow JSON into our browser-local [ComfyUI Workflow Checker](/workflow-checker) to confirm every transformer, VAE, LoRA, and companion filename matches your local \`ComfyUI/models/\` directory.

- **Core workflow foundation:** [LTX 2.5 Official ComfyUI Workflows: T2V, I2V, FLF2V & Synchronized Audio Guide](/resources/tutorials/ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio)
- **Browse every cataloged LTX 2.5 file:** [Model Downloads](/models) · [Workflows](/workflows)
- **Setup & VRAM planning:** [LTX 2.5 ComfyUI Setup Guide](/guide/ltx-2-5-comfyui) · [LTX 2.5 VRAM Requirements](/guide/ltx-2-5-vram-requirements)

---

## Sources

- [Lightricks/LTX-2.5-22b-IC-LoRA-Layout-To-Render (Hugging Face)](https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-Layout-To-Render)
- [Lightricks/LTX-2.5-22b-IC-LoRA-Refine-Details (Hugging Face)](https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-Refine-Details)
- [Lightricks/LTX-2.5-22b-IC-LoRA-Alpha-Gen (Hugging Face)](https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-Alpha-Gen)
- [Lightricks/LTX-2.5-22b-IC-LoRA-Restore (Hugging Face)](https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-Restore)
- [Lightricks/LTX-2.5-22b-IC-LoRA-SDR-To-HDR (Hugging Face)](https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-SDR-To-HDR)
- [Lightricks/LTX-2.5 Base Repository (Hugging Face)](https://huggingface.co/Lightricks/LTX-2.5)
- [Lightricks/ComfyUI-LTXVideo Official Nodes (GitHub)](https://github.com/Lightricks/ComfyUI-LTXVideo)
`;

const TUTORIAL_MULTISHOT_PROMPTING_CONTENT = `> **Editor's Note:** Every prompting principle in this guide is grounded directly in [ComfyUI's official LTX-2.5 documentation](https://docs.comfy.org/tutorials/video/ltx/ltx-2-5), the [ComfyUI LTX-2.5 DFR guide](https://docs.comfy.org/tutorials/video/ltx/ltx-2-5-dfr), the [Lightricks/LTX-2.5](https://huggingface.co/Lightricks/LTX-2.5) model card, and [Lightricks' official LTX-2 prompting guide](https://docs.ltx.video/open-source-model/usage-guides/prompting-guide). We do not claim unverified GPU generation speeds or peak-VRAM benchmarks.

LTX 2.5 introduces two workflow-changing upgrades for prompt writers: a custom **Gemma 4 12B** text encoder (with its projection layer bundled into the checkpoint) and **native multishot generation** alongside synchronized audio-video synthesis.

If you still prompt LTX 2.5 with comma-separated quality tags (\`4k, cinematic, masterpiece, ultra-detailed\`), you leave most of Gemma 4's comprehension unused — and often trigger abrupt visual drift or silent clips. Writing a chronological, director-style paragraph that specifies shot transitions, physical acting, and audio cues unlocks connected multi-shot sequences and clean lip-synced dialogue in a single pass.

---

## Why Gemma 4 12B Prefers Director Prose Over Tag Stacks

In LTX 2.5, Lightricks replaced Gemma 3 12B with a custom **Gemma 4 12B** encoder ([\`gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors\`](/models/ltx25-gemma4-int8) or BF16) specifically trained to hold complex multi-clause descriptions together — tracking multiple subjects, wardrobe details, spatial relationships, camera moves, lighting, and spoken lines without dropping later clauses.

| Prompt Style | What Happens in LTX 2.5 | Why |
| --- | --- | --- |
| **Tag stack** (\`cyberpunk, neon, 8k, dramatic, woman talking\`) | Generic framing, unstable camera, vague or garbled audio | Quality buzzwords do not describe physical lighting, lens behavior, or exact spoken words |
| **Screenplay sluglines or bullet lists** (\`Shot 1: ... / Shot 2: ...\`) | Inconsistent cuts or ignored later beats | Official LTX-2.5 guidance favors one continuous chronological paragraph joined by explicit editing transitions |
| **Chronological director prose** (shot scale → scene → action → camera → audio → explicit cut → next shot) | Coherent multi-shot continuity, clear subject identity, synced speech and ambience | Matches how Gemma 4 12B parses temporal order, physical cause-and-effect, and audio-visual alignment |

### Optional Prompt Enhancer vs Hand-Written Prompts

ComfyUI's official T2V, I2V, and FLF2V templates include an optional \`prompt_enhance\` toggle (powered by \`gemma4_e2b_it_int8_convrot.safetensors\`, ~5 GB, **off by default**).

- **Leave \`prompt_enhance\` off** when you already wrote a detailed multi-shot paragraph or exact quoted dialogue — the enhancer rewrites and expands your text before diffusion, which can alter exact wording or cut timing.
- **Turn \`prompt_enhance\` on** only when testing a 1-sentence seed idea and you accept the extra ~5 GB encoder load and pre-diffusion latency noted in ComfyUI's documentation.

---

## Structuring 2–4 Connected Shots in One Generation Pass

Even though you should **plan** your clip like a 2–4 shot list before typing, official Lightricks prompting guidance recommends **writing the final prompt as one flowing chronological paragraph** joined by explicit cinematic cut phrasing (such as *"A hard cut transitions to..."*, *"A match cut reveals..."*, or *"The edit cuts sharply to..."*).

### The 6-Part Shot Checklist (Repeat After Every Cut)

For every shot inside your paragraph, cover these six elements in order:

1. **Shot scale & framing:** Wide establishing shot, medium two-shot, over-the-shoulder, tight close-up.
2. **Environment & lighting continuity:** Time of day, practical light sources, weather, surface textures, and color palette.
3. **Subject identity & physical acting:** Specific wardrobe, age/appearance anchors, and visible physical cues (narrowed eyes, shoulder drop, hand grip) instead of abstract mood words.
4. **Chronological action:** Active verbs unfolding moment by moment.
5. **Camera behavior:** Static tripod, slow push-in, gentle handheld drift, pan, or dolly out relative to the subject.
6. **Synchronized audio state:** Exact spoken dialogue in quotation marks, vocal tone, foley/ambient bed, and whether sound carries over or changes at the cut.

### Reusable 3-Shot Director Template

Use this bracketed skeleton to draft 2–4 shots, then delete the labels so the final prompt reads as one continuous paragraph:

\`\`\`text
[Shot 1 — Establish]: A [wide/medium] shot of [location, lighting, atmosphere]. [Character A, exact wardrobe & features] [opening physical action] as the camera [slow push-in / steady tracking move]. [Ambient soundscape and opening foley].

[Cut 1 → Shot 2 — Reaction / Dialogue]: A hard cut transitions to a [close-up / over-the-shoulder shot] of [re-identify Character A or introduce Character B in the same lighting]. [Physical micro-expression and hand/head movement] before [he/she] speaks in a [vocal tone/accent], saying, "[Short natural line of dialogue]." [State whether ambient audio continues underneath or drops for the close-up].

[Cut 2 → Shot 3 — Insert / Payoff]: A hard cut moves to a [tight insert / wider two-shot] showing [key prop or both subjects in the shared space] under the same [lighting anchor], while the camera [holds still / pulls back slowly]. [Closing foley sound, reply line in quotes, or musical swell].
\`\`\`

### Complete Copy-Ready Multi-Shot Example (T2V)

\`\`\`text
A wide establishing shot inside a dimly lit late-night ramen bar shows rain streaking down the glass window while warm tungsten lanterns reflect across the wet wooden counter. A chef in a faded navy apron ladles steaming broth into a ceramic bowl as the camera slowly pushes forward; steady rain against the glass, simmering broth, and the soft clink of ceramic fill the room. A hard cut transitions to a medium close-up of a tired courier in a dark olive rain jacket sitting at the same wooden counter under the warm lantern glow, wiping raindrops from his sleeve before looking up with a slight nod and saying in a quiet, raspy voice, "Extra chili oil, please," while the rain softens slightly in the background. A hard cut moves to a tight close-up of the chef's weathered hands setting the steaming bowl down beside a small glass jar of red chili oil, the ceramic tapping cleanly against the wood as the chef replies in a warm baritone, "On the house tonight."
\`\`\`

### Workflow Compatibility & Frame Budget Notes

- **Use standard T2V / I2V for multi-shot cuts:** If you are running **Diffusion Fidelity Rendering (DFR)**, ComfyUI's official DFR documentation specifically recommends prompting **one continuous shot** rather than cuts, because DFR builds the video around a grid of generated keyframes.
- **Give multi-shot clips enough frame runway:** Keep frame counts on \`8k + 1\` (for example \`121\` or \`145\` frames at 24 fps, roughly 5–6 seconds) so 2–3 shots have room to breathe without rushing dialogue. In pipelines that support it, the optional [\`ltx-2.5-duration-head-bf16.safetensors\`](/models/ltx25-duration-head) patch can predict clip duration from your prompt automatically.
- **Image-to-Video (I2V) rule:** Per ComfyUI's official LTX-2.5 docs, **do not re-describe static objects already visible in your start image**. Start with a continuity anchor (for example, *"Use the provided start image as the first frame..."*) and spend your tokens on motion, cuts, camera movement, and sound.
- **Static-camera drift trick (FLF2V):** Text like *"static tripod camera"* alone does not always prevent slow drift. ComfyUI's official FLF2V guide recommends loading the **same image** as both First Frame and Last Frame and lowering \`strength\` on the \`LTXVAddGuide\` node with \`frame_idx = -1\` from \`0.7\` down to around \`0.3\` so the subject moves freely while both ends anchor the framing.

---

## Writing Synchronized Audio: Dialogue, Lip-Sync, Ambience & Cut Transitions

When [\`ltx-2.5-audio-vae-bf16.safetensors\`](/models/ltx25-audio-vae) is loaded alongside your LTX 2.5 transformer and Video VAE, the model synthesizes video and audio jointly in the same pass. Look at Lightricks' own official README prompt example for how tightly physical cues and sound are braided together:

> *"As he looks straight at the camera, a quick sniff sound is heard, and then he speaks with a deep male voice and a satisfied tone, saying, 'I think it's so good.' ... After a brief pause, another short, audible sniff is heard. The man then continues to speak, his voice maintaining the same quality..."*

Follow four concrete audio rules from the official documentation:

1. **Always quote exact spoken words:** Put dialogue inside quotation marks (\`"..."\`) and keep sentences short enough to fit your clip duration cleanly. For multi-sentence delivery, break lines into short quoted beats separated by physical pauses (an inhale, a glance away, a hand gesture) so lip-sync stays natural.
2. **Specify voice texture and language/accent:** Name the speaker's register, pacing, and delivery (*"a calm alto voice"*, *"a brisk British accent"*, *"whispering softly"*) rather than leaving vocal identity blank.
3. **Layer foley and room tone explicitly:** Name physical sound sources that match visible motion — footsteps on wet gravel, a lighter click, porcelain tapping wood, distant traffic hum, soft piano chords — so audio latches onto real on-screen events.
4. **State the audio behavior at every cut:** Tell the model whether the ambient bed or music **continues smoothly across the cut** (L-cut / J-cut continuity) or **shifts abruptly** to match the new camera distance or location (for example, muffled street traffic dropping out when cutting inside a quiet hallway).

---

## Common LTX 2.5 Prompting Mistakes & Fast Fixes

| Symptom | Likely Prompt or Graph Cause | Practical Fix |
| --- | --- | --- |
| **Multi-shot cuts morph instead of cutting cleanly** | Used numbered bullet lists, vague *"then we see..."* phrasing, or ran cuts inside the single-take DFR template | Switch to standard T2V/I2V, write one continuous paragraph, and insert explicit cut language (*"A hard cut transitions to..."*) followed by the new shot scale |
| **Character clothing or lighting drifts after Cut 2** | Failed to re-identify the subject and shared light source after the cut | Repeat 2–3 core anchors after every cut (e.g., *"the same courier in the dark olive rain jacket under the warm tungsten lantern"*) |
| **Flat or robotic facial acting** | Prompt used abstract emotion labels (*"she feels devastated"*) | Replace emotion words with visible physical cues (*"her brows knit together, her lips press tight, and she exhales slowly while looking down"*) |
| **Missing audio or broken dialogue timing** | Missing \`ltx-2.5-audio-vae-bf16.safetensors\`, unquoted speech, or too many words crammed into a 5-second clip | Verify Audio VAE is loaded in \`VAELoader\`, quote spoken lines, trim word count to ~10–15 words per 5 seconds, and add physical pauses |
| **I2V ignores motion or re-invents the start frame** | Prompt spent most tokens re-describing static background details from the input still | Anchor the start frame briefly and describe only what changes next: subject motion, camera trajectory, and sound |
| **Camera slowly drifts on a locked-off shot** | Relied solely on *"static camera"* text | Use ComfyUI's FLF2V workflow with the same image on both ends and lower \`LTXVAddGuide\` (\`frame_idx = -1\`) \`strength\` to ~\`0.3\` |

---

## Put Your Prompts to Work

- **Match your ComfyUI template & folder layout:** [LTX 2.5 Official ComfyUI Workflows: T2V, I2V, FLF2V & Synchronized Audio Guide](/resources/tutorials/ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio)
- **Download ready-to-configure local presets:** [LTX 2.5 & 2.3 Workflows](/workflows) · [LTX 2.5 Model Downloads](/models)
- **Need multi-character visual + dual-speaker voice locking?** Read our [LTX 2.5 Licon MSR V2 ComfyUI Guide](/resources/tutorials/ltx-2-5-multiple-subject-and-audio-reference-msr-comfyui)
- **Full installation & hosted options:** [LTX 2.5 ComfyUI Setup Guide](/guide/ltx-2-5-comfyui) · [Online Video Generator](/generate)

---

## Sources

- [ComfyUI Official Docs — LTX-2.5 in ComfyUI: Video, Audio, and Multishot Workflows](https://docs.comfy.org/tutorials/video/ltx/ltx-2-5)
- [ComfyUI Official Docs — LTX-2.5 DFR: Image to Video with Audio](https://docs.comfy.org/tutorials/video/ltx/ltx-2-5-dfr)
- [Lightricks/LTX-2.5 Official Model Card (Hugging Face)](https://huggingface.co/Lightricks/LTX-2.5)
- [Lightricks Official LTX-2 / LTX-2.5 Prompting Guide](https://docs.ltx.video/open-source-model/usage-guides/prompting-guide)
`;

const TUTORIAL_LICON_MSR_V2_CONTENT = `> **Editor's Note:** Every filename, disk size, node registration ID, slot rule, and limitation below is verified firsthand from [LiconStudio/LTX-2.5-Multiple-Subject-Reference](https://huggingface.co/LiconStudio/LTX-2.5-Multiple-Subject-Reference), its bundled \`LTX2.5-MSR-sample-workflow-V2.json\`, and [liconstudio/ComfyUI-LTX2.5-MSR](https://github.com/liconstudio/ComfyUI-LTX2.5-MSR) (v1.2.2). **We have not run local GPU FPS or peak-VRAM benchmarks for Licon MSR V2 on this site** — treat VRAM tiers as planning estimates and check [LTX 2.5 VRAM Requirements](/guide/ltx-2-5-vram-requirements) before sizing a local run.

Prompting LTX 2.5 with Gemma 4 holds scene continuity well on its own, but keeping **multiple specific characters, outfits, props, locations, and voices** locked across complex scenes requires visual and audio conditioning.

**Licon MSR V2** ([\`LTX-2.5-Licon-MSR-V2.safetensors\`](/models/ltx25-licon-msr-v2), 2.22 GB, Apache 2.0, public) is a community Multiple Subject Reference IC-LoRA for LTX 2.5 (\`arXiv:2609.18393\`) that supports **up to 5 separate visual references** and **up to 2 speaker voice references** in ComfyUI.

---

## What Licon MSR V2 Solves (and What Changed From V1)

Licon MSR encodes each reference image into LTX 2.5's latent space, adds a learned Fourier-MLP **slot embedding** (\`reference_slot_embedding.*\`), and prepends those reference tokens at consecutive negative temporal offsets so LTX 2.5's native self-attention can retrieve each character, outfit, prop, or location on demand.

Compared with the earlier image-only V1 checkpoint (\`LTX-2.5-Licon-MSR-V1.safetensors\`, 1.31 GB), **Licon MSR V2** (2.22 GB) adds:

- **Dual-speaker audio references (\`audio_ref1\` / \`audio_ref2\`):** Pair up to two voice samples with \`pic1\` and \`pic2\` using learned audio slot embeddings (\`reference_audio_slot_embedding.*\`).
- **Cleaner multi-subject motion & staging:** Reduced clipping and interpenetration between subjects, more natural (less rigid) character motion, and fewer unintended duplications of reference objects.
- **Better camera & cut behavior:** More varied camera movement and framing, plus more coherent shot transitions with fewer erratic cuts.

> **Documented V2 audio caveat (from the official Hugging Face model card):** Environmental sound generation currently requires **background music inside the voice-reference audio**. Without it, environmental/ambient sounds may not generate properly.

---

## Required Custom Nodes & Model File Placement

### 1. Install \`ComfyUI-LTX2.5-MSR\` (v1.2.2+)

Clone or place [\`liconstudio/ComfyUI-LTX2.5-MSR\`](https://github.com/liconstudio/ComfyUI-LTX2.5-MSR) into:

\`\`\`text
ComfyUI/custom_nodes/ComfyUI-LTX2.5-MSR
\`\`\`

Update ComfyUI to a build with native LTX 2.5 AV nodes and restart ComfyUI completely. Per the plugin README, no extra Python packages are required beyond ComfyUI's native LTX dependencies. *(Note: the bundled \`LTX2.5-MSR-sample-workflow-V2.json\` also uses KJNodes, rgthree, and PromptRelay helper nodes, while core MSR conditioning itself needs only \`ComfyUI-LTX2.5-MSR\` plus native ComfyUI nodes.)*

Since v1.2.0, the extension registers **only two unified nodes** — the older three standalone \`ComfyUILTX25MSRAVref...\` nodes were removed and must be replaced in legacy graphs:

- \`ComfyUI-LTX2.5-MSR IC-LoRA Loader\` (\`ComfyUILTX25MSRICLoRALoader\`)
- \`ComfyUI-LTX2.5-MSR Multi-Reference Guide\` (\`ComfyUILTX25MSRMultiReferenceGuide\`)

### 2. Required Model Files & Folders

Even though \`LiconStudio/LTX-2.5-Multiple-Subject-Reference\` itself is **public (not gated)**, MSR V2 is an adapter on top of LTX 2.5 — you still need the base LTX 2.5 weights (the official V2 sample workflow uses gated BF16 weights from \`Lightricks/LTX-2.5\`; you can also run ComfyUI's official INT8 convrot weights if you have less VRAM).

| Role | Model File | Access | Target ComfyUI Folder |
| --- | --- | --- | --- |
| **MSR V2 IC-LoRA** | [\`LTX-2.5-Licon-MSR-V2.safetensors\`](/models/ltx25-licon-msr-v2) (2.22 GB) | Public (Apache 2.0) | \`ComfyUI/models/loras/\` |
| **Base LTX 2.5 Transformer** | [\`ltx-2.5-22b-distilled-transformer-bf16.safetensors\`](/models/ltx25-distilled-bf16) (42.02 GB) or [\`comfy-int8-convrot\`](/models/ltx25-distilled-int8) (21.50 GB) | Gated (\`Lightricks/LTX-2.5\`) | \`ComfyUI/models/diffusion_models/\` |
| **Gemma 4 12B Text Encoder** | [\`gemma4-12b-with-proj-ltx-2.5-bf16.safetensors\`](/models/ltx25-gemma4-bf16) or [\`comfy-int8-convrot\`](/models/ltx25-gemma4-int8) | Gated (\`Lightricks/LTX-2.5\`) | \`ComfyUI/models/text_encoders/\` |
| **Video VAE** | [\`ltx-2.5-video-vae-bf16.safetensors\`](/models/ltx25-video-vae) (1.47 GB) | Gated (\`Lightricks/LTX-2.5\`) | \`ComfyUI/models/vae/\` |
| **Audio VAE** | [\`ltx-2.5-audio-vae-bf16.safetensors\`](/models/ltx25-audio-vae) (364.87 MB) | Gated (\`Lightricks/LTX-2.5\`) | \`ComfyUI/models/vae/\` |
| **Spatial Upscaler x2** *(two-stage)* | [\`ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors\`](/models/ltx25-spatial-upscaler-x2) (995.78 MB) | Gated (\`Lightricks/LTX-2.5\`) | \`ComfyUI/models/latent_upscale_models/\` |

*Path tip:* The sample V2 workflow stores \`ltx2.5\\LTX-2.5-Licon-MSR-V2.safetensors\` in its LoRA dropdown. Either place the file directly in \`ComfyUI/models/loras/\` and reselect it in \`ComfyUILTX25MSRICLoRALoader\`, or create a \`models/loras/ltx2.5/\` subfolder — you can verify every filename mismatch beforehand in our browser-local [ComfyUI Workflow Checker](/workflow-checker).

---

## Wiring 5 Visual Slots & 2 Speaker Audio References

### Node Graph Flow

\`\`\`text
Native LTX-2.5 model loader (UNETLoader)
  → ComfyUI-LTX2.5-MSR IC-LoRA Loader
      ├── model          → native guider / sampler
      └── msr_parameters → Multi-Reference Guide

LoadAudio (Speaker 1) → LTXV Audio VAE Encode (Audio VAE) → Guide.audio_ref1  (paired with pic1)
LoadAudio (Speaker 2) → LTXV Audio VAE Encode (Audio VAE) → Guide.audio_ref2  (paired with pic2)

Positive/negative conditioning + Video VAE + EmptyLTXVLatentVideo (video-only, batch=1)
  + pic1 (required), pic2–pic4 (optional), background (optional)
  + msr_parameters + optional audio_ref1 / audio_ref2
  → ComfyUI-LTX2.5-MSR Multi-Reference Guide (reference_frames = 25 or 33)
  → LTXVConcatAVLatent (join with LTXVEmptyLatentAudio)
  → native LTX-2.5 sampler
  → LTXVSeparateAVLatent
  → LTXVCropGuides   # REQUIRED to strip negative-time reference slots before video decode
  → VAEDecode / VAEDecodeTiled + LTXVAudioVAEDecode
\`\`\`

### Critical Slot Rules & Parameter Boundaries

1. **Fixed 5-slot visual order:** Inputs are processed in strict order: \`pic1\`, \`pic2\`, \`pic3\`, \`pic4\`, \`background\`. For image-only runs, omitted optional slots are skipped and slot IDs pack consecutively.
2. **Contiguous pictures required when audio is attached:** When connecting \`audio_ref1\` or \`audio_ref2\`, numbered pictures must be contiguous (\`pic1..picN\`) and each \`audio_refN\` must have its matching \`picN\` connected (\`audio_ref1 → pic1\`, \`audio_ref2 → pic2\`; a third audio input remains hidden in the UI).
3. **Sparse absolute audio time windows (5 s default):** Missing audio inputs **do not** insert silence tokens and **do not** shift later speakers into earlier slots. Each audio slot occupies a 5-second window with a 0.04 s end margin (read from checkpoint metadata), right-aligned inside its window and truncated from the tail if longer. For example, with \`pic1\`, \`pic2\`, \`pic3\`, and \`background\` connected and only \`audio_ref2\` supplied:
   - \`pic1\`: empty window \`[-20.04, -15.04]\`
   - \`audio_ref2\`: active window \`[-15.04, -10.04]\` (end aligned at \`-10.04\`)
   - \`pic3\`: empty window \`[-10.04, -5.04]\`
   - \`background\`: empty window \`[-5.04, -0.04]\`
   - Target generated audio starts cleanly at \`0\`.
4. **\`reference_frames\` (\`25\` or \`33\`, default \`33\`):** Both values work for MSR and AVref checkpoints and do not alter audio slot width or timing coordinates — compare 25 vs 33 on your scene.
5. **Do not stack native \`LTXVReferenceAudio\`:** Per \`README-AVref.md\`, chaining native \`LTXVReferenceAudio\` overwrites \`ref_audio\`. Always feed native \`LTXV Audio VAE Encode\` directly into \`Guide.audio_ref1\` / \`audio_ref2\`.
6. **Video-only latent & batch size 1:** Connect the guide to the **video-only** latent (\`[B, 128, F, H, W]\`) **before** \`LTXVConcatAVLatent\`. Passing a combined AV latent or batch size > 1 fails validation.
7. **Always run \`LTXVCropGuides\` after sampling:** Reference audio slots are stripped automatically at output, but visual reference slots remain prepended until \`LTXVCropGuides\` removes them before \`VAEDecode\`.
8. **Two-stage latent upscaling:** Separate AV latent and crop Stage 1 guides → upscale video latent with \`LTXVLatentUpsampler\` → apply a **second** \`ComfyUILTX25MSRMultiReferenceGuide\` reusing the same image references and the **already-encoded** \`audio_ref1\`/\`audio_ref2\` latents → rejoin AV latent → run low-noise refinement → run \`LTXVCropGuides\` again. Never substitute \`LTXVImgToVideoInplace\`, which re-encodes pixel frames and overwrites the upscaled latent.

### Prompting Tips for Multi-Subject Scenes

- Use explicit, consistent slot labels in your prompt: **\`Image 1\`**, **\`Image 2\`**, **\`Image 3\`**, etc.
- Explicitly state which image supplies each **character, outfit, prop, or background**, plus their spatial arrangement and interaction.
- When using \`audio_ref1\` / \`audio_ref2\`, tie each speaker's quoted dialogue directly to the matching \`Image 1\` / \`Image 2\` subject. For full dialogue and cut-transition syntax, see our [LTX 2.5 Multi-Shot Prompting & Synchronized Audio Guide](/resources/tutorials/ltx-2-5-multishot-prompting-and-synchronized-audio-guide).

---

## Licon MSR V2 vs Official Lightricks \`Ingredients\` IC-LoRA

Both adapters solve multi-element consistency in LTX 2.5, but they expect completely different inputs and ComfyUI nodes:

| Dimension | Licon MSR V2 ([\`ltx25-licon-msr-v2\`](/models/ltx25-licon-msr-v2)) | Lightricks \`Ingredients\` IC-LoRA ([\`ltx25-ic-lora-ingredients\`](/models/ltx25-ic-lora-ingredients)) |
| --- | --- | --- |
| **Publisher & License** | Community (\`LiconStudio\`, Apache 2.0, **public / ungated**) | Official (\`Lightricks\`, LTX-2.x Community License, **gated**) |
| **Disk Size** | 2.22 GB | 1.31 GB |
| **Visual Reference Input** | Up to **5 separate image slots** (\`pic1\`–\`pic4\` + \`background\`) with learned per-slot embeddings | **1 single composite reference sheet** (collage inventorying characters, props, and location) |
| **Voice / Audio Reference** | **Yes** — up to 2 speakers (\`audio_ref1\` / \`audio_ref2\`) bound to \`pic1\` / \`pic2\` | **No** (visual reference sheet only) |
| **Required ComfyUI Nodes** | Custom node [\`ComfyUI-LTX2.5-MSR\`](https://github.com/liconstudio/ComfyUI-LTX2.5-MSR) + native LTX 2.5 AV nodes | Official \`ComfyUI-LTXVideo\` IC-LoRA workflow |
| **Prompt Style** | Consistent \`Image 1\` / \`Image 2\` / \`Image 3\` labels describing roles and interactions | Two-part \`Reference sheet: ... / Generated video: ...\` caption |
| **When to Pick** | Multi-character dialogue scenes, separate clean character/background cutouts, or voice-locked actors | Quick single-collage inventory control with official Lightricks weights and no extra MSR plugin |

---

## Common Errors & Memory Planning

- **\`This LoRA does not contain reference_slot_embedding weights\`:** You selected a standard LoRA (or Lightricks IC-LoRA) inside \`ComfyUILTX25MSRICLoRALoader\`. Select \`LTX-2.5-Licon-MSR-V2.safetensors\` instead.
- **\`Invalid input: lora_name\`:** The workflow JSON references a subfolder prefix (\`ltx2.5\\...\`) that does not match your local \`ComfyUI/models/loras/\` layout. Drop the JSON into our [ComfyUI Workflow Checker](/workflow-checker) to audit every model path before queuing.
- **Reference portraits appear at the start of the decoded MP4:** Missing \`LTXVCropGuides\` between \`LTXVSeparateAVLatent\` and \`VAEDecode\`.
- **Hardware & VRAM reality check:** Adding up to 5 reference images and 2 audio latents increases sequence tokens and activation memory compared with a single-prompt T2V pass. Because we have **not** benchmarked MSR V2 locally across GPUs, do not assume a fixed GB cutoff — start at a modest resolution/frame count with tiled VAE encoding/decoding enabled (\`use_tiled_encode\` + \`VAEDecodeTiled\`), consider INT8 convrot base weights instead of BF16, and review our [LTX 2.5 VRAM Requirements](/guide/ltx-2-5-vram-requirements) planning guide.

---

## Sources

- [LiconStudio/LTX-2.5-Multiple-Subject-Reference Model Card & V2 Workflow (Hugging Face)](https://huggingface.co/LiconStudio/LTX-2.5-Multiple-Subject-Reference)
- [liconstudio/ComfyUI-LTX2.5-MSR Custom Node Documentation (GitHub)](https://github.com/liconstudio/ComfyUI-LTX2.5-MSR)
- [ComfyUI-LTX2.5-MSR AVref Audio Reference Specification (GitHub)](https://github.com/liconstudio/ComfyUI-LTX2.5-MSR/blob/main/README-AVref.md)
- [MSR: Multiple Subject Reference for Video Generation (arXiv:2609.18393)](https://arxiv.org/abs/2609.18393)
- [Lightricks/LTX-2.5-22b-IC-LoRA-Ingredients Model Card (Hugging Face)](https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-Ingredients)
`;

export const STATIC_RESOURCES: Record<ResourceSection, readonly ResourceItem[]> = {
  tutorials: [
    {
      id: "static-tutorial-ltx-2-5-multishot-prompting-audio",
      slug: "ltx-2-5-multishot-prompting-and-synchronized-audio-guide",
      title:
        "LTX 2.5 Multi-Shot Prompting & Synchronized Audio Guide (Gemma 4 Shot-List Structure)",
      excerpt:
        "How to write chronological director-style prompts for LTX 2.5's Gemma 4 12B encoder: 2–4 connected shots with explicit cut transitions, quoted lip-synced dialogue, soundscape continuity across cuts, and DFR/I2V/FLF2V pitfalls.",
      content: TUTORIAL_MULTISHOT_PROMPTING_CONTENT,
      tags: [
        "ltx-2.5",
        "prompting",
        "multishot",
        "audio",
        "gemma-4",
        "comfyui",
        "dialogue",
      ],
      author_name: "ltx workflow",
      source_url: "https://docs.comfy.org/tutorials/video/ltx/ltx-2-5",
      source_title:
        "ComfyUI Official LTX-2.5 Docs & Lightricks LTX-2.5 Prompting Guide",
      source_published_at: "2027-01-02T00:00:00.000Z",
      video_url: null,
      created_at: "2027-01-02T09:00:00.000Z",
      is_published: true,
      seo_title:
        "LTX 2.5 Multi-Shot Prompting & Synchronized Audio Guide (Gemma 4)",
      seo_description:
        "Write better LTX 2.5 prompts for Gemma 4 12B: single-paragraph multi-shot cut structure, quoted dialogue & audio transitions, FLF2V static camera tips, and common mistakes.",
    },
    {
      id: "static-tutorial-ltx-2-5-licon-msr-v2-comfyui",
      slug: "ltx-2-5-multiple-subject-and-audio-reference-msr-comfyui",
      title:
        "LTX 2.5 Multiple Subject & Dual-Speaker Audio Reference (Licon MSR V2) in ComfyUI",
      excerpt:
        "Step-by-step ComfyUI guide to Licon MSR V2 (Apache 2.0): installing ComfyUI-LTX2.5-MSR, wiring up to 5 visual slots + 2 speaker audio references (audio_ref1/audio_ref2), LTXVCropGuides, and comparing with Lightricks Ingredients.",
      content: TUTORIAL_LICON_MSR_V2_CONTENT,
      tags: [
        "ltx-2.5",
        "comfyui",
        "msr",
        "multi-reference",
        "audio-reference",
        "ic-lora",
        "character-consistency",
      ],
      author_name: "ltx workflow",
      source_url:
        "https://huggingface.co/LiconStudio/LTX-2.5-Multiple-Subject-Reference",
      source_title:
        "LiconStudio/LTX-2.5-Multiple-Subject-Reference & ComfyUI-LTX2.5-MSR",
      source_published_at: "2027-01-02T00:00:00.000Z",
      video_url: null,
      created_at: "2027-01-02T08:00:00.000Z",
      is_published: true,
      seo_title:
        "LTX 2.5 Licon MSR V2 in ComfyUI: 5 Subject + 2 Speaker Audio References",
      seo_description:
        "Run Licon MSR V2 in ComfyUI for LTX 2.5 multi-character consistency and dual-speaker audio references (audio_ref1/audio_ref2), with exact nodes, slot rules, and Ingredients comparison.",
    },
    {
      id: "static-tutorial-ltx-2-5-comfyui-official-workflows",
      slug: "ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio",
      title:
        "LTX 2.5 Official ComfyUI Workflows: T2V, I2V, FLF2V & Synchronized Audio Guide",
      excerpt:
        "Complete ComfyUI reference for LTX 2.5: gated Hugging Face setup, exact models/ folders for Gemma 4 12B and DiffVAE/Conv VAE, T2V/I2V/FLF2V/DFR workflow choices, official INT8 vs GGUF loaders, and error fixes.",
      content: TUTORIAL_OFFICIAL_WORKFLOWS_CONTENT,
      tags: [
        "ltx-2.5",
        "comfyui",
        "t2v",
        "i2v",
        "flf2v",
        "audio",
        "gemma-4",
        "gguf",
      ],
      author_name: "ltx workflow",
      source_url: "https://docs.comfy.org/tutorials/video/ltx/ltx-2-5",
      source_title:
        "ComfyUI Docs — LTX-2.5 in ComfyUI: Video, Audio, and Multishot Workflows",
      source_published_at: "2026-12-31T00:00:00.000Z",
      video_url: null,
      created_at: "2026-12-31T09:00:00.000Z",
      is_published: true,
      seo_title:
        "LTX 2.5 Official ComfyUI Workflows: T2V, I2V, FLF2V & Audio Guide",
      seo_description:
        "Run LTX 2.5 in ComfyUI: gated Hugging Face access, exact models/ directories, T2V/I2V/FLF2V/DFR templates, INT8 vs GGUF loaders, and common error fixes.",
    },
    {
      id: "static-tutorial-ltx-2-5-ic-lora-guide",
      slug: "ltx-2-5-ic-lora-guide-layout-to-render-refine-alpha-restore-hdr",
      title:
        "LTX 2.5 Official IC-LoRA Guide: Layout-to-Render, Refine Details, Alpha Gen, Restore & SDR-to-HDR",
      excerpt:
        "Side-by-side selection table and pitfall guide for Lightricks' five official LTX 2.5 IC-LoRAs: exact filenames, tiled fusion samplers, Alpha Gen's empty-prompt and 145-frame cap, Restore→Refine order, and SDR-to-HDR scene-emb.",
      content: TUTORIAL_IC_LORA_GUIDE_CONTENT,
      tags: [
        "ltx-2.5",
        "ic-lora",
        "comfyui",
        "layout-to-render",
        "refine-details",
        "alpha-gen",
        "restore",
        "sdr-to-hdr",
      ],
      author_name: "ltx workflow",
      source_url:
        "https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-Layout-To-Render",
      source_title:
        "Lightricks Official LTX 2.5 IC-LoRA Model Cards (Hugging Face)",
      source_published_at: "2026-12-31T00:00:00.000Z",
      video_url: null,
      created_at: "2026-12-31T08:00:00.000Z",
      is_published: true,
      seo_title:
        "LTX 2.5 Official IC-LoRA Guide: Layout-to-Render, Refine, Alpha, Restore & HDR",
      seo_description:
        "Compare Lightricks' 5 official LTX 2.5 IC-LoRAs — Layout-to-Render, Refine Details, Alpha Gen, Restore, and SDR-to-HDR — with exact filenames, samplers, and hard constraints.",
    },
  ],
  community: [],
  showcase: [],
  research: [],
  tools: [],
};

export function getStaticResourceItems(section: ResourceSection): ResourceItem[] {
  return STATIC_RESOURCES[section].filter((item) => item.is_published);
}

export function getStaticResourceItem(
  section: ResourceSection,
  slug: string,
): ResourceItem | null {
  return (
    STATIC_RESOURCES[section].find(
      (item) => item.is_published && item.slug === slug,
    ) ?? null
  );
}

export function getAllStaticResources(): Array<{
  section: ResourceSection;
  item: ResourceItem;
}> {
  const entries: Array<{ section: ResourceSection; item: ResourceItem }> = [];
  for (const section of Object.keys(STATIC_RESOURCES) as ResourceSection[]) {
    for (const item of STATIC_RESOURCES[section]) {
      if (item.is_published) {
        entries.push({ section, item });
      }
    }
  }
  return entries;
}
