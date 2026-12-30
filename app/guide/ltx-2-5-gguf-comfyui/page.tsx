import type { Metadata } from "next";
import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { MODELS, familyOf } from "@/lib/models";

const PAGE_URL = "https://ltxworkflow.com/guide/ltx-2-5-gguf-comfyui";
const PAGE_TITLE =
  "How to Load LTX 2.5 GGUF in ComfyUI — Nodes, Files, Gemma 4 & Fixes";
const PAGE_DESCRIPTION =
  "Step-by-step guide to loading LTX 2.5 GGUF models in ComfyUI: install ComfyUI-GGUF, swap UNETLoader for UnetLoaderGGUF and CLIPLoader for CLIPLoaderGGUF (ltxv), check gated VAE access, and fix common errors.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: PAGE_URL,
    type: "article",
  },
};

const FOLDER: Record<string, string> = {
  "ltx25-distilled-gguf-q3ks": "ComfyUI/models/diffusion_models/",
  "ltx25-distilled-gguf-q4km": "ComfyUI/models/diffusion_models/",
  "ltx25-distilled-gguf-q6k": "ComfyUI/models/diffusion_models/",
  "ltx25-distilled-gguf-q8": "ComfyUI/models/diffusion_models/",
  "ltx25-gemma4-gguf-q5km": "ComfyUI/models/text_encoders/",
  "ltx25-gemma4-gguf-q4km": "ComfyUI/models/text_encoders/",
  "ltx25-gemma4-gguf-q2k": "ComfyUI/models/text_encoders/",
  "ltx25-gemma4-int8": "ComfyUI/models/text_encoders/",
  "ltx25-video-vae": "ComfyUI/models/vae/",
  "ltx25-video-vae-conv": "ComfyUI/models/vae/",
  "ltx25-audio-vae": "ComfyUI/models/vae/",
  "ltx25-spatial-upscaler-x2": "ComfyUI/models/latent_upscale_models/",
  "ltx25-temporal-upscaler-x2": "ComfyUI/models/latent_upscale_models/",
};

const models25 = MODELS.filter((m) => familyOf(m) === "2.5");
const byId = (id: string) => {
  const found = models25.find((m) => m.id === id);
  if (!found) throw new Error(`Missing LTX 2.5 model entry: ${id}`);
  return found;
};

const ggufTransformerIds = [
  "ltx25-distilled-gguf-q3ks",
  "ltx25-distilled-gguf-q4km",
  "ltx25-distilled-gguf-q6k",
  "ltx25-distilled-gguf-q8",
];

const encoderIds = [
  "ltx25-gemma4-gguf-q5km",
  "ltx25-gemma4-gguf-q4km",
  "ltx25-gemma4-gguf-q2k",
  "ltx25-gemma4-int8",
];

const vaeAndUpscalerIds = [
  "ltx25-video-vae",
  "ltx25-video-vae-conv",
  "ltx25-audio-vae",
  "ltx25-spatial-upscaler-x2",
  "ltx25-temporal-upscaler-x2",
];

const REPO_NOTES: Record<string, string> = {
  "ltx25-distilled-gguf-q3ks": "Abiray · public listing",
  "ltx25-distilled-gguf-q4km": "Abiray · public listing",
  "ltx25-distilled-gguf-q6k": "Abiray · public listing",
  "ltx25-distilled-gguf-q8": "Abiray · public listing",
  "ltx25-gemma4-gguf-q5km": "elix3r · separately gated (16 GB run reported)",
  "ltx25-gemma4-gguf-q4km": "elix3r · separately gated (encoder-only test)",
  "ltx25-gemma4-gguf-q2k": "elix3r · separately gated (encoder-only test)",
  "ltx25-gemma4-int8": "Lightricks/LTX-2.5 · gated (stock CLIPLoader)",
  "ltx25-video-vae": "Lightricks/LTX-2.5 · gated (required)",
  "ltx25-video-vae-conv": "Lightricks/LTX-2.5 · gated (conv variant)",
  "ltx25-audio-vae": "Lightricks/LTX-2.5 · gated (required for audio)",
  "ltx25-spatial-upscaler-x2": "Lightricks/LTX-2.5 · gated (optional 2-stage)",
  "ltx25-temporal-upscaler-x2": "Lightricks/LTX-2.5 · gated (optional 2-stage)",
};

