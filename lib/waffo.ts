import "server-only";
import { createPrivateKey } from "node:crypto";
import { TaxCategory, WaffoPancake, verifyWebhook } from "@waffo/pancake-ts";
import { check, db, safeId, site, type Owner } from "./creem";
import { oneTimeTiers } from "./pricing";

const MAX_LOG_DETAIL = 200;

export function safeSnippet(raw: string): string {
  return raw
    .replace(/-----BEGIN [A-Z ]+-----[\s\S]*?-----END [A-Z ]+-----/g, "[key]")
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[email]")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, MAX_LOG_DETAIL);
}

function parseWaffoApiError(body: string): {
  code: string | null;
  detail: string | null;
} {
  if (!body) return { code: null, detail: null };
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    const errObj =
      parsed.error && typeof parsed.error === "object"
        ? (parsed.error as Record<string, unknown>)
        : null;
    const firstGql =
      Array.isArray(parsed.errors) &&
      parsed.errors[0] &&
      typeof parsed.errors[0] === "object"
        ? (parsed.errors[0] as Record<string, unknown>)
        : null;
    const codeRaw =
      (typeof parsed.code === "string" && parsed.code) ||
      (typeof errObj?.code === "string" && errObj.code) ||
      null;
    const msgRaw =
      (typeof errObj?.message === "string" && errObj.message) ||
      (typeof parsed.message === "string" && parsed.message) ||
      (typeof parsed.error === "string" && parsed.error) ||
      (typeof firstGql?.message === "string" && firstGql.message) ||
      "";
    return {
      code: codeRaw ? safeSnippet(codeRaw).slice(0, 64) : null,
      detail: msgRaw ? safeSnippet(msgRaw) : safeSnippet(body),
    };
  } catch {
    return { code: null, detail: safeSnippet(body) };
  }
}

export class WaffoStageError extends Error {
  readonly stage: string;
  readonly httpStatus?: number;
  readonly code?: string | null;
  constructor(stage: string, httpStatus?: number, code?: string | null) {
    super("Waffo checkout failed at " + stage);
    this.stage = stage;
    this.httpStatus = httpStatus;
    this.code = code;
  }
}

