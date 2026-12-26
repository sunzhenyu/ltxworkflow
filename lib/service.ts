import { PRICING_TIERS } from "./pricing";

// Review only. No public fallback, wildcard, email match or client-supplied identity.
function reviewWindow() {
  const users = (process.env.LTX_REVIEW_USERS || "").split(",");
  const products = (process.env.LTX_REVIEW_PRODUCTS || "").split(",");
  const until = process.env.LTX_REVIEW_UNTIL || "";
  const remaining = Date.parse(until) - Date.now();
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(until) ||
    !(remaining > 0 && remaining <= 86400000) ||
    !users.every((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id)) ||
    !products.every(
      (id) =>
        /^prod_[a-zA-Z0-9_-]+$/.test(id) &&
        PRICING_TIERS.some((t) => !t.hidden && t.creemProductId === id),
    )
  )
    return null;
  return { users, products };
}
export function reviewAllowed(owner?: string, product?: string | null) {
  const scope = reviewWindow();
  return (
    !!owner &&
    !!scope &&
    scope.users.includes(owner) &&
    (product === undefined || (!!product && scope.products.includes(product)))
  );
}
export function billingReady() {
  return (
    !Object.keys(process.env).some(
      (k) => k.startsWith("CREEM_TEST_") && process.env[k],
    ) &&
    process.env.CREEM_WALLET_V1 === "enabled" &&
    /^creem_(?!test_)[a-zA-Z0-9_-]+$/.test(process.env.CREEM_API_KEY || "") &&
    !!process.env.CREEM_STORE_ID?.trim() &&
    !!process.env.GOOGLE_CLIENT_ID &&
    !!process.env.GOOGLE_CLIENT_SECRET &&
    !!process.env.AUTH_SECRET &&
    !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !!process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}
export function eventsReady() {
  const since = Date.parse(process.env.CREEM_DELIVERY_FROM || "");
  return (
    billingReady() &&
    !!process.env.CREEM_WEBHOOK_SECRET?.trim() &&
    since > 0 &&
    since <= Date.now() &&
    process.env.CREEM_DELIVERY_VERIFIED === "enabled"
  );
}
const SUPPORTED_MODELS = [
  "ltx-2.5-fast",
  "ltx-2.5-pro",
  "ltx-2.3-fast",
  "ltx-2.3-22b-distilled",
  "ltx-2.3-pro",
  "ltx-2.3-22b",
] as const;

// All verified LTX 2.5 and LTX 2.3 endpoints are enabled by default in open
// production. Setting LTX_REVIEWED_MODELS optionally restricts generation to
// an explicit comma-separated subset of SUPPORTED_MODELS.
export function reviewedModel(key: string) {
  if (!SUPPORTED_MODELS.includes(key as (typeof SUPPORTED_MODELS)[number]))
    return false;
  const override = process.env.LTX_REVIEWED_MODELS?.trim();
  if (!override) return true;
  return override
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)
    .includes(key);
}
export function online() {
  return (
    !!reviewWindow() &&
    eventsReady() &&
    (process.env.LTX_SWEEP_SECRET?.length ?? 0) >= 32 &&
    process.env.LTX_PAID_ONLINE === "enabled" &&
    process.env.LTX_REVIEWED_IMAGES === "enabled" &&
    !!process.env.FAL_KEY?.trim()
  );
}
// Existing Creem wallet holders can optionally spend down remaining credits
// even after new Creem sales and review windows are closed.
export function creemSpendReady() {
  return (
    online() ||
    (process.env.LTX_CREEM_SPEND === "enabled" &&
      eventsReady() &&
      (process.env.LTX_SWEEP_SECRET?.length ?? 0) >= 32 &&
      process.env.LTX_PAID_ONLINE === "enabled" &&
      !!process.env.FAL_KEY?.trim())
  );
}
export function creemOnline(owner?: string) {
  if (!owner || !/^[a-zA-Z0-9_-]{1,128}$/.test(owner)) return false;
  if (online() && reviewAllowed(owner)) return true;
  return (
    process.env.LTX_CREEM_SPEND === "enabled" &&
    eventsReady() &&
    (process.env.LTX_SWEEP_SECRET?.length ?? 0) >= 32 &&
    process.env.LTX_PAID_ONLINE === "enabled" &&
    !!process.env.FAL_KEY?.trim()
  );
}
export function checkout() {
  const ids = PRICING_TIERS.filter((t) => !t.hidden).map(
    (t) => t.creemProductId,
  );
  return (
    eventsReady() &&
    !!reviewWindow() &&
    online() &&
    process.env.LTX_NEW_SALES === "enabled" &&
    PRICING_TIERS.some(
      (t) =>
        t.type === "one_time" &&
        !t.hidden &&
        t.creemProductId &&
        reviewWindow()?.products.includes(t.creemProductId),
    ) &&
    ids.length === 6 &&
    new Set(ids).size === 6 &&
    ids.every(
      (id) =>
        /^prod_[A-Za-z0-9_-]+$/.test(id || "") &&
        id !== process.env.NEXT_PUBLIC_CREEM_LIFETIME_PRODUCT_ID &&
        id !== process.env.NEXT_PUBLIC_CREEM_ONE_TIME_PRODUCT_ID,
    )
  );
}
export function paused() {
  return Response.json(
    {
      error:
        "Service unavailable. Check history or contact support before retrying.",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
