import { PRICING_TIERS } from "./pricing";
// Enable only after the verified ledger RPC and settlement trigger are installed.
export function ledgerReady() {
  return process.env.LTX_VERIFIED_LEDGER === "enabled";
}
// Read on each request. Credentials alone never enable a purchase or job.
export function online() {
  return ledgerReady() && process.env.LTX_PAID_ONLINE === "enabled" && !!process.env.FAL_KEY;
}
export function checkout() {
  return (
    online() &&
    process.env.LTX_NEW_SALES === "enabled" &&
    !!process.env.CREEM_API_KEY &&
    !!process.env.CREEM_WEBHOOK_SECRET &&
    PRICING_TIERS.some((tier) => !tier.hidden && !!tier.creemProductId)
  );
}
export function paused() {
  return Response.json(
    { error: "Online service unavailable. No new request was accepted." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