const NODE_SWAPS = [
  {
    role: "Transformer (DiT)",
    stock: "UNETLoader",
    gguf: "UnetLoaderGGUF (UI: Unet Loader (GGUF))",
    folder: "ComfyUI/models/diffusion_models/",
    notes:
      "Replaces ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors with a .gguf transformer such as LTX-2.5-Distilled-Q4_K_M.gguf. Keep downstream MODEL links unchanged.",
  },
  {
    role: "Gemma 4 12B Text Encoder",
    stock: "CLIPLoader (type: ltxv)",
    gguf: "CLIPLoaderGGUF (UI: CLIPLoader (GGUF), type: ltxv)",
    folder: "ComfyUI/models/text_encoders/",
    notes:
      "Swap only if using a projected Gemma 4 .gguf encoder (e.g. gemma4-12b-with-proj-ltx-2.5-Q5_K_M.gguf). Keep stock CLIPLoader (type: ltxv) if pairing a GGUF transformer with official INT8 Gemma 4.",
  },
  {
    role: "Video & Audio VAEs",
    stock: "VAELoader",
    gguf: "No change — keep VAELoader",
    folder: "ComfyUI/models/vae/",
    notes:
      "Load ltx-2.5-video-vae-bf16.safetensors (or ltx-2.5-video-vae-conv-bf16.safetensors if the graph specifies Conv) and ltx-2.5-audio-vae-bf16.safetensors from gated Lightricks/LTX-2.5.",
  },
  {
    role: "Latent Upscaler (2-stage, optional)",
    stock: "LatentUpscaleModelLoader",
    gguf: "No change — keep LatentUpscaleModelLoader",
    folder: "ComfyUI/models/latent_upscale_models/",
    notes:
      "Uses ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors in two-stage workflows. For first-run single-stage testing on lower VRAM, disable or skip stage 2.",
  },
  {
    role: "Prompt Enhancer E2B (optional)",
    stock: "CLIPLoader -> TextGenerateLTX2Prompt (ComfySwitchNode)",
    gguf: "Leave switched off (switch = false)",
    folder: "ComfyUI/models/text_encoders/",
    notes:
      "gemma4_e2b_it_int8_convrot.safetensors is inactive while prompt enhancement is off. You do not need to download or convert it unless you turn prompt enhance on.",
  },
] as const;

const TROUBLESHOOTING = [
  {
    issue: "GGUF file does not appear in UNETLoader or CLIPLoader (or errors on load)",
    cause:
      "ComfyUI's built-in UNETLoader and CLIPLoader only read standard safetensors/checkpoint formats and cannot parse .gguf weights.",
    fix:
      "Verify ComfyUI-GGUF is installed under ComfyUI/custom_nodes/ComfyUI-GGUF, place the transformer in ComfyUI/models/diffusion_models/ and any GGUF encoder in ComfyUI/models/text_encoders/, restart ComfyUI fully, and switch the nodes to UnetLoaderGGUF (Unet Loader (GGUF)) and CLIPLoaderGGUF (type: ltxv). Never rename .gguf to .safetensors.",
  },
  {
    issue: "HTTP 401 Unauthorized when downloading VAEs or elix3r GGUF files",
    cause:
      "Lightricks/LTX-2.5 (which hosts the video VAEs, audio VAE, latent upscalers, and official INT8 Gemma 4) is gated, and both elix3r GGUF repositories are gated separately. Anonymous requests return 401.",
    fix:
      "Sign in to HuggingFace and click \"Agree and Access\" on each gated repository separately before downloading. Abiray/LTX-2.5-Distilled-GGUF has public file listings, but you still need Lightricks/LTX-2.5 access for the required VAEs.",
  },
  {
    issue: "CLIPLoaderGGUF fails with an unsupported gemma4 architecture error",
    cause:
      "Older ComfyUI-GGUF revisions (including revision 6ea2651 documented on elix3r's model card) lacked built-in Gemma 4 GGUF text-encoder support without a compatibility patch.",
    fix:
      "Update ComfyUI-GGUF from city96/ComfyUI-GGUF and check the elix3r Gemma 4 GGUF model card for the exact tested ComfyUI/plugin revision and Gemma 4 patch applicability before applying. Alternatively, pair your GGUF transformer with official gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors in stock CLIPLoader (type: ltxv), as in Abiray's I2V example.",
  },
  {
    issue: "Tensor shape mismatch or degraded output from mixed versions / double distillation",
    cause:
      "Mixing LTX 2.3 files (Gemma 3 12B, ltx-2.3_text_projection_bf16.safetensors, or 2.3 LoRAs) into an LTX 2.5 graph, or stacking ltx-2.5-22b-distilled-lora-450-bf16.safetensors on top of an already-distilled GGUF transformer.",
    fix:
      "Use only LTX 2.5 VAEs and a projected Gemma 4 12B encoder (no separate text-projection file). Do not attach the rank 450 distillation LoRA to LTX-2.5-Distilled-*.gguf — that LoRA is for Dev base weights only.",
  },
  {
    issue: "Out of memory (OOM) on 16 GB VRAM or system RAM spikes during CPU offload",
    cause:
      "GGUF reduces weight size on disk, but runtime memory still includes activations, VAE decoding, and offloaded tensors in host RAM and swap.",
    fix:
      "Check system RAM and swap before offloading. The elix3r card reports a single-stage 16 GB VRAM run (RTX 4070 Ti SUPER, 32 GB RAM + swap) using Q5_K_M + Q5_K_M with --lowvram --disable-dynamic-vram --preview-method none at 608 x 352, 49 frames, 8 steps. We have not run site GPU benchmarks; review the 16–48 GB VRAM evidence guide to test safely and log peak usage.",
  },
] as const;

