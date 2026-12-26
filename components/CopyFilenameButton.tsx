"use client";
import { useState } from "react";

export default function CopyFilenameButton({
  filename,
  label = "Copy filename",
}: {
  filename: string;
  label?: string;
}) {
  const [status, set] = useState("");
  return (
    <button
      type="button"
      aria-live="polite"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(filename);
          set(" · Copied");
        } catch {
          set(" · Select text manually");
        }
      }}
      className="bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-4 py-3 rounded-lg text-sm"
    >
      {label}
      {status}
    </button>
  );
}
