import type { Metadata } from "next";
import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

const title = "LTX 2.5 VRAM Requirements for 16GB, 24GB, 32GB and 48GB GPUs";
const description = "Compare LTX 2.5 ComfyUI setups by GPU. See the reported 16GB GGUF test, plan INT8 and BF16 offload, and check file sizes, loaders and peak VRAM.";
const url = "https://ltxworkflow.com/guide/ltx-2-5-vram-requirements";
export const metadata: Metadata = {
  title, description, alternates: { canonical: url },
  openGraph: { title, description, url, type: "article" },
};

const tiers = [
  ["16", "Manual GGUF", "Try the elix3r single-stage example with CPU offload. It needs compatible loaders and spare system RAM.", "gguf"],
  ["24", "INT8 with offload", "Start small. Unload Gemma after encoding. If denoising still runs out of memory, try a smaller GGUF transformer.", "int8"],
  ["32", "INT8 first", "Keep offload available. Measure the first pass before enabling 2× upscaling. The BF16 transformer alone exceeds this tier.", "int8"],
  ["48", "INT8 or staged BF16", "For BF16, move the encoder out before denoising. Both weights together exceed 48 GB. Leave room for decoding.", "weights"],
];

const official = [
  ["nvfp4", "NVFP4", "18.72", "int8", "15.37", "34.09"],
  ["int8", "INT8", "21.50", "int8", "15.37", "36.87"],
  ["bf16", "BF16", "42.02", "bf16", "26.26", "68.28"],
];

const ggufQuants = [
  { file: "LTX-2.5-Distilled-Q3_K_S.gguf", repo: "Abiray/LTX-2.5-Distilled-GGUF", size: "12.65 GB", onSite: "ltx25-distilled-gguf-q3ks" },
  { file: "LTX-2.5-Distilled-Q3_K_M.gguf", repo: "Abiray/LTX-2.5-Distilled-GGUF", size: "12.92 GB", onSite: null },
  { file: "LTX-2.5-Distilled-Q4_K_S.gguf", repo: "Abiray/LTX-2.5-Distilled-GGUF", size: "15.33 GB", onSite: null },
  { file: "LTX-2.5-Distilled-Q4_K_M.gguf", repo: "Abiray/LTX-2.5-Distilled-GGUF", size: "15.69 GB", onSite: "ltx25-distilled-gguf-q4km" },
  { file: "LTX-2.5-Distilled-Q5_K_M.gguf", repo: "Abiray/LTX-2.5-Distilled-GGUF", size: "18.12 GB", onSite: null },
  { file: "LTX-2.5-Distilled-Q6_K.gguf", repo: "Abiray/LTX-2.5-Distilled-GGUF", size: "18.62 GB", onSite: "ltx25-distilled-gguf-q6k" },
  { file: "LTX-2.5-Distilled-Q8_0.gguf", repo: "Abiray/LTX-2.5-Distilled-GGUF", size: "23.60 GB", onSite: "ltx25-distilled-gguf-q8" },
  { file: "gemma4-12b-with-proj-ltx-2.5-Q5_K_M.gguf", repo: "elix3r/gemma4-12b-with-proj-ltx-2.5-GGUF", size: "9.51 GB", onSite: "ltx25-gemma4-gguf-q5km" },
  { file: "gemma4-12b-with-proj-ltx-2.5-Q4_K_M.gguf", repo: "elix3r/gemma4-12b-with-proj-ltx-2.5-GGUF", size: "8.41 GB", onSite: "ltx25-gemma4-gguf-q4km" },
  { file: "gemma4-12b-with-proj-ltx-2.5-Q2_K.gguf", repo: "elix3r/gemma4-12b-with-proj-ltx-2.5-GGUF", size: "5.96 GB", onSite: "ltx25-gemma4-gguf-q2k" },
];

const hf = "https://huggingface.co/";
const encoder = hf + "elix3r/gemma4-12b-with-proj-ltx-2.5-GGUF";
const transformer = hf + "elix3r/LTX-2.5-22b-distilled-GGUF";
const abiray = hf + "Abiray/LTX-2.5-Distilled-GGUF";
const questions = [
  ["Can LTX 2.5 run on 16GB VRAM?",
    "Yes, elix3r reports a 16 GB run with matching Q5_K_M GGUF weights, a patched loader and host offload. That result does not establish a minimum or verify other combinations."],
  ["What should I try on a 24GB or 32GB GPU?",
    "Start with the ComfyUI distilled INT8 transformer and projected Gemma 4 INT8. Allow CPU offload on both cards and measure peak usage at your target frame count."],
  ["Can I keep both BF16 models on a 48GB GPU?",
    "No. The two BF16 files total about 68 GB before runtime buffers. Stage the encoder and transformer separately or use smaller weights."],
  ["Do I need a Hugging Face account for GGUF?",
    "Abiray lists public transformer files. The elix3r transformer and encoder repositories are gated separately, as is Lightricks/LTX-2.5 for the VAEs. Check each repository before downloading."],
];
const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: questions.map(([name, text]) => ({
    "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text },
  })),
};

