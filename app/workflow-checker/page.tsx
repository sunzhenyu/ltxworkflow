import Link from "next/link";
import ErrorHelp from "@/components/ErrorHelp";
import Footer from "@/components/Footer";
import Nav from "@/components/Nav";
import Checker from "./Checker";

export const metadata = {
  title: "ComfyUI Workflow Checker · Check LTX 2.5 & 2.3 Missing Files & Loaders",
  description:
    "Inspect ComfyUI UI and API workflow JSONs in your browser to separate required vs optional model references, compare local filenames, and verify LTX 2.5 INT8 vs GGUF loaders without uploading.",
  alternates: { canonical: "/workflow-checker" },
};

const FAQS: readonly [string, string][] = [
  [
    "How do I check an LTX 2.5 or 2.3 ComfyUI workflow for missing model files?",
    "Drop your ComfyUI UI or API .json file into the Workflow Checker or load one of the built-in LTX 2.5 or 2.3 samples, then paste your local model filenames into Compare list. The checker separates required active loaders from muted, bypassed, or switched-off branches and compares basenames in your browser without uploading files or scanning your disk.",
  ],
  [
    "How do I load LTX 2.5 GGUF weights in ComfyUI?",
    "Install ComfyUI-GGUF and replace the stock INT8 loaders manually: use Unet Loader (GGUF) (UnetLoaderGGUF) for a GGUF transformer in models/diffusion_models/ and CLIPLoaderGGUF with type ltxv for a projected Gemma 4 GGUF encoder in models/text_encoders/. Stock UNETLoader and CLIPLoader nodes cannot load .gguf files.",
  ],
  [
    "Do I need to download gemma4_e2b_it_int8_convrot.safetensors for the LTX 2.5 I2V workflow?",
    "No, not while prompt enhancement is switched off. In the LTX 2.5 I2V preset, gemma4_e2b_it_int8_convrot.safetensors only feeds TextGenerateLTX2Prompt on the inactive on_true branch of ComfySwitchNode, so the 5 active model files are the required set unless you turn prompt enhancement on.",
  ],
  [
    "Can I use LTX 2.3 Gemma 3 encoders or text projection files with LTX 2.5?",
    "No. LTX 2.5 uses Gemma 4 12B with the text projection layer bundled into the same file, whereas LTX 2.3 uses Gemma 3 12B with either a full checkpoint or a separate 2.3 text projection file. Mixing families triggers shape mismatch errors in ComfyUI.",
  ],
  [
    "Does the Workflow Checker scan my disk or verify that ComfyUI will run?",
    "No. It only parses the workflow JSON in your browser tab and compares basenames against the text list you paste. It cannot scan local folders, check file checksums, inspect installed custom node versions, or measure GPU VRAM usage.",
  ],
];

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.map(([name, text]) => ({
    "@type": "Question",
    name,
    acceptedAnswer: { "@type": "Answer", text },
  })),
};

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <header className="mx-auto max-w-6xl px-4 pt-8">
        <Nav activeHref="/workflow-checker" />
      </header>
      <main className="max-w-5xl mx-auto p-5 space-y-8 [overflow-wrap:anywhere]">
        <section className="space-y-3">
          <h1 className="text-3xl font-bold">ComfyUI Workflow Checker</h1>
          <p className="text-gray-300">
            Inspect a ComfyUI UI or API workflow JSON in this browser tab to
            separate required active model files from muted, bypassed, or
            switched-off nodes. No upload, execution, or disk scan. Only open
            trusted graphs in ComfyUI, and remove secrets before sharing files.
          </p>
        </section>

        <Checker />
        <ErrorHelp />

        <article className="space-y-8 text-gray-300 leading-relaxed [&_a]:text-violet-300 [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-white [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-white [&_section]:space-y-3">
          <section id="how-to-check" className="bg-gray-900 rounded-2xl p-5">
            <h2>How to check an LTX 2.5 or 2.3 ComfyUI workflow for missing files</h2>
            <ol className="list-decimal pl-5 space-y-2 text-sm">
              <li>
                Drop a ComfyUI UI or API <code>.json</code> file above (up to 4
                MiB / 3,000 nodes), or click a built-in LTX 2.5 or 2.3 sample to
                inspect a reference graph locally in your browser.
              </li>
              <li>
                Check <strong>Required / active</strong> references first.
                Muted nodes (<code>mode 2</code>), bypassed nodes (
                <code>mode 4</code>), and switched-off{" "}
                <code>ComfySwitchNode</code> branches are grouped separately as{" "}
                <strong>Optional / inactive</strong> so they are not flagged as
                required missing files.
              </li>
              <li>
                Copy your local model filenames (one filename or relative path
                per line) into <strong>Compare list</strong> and click{" "}
                <strong>Compare list</strong> to verify every required basename.
              </li>
              <li>
                Confirm each file sits in the subfolder expected by its loader,
                then refresh ComfyUI and verify custom nodes and links directly
                inside ComfyUI:
              </li>
            </ol>
            <ul className="list-disc pl-5 space-y-1 text-sm text-gray-300">
              <li>
                <code>ComfyUI/models/diffusion_models/</code> — LTX 2.5
                transformers (<code>UNETLoader</code> or{" "}
                <code>UnetLoaderGGUF</code>)
              </li>
              <li>
                <code>ComfyUI/models/text_encoders/</code> — Gemma 4 12B (LTX
                2.5, <code>CLIPLoader</code> / <code>CLIPLoaderGGUF</code>) or
                Gemma 3 12B (LTX 2.3)
              </li>
              <li>
                <code>ComfyUI/models/vae/</code> — LTX 2.5 video VAE, conv video
                VAE, and audio VAE (<code>VAELoader</code>)
              </li>
              <li>
                <code>ComfyUI/models/latent_upscale_models/</code> — spatial or
                temporal 2× latent upscalers (
                <code>LatentUpscaleModelLoader</code>)
              </li>
              <li>
                <code>ComfyUI/models/loras/</code> and{" "}
                <code>ComfyUI/models/checkpoints/</code> — LoRAs and full LTX
                2.3 checkpoints (<code>CheckpointLoaderSimple</code>)
              </li>
            </ul>
          </section>

          <section
            id="loaders-and-mismatches"
            className="bg-gray-900 rounded-2xl p-5"
          >
            <h2>Common LTX 2.5 &amp; 2.3 loader and version mismatches</h2>
            <div className="space-y-4 text-sm">
              <div>
                <h3 className="font-semibold text-white">
                  LTX 2.5 official INT8 loaders vs GGUF loaders
                </h3>
                <p>
                  The official LTX 2.5 I2V INT8 preset uses{" "}
                  <code>UNETLoader</code> for{" "}
                  <code>
                    ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors
                  </code>{" "}
                  and <code>CLIPLoader</code> (<code>type: ltxv</code>) for{" "}
                  <code>
                    gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors
                  </code>
                  . Do not drop a <code>.gguf</code> weight into those stock
                  INT8 loaders. To load a GGUF quant such as{" "}
                  <Link href="/models/ltx25-distilled-gguf-q4km">
                    LTX-2.5-Distilled-Q4_K_M.gguf
                  </Link>
                  , install <code>ComfyUI-GGUF</code> and switch manually to{" "}
                  <code>Unet Loader (GGUF)</code> (<code>UnetLoaderGGUF</code>)
                  for the transformer and <code>CLIPLoaderGGUF</code> with{" "}
                  <code>type: ltxv</code> for a projected Gemma 4 GGUF encoder.
                  See the{" "}
                  <Link href="/guide/ltx-2-5-gguf-comfyui">
                    LTX 2.5 GGUF ComfyUI guide
                  </Link>
                  ,{" "}
                  <Link href="/guide/ltx-2-5-comfyui">
                    LTX 2.5 ComfyUI setup guide
                  </Link>{" "}
                  and{" "}
                  <Link href="/guide/ltx-2-5-vram-requirements">
                    LTX 2.5 VRAM requirements
                  </Link>{" "}
                  for step-by-step loader swaps, repository access and tested loader notes.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-white">
                  LTX 2.5 (Gemma 4 bundled projection) vs LTX 2.3 (Gemma 3 +
                  separate projection)
                </h3>
                <p>
                  LTX 2.5 pairs with a Gemma 4 12B text encoder whose projection
                  layer is built into the same file (no separate projection file
                  required). LTX 2.3 uses Gemma 3 12B — either through{" "}
                  <code>LTXAVTextEncoderLoader</code> with a full checkpoint
                  or split loaders paired with the separate{" "}
                  <code>ltx-2.3_text_projection_bf16.safetensors</code> file.
                  Mixing LTX 2.5 and 2.3 weights or encoders causes shape
                  mismatches in ComfyUI.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-white">
                  Optional prompt-enhance and bypassed nodes when switched off
                </h3>
                <p>
                  In the ComfyUI LTX 2.5 I2V preset,{" "}
                  <code>gemma4_e2b_it_int8_convrot.safetensors</code> only feeds{" "}
                  <code>TextGenerateLTX2Prompt</code> on the{" "}
                  <code>on_true</code> side of <code>ComfySwitchNode</code>,
                  which is switched off by default — you do not need to download
                  the E2B file unless you enable prompt enhancement. Likewise,
                  the LTX 2.3 I2V preset switches off{" "}
                  <code>
                    gemma-3-12b-it-abliterated_lora_rank64_bf16.safetensors
                  </code>{" "}
                  by default, and the original Lightricks 2.3 templates ship{" "}
                  <code>GemmaAPITextEncode</code> bypassed (
                  <code>mode 4</code>) for local use.
                </p>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
            <Link
              href="/workflows"
              className="bg-gray-900 rounded-xl p-4 no-underline hover:bg-gray-800 transition-colors"
            >
              <p className="font-semibold text-violet-300">
                LTX 2.5 &amp; 2.3 Workflows →
              </p>
              <p className="text-xs text-gray-400 mt-1">
                Configure I2V JSON exports or download original 2.3 templates.
              </p>
            </Link>
            <Link
              href="/models"
              className="bg-gray-900 rounded-xl p-4 no-underline hover:bg-gray-800 transition-colors"
            >
              <p className="font-semibold text-violet-300">
                Model Catalog &amp; Filenames →
              </p>
              <p className="text-xs text-gray-400 mt-1">
                Look up exact filenames, folders, sizes and Hugging Face access.
              </p>
            </Link>
            <Link
              href="/guide/ltx-2-5-comfyui"
              className="bg-gray-900 rounded-xl p-4 no-underline hover:bg-gray-800 transition-colors"
            >
              <p className="font-semibold text-violet-300">
                LTX 2.5 ComfyUI Setup Guide →
              </p>
              <p className="text-xs text-gray-400 mt-1">
                Gated repo access, folder layout, Gemma 4 and INT8 vs GGUF.
              </p>
            </Link>
            <Link
              href="/guide/ltx-2-5-vram-requirements"
              className="bg-gray-900 rounded-xl p-4 no-underline hover:bg-gray-800 transition-colors"
            >
              <p className="font-semibold text-violet-300">
                LTX 2.5 VRAM Requirements →
              </p>
              <p className="text-xs text-gray-400 mt-1">
                16–48 GB starting setups, disk totals and manual GGUF notes.
              </p>
            </Link>
            <Link
              href="/guide/ltx-2-5-gguf-comfyui"
              className="bg-gray-900 rounded-xl p-4 no-underline hover:bg-gray-800 transition-colors"
            >
              <p className="font-semibold text-violet-300">
                Load LTX 2.5 GGUF in ComfyUI →
              </p>
              <p className="text-xs text-gray-400 mt-1">
                Install ComfyUI-GGUF, swap loaders, check gated VAEs &amp; fix errors.
              </p>
            </Link>
            <Link
              href="/models/ltx25-distilled-gguf-q4km"
              className="bg-gray-900 rounded-xl p-4 no-underline hover:bg-gray-800 transition-colors"
            >
              <p className="font-semibold text-violet-300">
                LTX 2.5 Distilled Q4_K_M GGUF →
              </p>
              <p className="text-xs text-gray-400 mt-1">
                Public GGUF transformer details and ComfyUI-GGUF loader notes.
              </p>
            </Link>
          </section>

          <section id="faq" className="bg-gray-900 rounded-2xl p-5 space-y-4">
            <h2>Frequently asked questions</h2>
            {FAQS.map(([question, answer]) => (
              <div key={question} className="space-y-1">
                <h3 className="font-semibold text-white">{question}</h3>
                <p className="text-sm text-gray-300">{answer}</p>
              </div>
            ))}
          </section>
        </article>

        <Footer localOnly />
      </main>
    </>
  );
}
