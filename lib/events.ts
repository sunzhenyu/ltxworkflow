const preferenceKey = "ltx-analytics";
const changed = "ltx-analytics-change";
export const measurementId = "G-JM08TXQFMM";

export function analyticsPreference() {
  try {
    if (location.hostname !== "ltxworkflow.com") return null;
    const saved = localStorage.getItem(preferenceKey);
    const cookie = document.cookie.match(/(?:^|; *)ltx-metrics=([^;]*)/)?.[1];
    if (cookie === "no") return "no";
    if (saved === "yes") return "yes";
    // A cookie alone never authorizes analytics. Avoid prompting again.
    if (saved != null || cookie != null) return "no";
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    return nav.globalPrivacyControl || nav.doNotTrack === "1" ? "no" : "unset";
  } catch {
    return null;
  }
}

export function subscribeAnalytics(update: () => void) {
  const sync = () => {
    if (document.getElementById("ltx-ga")) {
      Object.assign(window, {
        ["ga-disable-" + measurementId]: analyticsPreference() !== "yes",
      });
    }
    update();
  };
  const storage = (event: StorageEvent) => {
    if (event.key === preferenceKey || event.key === null) sync();
  };
  window.addEventListener("storage", storage);
  window.addEventListener(changed, sync);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener(changed, sync);
  };
}

export function chooseAnalytics(value: "yes" | "no") {
  if (location.hostname !== "ltxworkflow.com") return;
  try {
    localStorage.setItem(preferenceKey, value);
  } catch {
    // Never enable via cookie alone. Still persist a refusal if possible.
    if (value === "yes") return;
  }
  try {
    document.cookie = `ltx-metrics=${value}; Path=/; Secure; SameSite=Lax; Max-Age=31536000`;
  } catch {
    // Re-read the effective preference even if a write was blocked.
  }
  window.dispatchEvent(new Event(changed));
}

type Payload = Record<string, string | number>;
// Keep accidental double clicks local to this tab. Never store tool inputs.
const recent = new Map<string, { payload: string; at: number }>();
const actions = new Set([
  "setup_selected",
  "preset_selected",
  "export_click",
  "json_prepared",
  "workflow_checked",
  "workflow_invalid",
  "error_checked",
  "model_source_click",
]);
export function track(name: string, params: Payload = {}, once?: string) {
  try {
    if (analyticsPreference() !== "yes") return;
    const send = (window as Window & { gtag?: (...args: unknown[]) => void })
      .gtag;
    if (!send) {
      window.addEventListener(
        "ltx-metrics-ready",
        () => track(name, params, once),
        { once: true },
      );
      return;
    }
    const key = "ltx-event:" + name + ":" + once;
    if (once && localStorage.getItem(key)) return;
    if (!once && actions.has(name)) {
      const payload = JSON.stringify(params);
      const at = Date.now();
      const last = recent.get(name);
      if (last?.payload === payload && at - last.at < 500) return;
      recent.set(name, { payload, at });
    }
    send("event", name, params);
    if (once) localStorage.setItem(key, "1");
  } catch {
    /* Storage restrictions must never block local tools. */
  }
}
