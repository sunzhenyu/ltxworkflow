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
    if (
      location.hostname !== "ltxworkflow.com" ||
      localStorage.getItem("ltx-analytics") !== "yes"
    )
      return;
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
