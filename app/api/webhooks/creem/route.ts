import { validSignature } from "@/lib/creem-contract";
import { findTierByProductId } from "@/lib/pricing";
import { check, db, safeId, store } from "@/lib/creem";
import { eventsReady, paused } from "@/lib/service";

const creditKinds = new Map([
  ["credits.granted", "customer_credits_grant"],
  ["credits.consumed", "customer_credits_consumption"],
  ["credits.reversed", "customer_credits_reversal"],
]);
export async function POST(request: Request) {
  const secret = process.env.CREEM_WEBHOOK_SECRET;
  if (!secret) return paused();
  const raw = Buffer.from(await request.arrayBuffer());
  const sig = request.headers.get("creem-signature") || "";
  if (!validSignature(secret, raw, sig))
    return new Response(null, { status: 401 });
  if (!eventsReady()) return paused();
  try {
    const {
      id,
      eventType: kind,
      created_at: at,
      object: o,
      mode,
    } = JSON.parse(raw.toString());
    check(
      safeId(id) &&
        (mode === undefined || mode === "prod") &&
        (o.mode === undefined || o.mode === "prod") &&
        (o.store_id === undefined || o.store_id === store) &&
        safeId(o.id) &&
        Number.isSafeInteger(at) &&
        at >= Date.parse(process.env.CREEM_DELIVERY_FROM!) &&
        at <= Date.now() + 300000,
    );
    const credit = creditKinds.get(kind);
    const customer = credit ? o.customer_id : (o.customer?.id ?? o.customer);
    check(safeId(customer, "cust_"));
    const { data: row, error } = await db
      .from("creem_bindings")
      .select("account")
      .eq("customer", customer)
      .eq("store", store)
      .single();
    check(!error && row);
    if (credit) {
      check(
        o.object === credit &&
          (kind !== "credits.reversed" ||
            (safeId(o.reversed_transaction_id, "cct_") &&
              ["credit", "debit"].includes(o.side))) &&
          o.account_id === row.account &&
          o.bucket_name === "generation" &&
          o.unit_label === "credits" &&
          typeof o.amount_minor_units === "string" &&
          /^[1-9]\d*$/.test(o.amount_minor_units),
      );
    } else {
      check(o.mode === "prod");
      if (!["refund.created", "dispute.created"].includes(kind)) {
        const tier = findTierByProductId(o.product?.id ?? o.product);
        check(tier && !tier.hidden);
        if (kind === "checkout.completed")
          check(
            o.order?.status === "paid" &&
              Number.isSafeInteger(o.order.amount) &&
              o.order.amount >= Math.round(tier.priceUsd * 100) &&
              (o.order.sub_total ?? o.order.amount) ===
                Math.round(tier.priceUsd * 100) &&
              o.order.currency === "USD" &&
              (o.order.amount_paid === undefined ||
                o.order.amount_paid === o.order.amount) &&
              (o.order.product === undefined ||
                o.order.product === tier.creemProductId) &&
              (o.order.customer === undefined ||
                o.order.customer === customer) &&
              !o.order.discount &&
              !o.order.discount_amount &&
              (o.units ?? 1) === 1,
          );
        else {
          check(
            tier.type === "subscription" &&
              /^subscription\.(active|paid|canceled|expired|scheduled_cancel|past_due|paused|trialing|unpaid|update)$/.test(
                kind,
              ),
          );
          if (kind === "subscription.paid")
            check(
              o.last_transaction?.status === "paid" &&
                Number.isSafeInteger(o.last_transaction.amount) &&
                o.last_transaction.amount > 0,
            );
        }
      }
    }
    // Automatic grants use "order:ord_…". Match only a complete order ID,
    // never a free-form reference that happens to contain one.
    const orderId =
      typeof o.reference === "string"
        ? o.reference.replace(/^order:/, "")
        : undefined;
    // Receipts only. A grant notification never mutates any balance.
    const result = await db.from("creem_events").upsert(
      {
        id,
        kind,
        subject: o.id,
        customer,
        ...(kind === "credits.granted" &&
        safeId(orderId, "ord_") &&
        safeId(o.id, "cct_")
          ? {
              grant_reference: orderId,
              grant_units: o.amount_minor_units,
            }
          : {}),
        ...(kind === "credits.reversed"
          ? { reversed_id: o.reversed_transaction_id }
          : {}),
      },
      { onConflict: "id", ignoreDuplicates: true },
    );
    check(!result.error);
    return Response.json({ received: true });
  } catch {
    return paused();
  }
}
