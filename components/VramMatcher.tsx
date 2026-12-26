"use client";
import { track } from "@/lib/events";
import { useState } from "react";
import Link from "next/link";
import { MODELS, type ModelVariant } from "@/lib/models";

const VRAM_OPTIONS = [16, 24, 32];
const DEFAULT_VISIBLE = 3;

function ModelRow({ m }: { m: ModelVariant }) {
  return (
    <div className="bg-gray-800 rounded-lg px-4 py-3 space-y-1.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-sm">
            <a className="underline" href={"/models/" + m.id}>
              {m.name}
            </a>
          </span>
          {m.isNew && (
            <span className="text-xs bg-orange-600 text-white px-2 py-0.5 rounded-full">
              🔥 New
            </span>
          )}
          {m.badge && (
            <span className="text-xs bg-violet-700 text-violet-100 px-2 py-0.5 rounded-full">
              {m.badge}
            </span>
          )}
        </div>
      </div>
      <code className="text-xs text-green-400 font-mono break-all">
        {m.filename}
      </code>
      {m.recommendation && (
        <p className="text-xs text-gray-400">{m.recommendation}</p>
      )}
    </div>
  );
}

function CollapsibleList({
  items,
  label,
}: {
  items: ModelVariant[];
  label: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, DEFAULT_VISIBLE);
  const hidden = items.length - DEFAULT_VISIBLE;

  return (
    <div className="space-y-2">
      <p className="text-xs text-gray-500 font-medium uppercase tracking-wide">
        {label}
      </p>
      <div className="grid gap-3">
        {visible.map((m) => (
          <ModelRow key={m.id} m={m} />
        ))}
        {items.length === 0 && (
          <p className="text-gray-500 text-sm">
            No checkpoints available for this VRAM.
          </p>
        )}
      </div>
      {hidden > 0 && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="w-full text-xs text-gray-500 hover:text-gray-300 py-2 border border-gray-800 rounded-lg transition-colors"
        >
          {expanded ? "Show less ↑" : `Show ${hidden} more ↓`}
        </button>
      )}
    </div>
  );
}

const FAMILIES: ("2.5" | "2.3")[] = ["2.5", "2.3"];

export default function VramMatcher() {
  const [family, setFamily] = useState<"2.3" | "2.5">("2.5");
  const [selected, setSelected] = useState<number>(16);

  const ids =
    family === "2.5"
      ? [
          selected === 16
            ? "ltx25-distilled-gguf-q3ks"
            : "ltx25-distilled-int8",
          selected === 16 ? "ltx25-gemma4-gguf-q2k" : "ltx25-gemma4-int8",
          "ltx25-video-vae",
          "ltx25-audio-vae",
          "ltx25-spatial-upscaler-x2",
        ]
      : selected === 16
        ? [
            "ltx23-distilled-11-fp8",
            "ltx23-gemma-fp4",
            "ltx23-text-projection",
            "ltx23-video-vae",
            "ltx23-audio-vae",
          ]
        : [
            "ltx23-dev-fp8-official",
            "ltx23-gemma-fp4",
            "ltx23-distilled-lora-dynamic",
            "ltx23-spatial-upscaler-x2-11",
          ];
  const files = ids.flatMap((id) => MODELS.filter((m) => m.id === id));
  return (
    <section
      id="vram"
      className="bg-gray-900 rounded-xl p-6 space-y-5 scroll-mt-24"
    >
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-bold mb-1">VRAM Adapter</h2>
          <p className="text-gray-400 text-sm">
            Select a model family and your GPU VRAM to see recommended LTX
            models:
          </p>
        </div>
        <Link
          href="/models"
          className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
        >
          <svg
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
            />
          </svg>
          Download
        </Link>
      </div>

      <div className="flex gap-2">
        {FAMILIES.map((f) => (
          <button
            key={f}
            onClick={() => {
              setFamily(f);
              track("setup_selected", { family: f, vram: selected });
            }}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
              family === f
                ? "bg-amber-500 text-gray-950"
                : "bg-gray-800 text-gray-300 hover:bg-gray-700"
            }`}
          >
            LTX {f}
          </button>
        ))}
      </div>

      <div className="flex gap-2 flex-wrap">
        {VRAM_OPTIONS.map((v) => (
          <button
            key={v}
            onClick={() => {
              setSelected(v);
              track("setup_selected", { family, vram: v });
            }}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              selected === v
                ? "bg-violet-600 text-white"
                : "bg-gray-800 text-gray-300 hover:bg-gray-700"
            }`}
          >
            {v}GB
          </button>
        ))}
      </div>

      <p className="text-sm text-amber-200">
        Planning estimate only.{" "}
        {selected === 16
          ? (family === "2.5"
              ? "Community GGUF · requires compatible ComfyUI-GGUF loaders and CPU offload. "
              : "Split transformer · use separate encoder and VAE loaders. ") +
            "This is a manual alternative, not the exported graph."
          : "Comfy I2V preset. Check the exporter for all branch references."}{" "}
        File size does not predict peak memory. Allow system RAM for offloading.
      </p>
      <CollapsibleList
        key={family + selected}
        items={files}
        label="One setup to investigate"
      />
      <Link
        className="text-violet-300"
        href={
          selected === 16
            ? family === "2.5"
              ? "/guide/ltx-2-5-vram-requirements"
              : "/guide/vram-requirements"
            : "/workflows?family=" + family + "#workflow"
        }
      >
        {selected === 16 ? "Review memory guidance" : "Open I2V presets"} →
      </Link>
    </section>
  );
}
