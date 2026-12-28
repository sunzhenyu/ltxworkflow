"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { analyticsPreference, chooseAnalytics, measurementId, subscribeAnalytics, track } from "@/lib/events";
export default function Metrics() {
  const pathname = usePathname();
  const lastPath = useRef("");
  const preference = useSyncExternalStore(subscribeAnalytics, analyticsPreference, () => null);
  const allowed = preference === "yes";
  useEffect(() => {
    if (location.hostname !== "ltxworkflow.com") return;
    // Keep existing ad placements on public reading pages only.
    if (/^\/(models|guide|blog)(\/|$)/.test(location.pathname)) {
      const ads = document.createElement("script");
      ads.async = true;
      ads.crossOrigin = "anonymous";
      ads.src =
        "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3423484889158695";
      document.head.append(ads);
    }
  }, []);
  useEffect(() => {
    if (!allowed || location.hostname !== "ltxworkflow.com") return;
    const w = window as Window & {
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
    };
    w.dataLayer ??= [];
    w.gtag = function () {
      // Google tag consumes the arguments object rather than an array.
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer!.push(arguments);
    };
    if (!document.getElementById("ltx-ga")) {
      w.gtag("js", new Date());
      w.gtag("set", {
        page_location: location.origin + location.pathname,
        page_referrer: "",
      });
      w.gtag("config", measurementId, {
        send_page_view: false,
      });

      const script = document.createElement("script");
      script.id = "ltx-ga";
      script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
      document.head.append(script);
    }
    window.dispatchEvent(new Event("ltx-metrics-ready"));
    const signup = document.cookie.match(
      /(?:^|; )ltx-created=([a-f0-9-]+)/,
    )?.[1];
    if (signup) {
      track("sign_up", {}, signup);
      document.cookie = "ltx-created=; Max-Age=0; Path=/; Secure";
    }
    const click = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (a?.hostname === "huggingface.co" && a.dataset.model) {
        track("model_source_click", {
          model_id: a.dataset.model,
          destination: a.pathname.includes("/blob/") ? "file" : "repository",
        });
        return;
      }
      if (
        a &&
        ["github.com", "huggingface.co", "blog.comfy.org"].includes(a.hostname)
      )
        track("resource_click", { site: a.hostname });
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, [allowed]);
  useEffect(() => {
    if (!allowed || !pathname || lastPath.current === pathname) return;
    lastPath.current = pathname;
    const page_location = location.origin + pathname;
    const w = window as Window & { gtag?: (...args: unknown[]) => void };
    w.gtag?.("set", { page_location });
    track("page_view", { page_location });
  }, [allowed, pathname]);
  if (!preference) return null;
  return (
    <div className="text-center p-4 text-sm text-gray-300">
      <button
        className="cursor-pointer underline underline-offset-4 py-2"
        onClick={() => {
          chooseAnalytics(allowed ? "no" : "yes");
          if (allowed) location.reload();
        }}
      >
        {allowed ? "Disable analytics" : "Allow usage analytics"}
      </button>
    </div>
  );
}
