import { check, safeId, verifyProduct, verifyWallet } from "./creem-contract";
export { check, safeId };
import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Session } from "next-auth";
import {
  billingReady,
  checkout,
  reviewAllowed,
} from "./service";
import type { PricingTier } from "./pricing";

export const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);
export const site = "https://ltxworkflow.com";
export const store = process.env.CREEM_STORE_ID;
export function principal(session: Session | null) {
  const u = session?.user;
  return u?.billingVerified && u.id && u.email
    ? { id: u.id, email: u.email }
    : null;
}
export const insufficient = new Error("Insufficient balance");
export async function api(path: string, body?: object) {
  check(billingReady());
  const r = await fetch("https://api.creem.io/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "x-api-key": process.env.CREEM_API_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  const data = await r.json();
  if (
    [409, 422].includes(r.status) &&
    data?.error?.code === "insufficient_balance"
  )
    throw insufficient;
  check(r.ok && data && typeof data === "object");
  check(
    (data.mode === undefined || data.mode === "prod") &&
      (data.store_id === undefined || data.store_id === store),
  );
  return data;
}
export type Owner = { id: string; email: string };
export async function binding(user: Owner, create = false, portal = false) {
  check(billingReady());
  const { data: row, error } = await db
    .from("creem_bindings")
    .select("*")
    .eq("owner", user.id)
    .eq("store", store)
    .maybeSingle();
  check(!error && (portal || !row?.held));
  if (!row && !create) return null;
  if (row)
    check(
      row.owner === user.id &&
        row.store === store &&
        safeId(row.customer, "cust_") &&
        safeId(row.account, "cca_"),
    );
  const customer = row
    ? await api("customers?customer_id=" + encodeURIComponent(row.customer))
    : await api("customers", { email: user.email, external_id: user.id });
  check(
    customer.mode === "prod" &&
      safeId(customer.id, "cust_") &&
      customer.external_id === user.id &&
      customer.email === user.email &&
      (!row || customer.id === row.customer),
  );
  if (portal) return row;
  const account = row
    ? await api("customer-credits/accounts/" + row.account)
    : await api("customer-credits/accounts", {
        customer_id: customer.id,
        name: "generation",
        unit_label: "credits",
      });
  verifyWallet(account, store, customer.id, row?.account);
  if (row) return row;
  const record = {
    owner: user.id,
    store,
    customer: customer.id,
    account: account.id,
  };
  check(!(await db.from("creem_bindings").insert(record)).error);
  return record;
}
export async function balance(account: string) {
  check(safeId(account, "cca_"));
  const data = await api("customer-credits/accounts/" + account + "/balance");
  check(
    typeof data.balance === "string" &&
      /^\d+$/.test(data.balance) &&
      Number.isSafeInteger(Number(data.balance)),
  );
  return Number(data.balance);
}
export async function available(session: Session | null) {
  const user = principal(session);
  if (!user) return 0;
  const row = await binding(user);
  return row ? balance(row.account) : 0;
}
export async function product(t: PricingTier) {
  check(!t.hidden && safeId(t.creemProductId, "prod_"));
  {
    const ready = await db
      .from("reviewed_stills")
      .select("digest")
      .gt("expires_at", new Date().toISOString())
      .limit(1);
    check(!ready.error && ready.data?.length);
  }
  const p = await api("products/" + t.creemProductId);
  verifyProduct(p, t, "prod");
}
export async function offered(t: PricingTier, owner?: string) {
  if (
    !checkout() ||
    t.hidden ||
    t.type !== "one_time" ||
    !t.creemProductId ||
    !reviewAllowed(owner, t.creemProductId)
  )
    return false;
  try {
    await product(t);
    return checkout() && reviewAllowed(owner, t.creemProductId);
  } catch {
    return false;
  }
}
export function redirectToCreem(value: unknown) {
  check(typeof value === "string");
  const url = new URL(value);
  check(
    url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      [
        "www.creem.io",
        "creem.io",
        "checkout.creem.io",
        "app.creem.io",
      ].includes(url.hostname),
  );
  return new Response(null, {
    status: 303,
    headers: {
      Location: url.href,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
