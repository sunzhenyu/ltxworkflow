"use client";
import { MODELS } from "@/lib/models";
import { inspectGraph } from "@/lib/local-graph";
import { track } from "@/lib/events";
import { useState } from "react";
export function GraphReport({
  report,
}: {
  report: ReturnType<typeof inspectGraph>;
}) {
  return (
    <div className="space-y-3 text-sm break-words">
      <h3 className="font-semibold text-violet-200">
        {report.format} · {report.files.length} model references
      </h3>
      <p>
        Includes optional and bypassed nodes. Directories are loader hints. File
        matches use names only. Unknown nodes, links and installed versions need
        manual verification.
      </p>
      {report.warnings.map((w) => (
        <p key={w} className="text-amber-300">
          {w}
        </p>
      ))}
      {report.files.map((f) => {
        const model = MODELS.find((m) => m.filename === f.name);
        const source = model
          ? "/models/" + model.id
          : f.name === "gemma4_e2b_it_int8_convrot.safetensors"
            ? "https://huggingface.co/Comfy-Org/gemma-4"
            : f.name ===
                "gemma-3-12b-it-abliterated_lora_rank64_bf16.safetensors"
              ? "https://huggingface.co/Comfy-Org/ltx-2"
              : f.name ===
                  "ltx_2.3_22b_distilled_1.1_lora_dynamic_fro09_avg_rank_111_bf16.safetensors"
                ? "https://huggingface.co/Comfy-Org/ltx-2.3"
                : null;
        return (
          <div
            key={f.dir + f.name}
            className="p-3 bg-gray-950 rounded-xl break-all"
          >
            <code className="text-emerald-300">
              models/{f.dir}/{f.name}
            </code>
            <div>
              {f.node} ·{" "}
              {f.listed === null
                ? "Unverified"
                : f.listed
                  ? "Listed"
                  : "Absent from your list"}{" "}
              ·{" "}
              {source ? (
                <a className="underline text-violet-300" href={source}>
                  Source & setup {model?.gated ? "· license required" : ""}
                </a>
              ) : (
                "Check the node documentation"
              )}
            </div>
          </div>
        );
      })}
      <details>
        <summary>Node types ({report.nodes.length})</summary>
        <p className="break-all">{report.nodes.join(" · ")}</p>
      </details>
    </div>
  );
}
export function Feedback({ context = "checker" }: { context?: string }) {
  const [sent, set] = useState(false);
  return (
    <div className="flex gap-3 flex-wrap text-sm">
      {sent ? (
        "Response selected. Only shared if analytics is enabled."
      ) : (
        <>
          Local run result?{" "}
          {["Rendered", "Missing file", "Out of memory", "Other error"].map(
            (v, i) => (
              <button
                className="text-violet-300 underline"
                key={v}
                onClick={() => {
                  track("local_run_feedback", { result: i, context });
                  set(true);
                }}
              >
                {v}
              </button>
            ),
          )}
        </>
      )}
    </div>
  );
}