export default function LTX25VramRequirementsPage() {
  return (
    <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      <Nav activeHref="/guide" />
      <article className="space-y-9 text-gray-300 leading-relaxed [overflow-wrap:anywhere] [&_a]:text-violet-300 [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-white [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-white [&_section]:space-y-3 [&_section]:scroll-mt-6 [&_table]:w-full [&_table]:text-left [&_table]:text-sm [&_th]:text-white [&_tr]:border-b [&_tr]:border-gray-800 [&_td]:py-3 [&_th]:py-3 [&_td]:pr-2 [&_th]:pr-2">
        <header className="space-y-4">
          <h1 className="text-3xl md:text-4xl font-extrabold text-white">LTX 2.5 VRAM Requirements</h1>
          <p className="text-lg">On <strong>16 GB</strong>, try the community GGUF example with CPU offload. On <strong>24 or 32 GB</strong>, start with ComfyUI INT8. On <strong>48 GB</strong>, load the BF16 encoder and transformer in separate stages.</p>
          <nav aria-label="VRAM guide" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {tiers.map(([gb]) => <a key={gb} href={"#" + gb + "gb"}>{gb} GB</a>)}
            <a href="#weights">Disk sizes</a><a href="#gguf">GGUF test</a><a href="#measure">Measure peak</a><a href="#sources">Sources</a>
          </nav>
        </header>

        <section id="gpu">
          <h2>Which setup should I try?</h2>
          <p>These are starting points. We checked files and workflows on <time dateTime="2026-12-27">27 December 2026</time> and did not run GPU benchmarks.</p>
          <table>
            <thead><tr><th scope="col" className="w-16">VRAM</th><th scope="col">First test</th></tr></thead>
            <tbody>{tiers.map(([gb, path, note, target]) => (
              <tr key={gb} id={gb + "gb"} className="align-top scroll-mt-6">
                <th scope="row" className="whitespace-nowrap">{gb} GB</th>
                <td><a href={"#" + target}>{path}</a><p>{note}</p></td>
              </tr>
            ))}</tbody>
          </table>
          <Link href="/models#vram">Compare files for your GPU →</Link>
        </section>

        <section id="weights">
          <h2>How much space do the official files take?</h2>
          <p>Approximate decimal GB on disk, adding the rounded sizes of two files only. Follow each link for the exact filename. Check hardware and runtime support before choosing NVFP4.</p>
          <table className="table-fixed tabular-nums">
            <thead><tr><th scope="col">Distilled</th><th scope="col">Gemma 4</th><th scope="col">Pair (GB)</th></tr></thead>
            <tbody>{official.map(([id, label, size, enc, encSize, sum]) => (
              <tr key={id}>
                <th scope="row"><Link href={"/models/ltx25-distilled-" + id}>{label}</Link><br />{size}</th>
                <td><Link href={"/models/ltx25-gemma4-" + enc}>{enc.toUpperCase()}</Link><br />{encSize}</td>
                <td>{sum}</td>
              </tr>
            ))}</tbody>
          </table>
          <p>During inference, only some weights may be on the GPU at once. Offloading moves weights to system RAM and can slow generation. Runtime precision, activations, temporary buffers, VAEs and upscaling all affect peak VRAM. Adding download sizes cannot tell you the minimum.</p>
        </section>

        <section id="gguf">
          <h2>16 GB evidence and manual GGUF setup</h2>
          <p>The <a href={encoder}>elix3r encoder card</a> reports end-to-end generation on an RTX 4070 Ti SUPER with 16 GB VRAM, 32 GB RAM and swap. It used Q5_K_M for both files. The author reports encoder tests only for Q2_K and Q4_K_M, without claiming full GPU runs for those encoders.</p>
          <ol className="list-decimal pl-5 space-y-3">
            <li>Match the card’s ComfyUI 0.33.0 and <a href="https://github.com/city96/ComfyUI-GGUF">ComfyUI-GGUF</a> revision 6ea2651. That revision needs the card’s Gemma 4 compatibility patch. Review it and check applicability before installing. Stop if versions differ or the check fails.</li>
            <li>Put the <a href={transformer}>elix3r Q5_K_M transformer</a> (<code>ltx-2.5-22b-distilled-transformer-Q5_K_M.gguf</code>, 16.88 GB) in <code>models/diffusion_models/</code> for Unet Loader (GGUF) <code>UnetLoaderGGUF</code>. Put the <Link href="/models/ltx25-gemma4-gguf-q5km">projected Q5_K_M encoder</Link> in <code>models/text_encoders/</code> for <code>CLIPLoaderGGUF</code> with type <code>ltxv</code>.</li>
            <li>Place the <Link href="/models/ltx25-video-vae-conv">convolutional video VAE</Link> and <Link href="/models/ltx25-audio-vae">audio VAE</Link> in <code>models/vae/</code>. Restart with the card’s flags <code>--lowvram --disable-dynamic-vram --preview-method none</code>.</li>
            <li>Open <a href={encoder + "/tree/main/examples"}>ltx25-gguf-local-smoke.json</a>. Confirm both Q5_K_M filenames and start with one 608 × 352 clip, 49 frames, eight steps, single stage. Keep the prompt and seed fixed.</li>
          </ol>
        </section>

        <section id="quants">
          <h2>Other GGUF file choices</h2>
          <p>The first seven files are Abiray transformers. The last three are elix3r encoders with projection. The <a href={abiray + "/blob/main/video_ltx2_5_i2v_GGUF.json"}>Abiray I2V graph</a> includes an INT8 Gemma loader. Its GGUF transformer does not imply a GGUF encoder.</p>
          <table className="table-fixed">
            <thead><tr><th scope="col">File</th><th scope="col" className="w-20">Disk</th></tr></thead>
            <tbody>{ggufQuants.map(({ file, repo, size, onSite }) => (
              <tr key={file}>
                <th scope="row" className="font-mono text-xs">
                  {onSite ? <Link href={"/models/" + onSite}>{file}</Link> : <a href={hf + repo + "/blob/main/" + file}>{file}</a>}
                </th>
                <td className="whitespace-nowrap tabular-nums">{size}</td>
              </tr>
            ))}</tbody>
          </table>
          <p>For example, Abiray Q3_K_S plus elix3r Q2_K totals 18.61 GB on disk. This smaller pair in the GPU picker is an unverified offload experiment.</p>
        </section>

        <section id="int8">
          <h2>How to use the INT8 I2V JSON</h2>
          <p>Follow the <Link href="/guide/ltx-2-5-comfyui">ComfyUI installation and folder guide</Link>. Select LTX 2.5 in the <Link href="/workflows#workflow">I2V exporter</Link>. Its JSON uses <Link href="/models/ltx25-distilled-int8">distilled INT8</Link> in UNETLoader and <Link href="/models/ltx25-gemma4-int8">projected Gemma 4 INT8</Link> in CLIPLoader. Both convrot files are ComfyUI-specific. Switching to GGUF requires changing loaders manually.</p>
          <p>Match the <Link href="/models/ltx25-video-vae">standard video VAE</Link>, audio VAE and <Link href="/models/ltx25-spatial-upscaler-x2">latent 2× upscaler</Link> to the graph. The separate Gemma E2B prompt enhancer is disabled in this export. Use the <Link href="/workflow-checker">workflow checker</Link> to inspect references and <Link href="/models#find">find files by name</Link>. These tools cannot verify local installation or GPU fit.</p>
        </section>

        <section id="measure">
          <h2>Measure peak memory on your GPU</h2>
          <p>Record GPU, driver, RAM, node versions, graph, filenames and offload flags. Start from a fresh process with batch size one. Log idle usage first, then monitor GPU memory and system RAM through text encoding, denoising, upscaling and VAE decode.</p>
          <p>On NVIDIA, sample with <code>nvidia-smi --query-gpu=timestamp,memory.used --format=csv -lms 200</code>. Report the highest observed MiB, RAM, swap, runtime and any failed stage. Sampling can miss spikes and includes other processes. If memory runs out, reduce frames or resolution and repeat with one change at a time.</p>
        </section>

        <section id="sources">
          <h2>Sources and download access</h2>
          <p>Checked 27 December 2026. Sign in and review each gated repository’s terms separately. Public file listings do not grant a license.</p>
          <ul className="list-disc pl-5 space-y-2">
            <li><a href={hf + "Lightricks/LTX-2.5"}>Lightricks model card</a> and <a href={hf + "Lightricks/LTX-2.5/tree/main"}>official files</a> · gated, including VAEs.</li>
            <li><a href={abiray + "/tree/main"}>Abiray transformer files</a> · public.</li>
            <li>elix3r <a href={transformer}>transformer</a> and <a href={encoder}>encoder and test report</a> · both gated.</li>
            <li><a href="https://github.com/Comfy-Org/workflow_templates/blob/main/templates/video_ltx2_5_i2v.json">ComfyUI I2V template</a> and <a href="https://github.com/city96/ComfyUI-GGUF/blob/main/nodes.py">GGUF loader definitions</a>.</li>
          </ul>
        </section>
        <section id="faq">
          <h2>Frequently asked questions</h2>
          {questions.map(([name, answer]) => (
            <div key={name}><h3 className="font-semibold text-white">{name}</h3><p>{answer}</p></div>
          ))}
        </section>
        <Link href="/guide/vram-requirements">Compare LTX 2.3 VRAM requirements →</Link>
      </article>
      <Footer />
    </main>
  );
}
