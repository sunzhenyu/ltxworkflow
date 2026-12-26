"use client";
import Link from "next/link";
import { useState } from "react";
import { MODELS, familyOf } from "@/lib/models";
export default function FileFinder() {
  const [q, set] = useState("");
  const key = q.trim().split(/[\\/]/).pop()?.toLowerCase();
  const matches = MODELS.filter(
    (m) => key && m.filename.toLowerCase().includes(key),
  ).sort(
    (a, b) =>
      Number(b.filename.toLowerCase() === key) -
      Number(a.filename.toLowerCase() === key),
  );
  return (
    <section id="find" className="bg-gray-900 rounded-xl p-5 space-y-3">
      <h2 className="text-xl font-semibold">Find a single file</h2>
      <input
        type="search"
        className="bg-gray-950 p-3 rounded-xl w-full"
        placeholder="Search filenames · Gemma, VAE, INT8…"
        aria-label="Search filenames"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      <div className="flex flex-wrap gap-4 text-sm text-violet-200">
        <Link href="/models/ltx23-text-projection">2.3 text projection</Link>
        <Link href="/models/ltx23-gemma-fp4">Gemma 3 FP4</Link>
        <Link href="/models/ltx23-spatial-upscaler-x2-11">Spatial x2 1.1</Link>
        <a href="/workflow-checker">Check missing files →</a>
      </div>
      <p role="status">{q.trim() && matches.length + " results"}</p>
      {q.trim() &&
        (matches.length
          ? matches.map((m) => (
              <a
                className="text-violet-300 block break-all"
                key={m.id}
                href={"/models/" + m.id}
              >
                {m.filename.toLowerCase() === key && "Exact · "}
                {familyOf(m)} · {m.filename} · {m.size} ·{" "}
                {m.hfUrl.includes("/blob/")
                  ? m.gated
                    ? "Gated"
                    : "Public"
                  : "Check repository"}
              </a>
            ))
          : "No catalog match. Check the original loader.")}
    </section>
  );
}
