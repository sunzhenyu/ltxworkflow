type Payload = Record<string, string | number>;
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
    send("event", name, params);
    if (once) localStorage.setItem(key, "1");
  } catch {
    /* Storage restrictions must never block local tools. */
  }
}
