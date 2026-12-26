"use client";
import { useState } from "react";
import { MODELS, familyOf } from "@/lib/models";
export default function FileFinder() {
  const [q, set] = useState("");
  const matches = MODELS.filter((m) =>
    m.filename.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <section className="bg-gray-900 rounded-xl p-5 space-y-3">
      <h2 className="text-xl font-semibold">Find a single file</h2>
      <input
        type="search"
        className="bg-gray-950 p-3 rounded-xl w-full"
        placeholder="Search filenames · Gemma, VAE, INT8…"
        aria-label="Search filenames"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      {q.trim() &&
        (matches.length
          ? matches.map((m) => (
              <a
                className="text-violet-300 block break-all"
                key={m.id}
                href={"/models/" + m.id}
              >
                {familyOf(m)} · {m.filename}
              </a>
            ))
          : "No catalog match. Check the original loader.")}
    </section>
  );
}
