import { auth } from "@/auth";
import { principal, site } from "@/lib/creem";
import { paused } from "@/lib/service";
import {
  pancake,
  createSession,
  validRef,
  safeSnippet,
  WaffoStageError,
} from "@/lib/waffo";

function isBrowserNavigation(req?: Request): boolean {
  if (!req?.headers) return false;
  if (req.headers.get("sec-fetch-dest") === "document") return true;
  const accept = req.headers.get("accept") || "";
  return accept.includes("text/html");
}

function redirectPricingError(
  origin: string,
  reason: "unavailable" | "auth" | "invalid",
) {
  return new Response(null, {
    status: 303,
    headers: {
      Location: origin + "/pricing?waffo_error=" + reason + "#packs",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function POST(req: Request) {
  const nav = isBrowserNavigation(req);
  const c = pancake();
  if (!c) {
    if (process.env.WAFFO_MODE) {
      console.error("[waffo.checkout]", {
        stage: "route_no_config",
        mode: process.env.WAFFO_MODE,
      });
    }
    return nav
      ? redirectPricingError(site || "https://ltxworkflow.com", "unavailable")
      : paused();
  }
  if (req.headers.get("origin") !== c.origin)
    return new Response(null, { status: 403 });
  const user = principal(await auth());
  if (!user) {
    return nav
      ? redirectPricingError(c.origin, "auth")
      : new Response(null, { status: 401 });
  }
  try {
    const form = await req.formData();
    const ref = form.get("ref"),
      tier = form.get("tier");
    if (
      !validRef(ref) ||
      typeof tier !== "string" ||
      form.get("mode") !== c.mode
    ) {
      return nav
        ? redirectPricingError(c.origin, "invalid")
        : new Response(null, { status: 400 });
    }
    return await createSession(c, user, tier, ref);
  } catch (err) {
    const logged =
      typeof WaffoStageError === "function" && err instanceof WaffoStageError;
    if (!logged) {
      console.error("[waffo.checkout]", {
        stage: "route_catch",
        mode: c.mode,
        name: err instanceof Error ? err.name : "unknown",
        detail:
          typeof safeSnippet === "function"
            ? safeSnippet(err instanceof Error ? err.message : "")
            : "",
      });
    }
    return nav ? redirectPricingError(c.origin, "unavailable") : paused();
  }
}
