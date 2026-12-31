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

export const STATIC_RESOURCES: Record<ResourceSection, readonly ResourceItem[]> = {
  tutorials: [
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