export function pancake() {
  const mode = process.env.WAFFO_MODE;
  if (mode !== "test" && mode !== "prod") return null;
  const prefix = "WAFFO_" + mode.toUpperCase() + "_";
  const get = (name: string) => process.env[prefix + name]?.trim() || "";
  const store = get("STORE_ID");
  const merchantId = get("MERCHANT_ID");
  const privateKey = get("PRIVATE_KEY").replaceAll("\\n", "\n");
  const origin = mode === "prod" ? site : get("ORIGIN");
  try {
    const url = new URL(origin);
    let reason: string | null = null;
    if (
      url.origin !== origin ||
      (mode === "test" &&
        (origin === site ||
          (url.protocol !== "https:" &&
            (url.protocol !== "http:" ||
              !["localhost", "127.0.0.1"].includes(url.hostname)))))
    ) {
      reason = "invalid_origin";
    } else if (!/^STO_[a-zA-Z0-9]{22}$/.test(store)) {
      reason = "invalid_store_id";
    } else if (!safeId(merchantId, "MER_")) {
      reason = "invalid_merchant_id";
    } else if (
      process.env.WAFFO_WEBHOOK_PUBLIC_KEY ||
      process.env["WAFFO_WEBHOOK_" + mode.toUpperCase() + "_PUBLIC_KEY"] ||
      process.env[
        mode === "prod" ? "WAFFO_TEST_PRIVATE_KEY" : "WAFFO_PROD_PRIVATE_KEY"
      ]
    ) {
      reason = "conflicting_keys";
    } else if (!privateKey) {
      reason = "missing_private_key";
    } else if (createPrivateKey(privateKey).asymmetricKeyType !== "rsa") {
      reason = "non_rsa_key";
    }
    if (reason) {
      console.error("[waffo.checkout]", {
        stage: "pancake_config",
        mode,
        code: reason,
      });
      return null;
    }
    const client = new WaffoPancake({
      merchantId,
      privateKey,
      environment: mode,
      fetch: async (url, init) => {
        const response = await fetch(url, {
          ...init,
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(6500),
        });
        if (!response.ok) {
          const text = await response.text().catch(() => "");
          const info = parseWaffoApiError(text);
          let path = "unknown";
          try {
            path = new URL(String(url)).pathname;
          } catch {}
          console.error("[waffo.checkout]", {
            stage: "waffo_api",
            mode,
            path,
            status: response.status,
            code: info.code,
            detail: info.detail,
          });
          throw new WaffoStageError("waffo_api", response.status, info.code);
        }
        return response;
      },
    });
    return { mode, store, client, origin, get } as const;
  } catch (err) {
    console.error("[waffo.checkout]", {
      stage: "pancake_config",
      mode,
      code: "invalid_private_key",
      name: err instanceof Error ? err.name : "unknown",
    });
    return null;
  }
}
type Config = NonNullable<ReturnType<typeof pancake>>;
function infraReady(c: Config | null): c is Config {
  return !!(
    c &&
    process.env.AUTH_SECRET &&
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}
function hasReviewScope() {
  return Boolean(
    process.env.LTX_REVIEW_USERS?.trim() ||
      process.env.LTX_REVIEW_UNTIL?.trim(),
  );
}
function reviewGate(owner?: string) {
  if (!owner || !/^[\w-]{1,128}$/.test(owner)) return false;
  const deadline = process.env.LTX_REVIEW_UNTIL || "";
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(deadline))
    return false;
  const remaining = Date.parse(deadline) - Date.now();
  const users = (process.env.LTX_REVIEW_USERS || "").split(",");
  return !!(
    remaining > 0 &&
    remaining <= 86400000 &&
    users.every((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id)) &&
    users.includes(owner)
  );
}
export function permits(c: Config | null, owner?: string) {
  if (!infraReady(c) || !owner || !/^[\w-]{1,128}$/.test(owner)) return false;
  // Test mode is always limited to an explicit review allowlist and window.
  // In prod mode, if LTX_REVIEW_USERS or LTX_REVIEW_UNTIL is set, enforce it;
  // otherwise all verified signed-in users are permitted.
  if ((c.mode === "test" || hasReviewScope()) && !reviewGate(owner))
    return false;
  return true;
}
export function waffoOnlineReady() {
  const c = pancake();
  return !!(
    c?.mode === "prod" &&
    infraReady(c) &&
    c.get("GENERATION") === "enabled" &&
    process.env.LTX_PAID_ONLINE === "enabled" &&
    !!process.env.FAL_KEY?.trim() &&
    (process.env.LTX_SWEEP_SECRET?.length ?? 0) >= 32
  );
}
export function waffoPublicOnline() {
  return waffoOnlineReady() && !hasReviewScope();
}
export function waffoOnline(owner?: string) {
  const c = pancake();
  return waffoOnlineReady() && permits(c, owner);
}
function configuredPacks(c: Config) {
  const packs = oneTimeTiers().map((t) => ({
    ...t,
    product: c.get("PACK_" + t.credits),
  }));
  if (
    new Set(packs.map((t) => t.product)).size !== 3 ||
    packs.some((t) => !/^PROD_[a-zA-Z0-9]{22}$/.test(t.product))
  )
    return null;
  return packs;
}
export function waffoPublicSales() {
  const c = pancake();
  return !!(
    c?.mode === "prod" &&
    waffoPublicOnline() &&
    c.get("SALES") === "enabled" &&
    process.env.LTX_NEW_SALES === "enabled" &&
    configuredPacks(c)
  );
}
export async function packsFor(owner?: string) {
  const c = pancake();
  if (
    !c ||
    !permits(c, owner) ||
    c.get("SALES") !== "enabled" ||
    process.env.LTX_NEW_SALES !== "enabled" ||
    (c.mode === "prod" && !waffoOnline(owner))
  )
    return [];
  const packs = configuredPacks(c);
  if (!packs) {
    console.error("[waffo.checkout]", {
      stage: "packs_for",
      mode: c.mode,
      code: "invalid_pack_ids",
    });
    return [];
  }
  const wallet = await waffoWallet(owner);
  if (!wallet) {
    console.error("[waffo.checkout]", {
      stage: "packs_for",
      mode: c.mode,
      code: "wallet_unavailable",
    });
    return [];
  }
  if (process.env.LTX_REVIEWED_IMAGES === "enabled") {
    const { data, error } = await db
      .from("reviewed_stills")
      .select("digest")
      .gt("expires_at", new Date().toISOString())
      .limit(1);
    if (error || !data?.length) {
      console.error("[waffo.checkout]", {
        stage: "packs_for",
        mode: c.mode,
        code: error ? "reviewed_stills_error" : "reviewed_stills_empty",
      });
      return [];
    }
  }
  const products = await c.client.graphql.query<{
    onetimeProducts: { id: string; hasProdVersion: boolean }[];
  }>({
    query: `query($storeId:String!){onetimeProducts(storeId:$storeId,filter:{status:{eq:"active"}}){id hasProdVersion}}`,
    variables: { storeId: c.store },
  });
  if (products.errors?.length) {
    console.error("[waffo.checkout]", {
      stage: "packs_for",
      mode: c.mode,
      code: "graphql_errors",
      detail: safeSnippet(
        String(
          (products.errors[0] as { message?: unknown } | undefined)?.message ??
            "",
        ),
      ),
    });
    return [];
  }
  const matched = packs.filter((t) =>
    products.data?.onetimeProducts.some(
      (p) => p.id === t.product && (c.mode === "test" || p.hasProdVersion),
    ),
  );
  if (!matched.length) {
    console.error("[waffo.checkout]", {
      stage: "packs_for",
      mode: c.mode,
      code: "no_active_prod_products",
      remoteCount: products.data?.onetimeProducts?.length ?? 0,
    });
  }
  return matched;
}
export async function waffoWallet(owner?: string) {
  const c = pancake();
  if (!c || !owner) return null;
  const { data, error } = await db
    .from("waffo_wallets")
    .select("balance,reserved")
    .match({ owner, store: c.store, mode: c.mode })
    .maybeSingle();
  check(!error);
  return {
    mode: c.mode,
    reserved: data?.reserved ?? 0,
    balance: data?.balance ?? 0,
    available:
      c.mode === "prod"
        ? Math.max(0, (data?.balance ?? 0) - (data?.reserved ?? 0))
        : 0,
  };
}

