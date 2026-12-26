import "server-only";
import { api, binding, check, db, safeId, store, type Owner } from "./creem";
import { billingReady } from "./service";

type Order = {
  request_id: string;
  checkout_id: string;
  owner: string;
  account: string;
  store: string;
  product: string;
  cents: number;
  credits: number;
  created_at: string;
};
export const states = {
  waiting: "Payment unconfirmed. Check your receipt before trying again.",
  expired:
    "Checkout expired or canceled. If you were charged, contact support.",
  failed: "Payment failed or canceled. Contact support if you were charged.",
  paid: "Paid · confirming credit delivery. Please do not pay again.",
  delivered: "Paid · credit delivery confirmed.",
  unknown:
    "Status unavailable. Check your receipt or contact support before paying again.",
  review: "Payment or delivery under review. Contact support.",
};
async function status(row: Order, customer: string) {
  let paid = false;
  try {
    check(safeId(row.checkout_id));
    const c = await api("checkouts?checkout_id=" + row.checkout_id);
    check(
      c.mode === "prod" &&
        c.id === row.checkout_id &&
        c.request_id === row.request_id &&
        ((c.customer?.id ?? c.customer) === customer ||
          (c.customer === undefined &&
            ["pending", "expired", "failed", "canceled", "cancelled"].includes(
              c.status,
            ) &&
            c.metadata?.referenceId === row.owner &&
            !c.order)) &&
        (c.product?.id ?? c.product) === row.product,
    );
    const o = c.order;
    if (
      !o ||
      ["pending", "failed", "canceled", "cancelled"].includes(o.status)
    ) {
      if (c.status === "expired") return states.expired;
      if (
        [c.status, o?.status].some((s) =>
          ["failed", "canceled", "cancelled"].includes(s),
        )
      )
        return states.failed;
      return states.waiting;
    }
    check(
      c.status === "completed" &&
        o.mode === "prod" &&
        safeId(o.id) &&
        o.customer === customer &&
        o.product === row.product &&
        o.status === "paid" &&
        o.currency === "USD" &&
        Number.isSafeInteger(o.amount) &&
        o.amount > 0 &&
        (o.amount_paid === undefined || o.amount_paid === o.amount),
    );
    paid = true;
    if (
      o.amount < row.cents ||
      (o.sub_total ?? o.amount) !== row.cents ||
      o.discount ||
      o.discount_amount ||
      (c.units ?? 1) !== 1
    )
      return states.review;
    // Only an authenticated, order-specific grant in this customer's generation wallet counts.
    const { data: grant, error } = await db
      .from("creem_events")
      .select("subject,grant_units")
      .eq("customer", customer)
      .eq("kind", "credits.granted")
      .eq("grant_reference", o.id)
      .maybeSingle();
    check(
      !error &&
        safeId(grant?.subject, "cct_") &&
        grant.grant_units === String(row.credits),
    );
    const reversal = await db
      .from("creem_events")
      .select("id")
      .eq("customer", customer)
      .eq("kind", "credits.reversed")
      .eq("reversed_id", grant.subject)
      .limit(1);
    check(!reversal.error && reversal.data);
    return reversal.data.length ? states.review : states.delivered;
  } catch {
    return paid ? states.paid : states.unknown;
  }
}
export async function recentOrders(owner: Owner, request?: string) {
  check(billingReady() && (!request || /^[0-9a-f-]{36}$/.test(request)));
  const wallet = await binding(owner, false, true);
  if (!wallet) return [];
  let query = db
    .from("creem_orders")
    .select("*")
    .eq("owner", owner.id)
    .eq("store", store)
    .eq("account", wallet.account);
  if (request) query = query.eq("request_id", request);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(5);
  check(!error && data);
  return Promise.all(
    data.map(async (row: Order) => {
      check(
        row.owner === owner.id &&
          row.store === store &&
          row.account === wallet.account &&
          (!request || row.request_id === request),
      );
      return {
        request: row.request_id,
        credits: row.credits,
        date: row.created_at.slice(0, 10),
        state: wallet.held ? states.review : await status(row, wallet.customer),
      };
    }),
  );
}
