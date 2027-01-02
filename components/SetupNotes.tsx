import Link from "next/link";
import { familyOf, type ModelVariant } from "@/lib/models";
export default function SetupNotes({ model }: { model: ModelVariant }) {
  const newer = familyOf(model) === "2.5";
  const isDiffusersTorchao = model.runtime === "diffusers-torchao";
  return (
    <section className="rounded-2xl bg-violet-950/30 border border-violet-900 p-5 space-y-3 text-sm text-gray-300 break-words">
      <h2 className="font-semibold text-lg text-white">
        LTX {familyOf(model)} · {isDiffusersTorchao ? "Diffusers + torchao vs ComfyUI" : "Match the loader"}
      </h2>
      {isDiffusersTorchao ? (
        <>
          <p>
            Python / Diffusers only · files in{" "}
            <code className="font-mono text-violet-200">unsloth/LTX-2.5-FP8</code>{" "}
            replace the 38 GB BF16 transformer of{" "}
            <code className="font-mono text-violet-200">Lightricks/LTX-2.5-Diffusers</code>{" "}
            using <code className="font-mono text-violet-200">torchao</code>&apos;s
            flattened safetensors layout (<code className="font-mono text-violet-200">unflatten_tensor_state_dict</code>).
            They do not load in ComfyUI&apos;s stock <code className="font-mono text-violet-200">UNETLoader</code>.
          </p>
          <p>
            Using ComfyUI instead? Pick{" "}
            <Link href="/models/ltx25-distilled-int8" className="underline">
              official comfy-int8-convrot
            </Link>{" "}
            (21.50 GB, stock <code className="font-mono text-violet-200">UNETLoader</code>)
            or{" "}
            <Link href="/models/ltx25-unsloth-distilled-ud-q4kxl" className="underline">
              Unsloth GGUF UD-Q4_K_XL
            </Link>{" "}
            (14.00 GB, public, <code className="font-mono text-violet-200">Unet Loader (GGUF)</code>).
          </p>
        </>
      ) : newer ? (
        <>
          {model.type === "gguf" && (
            <p>
              Manual alternative · ComfyUI-GGUF loaders required. Q4_K_M with a
              projected Q2_K encoder is an untested offload candidate. Check
              host RAM, driver and node versions. Do not substitute a GGUF in
              the stock INT8 loader.
            </p>
          )}
          <p>
            For distillation choose Dev +{" "}
            <Link href="/models/ltx25-distilled-lora-450" className="underline">
              rank 450 LoRA
            </Link>{" "}
            or the distilled transformer alone. Stacking both or loading a 2.3
            adapter can produce a size mismatch.
          </p>
          <p>
            Comfy I2V preset ·{" "}
            <Link href="/models/ltx25-distilled-int8" className="underline">
              INT8 convrot
            </Link>{" "}
            → UNETLoader in models/diffusion_models. Accept the Lightricks
            license. Use CLIPLoader (ltxv) with{" "}
            <Link href="/models/ltx25-gemma4-int8" className="underline">
              Gemma 4 INT8 with projection
            </Link>{" "}
            in models/text_encoders. No separate 2.3 projection. Allow CPU
            offload even at 24 GB.
          </p>
          <p>
            VAELoader · models/vae ·{" "}
            <Link className="underline" href="/models/ltx25-video-vae">
              standard video
            </Link>{" "}
            decodes frames. Choose{" "}
            <Link className="underline" href="/models/ltx25-video-vae-conv">
              Conv
            </Link>{" "}
            only for graphs specifying it.{" "}
            <Link className="underline" href="/models/ltx25-audio-vae">
              Audio VAE
            </Link>{" "}
            decodes sound separately. Add{" "}
            <Link
              className="underline"
              href="/models/ltx25-spatial-upscaler-x2"
            >
              latent x2
            </Link>{" "}
            for the second stage.
          </p>
        </>
      ) : (
        <>
          <p>
            Split loaders · pair one{" "}
            <Link className="underline" href="/models/ltx23-gemma-fp8">
              Gemma 3 encoder
            </Link>{" "}
            with{" "}
            <Link className="underline" href="/models/ltx23-text-projection">
              2.3 projection
            </Link>{" "}
            in models/text_encoders when requested. The full-checkpoint preset
            uses LTXAVTextEncoderLoader with FP4 Gemma and a dev checkpoint
            instead.
          </p>
          {model.id.startsWith("ltx23-distilled-fp8") && (
            <p>
              For older input-scaled loaders, keep the original filename (v1) or
              the explicit _v2 suffix required by your graph.{" "}
              <Link className="underline" href="/models/ltx23-distilled-11-fp8">
                Distilled 1.1 FP8
              </Link>{" "}
              is a separate release. Check loader support before switching.
            </p>
          )}
          <p>
            Missing VAE? Check models/vae and refresh. TAELTX is a lightweight
            preview decoder. Use the graph’s full VAE for final output. Choose a
            matching FP8 release and loader, keeping transformer-only and full
            checkpoints separate.
          </p>
          <p>
            LatentUpscaleModelLoader · models/latent_upscale_models · original
            two-stage JSON references x2 1.0, the Comfy I2V preset references{" "}
            <Link
              className="underline"
              href="/models/ltx23-spatial-upscaler-x2-11"
            >
              1.1
            </Link>
            . Select the matching file without renaming it.
          </p>
        </>
      )}
      <p>
        Graph references reviewed December 2026. No GPU benchmark. These are
        family examples. Check the preset list for exact files.
      </p>
      <div className="flex flex-wrap text-violet-300 gap-4">
        <Link href={"/workflows?family=" + familyOf(model) + "#workflow"}>
          {newer && model.type === "gguf"
            ? "Compare the INT8 I2V preset →"
            : "I2V files & export →"}
        </Link>
        <a href="/workflow-checker">Check JSON →</a>
        <Link href="/resources/showcase">Audio example plan →</Link>
      </div>
    </section>
  );
}
