"use client";
import Image from "next/image";
import { useState, useEffect } from "react";
import {
  configure,
  examplePrompt,
  inspectGraph,
  type Family,
} from "@/lib/local-graph";
import { GraphReport, Feedback } from "./GraphReport";
import { track } from "@/lib/events";
import graph23 from "@/public/example_workflows/ltx23.json";
import graph25 from "@/public/example_workflows/ltx25.json";

export default function LocalExport({
  comparison = false,
}: {
  comparison?: boolean;
}) {
  const [family, select] = useState<Family>("2.5"),
    [prompt, write] = useState(examplePrompt);
  const [seconds, time] = useState(5),
    [seed, change] = useState(42),
    [message, say] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("family") === "2.3") queueMicrotask(() => select("2.3"));
  }, []);
  const input = family === "2.5" ? graph25 : graph23;
  function download() {
    track("export_click", { family });
    try {
      const graph = configure(input, family, prompt, seconds, seed);
      const blob = new Blob([JSON.stringify(graph)], {
        type: "application/json",
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "ltx-" + family + "-i2v.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      track("json_prepared", { family });
      say(
        "JSON prepared. Confirm the download in your browser, then import and select your image.",
      );
    } catch {
      say("Check the prompt and integer seed (0–2147483647).");
    }
  }
  return (
    <section
      id="workflow"
      className="bg-gray-900 rounded-2xl p-5 md:p-7 space-y-5"
    >
      <div className="text-xs text-violet-300 uppercase tracking-wider">
        Local · Image to video · ComfyUI
      </div>
      <h2 className="text-2xl font-bold">
        {comparison
          ? "Red cup · Compare two workflows"
          : "Configure your I2V workflow"}
      </h2>
      {comparison && (
        <Image
          src="/red-cup.png"
          width={1280}
          height={720}
          alt="Red cup test input, still image"
          className="rounded-xl w-full max-w-xl"
        />
      )}
      <p className="text-gray-300 text-sm">
        Reproduction plan, no rendered sample. Save the same{" "}
        <a className="text-violet-300 underline" href="/red-cup.png" download>
          red cup test image
        </a>{" "}
        in ComfyUI/input. Export each version and compare rim shape, motion and
        audio. No site credits. Local runtime and peak memory are unmeasured.
      </p>
      <div className="flex flex-wrap gap-3">
        {(["2.3", "2.5"] as const).map((v) => (
          <button
            key={v}
            aria-pressed={v === family}
            className="rounded-xl px-4 py-3 bg-gray-800 aria-pressed:bg-violet-700"
            onClick={() => {
              if (family === v) return;
              select(v);
              say("");
              track("preset_selected", { family: v });
            }}
          >
            {v === "2.5" ? "2.5 · Distilled INT8" : "2.3 · Dev FP8 + LoRA"}
          </button>
        ))}
      </div>
      <div className="flex gap-2 flex-wrap">
        {[
          ["Original red cup", examplePrompt],
          [
            "Camera push",
            "Slowly push the camera toward the red cup. Keep the rim circular and the table still. Soft room tone.",
          ],
          [
            "Steam study",
            "Lock the camera. A thin curl of steam rises above the cup and fades. Preserve the silhouette and lighting. Quiet room ambience.",
          ],
        ].map(([label, text]) => (
          <button
            key={label}
            aria-pressed={prompt === text}
            className="text-sm p-3 rounded-lg bg-gray-800 aria-pressed:bg-violet-700"
            onClick={() => {
              write(text);
              say("Prompt applied. Keep seed and duration fixed to compare.");
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <button
        className="text-violet-300 text-sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(prompt);
            track("prompt_copied", { family });
            say("Prompt copied.");
          } catch {
            say("Select and copy the prompt manually.");
          }
        }}
      >
        Copy prompt
      </button>
      <label className="block">
        Motion prompt
        <textarea
          className="block mt-2 p-3 w-full bg-gray-950 rounded-lg text-sm"
          spellCheck={false}
          rows={3}
          maxLength={1000}
          value={prompt}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className="flex gap-4 flex-wrap items-center">
        <label>
          Seconds{" "}
          <select
            className="bg-gray-800 p-2"
            value={seconds}
            onChange={(e) => time(Number(e.target.value))}
          >
            {[3, 5, 7].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Seed{" "}
          <input
            className="bg-gray-800 p-2 w-32"
            type="number"
            min={0}
            max={2147483647}
            value={seed}
            onChange={(e) => change(Number(e.target.value))}
          />
        </label>
        <span>
          24 fps · {family === "2.5" ? "16:9 / 0.9 MP, step 32" : "1280 × 720"}{" "}
          · audio
        </span>
      </div>
      <p className="text-sm text-gray-400">
        Update ComfyUI. Graph 0.4 · source frontend{" "}
        {input.extra.frontendVersion}. Structure checked only.{" "}
        {family === "2.5"
          ? "Accept the LTX 2.5 license on Hugging Face. This JSON uses Distilled INT8 (UNETLoader) and projected Gemma 4 INT8 (CLIPLoader). The E2B encoder is for prompt enhancement, switched off here."
          : "Use CheckpointLoaderSimple with the full dev FP8 checkpoint, Gemma 3 and x2 1.1. Prompt enhancement is off."}{" "}
        Check branch dependencies before queuing. Budget for RAM and CPU
        offload, especially at 24 GB or below.
      </p>
      {family === "2.5" && (
        <p className="text-sm text-amber-200">
          Using GGUF? This INT8 export requires manual changes. Install{" "}
          <a className="underline" href="https://github.com/city96/ComfyUI-GGUF">ComfyUI-GGUF</a>{" "}
          and use Unet Loader (GGUF) for a GGUF transformer or CLIP Loader (GGUF)
          for a GGUF text encoder.
        </p>
      )}
      <details
        onToggle={(e) => {
          if (e.currentTarget.open) track("dependencies_open", { family });
        }}
      >
        <summary className="cursor-pointer text-violet-300">
          Inspect matching files, folders and nodes
        </summary>
        <GraphReport report={inspectGraph(input)} />
      </details>
      <div className="flex items-center gap-4 flex-wrap">
        <button
          className="bg-violet-600 px-5 py-3 rounded-xl font-semibold"
          onClick={download}
        >
          Export LTX {family} JSON ↓
        </button>
        <a className="text-violet-300" href="/workflow-checker">
          Check a JSON →
        </a>
        <a
          className="text-sm underline"
          href={
            "https://github.com/Comfy-Org/workflow_templates/blob/main/templates/video_ltx" +
            family.replace(".", "_") +
            "_i2v.json"
          }
        >
          Comfy original · edit manually
        </a>
      </div>
      <p role="status">{message}</p>
      <Feedback key={family} context={family} />
    </section>
  );
}
