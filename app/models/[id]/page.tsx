import SetupNotes from "@/components/SetupNotes";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { MODELS, ModelVariant, familyOf } from "@/lib/models";
import EmailSubscribe from "@/components/EmailSubscribe";
import CopyFilenameButton from "@/components/CopyFilenameButton";

export function generateStaticParams() {
  return MODELS.map((m) => ({ id: m.id }));
}

function findModel(id: string): ModelVariant | null {
  return MODELS.find((m) => m.id === id) ?? null;
}

type ModelCategory = "vae" | "text-encoder" | "upscaler" | "lora" | "checkpoint" | "model-patch";

function getModelCategory(model: ModelVariant): ModelCategory {
  if (
    [
      "ltx23-vae",
      "ltx23-audio-vae",
      "ltx23-video-vae",
      "ltx23-pruna-vae",
      "ltx25-video-vae",
      "ltx25-video-vae-conv",
      "ltx25-audio-vae",
    ].includes(model.id)
  )
    return "vae";
  if (model.id === "ltx23-text-projection" || model.id.includes("gemma"))
    return "text-encoder";
  if (model.id === "ltx25-duration-head") return "model-patch";
  // IC-LoRAs go in models/loras/ even when their id also happens to say
  // "upscaler" (e.g. the pixel spatial upscaler IC-LoRA) — check this first.
  if (model.id.includes("ic-lora")) return "lora";
  if (model.id.includes("upscaler") || model.id.includes("temporal"))
    return "upscaler";
  if (model.type === "lora") return "lora";
  return "checkpoint";
}

// ComfyUI install folder, single source of truth for both the page body and metadata.
function getInstallFolder(category: ModelCategory,model:ModelVariant): string {
  if(category==="checkpoint"&&(familyOf(model)==="2.5"||model.filename.includes("transformer_only")))return "ComfyUI/models/diffusion_models/";
  switch (category) {
    case "vae":
      return "ComfyUI/models/vae/";
    case "text-encoder":
      return "ComfyUI/models/text_encoders/";
    case "upscaler":
      return "ComfyUI/models/latent_upscale_models/";
    case "lora":
      return "ComfyUI/models/loras/";
    case "checkpoint":
      return "ComfyUI/models/checkpoints/";
    case "model-patch":
      return "ComfyUI/models/model_patches/";
  }
}

const hints: Record<string, string> = {
  "ltx23-text-projection": "Pair with Gemma 3 in a split LTX 2.3 graph. Check the projection slot if encoding fails.",
  "ltx23-gemma-fp4": "Use Gemma 3 FP4 with LTXAVTextEncoderLoader and the LTX 2.3 checkpoint in the I2V preset.",
  "ltx23-spatial-upscaler-x2-11": "Select x2 1.1 in LatentUpscaleModelLoader. Older JSON may still request 1.0.",
  "ltx23-spatial-upscaler": "The author removed x2 1.0 from main. Review the graph before switching to 1.1. Never rename weights.",
  "ltx23-dev-fp8": "The listed Kijai variant starts with ltx-2-3. Verify the separator with your workflow author.",
  "ltx23-gemma-full": "Check split_files/text_encoders. The current Gemma filename lacks the comfy_ prefix.",
  "ltx23-ic-lora-lipdub": "The repository lists DubIt. Ask the workflow author which version the loader needs.",
  "ltx25-licon-msr-v2": "Install ComfyUI-LTX2.5-MSR and load via ComfyUI-LTX2.5-MSR IC-LoRA Loader + Multi-Reference Guide (not stock LoraLoader). Base LTX 2.5 transformer, Gemma 4, and VAEs are still required.",
};
function loader(model: ModelVariant) {
  if (model.runtime === "diffusers-torchao") return "Diffusers + torchao (not ComfyUI UNETLoader)";
  const category = getModelCategory(model);
  if (model.id === "ltx23-ic-lora-hdr-emb" || model.id === "ltx25-ic-lora-sdr-to-hdr-emb") return "HDR scene embedding input";
  if (model.id === "ltx25-licon-msr-v2") return "ComfyUI-LTX2.5-MSR IC-LoRA Loader";
  if (category === "checkpoint") {
    if (model.type === "gguf") return "Unet Loader (GGUF)";
    return getInstallFolder(category, model).includes("diffusion_models") ? "UNETLoader" : "CheckpointLoaderSimple";
  }
  return {
    vae: "VAELoader", upscaler: "LatentUpscaleModelLoader", lora: "LoRA loader for this graph",
    "text-encoder": model.type === "gguf" ? "CLIP Loader (GGUF)" : familyOf(model)==="2.5" ? "CLIPLoader (ltxv)" : model.id==="ltx23-text-projection" ? "Split text encoder" : "LTXAVTextEncoderLoader",
    "model-patch": "Duration head patch input",
  }[category];
}

