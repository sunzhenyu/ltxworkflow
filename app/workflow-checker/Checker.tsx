"use client";
import { useState, useRef } from "react";
import {
  configure,
  examplePrompt,
  inspectGraph,
  maxBytes,
  type Family,
} from "@/lib/local-graph";
import { GraphReport, Feedback } from "@/components/GraphReport";
import { track } from "@/lib/events";
import graph25 from "@/public/example_workflows/ltx25.json";
import graph23 from "@/public/example_workflows/ltx23.json";

const SAMPLES: {
  id: Family;
  label: string;
  sourceLabel: string;
  data: unknown;
}[] = [
  {
    id: "2.5",
    label: "Load LTX 2.5 I2V sample (INT8)",
    sourceLabel: "Built-in sample: LTX 2.5 I2V (INT8 · prompt enhance off)",
    data: graph25,
  },
  {
    id: "2.3",
    label: "Load LTX 2.3 I2V sample (Dev FP8)",
    sourceLabel: "Built-in sample: LTX 2.3 I2V (Dev FP8 + LoRA · prompt enhance off)",
    data: graph23,
  },
];

export default function Checker() {
  const [report, set] = useState<ReturnType<typeof inspectGraph>>();
  const [sourceLabel, setSourceLabel] = useState<string>("");
  const [error, fail] = useState(false),
    [gpu, choose] = useState("Unknown");
  const list = useRef<HTMLTextAreaElement>(null),
    graph = useRef<unknown>(null),
    seq = useRef(0);

  function check() {
    try {
      const result = inspectGraph(graph.current, list.current?.value);
      set(result);
      fail(false);
      track("workflow_checked", {
        format: result.format,
        warnings: result.warnings.length,
        count: result.files.length,
      });
    } catch {
      set(undefined);
      fail(true);
      track("workflow_invalid");
    }
  }

  function loadSample(sample: (typeof SAMPLES)[number]) {
    seq.current++;
    try {
      graph.current = configure(sample.data, sample.id, examplePrompt, 5, 42);
      setSourceLabel(sample.sourceLabel);
      check();
    } catch {
      graph.current = null;
      setSourceLabel("");
      check();
    }
  }

  async function load(file?: File) {
    const ticket = ++seq.current;
    set(undefined);
    setSourceLabel("");
    graph.current = null;
    if (!file) return;
    try {
      if (file.size > maxBytes || !file.name.toLowerCase().endsWith(".json"))
        throw Error();
      const text = await file.text();
      if (ticket !== seq.current) return;
      graph.current = JSON.parse(text);
      const safeName = file.name.split(/[\\/]/).pop() || "workflow.json";
      setSourceLabel(`Local file: ${safeName}`);
      check();
    } catch {
      if (ticket === seq.current) check();
    }
  }

  return (
    <section className="bg-gray-900 p-5 rounded-2xl space-y-4">
      <div className="space-y-2">
        <p className="text-sm text-gray-300">
          Try a built-in workflow sample (parsed locally in this tab, no upload):
        </p>
        <div className="flex flex-wrap gap-2">
          {SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              className="bg-gray-800 hover:bg-gray-700 text-sm text-violet-200 border border-violet-700/60 px-3 py-2 rounded-lg transition-colors"
              onClick={() => loadSample(sample)}
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          load(e.dataTransfer.files[0]);
        }}
        className="block p-6 rounded-xl border border-dashed border-violet-400 cursor-pointer"
      >
        Drop or choose one .json · 4 MiB / 3,000 nodes max
        <input
          className="block w-full mt-4 text-sm file:bg-violet-700 file:p-2 file:rounded-lg"
          type="file"
          accept=".json"
          onChange={(e) => {
            load(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>

      {sourceLabel && (
        <p className="text-xs text-violet-200 break-words">
          Inspecting: {sourceLabel}
        </p>
      )}

      <div className="space-y-1.5">
        <label
          htmlFor="compare-list"
          className="block text-sm font-medium text-gray-200"
        >
          Compare list (optional)
        </label>
        <p className="text-xs text-gray-400">
          Paste one model filename or relative path per line (e.g.{" "}
          <code className="text-gray-300 break-all">
            ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors
          </code>{" "}
          or{" "}
          <code className="text-gray-300 break-all">
            models/vae/ltx-2.5-video-vae-bf16.safetensors
          </code>
          ). Folder prefixes are stripped locally and only basenames are compared.
        </p>
        <textarea
          id="compare-list"
          rows={5}
          spellCheck={false}
          autoComplete="off"
          ref={list}
          maxLength={100000}
          className="w-full bg-gray-950 p-3 rounded-lg text-sm font-mono"
          aria-label="Optional model filenames"
          placeholder={"ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors\nltx-2.5-video-vae-bf16.safetensors\nltx-2.5-audio-vae-bf16.safetensors"}
        />
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          className="bg-violet-700 hover:bg-violet-600 disabled:opacity-50 px-4 py-2 rounded-lg font-medium transition-colors"
          disabled={!report}
          onClick={check}
        >
          Compare list
        </button>
        <label className="text-sm">
          VRAM{" "}
          <select
            className="bg-gray-800 p-2 rounded-lg ml-1"
            value={gpu}
            onChange={(e) => choose(e.target.value)}
          >
            {["Unknown", "16 GB or less", "24 GB", "32 GB+"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>

      <p className="text-sm text-gray-300">
        {gpu === "16 GB or less"
          ? "Consider GGUF with compatible loaders and CPU offload. Start at low resolution."
          : gpu === "Unknown"
            ? "Choose your GPU memory for a planning hint."
            : "Budget for the encoder, VAE and activations. Try CPU offload and fewer frames first."}{" "}
        Memory fit is unverified.
      </p>

      {error && (
        <p role="alert" className="text-amber-300 text-sm">
          Cannot read this graph. Check JSON syntax, format and size.
        </p>
      )}
      {report && (
        <>
          <GraphReport report={report} />
          <Feedback context={gpu} />
        </>
      )}
    </section>
  );
}