const FAQS: readonly [string, string][] = [
  [
    "How do I load LTX 2.5 GGUF in ComfyUI?",
    "Install the city96/ComfyUI-GGUF custom node, place your GGUF transformer in ComfyUI/models/diffusion_models/, and replace the stock UNETLoader node with UnetLoaderGGUF (shown as Unet Loader (GGUF)). If you also use a projected Gemma 4 GGUF text encoder in ComfyUI/models/text_encoders/, replace CLIPLoader with CLIPLoaderGGUF set to type ltxv, and keep the required LTX 2.5 VAEs in ComfyUI/models/vae/ via VAELoader.",
  ],
  [
    "Can I use ComfyUI's default UNETLoader or CLIPLoader with LTX 2.5 .gguf files?",
    "No. The stock LTX 2.5 INT8 workflow uses UNETLoader and CLIPLoader for safetensors int8-convrot files, which cannot load .gguf weights. You must install ComfyUI-GGUF and swap those nodes manually, and renaming a .gguf file to .safetensors does not convert it.",
  ],
  [
    "Do I still need HuggingFace access to gated repos when using LTX 2.5 GGUF?",
    "Yes for the required VAEs and any gated encoder or transformer repo. While Abiray/LTX-2.5-Distilled-GGUF has public transformer listings, the required LTX 2.5 Video VAE, Audio VAE, and latent upscalers live in the gated Lightricks/LTX-2.5 repo, and elix3r's GGUF transformer and Gemma 4 encoder repos are gated separately.",
  ],
  [
    "Do I need a separate Gemma 4 text projection file for LTX 2.5 GGUF?",
    "No. Unlike LTX 2.3 (which required a separate ltx-2.3_text_projection_bf16.safetensors file in split setups), LTX 2.5 Gemma 4 12B encoders — both the official INT8 safetensors file and the elix3r GGUF files — bundle the text projection layer inside the same file.",
  ],
  [
    "Can I pair a GGUF transformer with the official INT8 Gemma 4 text encoder?",
    "Yes. A GGUF transformer in UnetLoaderGGUF does not require a GGUF text encoder; Abiray's published I2V GGUF graph pairs a GGUF transformer with the official INT8 Gemma 4 encoder loaded through stock CLIPLoader (type: ltxv), which also avoids needing a Gemma 4 GGUF patch in CLIPLoaderGGUF.",
  ],
];

const howToSchema = {
  "@context": "https://schema.org",
  "@type": "HowTo",
  name: "How to Load LTX 2.5 GGUF in ComfyUI",
  description: PAGE_DESCRIPTION,
  url: PAGE_URL,
  step: [
    {
      "@type": "HowToStep",
      name: "Install and update ComfyUI-GGUF",
      text: "Install city96/ComfyUI-GGUF via ComfyUI Manager or git clone into ComfyUI/custom_nodes/, install its requirements, and verify Gemma 4 support if loading a GGUF text encoder.",
    },
    {
      "@type": "HowToStep",
      name: "Download GGUF weights, Gemma 4 encoder, and gated VAEs",
      text: "Put the GGUF transformer in ComfyUI/models/diffusion_models/, the projected Gemma 4 encoder in ComfyUI/models/text_encoders/, and the gated Lightricks/LTX-2.5 Video VAE and Audio VAE in ComfyUI/models/vae/.",
    },
    {
      "@type": "HowToStep",
      name: "Replace stock INT8 loader nodes with GGUF loaders",
      text: "Swap UNETLoader for UnetLoaderGGUF (Unet Loader (GGUF)) and, if using a GGUF Gemma 4 encoder, swap CLIPLoader for CLIPLoaderGGUF with type set to ltxv. Keep VAELoader and LatentUpscaleModelLoader unchanged.",
    },
    {
      "@type": "HowToStep",
      name: "Verify the edited workflow JSON and troubleshoot errors",
      text: "Inspect the edited workflow JSON in the local ComfyUI Workflow Checker to catch stock-loader mismatches and verify required files before running in ComfyUI.",
    },
  ],
};

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.map(([name, text]) => ({
    "@type": "Question",
    name,
    acceptedAnswer: { "@type": "Answer", text },
  })),
};

