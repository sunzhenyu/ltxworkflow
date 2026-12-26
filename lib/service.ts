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
// Optional endpoints require a merchant review and an explicit provider safety switch.
export function reviewedModel(key: string) {
  if (key === "ltx-2.3-fast") return true;
  return (
    ["ltx-2.3-pro", "ltx-2.3-22b", "ltx-2.3-22b-distilled"].includes(key) &&
    !!process.env.LTX_REVIEWED_MODELS?.split(",").some((v) => v.trim() === key)
  );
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
