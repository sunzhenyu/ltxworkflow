"use client";
import { useState, useRef } from "react";
import { diagnose } from "@/lib/local-help";
import { track } from "@/lib/events";

export default function ErrorHelp() {
  const field = useRef<HTMLTextAreaElement>(null);
  const [results, set] = useState<ReturnType<typeof diagnose>>();
  return (
    <section className="rounded-xl p-5 bg-gray-900 space-y-3">
      <h2 className="text-xl font-semibold">Diagnose a ComfyUI error</h2>
      <label className="block text-sm">
        Paste only the error line. Remove secrets and personal paths. Checked in
        this tab.
        <textarea
          ref={field}
          maxLength={12000}
          spellCheck={false}
          autoComplete="off"
          onChange={() => set(undefined)}
          className="bg-gray-950 rounded-lg p-3 w-full mt-2"
          placeholder="CUDA out of memory, missing nodes, value not in list…"
        />
      </label>
      <button
        className="rounded-lg bg-violet-700 p-3"
        onClick={() => {
          const input = field.current?.value.trim();
          if (!input || results) return;
          const matches = diagnose(input);
          set(matches);
          track("error_checked", { category: matches[0]?.[0] ?? "unknown" });
        }}
      >
        Check error locally
      </button>
      <div role="status" className="space-y-3">
        {results?.length === 0 &&
          "No pattern matched. Check the first failing node and compare the graph below."}
        {results?.map(([id, , title, fix, url]) => (
          <p key={id}>
            <strong>{title}</strong> · {fix}{" "}
            <a className="underline text-violet-200" href={url}>
              Review setup →
            </a>
          </p>
        ))}
      </div>
    </section>
  );
}