function GgufFileTable({ ids }: { ids: string[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full md:min-w-[660px] max-md:block text-sm border-collapse">
        <thead className="max-md:sr-only">
          <tr className="border-b border-gray-700 text-left text-gray-400 text-xs uppercase tracking-wide">
            <th className="py-2 pr-4 font-medium">File</th>
            <th className="py-2 pr-4 font-medium whitespace-nowrap">Size</th>
            <th className="py-2 pr-4 font-medium whitespace-nowrap">
              Target folder
            </th>
            <th className="py-2 font-medium whitespace-nowrap">Access</th>
          </tr>
        </thead>
        <tbody className="max-md:block">
          {ids.map((id) => {
            const m = byId(id);
            return (
              <tr
                key={id}
                className="border-b border-gray-800/60 max-md:grid max-md:grid-cols-2 max-md:py-3 max-md:gap-y-1"
              >
                <td className="md:py-2.5 md:pr-4 md:min-w-56 max-md:col-span-2">
                  <Link
                    href={`/models/${m.id}`}
                    className="text-emerald-300 hover:text-emerald-200 underline underline-offset-2"
                  >
                    <code className="text-xs break-all">{m.filename}</code>
                  </Link>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {REPO_NOTES[id]}
                  </p>
                </td>
                <td className="md:py-2.5 pr-4 text-gray-300 font-mono text-xs whitespace-nowrap tabular-nums">
                  {m.size}
                </td>
                <td className="md:py-2.5 md:pr-4 text-gray-300 font-mono text-xs md:whitespace-nowrap max-md:col-span-2 max-md:row-start-3">
                  {FOLDER[id]}
                </td>
                <td className="md:py-2.5 text-xs whitespace-nowrap">
                  <span className="md:hidden text-gray-500">Access: </span>
                  {m.gated ? (
                    <span className="text-amber-400">🔒 Gated</span>
                  ) : (
                    <span className="text-emerald-400">Public</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function LTX25GgufComfyUIGuidePage() {
  return (
    <main className="max-w-4xl mx-auto px-4 py-8 space-y-8 [overflow-wrap:anywhere]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(howToSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />

      <Nav activeHref="/guide" />

      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap gap-x-4 gap-y-1 text-sm"
      >
        <Link href="/guide/ltx-2-5-comfyui" className="text-violet-400 hover:text-violet-300">
          ← LTX 2.5 ComfyUI Setup Guide
        </Link>
        <Link href="/guide/ltx-2-5-vram-requirements" className="text-gray-400 hover:text-gray-200">
          16–48 GB VRAM Guide
        </Link>
        <Link href="/workflow-checker" className="text-gray-400 hover:text-gray-200">
          Workflow Checker
        </Link>
      </nav>

      <article className="space-y-8">
        <header className="space-y-3">
          <p className="text-xs uppercase tracking-wider text-violet-300 font-semibold">
            LTX 2.5 · ComfyUI-GGUF Loader Guide
          </p>
          <h1 className="text-3xl md:text-4xl font-extrabold text-white">
            How to Load LTX 2.5 GGUF in ComfyUI
          </h1>
          <p className="text-gray-300 leading-relaxed">
            Stock LTX 2.5 INT8 workflows cannot load <code className="text-emerald-300 text-sm">.gguf</code> weights directly.
            Follow this four-step checklist to install{" "}
            <code className="text-emerald-300 text-sm">ComfyUI-GGUF</code>, place every transformer,
            Gemma 4 encoder, and gated VAE in the right directory, swap the loader nodes, and validate your JSON before running.
          </p>
          <nav
            aria-label="On this page"
            className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-violet-300 underline underline-offset-4 pt-1"
          >
            <a href="#quick-answer">Quick answer</a>
            <a href="#step-1-install">1. Install ComfyUI-GGUF</a>
            <a href="#step-2-files">2. Files &amp; folders</a>
            <a href="#step-3-nodes">3. Node swaps</a>
            <a href="#step-4-troubleshooting">4. Troubleshooting</a>
            <a href="#sources">Sources</a>
            <a href="#faq">FAQ</a>
          </nav>
        </header>

        {/* Quick Answer */}
        <section
          id="quick-answer"
          className="bg-violet-950/35 border border-violet-700/50 rounded-xl p-5 space-y-3 scroll-mt-6"
        >
          <h2 className="text-lg font-bold text-white">
            Quick Answer (30-second summary)
          </h2>
          <ul className="space-y-2 text-sm text-gray-200 list-disc pl-5 marker:text-violet-400">
            <li>
              <strong>Install the custom node:</strong> Add{" "}
              <a
                href="https://github.com/city96/ComfyUI-GGUF"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                city96/ComfyUI-GGUF
              </a>{" "}
              and restart ComfyUI. The default LTX 2.5 INT8 workflow uses stock{" "}
              <code className="text-emerald-300">UNETLoader</code> and{" "}
              <code className="text-emerald-300">CLIPLoader</code>, which cannot load{" "}
              <code className="text-emerald-300">.gguf</code> files.
            </li>
            <li>
              <strong>Swap the transformer loader:</strong> Put your GGUF transformer in{" "}
              <code className="text-emerald-300">ComfyUI/models/diffusion_models/</code> and replace{" "}
              <code className="text-emerald-300">UNETLoader</code> with{" "}
              <code className="text-emerald-300">UnetLoaderGGUF</code> (shown in the UI as{" "}
              <strong>Unet Loader (GGUF)</strong>).
            </li>
            <li>
              <strong>Match the Gemma 4 12B text encoder loader:</strong> If you use a GGUF Gemma 4 encoder in{" "}
              <code className="text-emerald-300">ComfyUI/models/text_encoders/</code>, replace{" "}
              <code className="text-emerald-300">CLIPLoader</code> with{" "}
              <code className="text-emerald-300">CLIPLoaderGGUF</code> and set{" "}
              <code className="text-emerald-300">type: ltxv</code>. If you pair your GGUF transformer with the official INT8 Gemma 4 safetensors file instead, keep stock{" "}
              <code className="text-emerald-300">CLIPLoader</code> (<code className="text-emerald-300">type: ltxv</code>).
            </li>
            <li>
              <strong>Keep official VAEs &amp; optional upscalers:</strong> Video VAE, Audio VAE, and Latent Upscaler stay on stock{" "}
              <code className="text-emerald-300">VAELoader</code> /{" "}
              <code className="text-emerald-300">LatentUpscaleModelLoader</code> and still require HuggingFace login and{" "}
              <strong>Agree and Access</strong> on the gated{" "}
              <a
                href="https://huggingface.co/Lightricks/LTX-2.5"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                Lightricks/LTX-2.5
              </a>{" "}
              repository.
            </li>
          </ul>
        </section>

        {/* Step 1 */}
        <section
          id="step-1-install"
          className="bg-gray-900 rounded-xl p-5 space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-bold text-white">
            Step 1: Install and update ComfyUI-GGUF
          </h2>
          <p className="text-sm text-gray-300 leading-relaxed">
            GGUF loading in ComfyUI is provided by{" "}
            <a
              href="https://github.com/city96/ComfyUI-GGUF"
              target="_blank"
              rel="noopener noreferrer"
              className="text-violet-300 underline hover:text-white"
            >
              city96/ComfyUI-GGUF
            </a>
            . Install it either from ComfyUI Manager or manually via Git, then fully restart ComfyUI so the new loader nodes register.
          </p>
          <div className="space-y-2 text-sm text-gray-300">
            <p className="font-semibold text-white">Option A — ComfyUI Manager</p>
            <ol className="list-decimal pl-5 space-y-1">
              <li>Open ComfyUI → <strong>Manager</strong> → <strong>Custom Nodes Manager</strong>.</li>
              <li>Search for <code className="text-emerald-300">ComfyUI-GGUF</code> (author: <code className="text-emerald-300">city96</code>) and click <strong>Install</strong> (or <strong>Update</strong> if already present).</li>
              <li>Restart ComfyUI completely from the terminal or Manager.</li>
            </ol>
          </div>
          <div className="space-y-2 text-sm text-gray-300">
            <p className="font-semibold text-white">Option B — Manual git clone</p>
            <pre className="bg-gray-950 rounded-lg p-3 text-xs text-green-400 font-mono overflow-x-auto whitespace-pre-wrap">
{`cd ComfyUI/custom_nodes
git clone https://github.com/city96/ComfyUI-GGUF
cd ComfyUI-GGUF
pip install -r requirements.txt`}
            </pre>
            <p className="text-xs text-gray-400">
              Use the same Python environment that launches ComfyUI, then restart ComfyUI. Check{" "}
              <a
                href="https://github.com/city96/ComfyUI-GGUF/blob/main/nodes.py"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                nodes.py in city96/ComfyUI-GGUF
              </a>{" "}
              for current loader definitions.
            </p>
          </div>
          <div className="bg-amber-950/30 border border-amber-700/40 rounded-lg p-4 text-sm text-amber-100 space-y-1.5">
            <p className="font-semibold text-amber-200">
              Gemma 4 GGUF text-encoder compatibility note
            </p>
            <p className="text-amber-100/90 leading-relaxed">
              The{" "}
              <a
                href="https://huggingface.co/elix3r/gemma4-12b-with-proj-ltx-2.5-GGUF"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-amber-200 hover:text-white"
              >
                elix3r Gemma 4 GGUF model card
              </a>{" "}
              documents its test on ComfyUI <code className="text-xs">0.33.0</code> with{" "}
              <code className="text-xs">ComfyUI-GGUF</code> revision{" "}
              <code className="text-xs">6ea2651</code>, which required the card&apos;s Gemma 4 compatibility patch for{" "}
              <code className="text-xs">CLIPLoaderGGUF</code>. Before applying any patch, check whether your installed{" "}
              <code className="text-xs">ComfyUI-GGUF</code> revision already includes upstream Gemma 4 support, review the patch diff, and verify version applicability—stop if versions differ or the patch check fails.
            </p>
          </div>
        </section>

        {/* Step 2 */}
        <section
          id="step-2-files"
          className="bg-gray-900 rounded-xl p-5 space-y-6 scroll-mt-6"
        >
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-white">
              Step 2: Required files, folders, and HuggingFace access
            </h2>
            <p className="text-sm text-gray-300 leading-relaxed">
              File sizes below come directly from our HuggingFace-verified catalog (decimal GB/MB on disk—not peak VRAM). Remember that{" "}
              <strong>each gated repository requires its own HuggingFace login and &quot;Agree and Access&quot; click</strong>, and public listings do not override upstream license terms.
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-bold text-white">
              2a. GGUF Distilled Transformer →{" "}
              <code className="text-xs text-emerald-300 font-mono">
                ComfyUI/models/diffusion_models/
              </code>
            </h3>
            <p className="text-sm text-gray-400">
              Pick one quant.{" "}
              <a
                href="https://huggingface.co/Abiray/LTX-2.5-Distilled-GGUF"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                Abiray/LTX-2.5-Distilled-GGUF
              </a>{" "}
              lists public transformer files (cataloged below). If you follow the elix3r 16 GB single-stage example instead, its matching Q5_K_M transformer (
              <code className="text-xs text-emerald-300">
                ltx-2.5-22b-distilled-transformer-Q5_K_M.gguf
              </code>
              , 16.88 GB) lives in the separately gated{" "}
              <a
                href="https://huggingface.co/elix3r/LTX-2.5-22b-distilled-GGUF"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                elix3r/LTX-2.5-22b-distilled-GGUF
              </a>{" "}
              repository.
            </p>
            <GgufFileTable ids={ggufTransformerIds} />
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-bold text-white">
              2b. Gemma 4 12B Text Encoder (projection bundled) →{" "}
              <code className="text-xs text-emerald-300 font-mono">
                ComfyUI/models/text_encoders/
              </code>
            </h3>
            <p className="text-sm text-gray-400">
              Pick one encoder. Unlike LTX 2.3—which required a separate{" "}
              <code className="text-xs text-emerald-300">
                ltx-2.3_text_projection_bf16.safetensors
              </code>{" "}
              file—every LTX 2.5 Gemma 4 12B encoder bundles the projection layer inside the same file. The three elix3r GGUF encoders are separately gated and use{" "}
              <code className="text-xs text-emerald-300">CLIPLoaderGGUF</code> (
              <code className="text-xs text-emerald-300">type: ltxv</code>); the official INT8 safetensors encoder from gated{" "}
              <code className="text-xs text-emerald-300">Lightricks/LTX-2.5</code> works with stock{" "}
              <code className="text-xs text-emerald-300">CLIPLoader</code> (
              <code className="text-xs text-emerald-300">type: ltxv</code>).
            </p>
            <GgufFileTable ids={encoderIds} />
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-bold text-white">
              2c. Required VAEs &amp; optional Latent Upscalers (all gated in{" "}
              <a
                href="https://huggingface.co/Lightricks/LTX-2.5"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                Lightricks/LTX-2.5
              </a>
              )
            </h3>
            <p className="text-sm text-gray-400">
              Even when your transformer comes from Abiray&apos;s public repo, you must sign in to HuggingFace and accept the license on{" "}
              <code className="text-xs text-emerald-300">Lightricks/LTX-2.5</code> to download the VAEs (and optional latent upscalers for two-stage workflows). Use the standard video VAE for the stock ComfyUI I2V workflow, or the Conv video VAE only when a workflow explicitly requests it (such as elix3r&apos;s smoke test).
            </p>
            <GgufFileTable ids={vaeAndUpscalerIds} />
          </div>
        </section>

        {/* Step 3 */}
        <section
          id="step-3-nodes"
          className="bg-gray-900 rounded-xl p-5 space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-bold text-white">
            Step 3: Replace stock INT8 loaders with GGUF nodes
          </h2>
          <p className="text-sm text-gray-300 leading-relaxed">
            Start from the official LTX 2.5 I2V template (or export the INT8 preset from our{" "}
            <Link href="/workflows#workflow" className="text-violet-300 underline hover:text-white">
              LTX 2.5 workflow page
            </Link>
            ), then swap only the loader nodes whose weights changed to <code className="text-emerald-300">.gguf</code>. Keep the wiring to the sampler, conditioning, and VAE decode nodes intact.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-700 text-xs uppercase tracking-wide text-gray-400">
                  <th className="py-2 pr-4 font-medium">Component</th>
                  <th className="py-2 pr-4 font-medium">Stock INT8 node</th>
                  <th className="py-2 pr-4 font-medium">GGUF replacement</th>
                  <th className="py-2 font-medium">Key settings &amp; notes</th>
                </tr>
              </thead>
              <tbody>
                {NODE_SWAPS.map((row) => (
                  <tr
                    key={row.role}
                    className="border-b border-gray-800/70 align-top"
                  >
                    <th scope="row" className="py-3 pr-4 font-semibold text-white whitespace-nowrap">
                      {row.role}
                    </th>
                    <td className="py-3 pr-4 font-mono text-xs text-gray-400">
                      {row.stock}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-emerald-300">
                      {row.gguf}
                    </td>
                    <td className="py-3 text-xs text-gray-300 leading-relaxed">
                      <p>{row.notes}</p>
                      <p className="font-mono text-[11px] text-gray-500 mt-1">
                        {row.folder}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-gray-950/70 border border-gray-800 rounded-lg p-4 text-sm text-gray-300 space-y-2">
            <p className="font-semibold text-white">
              Verify your edited JSON locally before queuing a run
            </p>
            <p className="leading-relaxed">
              Save your edited workflow in ComfyUI and drop the <code className="text-emerald-300 text-xs">.json</code> into our browser-local{" "}
              <Link
                href="/workflow-checker"
                className="text-violet-300 underline hover:text-white"
              >
                ComfyUI Workflow Checker
              </Link>{" "}
              (nothing is uploaded or scanned from disk). It automatically flags any{" "}
              <code className="text-emerald-300 text-xs">.gguf</code> file still left inside stock{" "}
              <code className="text-emerald-300 text-xs">UNETLoader</code> or{" "}
              <code className="text-emerald-300 text-xs">CLIPLoader</code>, separates required active files from switched-off optional branches such as{" "}
              <code className="text-emerald-300 text-xs">gemma4_e2b_it_int8_convrot.safetensors</code>, and lets you compare basenames against your downloaded list.
            </p>
          </div>
        </section>

        {/* Step 4 */}
        <section
          id="step-4-troubleshooting"
          className="bg-gray-900 rounded-xl p-5 space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-bold text-white">
            Step 4: Common LTX 2.5 GGUF errors and fixes
          </h2>
          <div className="space-y-4">
            {TROUBLESHOOTING.map((item) => (
              <div
                key={item.issue}
                className="bg-gray-950/60 border border-gray-800 rounded-lg p-4 space-y-1.5 text-sm"
              >
                <h3 className="font-semibold text-white">{item.issue}</h3>
                <p className="text-gray-400 leading-relaxed">
                  <strong className="text-gray-200">Cause:</strong> {item.cause}
                </p>
                <p className="text-gray-300 leading-relaxed">
                  <strong className="text-emerald-300">Fix:</strong> {item.fix}
                </p>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-400">
            Note on performance claims: we inspect repository listings and workflow graphs without running local GPU benchmarks. For the 16–48 GB VRAM evidence boundary, offload flags, and{" "}
            <code className="text-emerald-300">nvidia-smi</code> peak-memory logging steps, read the{" "}
            <Link
              href="/guide/ltx-2-5-vram-requirements"
              className="text-violet-300 underline hover:text-white"
            >
              LTX 2.5 VRAM Requirements guide
            </Link>
            .
          </p>
        </section>

        {/* Sources */}
        <section
          id="sources"
          className="bg-gray-900 rounded-xl p-5 space-y-3 scroll-mt-6"
        >
          <h2 className="text-xl font-bold text-white">
            Primary sources and repositories
          </h2>
          <p className="text-xs text-gray-400">
            All filenames, disk sizes, gating statuses, and loader definitions on this page are cross-checked against the upstream repositories below.
          </p>
          <ul className="space-y-2 text-sm text-gray-300 list-disc pl-5 marker:text-violet-400">
            <li>
              <a
                href="https://huggingface.co/Lightricks/LTX-2.5"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                Lightricks/LTX-2.5
              </a>{" "}
              — gated official repository for LTX 2.5 VAEs, latent upscalers, INT8/BF16/NVFP4 transformers, and INT8/BF16 Gemma 4 encoders.
            </li>
            <li>
              <a
                href="https://github.com/city96/ComfyUI-GGUF"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                city96/ComfyUI-GGUF
              </a>{" "}
              and{" "}
              <a
                href="https://github.com/city96/ComfyUI-GGUF/blob/main/nodes.py"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                nodes.py
              </a>{" "}
              — custom node implementing <code className="text-xs text-emerald-300">UnetLoaderGGUF</code> and{" "}
              <code className="text-xs text-emerald-300">CLIPLoaderGGUF</code>.
            </li>
            <li>
              <a
                href="https://huggingface.co/Abiray/LTX-2.5-Distilled-GGUF"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                Abiray/LTX-2.5-Distilled-GGUF
              </a>{" "}
              and{" "}
              <a
                href="https://huggingface.co/Abiray/LTX-2.5-Distilled-GGUF/blob/main/video_ltx2_5_i2v_GGUF.json"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                video_ltx2_5_i2v_GGUF.json
              </a>{" "}
              — public GGUF distilled transformer listings and I2V example pairing a GGUF transformer with INT8 Gemma 4.
            </li>
            <li>
              <a
                href="https://huggingface.co/elix3r/gemma4-12b-with-proj-ltx-2.5-GGUF"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                elix3r/gemma4-12b-with-proj-ltx-2.5-GGUF
              </a>{" "}
              and{" "}
              <a
                href="https://huggingface.co/elix3r/LTX-2.5-22b-distilled-GGUF"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                elix3r/LTX-2.5-22b-distilled-GGUF
              </a>{" "}
              — separately gated GGUF Gemma 4 encoder (with Gemma 4 patch &amp; 16 GB test notes) and matching Q5_K_M transformer.
            </li>
            <li>
              <a
                href="https://github.com/Comfy-Org/workflow_templates/blob/main/templates/video_ltx2_5_i2v.json"
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-300 underline hover:text-white"
              >
                Comfy-Org official LTX 2.5 I2V template
              </a>{" "}
              — reference stock INT8 node graph.
            </li>
          </ul>
        </section>

        {/* FAQ — 1:1 identical with FAQPage JSON-LD */}
        <section
          id="faq"
          className="bg-gray-900 rounded-xl p-5 space-y-4 scroll-mt-6"
        >
          <h2 className="text-xl font-bold text-white">
            Frequently asked questions
          </h2>
          {FAQS.map(([question, answer]) => (
            <div key={question} className="space-y-1">
              <h3 className="font-semibold text-white">{question}</h3>
              <p className="text-sm text-gray-300 leading-relaxed">{answer}</p>
            </div>
          ))}
        </section>

        {/* Site tool & guide links */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <Link
            href="/workflow-checker"
            className="bg-gray-900 rounded-xl px-4 py-3 hover:bg-gray-800 transition-colors group"
          >
            <p className="text-sm font-medium text-violet-400 group-hover:text-violet-300">
              ComfyUI Workflow Checker →
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              Catch .gguf stock-loader mismatches and verify required files locally
            </p>
          </Link>
          <Link
            href="/workflows"
            className="bg-gray-900 rounded-xl px-4 py-3 hover:bg-gray-800 transition-colors group"
          >
            <p className="text-sm font-medium text-violet-400 group-hover:text-violet-300">
              LTX 2.5 &amp; 2.3 Workflows →
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              Export the stock INT8 I2V template as a starting graph
            </p>
          </Link>
          <Link
            href="/models"
            className="bg-gray-900 rounded-xl px-4 py-3 hover:bg-gray-800 transition-colors group"
          >
            <p className="text-sm font-medium text-violet-400 group-hover:text-violet-300">
              Model Catalog &amp; Filenames →
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              Look up every LTX 2.5 GGUF, INT8, VAE, and encoder file
            </p>
          </Link>
          <Link
            href="/guide/ltx-2-5-comfyui"
            className="bg-gray-900 rounded-xl px-4 py-3 hover:bg-gray-800 transition-colors group"
          >
            <p className="text-sm font-medium text-violet-400 group-hover:text-violet-300">
              LTX 2.5 ComfyUI Setup Guide →
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              Full install order, Creative Lab LoRAs, and 2.3 vs 2.5 changes
            </p>
          </Link>
          <Link
            href="/guide/ltx-2-5-vram-requirements"
            className="bg-gray-900 rounded-xl px-4 py-3 hover:bg-gray-800 transition-colors group"
          >
            <p className="text-sm font-medium text-violet-400 group-hover:text-violet-300">
              LTX 2.5 VRAM Requirements →
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              16–48 GB starting points, elix3r 16 GB test notes, peak memory tips
            </p>
          </Link>
        </section>
      </article>

      <Footer />
    </main>
  );
}
