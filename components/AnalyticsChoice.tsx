"use client";

import { useSyncExternalStore } from "react";
import { analyticsPreference, chooseAnalytics, subscribeAnalytics } from "@/lib/events";

const button = "min-h-10 cursor-pointer rounded-lg border border-gray-600 px-3 hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-violet-300";

export default function AnalyticsChoice() {
  const preference = useSyncExternalStore(subscribeAnalytics, analyticsPreference, () => null);
  if (preference !== "unset") return null;

  return (
    <aside aria-label="Optional analytics" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-800 bg-gray-900 px-4 py-3 text-left text-sm text-gray-200">
      <p className="flex-1 basis-96">
        Optional Google Analytics helps us understand page visits and tool use.
        It’s off by default.{" "}
        <a className="underline underline-offset-2" href="/privacy">Privacy policy</a>
      </p>
      <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
        <button type="button" className={button} onClick={() => chooseAnalytics("no")}>Keep off</button>
        <button type="button" className={button} onClick={() => chooseAnalytics("yes")}>Allow</button>
      </div>
    </aside>
  );
}
