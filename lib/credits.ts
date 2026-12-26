// Server-only credit ledger client. Wraps the atomic Postgres functions defined in
// supabase/migrations/20261227_verified_credits.sql.
//
// `import "server-only"` makes any accidental client import crash at build time
// instead of silently shipping `SUPABASE_SERVICE_ROLE_KEY` to the browser.
import "server-only";

import { createClient } from "@supabase/supabase-js";

// Re-export pure helpers so existing server callers don't need to change imports.
export {
  creditCostFor,
  falCostUsd,
  getModel,
  MODELS,
  aspectsForModel,
  isAspectSupported,
  resolutionsForModel,
  isResolutionSupported,
  aspectTo22BVideoSize,
  type ModelKey,
  type Resolution,
  type Fps,
  type AspectRatio,
  type Duration,
  ALLOWED_DURATIONS,
} from "./credit-cost";

const adminClient = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export { WELCOME_CREDITS } from "./credits-constants";

export type DeductReason = "spend";
export type GrantReason = "purchase" | "refund";

// A read must never invoke the legacy bonus RPC, even before migration.
export async function getBalance(userId: string): Promise<number> {
  const {data,error} = await adminClient.from("user_credits").select("balance").eq("user_id",userId).maybeSingle();
  if (error) {
    console.error("[credits] getBalance error:", error);
    throw new Error("Failed to fetch credit balance");
  }
  return data?.balance ?? 0;
}

/**
 * Atomically deduct `amount` credits from the user. Returns the new balance,
 * or `null` if the user did not have enough.
 */
export async function tryDeductCredits(
  userId: string,
  amount: number,
  reason: DeductReason,
  refId: string,
): Promise<{ ok: true; newBalance: number } | { ok: false; reason: "insufficient" }> {
  if (amount <= 0) {
    throw new Error("Deduct amount must be positive");
  }
  const { data, error } = await adminClient.rpc("apply_paid_credit", {
    p_user_id: userId,
    p_amount: amount,
    p_reason: reason,
    p_ref_id: refId,
  });
  if (error) {
    console.error("[credits] tryDeductCredits error:", error);
    throw new Error("Failed to deduct credits");
  }
  if (!Number.isSafeInteger(data) || data < 0) {
    return { ok: false, reason: "insufficient" };
  }
  return { ok: true, newBalance: data };
}

/**
 * Grant credits to a user (after successful purchase, refund, or failed job).
 * Creates the user_credits row if missing, otherwise increments balance.
 */
export async function grantCredits(
  userId: string,
  amount: number,
  reason: GrantReason,
  refId: string,
): Promise<number> {
  if (amount <= 0) {
    throw new Error("Grant amount must be positive");
  }
  const { data, error } = await adminClient.rpc("apply_paid_credit", {
    p_user_id: userId,
    p_amount: amount,
    p_reason: reason,
    p_ref_id: refId,
  });
  if (error) {
    console.error("[credits] grantCredits error:", error);
    throw new Error("Failed to grant credits");
  }
  if (!Number.isSafeInteger(data) || data < 0) throw Error("Grant unconfirmed");
  return data;
}

/**
 * Refund credits for a failed generation. `refId` should be the generation row id
 * so the transaction log links back to it.
 */
export async function refundCredits(
  userId: string,
  amount: number,
  refId: string,
): Promise<number> {
  return grantCredits(userId, amount, "refund", refId);
}

// Never infer spendable credit from total balance or prior purchases.
export async function getPaidBalance(userId: string): Promise<number> {
  const { data, error } = await adminClient
    .from("user_credits")
    .select("balance,paid_balance,billing_hold")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || data?.billing_hold !== false || !Number.isSafeInteger(data.balance) || !Number.isSafeInteger(data.paid_balance)
      || data.paid_balance < 0 || data.paid_balance > data.balance) return 0;
  return data.paid_balance;
}

/**
 * Grant credits exactly once for a given `refId`. Used by the Creem webhook to
 * survive replays / multi-delivery. Race-safe: even if two callers both pass
 * the pre-check, the partial unique index `uniq_credit_purchase_ref` makes the
 * second `apply_paid_credit` rollback. Returns whether a grant actually happened.
 */
export async function grantPurchaseCreditsIdempotent(
  userId: string,
  amount: number,
  refId: string,
): Promise<{ granted: boolean; balance: number }> {
  async function recorded() {
    const { data, error } = await adminClient
      .from("credit_transactions")
      .select("user_id,delta")
      .eq("ref_id", refId)
      .eq("reason", "purchase")
      .maybeSingle();
    if (error) throw error;
    if (data && (data.user_id !== userId || data.delta !== amount))
      throw Error("Conflicting purchase reference");
    return !!data;
  }

  if (!(await recorded())) {
    try {
      const balance = await grantCredits(userId, amount, "purchase", refId);
      return { granted: true, balance };
    } catch (error) {
      // A concurrent delivery or lost response is safe only after read-back.
      if (!(await recorded())) throw error;
    }
  }
  return { granted: false, balance: await getBalance(userId) };
}