function relatedModels(model: ModelVariant): ModelVariant[] {
  // Same family, and same type or matching VRAM tier, excluding self
  return MODELS.filter(
    (m) =>
      m.id !== model.id &&
      familyOf(m) === familyOf(model) &&
      (m.type === model.type || (m.vram === model.vram && m.type !== "lora"))
  ).slice(0, 6);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const model = findModel(id);
  if (!model) return { title: "Model Not Found" };

  const isDiffusersTorchao = model.runtime === "diffusers-torchao";
  const category = getModelCategory(model);
  const folder = getInstallFolder(category,model);
  const shortFolder = folder.replace(/^ComfyUI\//, "");
  const file = model.hfUrl.includes("/blob/");
  const tier = model.id === "ltx23-distilled-fp8-24gb" ? "24 GB offload" : "";
  const title = isDiffusersTorchao
    ? `${model.filename} · Diffusers / torchao setup`
    : model.filename + (tier ? " · "+tier : file ? " · ComfyUI setup" : " · File lookup");
  const description = isDiffusersTorchao
    ? `${model.filename} ${model.size} · public Diffusers / torchao file. Load via torchao unflatten_tensor_state_dict + LTX2VideoTransformer3DModel (not ComfyUI UNETLoader).`
    : [model.filename, tier, file ? model.size + (model.gated ? " · gated file." : " · file page.") : "Exact file unconfirmed.", shortFolder, hints[model.id] || loader(model) + " for LTX " + familyOf(model) + ". Check JSON dependencies."].filter(Boolean).join(" ");

  return {
    title,
    description,
    alternates: { canonical: `https://ltxworkflow.com/models/${model.id}` },
    openGraph: {
      title: `${model.filename} — ${model.name}`,
      description,
      url: `https://ltxworkflow.com/models/${model.id}`,
      type: "website",
    },
  };
}

export default async function ModelDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const model = findModel(id);
  if (!model) notFound();

  const manualGGUF = familyOf(model) === "2.5" && model.type === "gguf";
  const isDiffusersTorchao = model.runtime === "diffusers-torchao";
  const related = relatedModels(model);
  const file = model.hfUrl.includes("/blob/");

  // ComfyUI install location
  const installPath = getInstallFolder(getModelCategory(model),model);

  // Compatible workflows — all ICLoRA workflows are distilled-only
  const isDistilledModel =
    model.type === "distilled" ||
    (model.type === "fp8" && model.filename.includes("distilled")) ||
    (model.type === "lora" && model.id.includes("distilled"));
  const isVaeOrComponent = ["ltx23-vae", "ltx23-audio-vae", "ltx23-video-vae", "ltx23-pruna-vae", "ltx23-text-projection"].includes(model.id);
  // Pixel-upscaler IC-LoRAs are LoRAs, not latent upscalers — exclude them
  // so they don't get matched to the two-stage latent-upscaler workflow.
  const isUpscaler =
    !model.id.includes("ic-lora") && (model.id.includes("upscaler") || model.id.includes("temporal"));

  // Every workflow name below is a verified LTX 2.3 official workflow JSON.
  // LTX 2.5's official workflow graphs/node names aren't verifiable yet, so
  // we don't fabricate an equivalent list for it — see the LTX 2.5 guide link
  // rendered below instead.
  const compatibleWorkflows =
    familyOf(model) === "2.3"
      ? [
          {
            name: "T2V / I2V Single Stage Distilled",
            file: "LTX-2.3_T2V_I2V_Single_Stage_Distilled_Full.json",
            compat: isDistilledModel && !isVaeOrComponent && !isUpscaler,
          },
          {
            name: "T2V / I2V Two Stage Distilled",
            file: "LTX-2.3_T2V_I2V_Two_Stage_Distilled.json",
            compat: (isDistilledModel || isUpscaler) && !isVaeOrComponent,
          },
          {
            name: "ICLoRA Union Control Distilled",
            file: "LTX-2.3_ICLoRA_Union_Control_Distilled.json",
            compat: isDistilledModel && !isVaeOrComponent && !isUpscaler,
          },
          {
            name: "ICLoRA Motion Track Distilled",
            file: "LTX-2.3_ICLoRA_Motion_Track_Distilled.json",
            compat: isDistilledModel && !isVaeOrComponent && !isUpscaler,
          },
          {
            name: "ICLoRA HDR Distilled",
            file: "LTX-2.3_ICLoRA_HDR_Distilled.json",
            compat: isDistilledModel && !isVaeOrComponent && !isUpscaler,
          },
        ].filter((w) => w.compat)
      : [];

  // Common troubleshooting based on type/VRAM, merged with model-specific knownIssues
  const genericTroubleshooting = buildTroubleshooting(model);
  const modelSpecificIssues = (model.knownIssues ?? []).map((issue) => ({
    q: issue.error,
    a: `${issue.cause}\n\nFix: ${issue.fix}`,
  }));
  // Model-specific issues first (more relevant), then generic type-level issues
  const troubleshooting = [...modelSpecificIssues, ...genericTroubleshooting];

  // JSON-LD SoftwareApplication schema
  const softwareSchema: Record<string, unknown> = {
    "@type": "SoftwareApplication",
    "@id": `https://ltxworkflow.com/models/${model.id}#software`,
    name: model.filename,
    alternateName: model.name,
    description: model.description,
    applicationCategory: "VideoGeneration",
    operatingSystem: "Linux, Windows, macOS",
    url: `https://ltxworkflow.com/models/${model.id}`,
    ...(file ? { sameAs: model.hfUrl } : {}),
    fileSize: model.size,
    softwareRequirements: isDiffusersTorchao
      ? `NVIDIA GPU with ${model.vram}GB planning tier, PyTorch 2.13, torchao 0.18, Diffusers`
      : `NVIDIA GPU with ${model.vram}GB planning tier, ComfyUI`,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
    },
  };
  if (model.releaseInfo?.released) {
    softwareSchema.datePublished = model.releaseInfo.released;
  }

  // FAQPage schema — emit when we have at least one Q/A pair, exposing
  // troubleshooting + path-variant fixes as Google rich-result candidates.
  const faqEntities = troubleshooting.map((t) => ({
    "@type": "Question",
    name: t.q,
    acceptedAnswer: {
      "@type": "Answer",
      text: t.a,
    },
  }));
  if (model.pathVariants && model.pathVariants.length > 0) {
    faqEntities.push({
      "@type": "Question",
      name: `Why does ComfyUI say it can't find ${model.filename}?`,
      acceptedAnswer: {
        "@type": "Answer",
        text:
          `The workflow JSON references this file under a subdirectory prefix. ` +
          `Observed variants in published workflows include: ${model.pathVariants.join(", ")}. ` +
          `Either create the matching subdirectory inside ${installPath} and place the file there, ` +
          `or edit the workflow JSON and remove the prefix so it references just ${model.filename}.`,
      },
    });
  }

  const graphNodes: Record<string, unknown>[] = [softwareSchema];
  if (faqEntities.length > 0) {
    graphNodes.push({
      "@type": "FAQPage",
      "@id": `https://ltxworkflow.com/models/${model.id}#faq`,
      mainEntity: faqEntities,
    });
  }

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": graphNodes,
  };

  return (
    <main className="[overflow-wrap:anywhere] max-w-6xl mx-auto px-4 py-5 md:py-8 space-y-5 md:space-y-8">
      <Nav activeHref="/models" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <article className="space-y-6">
        <header className="flex flex-col gap-3 bg-violet-950/40 border border-violet-700/50 rounded-xl p-4 text-sm">
          <Link href="/models" className="self-start text-violet-300 hover:underline">
            ← All Models
          </Link>
          <div className="flex items-center gap-2 flex-wrap">
            {model.badge && (
              <span className="bg-violet-700 text-violet-100 text-xs px-2 py-0.5 rounded-full font-medium">
                {model.badge}
              </span>
            )}
            <span className="bg-gray-800 text-gray-300 text-xs px-2 py-0.5 rounded-full font-mono">
              {model.size}
            </span>
            <span className="bg-gray-800 text-gray-300 text-xs px-2 py-0.5 rounded-full">
              {model.vram}GB planning tier
            </span>
            <span className="bg-gray-800 text-gray-300 text-xs px-2 py-0.5 rounded-full uppercase tracking-wide">
              {model.filename.includes("int8")?"INT8":model.filename.includes("nvfp4")?"NVFP4":getModelCategory(model)==="checkpoint"?model.type:getModelCategory(model)}
            </span>
            {model.gated && (
              <span className="bg-gray-800 text-gray-300 text-xs px-2 py-0.5 rounded-full">
                🔒 Gated — HF login required
              </span>
            )}
          </div>
          <h1 className="text-xl md:text-3xl font-extrabold text-gray-100 break-all font-mono">
            {model.filename}
          </h1>
          <p>{model.gated ? "Gated · Sign in and review the repository access terms." : "Public listing · Review the license before use."}</p>
          {model.gated && file && <a className="inline-block text-violet-200 underline" data-model={model.id} href={model.hfUrl.split("/blob/")[0]} target="_blank" rel="noopener noreferrer">Request access on the repository first ↗</a>}
          {!file && <p className="text-amber-200">Exact file unconfirmed · size estimated. Search Files and versions in {model.hfUrl.split("/").slice(3,5).join("/")} for the full filename.</p>}
          <div className="flex flex-wrap gap-3">
            <a
              data-model={model.id} href={model.hfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-violet-600 hover:bg-violet-500 text-white font-semibold px-6 py-3 rounded-lg text-sm transition-colors inline-flex items-center gap-2"
            >
              <span>{file ? "Open file on Hugging Face" : "Check repository"}</span>
              <span aria-hidden>↗</span>
            </a>
            <CopyFilenameButton filename={model.filename} />
            {!isDiffusersTorchao && (
              <CopyFilenameButton filename={installPath} label="Copy folder" />
            )}
          </div>
          {isDiffusersTorchao ? (
            <div className="text-xs text-gray-300 bg-gray-950/40 rounded-lg p-3 font-mono break-all">
              <span className="text-gray-300">Runtime target:</span>{" "}
              <span className="text-amber-300">Diffusers (Lightricks/LTX-2.5-Diffusers) + torchao.prototype.safetensors</span>
            </div>
          ) : (
            <div className="text-xs text-gray-300 bg-gray-950/40 rounded-lg p-3 font-mono break-all">
              <span className="text-gray-300">Install path:</span>{" "}
              <span className="text-gray-200">{installPath}</span>
              <span className="text-gray-500"> + </span>
              <span className="text-violet-300">{model.filename}</span>
            </div>
          )}
          {isDiffusersTorchao ? (
            <p className="text-amber-200">
              <strong>Diffusers / Python (torchao) only — not for ComfyUI UNETLoader.</strong>{" "}
              This file stores weights in <code className="font-mono">torchao</code>&apos;s flattened safetensors layout for{" "}
              <code className="font-mono">LTX2VideoTransformer3DModel</code>. For ComfyUI, use{" "}
              <Link className="underline" href="/models/ltx25-distilled-int8">official comfy-int8-convrot</Link>{" "}
              (stock <code className="font-mono">UNETLoader</code>) or{" "}
              <Link className="underline" href="/models/ltx25-unsloth-distilled-ud-q4kxl">Unsloth GGUF UD-Q4_K_XL</Link>{" "}
              (<code className="font-mono">Unet Loader (GGUF)</code>).
            </p>
          ) : manualGGUF ? (
            <p className="text-amber-200">
              <strong>Manual GGUF setup required.</strong> Install{" "}
              <a className="underline" href="https://github.com/city96/ComfyUI-GGUF">ComfyUI-GGUF</a>{" "}
              and select this {getModelCategory(model) === "text-encoder" ? "text encoder" : "transformer"} in{" "}
              <strong>{loader(model)}</strong>. The default I2V JSON uses Distilled INT8
              and Gemma 4 INT8. Its stock loaders cannot load this file.
            </p>
          ) : (
            <p><strong>{loader(model)}</strong> · {hints[id] || "Missing from the list? Refresh ComfyUI and reselect the exact filename in the loader."}</p>
          )}
          <div className="flex flex-wrap gap-4 text-violet-200 underline">
            {isDiffusersTorchao ? (
              <>
                <Link href="/models/ltx25-distilled-int8">ComfyUI official INT8 alternative</Link>
                <Link href="/models/ltx25-unsloth-distilled-ud-q4kxl">ComfyUI Unsloth GGUF alternative</Link>
                <Link href="/guide/ltx-2-5-comfyui">LTX 2.5 ComfyUI setup guide</Link>
              </>
            ) : (
              <>
                <Link href="/workflow-checker">Fix missing files or nodes</Link>
                {manualGGUF ? (
                  <>
                    <Link href="/guide/ltx-2-5-gguf-comfyui">How to load LTX 2.5 GGUF in ComfyUI</Link>
                    <Link href="/guide/ltx-2-5-comfyui">Review GGUF files &amp; install order</Link>
                  </>
                ) : (
                  <Link href={"/workflows?family="+familyOf(model)+"#workflow"}>Compare preset &amp; download JSON</Link>
                )}
              </>
            )}
            {id==="ltx25-licon-msr-v2" && <Link href="/resources/tutorials/ltx-2-5-multiple-subject-and-audio-reference-msr-comfyui">MSR V2 multi-subject &amp; audio tutorial</Link>}
            {id==="ltx23-dev-fp8" && <Link href="/models/ltx23-dev-fp8-dash">Compare dash spelling</Link>}
            {id==="ltx23-ic-lora-lipdub" && <Link href="/models/ltx23-ic-lora-dubit">Compare DubIt</Link>}
            {id==="ltx23-spatial-upscaler-x2-11" && <Link href="/models/ltx23-spatial-upscaler">Legacy x2 1.0</Link>}
            <Link href="/models#find">Find another file</Link>
          </div>
        </header>
        <SetupNotes model={model}/>
        <div className="space-y-2">
          <p className="text-lg text-gray-300">{model.name}</p>
          <p className="text-gray-400 leading-relaxed">{model.description}</p>
          {model.releaseInfo && (
            <p className="text-xs text-gray-500">
              Released {model.releaseInfo.released} · Source:{" "}
              <span className="text-gray-400">{model.releaseInfo.source}</span>
              {model.releaseInfo.notes && (
                <span className="text-gray-500"> — {model.releaseInfo.notes}</span>
              )}
            </p>
          )}
        </div>

        {/* Technical details — model-specific */}
        {model.technicalNotes && (
          <section className="space-y-3">
            <h2 className="text-2xl font-bold text-gray-100 break-words">Technical details</h2>
            <div className="bg-gray-900 rounded-xl p-5 space-y-3 text-sm text-gray-300 leading-relaxed">
              {model.technicalNotes
                .split(/\n\n+/)
                .map((para, i) => (
                  <p key={i}>{para}</p>
                ))}
            </div>
          </section>
        )}

        {/* When to choose this over alternatives — model-specific */}
        {model.whenToChoose && (
          <section className="space-y-3">
            <h2 className="text-2xl font-bold text-gray-100 break-words">
              When to choose {model.filename}
            </h2>
            <div className="bg-gray-900 rounded-xl p-5 space-y-3 text-sm text-gray-300 leading-relaxed">
              {model.whenToChoose
                .split(/\n\n+/)
                .map((para, i) => (
                  <p key={i}>{para}</p>
                ))}
            </div>
          </section>
        )}

        {/* Will it run on my GPU */}
        <section className="space-y-3">
          <h2 className="text-2xl font-bold text-gray-100 break-words">Will this run on my GPU?</h2>
          <div className="bg-gray-900 rounded-xl p-5 space-y-3 text-sm">
            <p className="text-gray-300">
              <span className="font-semibold text-white">Planning tier (unverified):</span>{" "}
              {model.vram}GB VRAM.
              {model.vramMax && (
                <>
                  {" "}
                  <span className="font-semibold text-white">Catalog range to:</span>{" "}
                  {model.vramMax}GB.
                </>
              )}
            </p>
            <GpuCompatibilityTable vram={model.vram} type={model.filename.toLowerCase().includes("fp8")?model.type:"full"} />
            {model.recommendation && (
              <p className="text-gray-400 leading-relaxed pt-2 border-t border-gray-800">
                <span className="text-gray-500">Recommendation: </span>
                {model.recommendation}
              </p>
            )}
          </div>
        </section>

        {/* How to use */}
        <section className="space-y-3">
          <h2 className="text-2xl font-bold text-gray-100 break-all">How to use {model.filename}</h2>
          <div className="bg-gray-900 rounded-xl p-5 space-y-4 text-sm text-gray-300">
            {isDiffusersTorchao ? (
              <ol className="space-y-2 list-decimal list-inside">
                <li>
                  Review the LTX-2.x Community License and download{" "}
                  <span className="font-mono text-gray-200">{model.filename}</span> from{" "}
                  <a
                    data-model={model.id} href={model.hfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-violet-400 hover:text-violet-300 underline"
                  >
                    HuggingFace
                  </a>
                  .
                </li>
                <li>
                  Install the verified Python runtime from the repo README: PyTorch 2.13,{" "}
                  <span className="font-mono text-gray-200">torchao</span> 0.18, and Hugging Face{" "}
                  <span className="font-mono text-gray-200">diffusers</span> from main.
                </li>
                <li>
                  Reconstruct the flattened state dict via{" "}
                  <span className="font-mono text-gray-200">torchao.prototype.safetensors.safetensors_support.unflatten_tensor_state_dict</span>{" "}
                  and load it strictly into Diffusers{" "}
                  <span className="font-mono text-gray-200">LTX2VideoTransformer3DModel</span>.
                </li>
                <li>
                  Keep the remaining pipeline components (text encoder, connectors, VAEs, vocoder, latent upsampler) from{" "}
                  <span className="font-mono text-gray-200">Lightricks/LTX-2.5-Diffusers</span>. Do not copy this file into{" "}
                  <span className="font-mono text-gray-200">ComfyUI/models/diffusion_models/</span>.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 list-decimal list-inside">
                <li>
                  {file ? "Review access and download from " : "Confirm the filename before downloading from "}
                  <a
                    data-model={model.id} href={model.hfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-violet-400 hover:text-violet-300 underline"
                  >
                    HuggingFace
                  </a>
                  .
                </li>
                <li>
                  Place it in <span className="font-mono text-gray-200">{installPath}</span>{" "}
                  inside your ComfyUI directory.
                </li>
                <li>
                  Restart ComfyUI (or refresh the model list from the menu).
                </li>
                <li>
                  {manualGGUF
                    ? `Use a workflow with ${loader(model)} and select the exact filename.`
                    : "Load a compatible workflow — see below."}
                </li>
              </ol>
            )}
            {compatibleWorkflows.length > 0 && (
              <div className="pt-3 border-t border-gray-800">
                <p className="text-gray-400 mb-2">Reference graphs · inspect loaders before replacing weights:</p>
                <ul className="space-y-1.5">
                  {compatibleWorkflows.map((w) => (
                    <li key={w.file} className="font-mono text-xs">
                      <Link href="/workflows" className="text-violet-400 hover:text-violet-300">
                        {w.file}
                      </Link>
                      <span className="text-gray-500 ml-2 font-sans">— {w.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {familyOf(model) === "2.5" && (
              <div className="pt-3 border-t border-gray-800">
                <p className="text-gray-400">
                  {manualGGUF && (
                    <>
                      Follow the{" "}
                      <Link href="/guide/ltx-2-5-gguf-comfyui" className="text-violet-400 hover:text-violet-300 underline">
                        LTX 2.5 GGUF ComfyUI loader guide
                      </Link>{" "}
                      for step-by-step node swaps, or see the{" "}
                    </>
                  )}
                  {!manualGGUF && "See the "}
                  <Link href="/guide/ltx-2-5-comfyui" className="text-violet-400 hover:text-violet-300 underline">
                    LTX 2.5 ComfyUI setup guide
                  </Link>{" "}
                  for the full file list and install order.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Workflow path variants — captures "cannot find model" path-prefix queries */}
        {model.pathVariants && model.pathVariants.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-2xl font-bold text-gray-100 break-words">
              ComfyUI says it can&apos;t find {model.filename}?
            </h2>
            <div className="bg-gray-900 rounded-xl p-5 space-y-3 text-sm text-gray-300 leading-relaxed">
              <p>
                Some published workflow JSONs reference this file under a custom
                subdirectory. If ComfyUI shows a &quot;cannot find model&quot; error and
                your workflow references one of these path-prefixed variants:
              </p>
              <ul className="space-y-1 font-mono text-xs text-violet-300 bg-gray-950/50 rounded-lg p-3 break-all">
                {model.pathVariants.map((v) => (
                  <li key={v}>{v}</li>
                ))}
              </ul>
              <p>
                The prefix before the slash or backslash is a subdirectory the
                workflow author used. The actual file is the same{" "}
                <span className="font-mono text-violet-300">{model.filename}</span>{" "}
                — you have two fixes:
              </p>
              <ol className="space-y-2 list-decimal list-inside">
                <li>
                  Create the matching subdirectory inside{" "}
                  <span className="font-mono text-gray-200">{installPath}</span>{" "}
                  and place the file there. Example: if the workflow references{" "}
                  <span className="font-mono text-violet-300">
                    {model.pathVariants[0]}
                  </span>
                  , create the corresponding subfolder under{" "}
                  <span className="font-mono text-gray-200">{installPath}</span>{" "}
                  and put {model.filename} inside it.
                </li>
                <li>
                  Or open the workflow JSON in a text editor and replace the
                  prefixed string with just{" "}
                  <span className="font-mono text-violet-300">
                    {model.filename}
                  </span>
                  . ComfyUI then resolves it directly from{" "}
                  <span className="font-mono text-gray-200">{installPath}</span>.
                </li>
              </ol>
              <p className="text-gray-400">
                On Windows the separator is{" "}
                <span className="font-mono">\</span>, on macOS/Linux it is{" "}
                <span className="font-mono">/</span> — they refer to the same
                nested folder regardless of platform.
              </p>
            </div>
          </section>
        )}

        {/* Troubleshooting */}
        {troubleshooting.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-2xl font-bold text-gray-100 break-words">Common issues</h2>
            <div className="space-y-2">
              {troubleshooting.map((t) => (
                <details key={t.q} className="bg-gray-900 rounded-lg p-4 group">
                  <summary className="font-semibold text-white cursor-pointer list-none flex items-center justify-between text-sm">
                    <span>{t.q}</span>
                    <span className="text-gray-400 group-open:rotate-180 transition-transform">
                      ▼
                    </span>
                  </summary>
                  <p className="text-gray-300 text-sm mt-3 leading-relaxed whitespace-pre-line">
                    {t.a}
                  </p>
                </details>
              ))}
            </div>
          </section>
        )}

        <EmailSubscribe
          headline={`Get notified when ${model.name} updates`}
          subhead={`Occasional updates on what's new in LTX ${familyOf(model)} — new quants, LoRAs, releases — with our hands-on verdict on whether they're worth re-downloading. No fixed cadence.`}
        />

        {/* Related models */}
        {related.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-2xl font-bold text-gray-100 break-words">Related models</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {related.map((r) => (
                <Link
                  key={r.id}
                  href={`/models/${r.id}`}
                  className="bg-gray-900 hover:bg-gray-800 border border-gray-800 hover:border-violet-700/60 rounded-lg p-4 transition-colors group"
                >
                  <div className="flex items-center gap-2 text-xs mb-1">
                    <span className="bg-gray-800 text-gray-400 px-2 py-0.5 rounded uppercase">
                      {r.type}
                    </span>
                    <span className="text-gray-500">{r.size}</span>
                    <span className="text-gray-500">·</span>
                    <span className="text-gray-500">{r.vram}GB</span>
                  </div>
                  <p className="font-mono text-xs text-gray-200 break-all group-hover:text-violet-300 transition-colors">
                    {r.filename}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        )}
      </article>

      <Footer />
    </main>
  );
}

function GpuCompatibilityTable({
  vram,
  type,
}: {
  vram: number;
  type: ModelVariant["type"];
}) {
  const isFp8 = type === "fp8";
  const rows: { gpu: string; vramAmt: number; isRtx30: boolean; verdict: string }[] = [
    { gpu: "RTX 3060 12GB", vramAmt: 12, isRtx30: true },
    { gpu: "RTX 4060 Ti (16GB)", vramAmt: 16, isRtx30: false },
    { gpu: "RTX 4070 Ti SUPER / 4080 (16GB)", vramAmt: 16, isRtx30: false },
    { gpu: "RTX 3090 (24GB)", vramAmt: 24, isRtx30: true },
    { gpu: "RTX 4090 (24GB)", vramAmt: 24, isRtx30: false },
    { gpu: "RTX 5090 (32GB)", vramAmt: 32, isRtx30: false },
  ].map((r) => {
    let verdict: string;
    if (r.vramAmt < vram) {
      verdict = "Consider offload";
    } else if (isFp8 && r.isRtx30) {
      verdict = "Check FP8 runtime";
    } else if (r.vramAmt === vram) {
      verdict = "Tight fit";
    } else {
      verdict = "Estimate only";
    }
    return { ...r, verdict };
  });

  return (
    <div className="text-xs">
      <div className="grid grid-cols-3 gap-2 pb-2 border-b border-gray-800 text-gray-500 font-medium">
        <span>GPU</span>
        <span>VRAM</span>
        <span>Verdict</span>
      </div>
      {rows.map((r) => (
        <div
          key={r.gpu}
          className="grid grid-cols-3 gap-2 py-1.5 border-b border-gray-800/50 last:border-0"
        >
          <span className="text-gray-300">{r.gpu}</span>
          <span className="text-gray-500 font-mono">{r.vramAmt}GB</span>
          <span
            className={
              r.verdict === "Consider offload" || r.verdict === "Check FP8 runtime"
                ? "text-red-400"
                : r.verdict === "Tight fit"
                ? "text-amber-400"
                : "text-emerald-400"
            }
          >
            {r.verdict}
          </span>
        </div>
      ))}
      {isFp8 && (
        <p className="text-amber-300/80 text-xs mt-3 bg-amber-900/10 border border-amber-700/30 rounded p-2">
          ⚠ FP8 scaled matmul requires RTX 40-series or newer (Ada Lovelace architecture). RTX 30xx cannot run this format — use the MXFP8 block-32 or BF16 variant instead.
        </p>
      )}
    </div>
  );
}

function buildTroubleshooting(
  model: ModelVariant
): { q: string; a: string }[] {
  const list: { q: string; a: string }[] = [];

  if (model.runtime === "diffusers-torchao") {
    list.push({
      q: "CUDA out of memory error when running the Diffusers pipeline",
      a: `${model.filename} is listed in the ${model.vram}GB planning tier. Actual memory depends on resolution, frame count, and whether the text encoder and VAEs stay resident:\n• Call pipe.enable_model_cpu_offload() and pipe.vae.enable_tiling()\n• Lower resolution (multiples of 32) or frame count (8n+1)\n• For ComfyUI GGUF offloading on 16 GB cards, use unsloth/LTX-2.5-GGUF (UD-Q4_K_XL) instead.`,
    });
    return list;
  }

  const installPathForTrouble = getInstallFolder(getModelCategory(model),model);
  list.push({
    q: "ComfyUI doesn't see the file after I downloaded it",
    a: `Make sure the file is in ${installPathForTrouble} (not a subfolder). Restart ComfyUI fully — the menu refresh sometimes misses new files. Filename must match exactly: ${model.filename}.`,
  });

  if (model.type === "fp8" && model.filename.toLowerCase().includes("fp8")) {
    list.push({
      q: "I get a CUDA error mentioning fp8 / scaled / matmul",
      a: "FP8 scaled matmuls require an RTX 40-series GPU or newer (Ada Lovelace architecture). RTX 30-series and older cannot run FP8 weights at native precision. Use the BF16 variant instead, or the MXFP8 block-32 alternative.",
    });
  }

  list.push({
    q: "CUDA out of memory error when loading the model",
    a: `${model.filename} is listed in the ${model.vram}GB planning tier. Actual requirements depend on the graph. If you're hitting OOM:\n• Enable Sequential Offloading in ComfyUI settings\n• Lower the resolution (768×512 instead of 1280×704) — both dimensions must be divisible by 32\n• Reduce frame count (65 frames instead of 161) — must be 8n+1\n• Use a smaller variant — see Related models below.`,
  });

  if (model.type === "distilled") {
    list.push({
      q: "What CFG and step count should I use?",
      a: "Distilled models work best with CFG=1 and 8 sampling steps. Higher CFG or more steps with a distilled checkpoint produces over-saturated output and wastes time.",
    });
  } else if (model.type === "full") {
    list.push({
      q: "What CFG and step count should I use?",
      a: "The dev (full) model supports CFG guidance. Try CFG=3.5 with 20-30 steps for highest quality. For faster iteration use CFG=2.5 with 15 steps.",
    });
  }

  if (getModelCategory(model) === "lora") {
    list.push({
      q: "How do I apply this LoRA in ComfyUI?",
      a: `Check the author’s reference graph for the base model, conditioning nodes and strength. Connect the LoRA after the matching model loader.`,
    });
  }

  return list;
}