export const validRef = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
    v,
  );
export async function createSession(
  c: Config,
  user: Owner,
  tier: string,
  ref: string,
) {
  const pack = (await packsFor(user.id)).find((t) => t.id === tier);
  if (!pack || !validRef(ref)) {
    console.error("[waffo.checkout]", {
      stage: "pack_unavailable",
      mode: c.mode,
      tier: safeSnippet(tier).slice(0, 32),
      validRef: validRef(ref),
    });
    throw new WaffoStageError("pack_unavailable");
  }
  const row = {
    ref,
    owner: user.id,
    email: user.email.toLowerCase(),
    store: c.store,
    mode: c.mode,
    product: pack.product,
    credits: pack.credits,
    cents: Math.round(pack.priceUsd * 100),
  };
  // Reserve before the outbound request. Never retry an ambiguous session creation.
  const insert = await db.from("waffo_orders").insert(row);
  if (insert.error || !permits(c, user.id)) {
    console.error("[waffo.checkout]", {
      stage: "order_insert",
      mode: c.mode,
      code: insert.error?.code ?? "permits_closed",
      detail: safeSnippet(insert.error?.message ?? ""),
    });
    throw new WaffoStageError("order_insert", undefined, insert.error?.code);
  }
  let session;
  try {
    session = await c.client.checkout.createSession(
      {
        productId: pack.product,
        currency: "USD",
        priceSnapshot: {
          amount: pack.priceUsd.toFixed(2),
          taxCategory: TaxCategory.SaaS,
        },
        buyerEmail: row.email,
        lockBuyerEmail: true,
        allowPromotionCodes: false,
        expiresInSeconds: 1800,
        metadata: { reference: ref },
        orderMerchantExternalId: ref,
        successUrl: c.origin + "/success?waffo=" + ref,
      },
      { idempotencyKey: ref },
    );
  } catch (err) {
    if (!(err instanceof WaffoStageError)) {
      console.error("[waffo.checkout]", {
        stage: "create_session_call",
        mode: c.mode,
        name: err instanceof Error ? err.name : "unknown",
        detail: safeSnippet(err instanceof Error ? err.message : ""),
      });
    }
    throw err;
  }
  let url: URL;
  try {
    url = new URL(session.checkoutUrl);
  } catch {
    console.error("[waffo.checkout]", {
      stage: "session_validation",
      mode: c.mode,
      code: "invalid_checkout_url",
    });
    throw new WaffoStageError("session_validation", undefined, "invalid_checkout_url");
  }
  const originOk = [
    "https://pancake.waffo.ai",
    "https://checkout.waffo.ai",
  ].includes(url.origin);
  const testParamOk =
    !url.searchParams.has("test") ||
    url.searchParams.get("test") === (c.mode === "test" ? "true" : "false");
  const sessionIdOk = safeId(session.sessionId, "cs_");
  const pathOk = url.pathname.endsWith("/checkout/" + session.sessionId);
  const expiresOk = Date.parse(session.expiresAt) > Date.now();
  if (
    !originOk ||
    url.username ||
    url.password ||
    !testParamOk ||
    !sessionIdOk ||
    !pathOk ||
    !expiresOk
  ) {
    console.error("[waffo.checkout]", {
      stage: "session_validation",
      mode: c.mode,
      code: "session_contract_mismatch",
      host: url.hostname,
      originOk,
      testParamOk,
      sessionIdOk,
      pathOk,
      expiresOk,
    });
    throw new WaffoStageError(
      "session_validation",
      undefined,
      "session_contract_mismatch",
    );
  }
  const saved = await db
    .from("waffo_orders")
    .update({ session_id: session.sessionId })
    .match(row)
    .is("session_id", null)
    .select("ref")
    .single();
  if (saved.error || !saved.data || !permits(c, user.id)) {
    console.error("[waffo.checkout]", {
      stage: "order_update",
      mode: c.mode,
      code: saved.error?.code ?? (!saved.data ? "no_row" : "permits_closed"),
      detail: safeSnippet(saved.error?.message ?? ""),
    });
    throw new WaffoStageError("order_update", undefined, saved.error?.code);
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: url.href,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

type Order = {
  ref: string;
  email: string;
  product: string;
  credits: number;
  cents: number;
  state: string;
  remaining: number;
  review_reason: string | null;
  created_at: string;
};
type Snapshot = {
  currency: string;
  subtotal: string;
  taxAmount: string;
  total: string;
};
type Remote = {
  id: string;
  buyerEmail: string;
  currency: string;
  status: string;
  testMode: boolean;
  orderMerchantExternalId: string;
  onetimeProduct: { id: string };
  priceSnapshot: Snapshot;
  payments: {
    id: string;
    status: string;
    orderId: string;
    orderMerchantExternalId: string;
    snapshotAmountDetails: Snapshot;
    refundStatus: string;
    refunds: { id: string; status: string }[];
  }[];
};
async function lookup(c: Config, row: Order) {
  const result = await c.client.graphql.query<{ onetimeOrders: Remote[] }>({
    query: `query($storeId:String!,$ref:String!){
 onetimeOrders(storeId:$storeId,filter:{orderMerchantExternalId:{eq:$ref}},limit:2){
 id buyerEmail currency status testMode orderMerchantExternalId onetimeProduct{id}
 priceSnapshot{currency subtotal taxAmount total}
 payments{id orderId orderMerchantExternalId status refundStatus
 snapshotAmountDetails{currency subtotal taxAmount total} refunds{id status}}
 }}`,
    variables: { storeId: c.store, ref: row.ref },
  });
  const orders = result.data?.onetimeOrders;
  check(!result.errors?.length && orders && orders.length <= 1);
  const order = orders[0];
  if (!order) return null;
  check(
    order.testMode === (c.mode === "test") &&
      order.orderMerchantExternalId === row.ref &&
      order.onetimeProduct.id === row.product &&
      order.currency === "USD" &&
      order.buyerEmail.toLowerCase() === row.email,
  );
  return order;
}
export async function waffoOrders(owner: string, ref?: string) {
  const c = pancake();
  if (!c || (ref !== undefined && !validRef(ref))) return [];
  const q = db
    .from("waffo_orders")
    .select(
      "ref,email,product,credits,cents,state,remaining,review_reason,created_at",
    )
    .match({ owner, store: c.store, mode: c.mode });
  const { data, error } = await (ref ? q.eq("ref", ref) : q)
    .order("created_at", { ascending: false })
    .limit(10);
  check(!error && data);
  return Promise.all(
    data.map(async (row: Order) => {
      let state =
        row.state === "refunded"
          ? "Fully refunded"
          : row.state === "review"
            ? (row.review_reason === "partial_refund"
                ? "Partial refund"
                : row.review_reason === "refund_unconfirmed"
                  ? "Refund under verification"
                  : "Chargeback") +
              " · " +
              row.remaining +
              " credits reserved for review"
            : row.state === "credited"
              ? "Credits delivered"
              : "Awaiting verified payment";
      if (ref && row.state === "pending") {
        const remote = await lookup(c, row).catch(() => null);
        if (remote?.status === "completed")
          state = "Order completed · awaiting verified delivery";
        if (remote?.status === "canceled") state = "Canceled";
      }
      return {
        request: row.ref,
        date: row.created_at.slice(0, 10),
        credits: row.credits,
        state: "Waffo " + c.mode + " · " + state,
      };
    }),
  );
}
type Payload = {
  sessionId?: string;
  status?: string;
  orderId: string;
  paymentId: string;
  orderMerchantExternalId?: string;
  orderMetadata: { reference: string };
  buyerEmail: string;
  currency: string;
  orderStatus: string;
  paymentStatus: string;
  chargedAmount: string;
  listPrice: {
    subtotal: string;
    total: string;
    taxAmount: string;
    discountAmount?: string;
    listTotal?: string;
  };
  refundStatus?: string;
  refundedAmount?: string;
  originalChargedAmount?: string;
  dispute?: {
    disputeId: string;
    paymentId: string;
    orderId: string | null;
    status: string;
    escalated: boolean;
  };
  chargeback?: {
    chargebackId: string | null;
    status: string | null;
    lifeCycle: string | null;
    disputedAmount: string | null;
    currency: string | null;
  };
};
function cents(s: string) {
  check(typeof s === "string" && /^\d{1,8}(\.\d{1,2})?$/.test(s));
  const [whole, fraction = ""] = s.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
function optionalCents(value?: string | null) {
  if (typeof value !== "string" || !/^\d{1,8}(\.\d{1,2})?$/.test(value))
    return null;
  return cents(value) || null;
}
export function paymentMatches(d: Payload, expected: number) {
  const price = d.listPrice;
  check(
    d.currency === "USD" &&
      d.orderStatus === "completed" &&
      d.paymentStatus === "succeeded" &&
      cents(price.subtotal) === expected &&
      cents(price.discountAmount ?? "0") === 0 &&
      cents(price.listTotal ?? price.total) === cents(price.total) &&
      cents(price.total) === expected + cents(price.taxAmount) &&
      cents(d.chargedAmount) === cents(price.total),
  );
}
export function signed(c: Config, raw: string, sig: string | null) {
  const e = verifyWebhook<Payload>(raw, sig, {
    environment: c.mode,
    toleranceMs: 45 * 60000,
  });
  check(
    e.mode === c.mode &&
      e.storeId === c.store &&
      typeof e.eventId === "string" &&
      e.eventId.length > 0 &&
      e.eventId.length <= 200,
  );
  return e;
}
export async function deliver(c: Config, e: ReturnType<typeof signed>) {
  const { data: d, eventType: kind, eventId: event } = e;
  // A complaint is informational. It cannot authorize or reverse credit.
  if (kind === "dispute.created" || kind === "dispute.updated") {
    const complaint = d.dispute;
    check(
      complaint &&
        safeId(complaint.paymentId, "PAY_") &&
        safeId(e.id, "DSP_") &&
        complaint.disputeId === e.id,
    );
    const { data, error } = await db
      .from("waffo_orders")
      .select("ref,remote_id")
      .match({ mode: c.mode, store: c.store, payment: complaint.paymentId })
      .single();
    check(
      !error &&
        data?.remote_id &&
        (!complaint.orderId || complaint.orderId === data.remote_id),
    );
    const logged = await db.rpc("waffo_apply", {
      p_mode: c.mode,
      p_store: c.store,
      p_ref: data.ref,
      p_order: data.remote_id,
      p_payment: complaint.paymentId,
      p_kind: kind,
      p_event: event,
      p_facts: {
        case: e.id,
        status: complaint.status,
        escalated: complaint.escalated,
        at: e.timestamp,
      },
    });
    check(!logged.error);
    return;
  }
  if (kind === "checkout.completed") {
    check(
      event === d.sessionId &&
        safeId(event, "cs_") &&
        d.status === "completed" &&
        safeId(d.orderId, "ORD_"),
    );
    const { data, error } = await db
      .from("waffo_orders")
      .select("ref")
      .match({ mode: c.mode, store: c.store, session_id: event })
      .single();
    check(!error && data);
    const link = await db.rpc("waffo_apply", {
      p_mode: c.mode,
      p_store: c.store,
      p_ref: data.ref,
      p_order: d.orderId,
      p_payment: null,
      p_kind: kind,
      p_event: event,
      p_facts: {},
    });
    check(!link.error);
    return;
  }
  if (
    ![
      "order.completed",
      "refund.succeeded",
      "refund.failed",
      "chargeback.filed",
      "chargeback.updated",
    ].includes(kind)
  )
    return;
  const ref = d.orderMetadata?.reference ?? d.orderMerchantExternalId;
  check(
    validRef(ref) &&
      (!d.orderMerchantExternalId || d.orderMerchantExternalId === ref) &&
      safeId(d.orderId, "ORD_") &&
      (safeId(d.paymentId, "PAY_") ||
        (kind.startsWith("chargeback.") && d.paymentId == null)),
  );
  const scope = { mode: c.mode, store: c.store, ref };
  const prior = await db
    .from("waffo_events")
    .select("ref")
    .match({ ...scope, kind, event })
    .maybeSingle();
  check(!prior.error);
  if (prior.data && kind !== "order.completed") return;
  const { data: row, error } = await db
    .from("waffo_orders")
    .select("*")
    .match(scope)
    .single();
  check(!error && row);
  let facts: Record<string, unknown>;
  if (kind === "order.completed") {
    check(
      safeId(row.session_id, "cs_") &&
        row.owner &&
        event === d.paymentId &&
        d.buyerEmail.toLowerCase() === row.email &&
        d.orderMerchantExternalId === ref &&
        d.orderMetadata.reference === ref,
    );
    paymentMatches(d, row.cents);
    const charged = cents(d.chargedAmount);
    if (prior.data) {
      check(
        row.remote_id === d.orderId &&
          row.payment === d.paymentId &&
          row.charged_cents === charged,
      );
      return;
    }
    const remote = await lookup(c, row);
    const succeeded = remote?.payments.filter((p) => p.status === "succeeded");
    const payment = succeeded?.[0];
    check(
      remote?.id === d.orderId &&
        remote.status === "completed" &&
        succeeded?.length === 1 &&
        payment?.id === d.paymentId &&
        payment.orderId === remote.id &&
        payment.orderMerchantExternalId === ref,
    );
    for (const snapshot of [remote.priceSnapshot, payment.snapshotAmountDetails]) {
      check(
        snapshot.currency === "USD" &&
          cents(snapshot.subtotal) === row.cents &&
          cents(snapshot.taxAmount) === cents(d.listPrice.taxAmount) &&
          cents(snapshot.total) === charged,
      );
    }
    check(
      Array.isArray(payment.refunds) &&
        typeof payment.refundStatus === "string" &&
        payment.refundStatus.length > 0 &&
        (payment.refundStatus === "none") ===
          !payment.refunds.some((r) => r.status === "succeeded"),
    );
    // If GraphQL already sees refunds, wait for their signed facts. Otherwise
    // a delayed payment could be granted while a refund is still in transit.
    for (const refund of payment.refunds) {
      if (refund.status === "failed") continue;
      check(refund.status === "succeeded" && safeId(refund.id));
      const recorded = await db
        .from("waffo_events")
        .select("ref")
        .match({ ...scope, kind: "refund.succeeded", event: refund.id })
        .maybeSingle();
      check(!recorded.error && recorded.data);
    }
    facts = { charged };
  } else if (kind.startsWith("refund.")) {
    check(e.id === event && safeId(event) && d.refundStatus === kind.slice(7));
    // Never use deprecated amount, requested amount or tax-included list total.
    facts = {
      currency: d.currency,
      refund: d.currency === "USD" ? optionalCents(d.refundedAmount) : null,
      original:
        d.currency === "USD" ? optionalCents(d.originalChargedAmount) : null,
      at: e.timestamp,
    };
  } else {
    const cb = d.chargeback;
    check(
      safeId(e.id, "CHB_") &&
        (!cb?.chargebackId || cb.chargebackId === e.id) &&
        Number.isFinite(Date.parse(e.timestamp)),
    );
    facts = {
      case: e.id,
      status: cb?.status ?? null,
      cycle: cb?.lifeCycle ?? null,
      at: e.timestamp,
      currency: cb?.currency ?? null,
      disputed: optionalCents(cb?.disputedAmount),
    };
  }
  const applied = await db.rpc("waffo_apply", {
    p_mode: c.mode,
    p_store: c.store,
    p_ref: ref,
    p_order: d.orderId,
    p_payment: d.paymentId ?? null,
    p_kind: kind,
    p_event: event,
    p_facts: facts,
  });
  check(!applied.error);
}
