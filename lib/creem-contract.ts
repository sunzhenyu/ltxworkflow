import { createHmac, timingSafeEqual } from "crypto";
import type { PricingTier } from "./pricing";
type Mode = "prod" | "test" | "sandbox";
export function validSignature(secret: string, raw: Buffer, sig: string) {
  return (
    !!secret &&
    /^[0-9a-f]{64}$/i.test(sig) &&
    timingSafeEqual(
      Buffer.from(sig, "hex"),
      createHmac("sha256", secret).update(raw).digest(),
    )
  );
}
export function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Verification unavailable");
}
export function safeId(value: unknown, prefix = ""): value is string {
  return (
    typeof value === "string" &&
    value.startsWith(prefix) &&
    value.length > prefix.length &&
    /^[\w-]{1,160}$/.test(value)
  );
}
export function verifyWallet(
  account: Record<string, unknown>,
  store: string | undefined,
  customerId: string,
  expectedId?: string,
) {
  check(
    safeId(account.id, "cca_") &&
      (!expectedId || account.id === expectedId) &&
      !!store &&
      account.store_id === store &&
      account.customer_id === customerId &&
      account.name === "generation" &&
      account.status === "active" &&
      account.unit_label === "credits",
  );
}
export function verifyProduct(
  p: Record<string, unknown>,
  t: Pick<PricingTier, "type" | "priceUsd" | "credits" | "creemProductId">,
  mode: Mode,
) {
  check(
    Array.isArray(p.features) &&
      (!p.usage_prices ||
        (Array.isArray(p.usage_prices) && !p.usage_prices.length)),
  );
  const f = p.features?.filter(
    (v: { type: string }) => v.type === "customerCredits",
  );
  const c = f?.[0]?.customer_credits;
  const sub = t.type === "subscription";
  check(
    p.id === t.creemProductId &&
      p.mode === mode &&
      p.status === "active" &&
      p.price === Math.round(t.priceUsd * 100) &&
      p.currency === "USD" &&
      !p.pay_what_you_want &&
      !p.trial_period_days &&
      (!sub ||
        (p.recurring_interval === "month" &&
          p.recurring_interval_count === 1)) &&
      p.billing_type === (sub ? "recurring" : "onetime") &&
      p.billing_period === (sub ? "every-month" : "once") &&
      f?.length === 1 &&
      c?.amount === String(t.credits) &&
      c.requires_moderation === true &&
      c.unit_label === "credits" &&
      c.bucket_name == null &&
      (c.resets_each_period === false ||
        (!sub && c.resets_each_period === undefined)),
  );
}
export function verifyModeration(
  mod: Record<string, unknown>,
  prompt: string,
  external_id: string,
  store: string | undefined,
) {
  check(
    mod.object === "moderation_result" &&
      safeId(mod.id) &&
      mod.decision === "allow" &&
      mod.prompt === prompt &&
      mod.external_id === external_id &&
      (!("store_id" in mod) || mod.store_id === store),
  );
}
export function debitBody(id: string, cost: number, moderation_id: string) {
  return {
    amount: String(cost),
    reference: "gen:" + id,
    idempotency_key: "debit_" + id,
    moderation_id,
  };
}
type Job = {
  id: string;
  wallet_account: string;
  wallet_store: string;
  quote: number;
  moderation_id: string;
};
type Entry = {
  account_id: string;
  transaction_id: string;
  side: string;
  amount: string;
};
export function transaction(
  store: string | undefined,
  job: Job,
  tx: { id: string; store_id: string; entries: Entry[] },
  side: string,
) {
  check(
    safeId(tx.id, "cct_") &&
      tx.store_id === store &&
      job.wallet_store === store &&
      Array.isArray(tx.entries),
  );
  const entries = tx.entries.filter((e) => e.account_id === job.wallet_account);
  check(
    entries.length === 1 &&
      entries[0].side === side &&
      entries[0].transaction_id === tx.id &&
      entries[0].amount === String(job.quote),
  );
}
export function validateDebit(
  store: string | undefined,
  job: Job,
  tx: Parameters<typeof transaction>[2] & Record<string, unknown>,
) {
  transaction(store, job, tx, "debit");
  check(
    tx.reference === "gen:" + job.id &&
      tx.idempotency_key === "debit_" + job.id &&
      tx.moderation_id === job.moderation_id &&
      !tx.reversal_of,
  );
}
