"use client";
import { MODELS } from "@/lib/models";
import { inspectGraph, type InspectedFile } from "@/lib/local-graph";
import { track } from "@/lib/events";
import { useState } from "react";

function modelSource(name: string) {
  const model = MODELS.find((m) => m.filename === name);
  const href = model
    ? "/models/" + model.id
    : name === "gemma4_e2b_it_int8_convrot.safetensors"
      ? "https://huggingface.co/Comfy-Org/gemma-4"
      : name === "gemma-3-12b-it-abliterated_lora_rank64_bf16.safetensors"
        ? "https://huggingface.co/Comfy-Org/ltx-2"
        : name ===
            "ltx_2.3_22b_distilled_1.1_lora_dynamic_fro09_avg_rank_111_bf16.safetensors"
          ? "https://huggingface.co/Comfy-Org/ltx-2.3"
          : null;
  return { model, href };
}

function statusBadge(file: InspectedFile) {
  if (file.status === "active")
    return { label: "Required · active", cls: "bg-emerald-950 text-emerald-300 border-emerald-800" };
  if (file.status === "muted")
    return { label: "Optional · muted (mode 2)", cls: "bg-gray-800 text-gray-300 border-gray-700" };
  if (file.status === "bypassed")
    return { label: "Optional · bypassed (mode 4)", cls: "bg-gray-800 text-gray-300 border-gray-700" };
  return { label: "Optional · switched off", cls: "bg-gray-800 text-gray-300 border-gray-700" };
}

function listStatusText(file: InspectedFile) {
  if (file.listed === null)
    return file.required ? "Unverified" : "Unverified (inactive)";
  if (file.listed)
    return file.required ? "Matched in your list" : "Listed (inactive)";
  return file.required ? "Absent from your list" : "Not required while inactive";
}

function FileCard({ file }: { file: InspectedFile }) {
  const { model, href } = modelSource(file.name);
  const badge = statusBadge(file);
  return (
    <div
      className={
        file.required
          ? "p-3 bg-gray-950 rounded-xl border border-gray-800 space-y-1 break-words"
          : "p-3 bg-gray-950/60 rounded-xl border border-gray-800/70 space-y-1 break-words"
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <code
          className={
            file.required
              ? "text-emerald-300 break-all"
              : "text-gray-300 break-all"
          }
        >
          models/{file.dir}/{file.name}
        </code>
        <span
          className={`text-xs px-2 py-0.5 rounded-full border ${badge.cls}`}
        >
          {badge.label}
        </span>
      </div>
      <div className="text-gray-300">
        {file.node} ·{" "}
        <span
          className={
            file.listed === false && file.required
              ? "text-amber-300 font-medium"
              : file.listed === true && file.required
                ? "text-emerald-300 font-medium"
                : "text-gray-300"
          }
        >
          {listStatusText(file)}
        </span>{" "}
        ·{" "}
        {href ? (
          <a className="underline text-violet-300" href={href}>
            Source &amp; setup {model?.gated ? "· license required" : ""}
          </a>
        ) : (
          "Check the node documentation"
        )}
      </div>
      {file.reason && (
        <p className="text-xs text-gray-400">Why optional: {file.reason}</p>
      )}
    </div>
  );
}

export function GraphReport({
  report,
}: {
  report: ReturnType<typeof inspectGraph>;
}) {
  const { summary, requiredFiles, optionalFiles, inactiveNodes } = report;
  return (
    <div className="space-y-4 text-sm break-words">
      <div className="space-y-2">
        <h3 className="font-semibold text-violet-200">
          {report.format} graph · {summary.required} required / active
          {summary.optional > 0
            ? ` · ${summary.optional} optional / inactive`
            : ""}{" "}
          ({summary.total} model {summary.total === 1 ? "reference" : "references"})
        </h3>
        {summary.inventoryProvided && (
          <div
            role="status"
            className={
              summary.requiredMissing === 0
                ? "p-3 rounded-xl bg-emerald-950/50 border border-emerald-800 text-emerald-200"
                : "p-3 rounded-xl bg-amber-950/40 border border-amber-700 text-amber-200"
            }
          >
            {summary.requiredMissing === 0 ? (
              <p>
                <strong>
                  All {summary.required} required{" "}
                  {summary.required === 1 ? "file" : "files"} matched your list.
                </strong>
                {summary.optional > 0 && (
                  <>
                    {" "}
                    {summary.optional} optional / inactive{" "}
                    {summary.optional === 1 ? "reference" : "references"} shown
                    separately and excluded from required-missing checks.
                  </>
                )}
              </p>
            ) : (
              <p>
                <strong>
                  {summary.requiredListed} of {summary.required} required{" "}
                  {summary.required === 1 ? "file" : "files"} matched ·{" "}
                  {summary.requiredMissing} required{" "}
                  {summary.requiredMissing === 1 ? "file" : "files"} absent from
                  your list.
                </strong>
                {summary.optional > 0 && (
                  <>
                    {" "}
                    {summary.optional} optional / inactive{" "}
                    {summary.optional === 1 ? "reference" : "references"} listed
                    separately below.
                  </>
                )}
              </p>
            )}
          </div>
        )}
        <p className="text-gray-400">
          Matches basenames only — no disk scan or ComfyUI execution.
          Directories are loader hints; verify custom nodes, links and installed
          versions in ComfyUI.
        </p>
      </div>

      {report.warnings.map((w) => (
        <p
          key={w}
          className="p-3 rounded-xl bg-amber-950/30 border border-amber-800/70 text-amber-300"
        >
          {w}
        </p>
      ))}

      {requiredFiles.length > 0 && (
        <div className="space-y-2">
          <h4 className="font-semibold text-gray-100">
            Required / active model references ({requiredFiles.length})
          </h4>
          <div className="space-y-2">
            {requiredFiles.map((f) => (
              <FileCard key={f.dir + "/" + f.name} file={f} />
            ))}
          </div>
        </div>
      )}

      {optionalFiles.length > 0 && (
        <div className="space-y-2 pt-1">
          <h4 className="font-semibold text-gray-300">
            Optional / inactive model references ({optionalFiles.length})
          </h4>
          <p className="text-xs text-gray-400">
            Not needed while muted, bypassed, or switched off in this graph.
          </p>
          <div className="space-y-2">
            {optionalFiles.map((f) => (
              <FileCard key={f.dir + "/" + f.name} file={f} />
            ))}
          </div>
        </div>
      )}

      {inactiveNodes.length > 0 && (
        <p className="text-xs text-gray-400">
          Bypassed or muted nodes in graph ({inactiveNodes.length}):{" "}
          {inactiveNodes
            .map(
              (n) =>
                `${n.node} (${n.status === "muted" ? "muted · mode 2" : "bypassed · mode 4"})`,
            )
            .join(" · ")}
        </p>
      )}

      <details>
        <summary className="cursor-pointer text-gray-300">
          Node types ({report.nodes.length})
        </summary>
        <p className="break-all text-gray-400 pt-1">
          {report.nodes.join(" · ")}
        </p>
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
