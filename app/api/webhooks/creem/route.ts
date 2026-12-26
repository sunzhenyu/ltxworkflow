import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { grantPurchaseCreditsIdempotent } from "@/lib/credits";
import { findTierByProductId } from "@/lib/pricing";
import { ledgerReady } from "@/lib/service";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

// Creem webhook payload structure:
//   { id, eventType, created_at, object: { ... } }
// Data lives in event.object, event type is event.eventType (not event.type/event.data).
//
// User id derivation — preference order:
//   1. object.metadata.user_email — set at checkout creation, survives buyer editing the form email
//   2. object.customer.email — Creem-managed customer email
//   3. object.customer.id — last resort
function userIdFromObject(obj: Record<string, unknown>): string | undefined {
  const metadata = (obj.metadata as Record<string, unknown> | undefined) || {};
  const customer = (obj.customer as Record<string, unknown> | undefined) || {};
  return (
    (metadata.user_email as string) ||
    (customer.email as string) ||
    (customer.id as string) ||
    undefined
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.text();
    const signature = request.headers.get("creem-signature");

    if (!process.env.CREEM_WEBHOOK_SECRET) return NextResponse.json({error:"Verification unavailable"},{status:503});
    {
      const expected = crypto
        .createHmac("sha256", process.env.CREEM_WEBHOOK_SECRET)
        .update(body)
        .digest("hex");
      if (signature !== expected) {
        console.error("[creem webhook] invalid signature");
        return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
      }
    }

    const event = JSON.parse(body);
    // Creem uses eventType + object, not type + data
    const eventType: string = event.eventType ?? event.type ?? "";
    const obj: Record<string, unknown> = event.object ?? event.data ?? {};

    console.log("[creem webhook] received eventType:", eventType);

    // Never acknowledge a financial event before it can be settled safely.
    if (!ledgerReady() && /^(checkout|subscription|refund|dispute|payment)\./.test(eventType)) {
      return NextResponse.json({ error: "Settlement unavailable" }, {
        status: 503, headers: { "Retry-After": "3600", "Cache-Control": "no-store" },
      });
    }
    switch (eventType) {
      // ── One-time payment OR subscription purchase ──────────────────────────
      case "checkout.completed": {
        const product = (obj.product as Record<string, unknown> | undefined) || {};
        const productId = (product.id as string) || (obj.product_id as string) || undefined;
        const userId = userIdFromObject(obj);
        const checkoutId = (obj.id as string) || undefined;
        const order = obj.order as Record<string, unknown> | undefined;
        if (order?.status !== "paid" || typeof order.amount !== "number" || order.amount <= 0)
          throw Error("Checkout payment needs verification");

        // Upsert subscription tracking row for lifetime/legacy one-time products.
        const lifetimeProductId = process.env.NEXT_PUBLIC_CREEM_LIFETIME_PRODUCT_ID;
        const legacyOneTimeProductId = process.env.NEXT_PUBLIC_CREEM_ONE_TIME_PRODUCT_ID;
        const isLifetime = !!lifetimeProductId && productId === lifetimeProductId;
        const isLegacyOneTime = !!legacyOneTimeProductId && productId === legacyOneTimeProductId;
        const purchasedAt = new Date(event.created_at).getTime();
        if ((isLifetime || isLegacyOneTime) && !Number.isFinite(purchasedAt))
          throw Error("Missing legacy purchase date");
        const proUntil = isLifetime
          ? new Date(purchasedAt + 100 * 365 * 24 * 60 * 60 * 1000).toISOString()
          : isLegacyOneTime
          ? new Date(purchasedAt + 30 * 24 * 60 * 60 * 1000).toISOString()
          : null;

        const customer = (obj.customer as Record<string, unknown> | undefined) || {};

        if (userId && (isLifetime || isLegacyOneTime)) {
          await supabase.from("user_subscriptions").upsert({
            user_id: userId,
            email: customer.email,
            customer_id: customer.id,
            product_id: productId,
            status: "active",
            ...(proUntil && { pro_until: proUntil }),
          }, { onConflict: "user_id" }).throwOnError();
        }

        // Credit grant: one_time tiers only (subscriptions handled by subscription.paid).
        const tier = findTierByProductId(productId);
        if ((!tier && !isLegacyOneTime) || !userId || !checkoutId)
          throw Error("Missing checkout mapping");
        if (tier?.type === "one_time") {
          const result = await grantPurchaseCreditsIdempotent(
            userId,
            tier.credits,
            `creem-checkout-${checkoutId}`,
          );
          console.log(
            `[creem webhook] one-time ${tier.id}: granted=${result.granted} balance=${result.balance}`,
          );
        } else {
          console.log(
            `[creem webhook] checkout.completed: productId=${productId} tier=${tier?.id ?? "none"} userId=${userId ?? "none"}`,
          );
        }
        break;
      }

      // ── New subscription activated (first cycle) ───────────────────────────
      // Creem fires "subscription.active" (not "subscription.created") on first activation.
      case "subscription.active":
      case "subscription.created": {
        const userId = userIdFromObject(obj);
        const subId = obj.id as string | undefined;
        const product = (obj.product as Record<string, unknown> | undefined) || {};
        const productId = (product.id as string) || (obj.product_id as string) || undefined;
        const customer = (obj.customer as Record<string, unknown> | undefined) || {};

        if (userId) {
          await supabase.from("user_subscriptions").upsert({
            user_id: userId,
            email: customer.email,
            customer_id: customer.id,
            subscription_id: subId,
            product_id: productId,
            status: "active",
            current_period_start: obj.current_period_start_date ?? obj.current_period_start,
            current_period_end: obj.current_period_end_date ?? obj.current_period_end,
          }, { onConflict: "user_id" }).throwOnError();
        }

        // Activation may represent a trial. Only a paid period grants credits.
        break;
      }

      // ── Subscription renewal — top up monthly credits ─────────────────────
      case "subscription.paid":
      case "subscription.renewed": {
        const userId = userIdFromObject(obj);
        const subId = obj.id as string | undefined;
        const product = (obj.product as Record<string, unknown> | undefined) || {};
        const productId = (product.id as string) || (obj.product_id as string) || undefined;

        const tier = findTierByProductId(productId);
        const start = obj.current_period_start_date ?? obj.current_period_start;
        const end = obj.current_period_end_date ?? obj.current_period_end;
        if (!userId || !subId || tier?.type !== "subscription" ||
            typeof start !== "string" || !Number.isFinite(Date.parse(start)))
          throw Error("Missing subscription mapping or period");
        const transaction = obj.last_transaction as Record<string, unknown> | undefined;
        const amount = transaction?.amount ?? obj.amount;
        if ((amount !== undefined && (typeof amount !== "number" || amount <= 0)) ||
            (eventType === "subscription.renewed" && amount === undefined))
          throw Error("Renewal needs payment verification");
        const period = new Date(start).toISOString();
        const prefix = `creem-sub-renew-${subId}-`;
        const ref = prefix + period;
        // Older callbacks used raw timestamps or fallback event IDs. Match
        // equivalent instants and require review for incomplete period history.
        const { data: renewals, count, error } = await supabase.from("credit_transactions")
          .select("ref_id,user_id,delta", { count: "exact" }).eq("reason", "purchase")
          .like("ref_id", prefix.replace(/[\\_%]/g, "\\$&") + "%");
        if (error || !renewals || count !== renewals.length)
          throw Error("Subscription period history unavailable");
        const matches = renewals.filter(row => {
          const stamp = row.ref_id.slice(prefix.length);
          if (!/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/i.test(stamp) ||
              !Number.isFinite(Date.parse(stamp)))
            throw Error("Review ambiguous legacy renewal");
          return Date.parse(stamp) === Date.parse(period);
        });
        if (matches.length > 1 || matches.some(row => row.user_id !== userId || row.delta !== tier.credits))
          throw Error("Subscription needs reconciliation");
        // A replay must not reactivate a subsequently canceled subscription.
        if (matches.length) break;
        const { data: legacy, error: legacyError } = await supabase.from("credit_transactions")
          .select("created_at,user_id,delta").eq("reason", "purchase")
          .eq("ref_id", `creem-sub-init-${subId}`).maybeSingle();
        if (legacyError) throw legacyError;
        if (legacy && (legacy.user_id !== userId || legacy.delta !== tier.credits ||
            !Number.isFinite(Date.parse(legacy.created_at)) ||
            Date.parse(legacy.created_at) >= Date.parse(period) - 86400000))
          throw Error("Review legacy activation before granting");
        await supabase.from("user_subscriptions").update({
          status: "active", current_period_start: period, current_period_end: end,
        }).eq("subscription_id", subId).throwOnError();
        await grantPurchaseCreditsIdempotent(userId, tier.credits, ref);
        break;
      }

      case "refund.created":
      case "dispute.created": {
        // A cash reversal is not a failed generation. Hold spend until reviewed.
        const userId = userIdFromObject(obj);
        if (!userId) throw Error("Reversal needs account reconciliation");
        await supabase.from("user_credits").upsert(
          { user_id: userId, billing_hold: true }, { onConflict: "user_id" },
        ).throwOnError();
        break;
      }

      case "subscription.canceled":
      case "subscription.expired":
        await supabase
          .from("user_subscriptions")
          .update({ status: "canceled" })
          .eq("subscription_id", obj.id).throwOnError();
        break;

      default:
        console.log("[creem webhook] unhandled event type:", eventType, "raw keys:", Object.keys(event));
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("[creem webhook] handler error:", error);
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }
}
