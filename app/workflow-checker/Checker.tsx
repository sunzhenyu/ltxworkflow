"use client";
import { useState, useRef } from "react";
import { inspectGraph, maxBytes } from "@/lib/local-graph";
import { GraphReport, Feedback } from "@/components/GraphReport";
import { track } from "@/lib/events";
export default function Checker() {
  const [report, set] = useState<ReturnType<typeof inspectGraph>>();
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
  async function load(file?: File) {
    const ticket = ++seq.current;
    set(undefined);
    graph.current = null;
    if (!file) return;
    try {
      if (file.size > maxBytes || !file.name.toLowerCase().endsWith(".json"))
        throw Error();
      const text = await file.text();
      if (ticket !== seq.current) return;
      graph.current = JSON.parse(text);
      check();
    } catch {
      if (ticket === seq.current) check();
    }
  }
  return (
    <section className="bg-gray-900 p-5 rounded-2xl space-y-4">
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
      <textarea
        spellCheck={false}
        autoComplete="off"
        ref={list}
        maxLength={100000}
        className="w-full bg-gray-950 p-3 rounded-lg"
        aria-label="Optional model filenames"
        placeholder="Optional inventory · one model filename per line, no personal paths"
      />
      <button
        className="bg-violet-700 p-2 rounded-lg"
        disabled={!report}
        onClick={check}
      >
        Compare list
      </button>
      <label className="block">
        VRAM{" "}
        <select
          className="bg-gray-800 p-2"
          value={gpu}
          onChange={(e) => choose(e.target.value)}
        >
          {["Unknown", "16 GB or less", "24 GB", "32 GB+"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <p className="text-sm">
        {gpu === "16 GB or less"
          ? "Consider GGUF with compatible loaders and CPU offload. Start at low resolution."
          : gpu === "Unknown"
            ? "Choose your GPU memory for a planning hint."
            : "Budget for the encoder, VAE and activations. Try CPU offload and fewer frames first."}{" "}
        Memory fit is unverified.
      </p>
      {error && (
        <p role="alert">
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
