import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
const resolve = createRequire(import.meta.url);
const read = (f) => readFileSync(f, "utf8");
// Transpile the real handlers, injecting only their boundaries. No network or live environment.
function load(
  file,
  mocks = {},
  network = () => assert.fail("Network call"),
  config = env,
) {
  const js = ts.transpileModule(read(file), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;
  const out = {};
  new Function("exports", "require", "fetch", "process", js)(
    out,
    (id) => {
      if (Object.hasOwn(mocks, id)) return mocks[id];
      if (["crypto", "next/server"].includes(id)) return resolve(id);
      throw Error("Unexpected dependency " + id);
    },
    network,
    { env: config },
  );
  return out;
}
const env = {
  LTX_VERIFIED_LEDGER: "enabled",
  FAL_KEY: "stale",
  CREEM_API_KEY: "stale",
  CREEM_WEBHOOK_SECRET: "mock",
  NEXT_PUBLIC_CREEM_PACK_S_ID: "pack",
  NEXT_PUBLIC_CREEM_STARTER_ID: "sub",
};
const pricing = load("lib/pricing.ts");
const service = load("lib/service.ts", { "./pricing": pricing });
const cost = load("lib/credit-cost.ts", {
  "server-only": {},
  "./generation-options": load("lib/generation-options.ts"),
});
const graph = load("lib/local-graph.ts");
const route = (name, mocks) => load("app/api/" + name + "/route.ts", mocks);
const db = (client) => ({
  "@supabase/supabase-js": { createClient: () => client },
});
const auth = {
  "@/auth": { auth: async () => ({ user: { email: "test@example.invalid" } }) },
};
const contract = load("lib/creem-contract.ts");
const base = {
  "@/lib/creem-contract": contract,
  ...auth,
  ...db({}),
  "@/lib/service": service,
  "@/lib/creem": {},
  "@/lib/jobs": {},
  "@/lib/stills": {},
  "@/lib/fal": {},
  "@/lib/pricing": pricing,
  "@/lib/credits": cost,
};
test("paused routes short circuit before auth, body, storage, credit, checkout and inference", async () => {
  let calls = 0;
  const forbidden = () => {
    calls++;
    throw Error("Blocked");
  };
  const mocks = {
    ...base,
    ...db({ from: forbidden, storage: { from: forbidden } }),
    "@/auth": { auth: forbidden },
    "@/lib/credits": { ...cost, tryDeductCredits: forbidden },
    "@/lib/fal": { submitI2V: forbidden },
  };
  for (const name of [
    "usage/check",
    "generate",
    "upload",
    "suggest-prompts",
    "enhance-prompt",
    "checkout",
    "test-creem",
    "test-creem-api",
  ]) {
    const handler = route(name, mocks);
    for (const method of ["GET", "POST"])
      if (handler[method])
        assert.equal(
          (await handler[method]({ json: forbidden, formData: forbidden }))
            .status,
          503,
        );
  }
  assert.equal(calls, 0);
});
test("balance reads never initialize welcome credits, history and completed media stay readable", async () => {
  const item = {
    id: "1",
    status: "completed",
    video_url: "https://example.invalid/clip",
  };
  const chain = {
    select() {
      return this;
    },
    eq(col, val) {
      if (col === "user_id") assert.equal(val, "test@example.invalid");
      return this;
    },
    order() {
      return this;
    },
    limit() {
      return { data: [item] };
    },
    maybeSingle() {
      return { data: { balance: 37 } };
    },
    single() {
      return { data: item };
    },
  };
  const client = db({ from: () => chain });
  const credits = load("lib/credits.ts", {
    ...client,
    "server-only": {},
    "./credits-constants": { WELCOME_CREDITS: 0 },
    "./credit-cost": cost,
  });
  const mocks = { ...base, ...client, "@/lib/credits": credits };
  assert.equal(
    (await (await route("credits/balance", mocks).GET()).json()).balance,
    37,
  );
  assert.equal(
    (
      await (
        await route("generations", mocks).GET({ url: "http://localhost" })
      ).json()
    ).items[0].videoUrl,
    item.video_url,
  );
  assert.equal(
    (
      await (
        await route("generate/[id]", mocks).GET(
          {},
          { params: Promise.resolve({ id: "1" }) },
        )
      ).json()
    ).videoUrl,
    item.video_url,
  );
});
for (const family of ["2.3", "2.5"])
  test(
    family +
      " preset updates widget and nested nodes without changing the original",
    () => {
      const source = JSON.parse(
        read(
          "public/example_workflows/ltx" + family.replace(".", "") + ".json",
        ),
      );
      const configured = graph.configure(source, family, "test motion", 3, 73);
      const sub = configured.definitions.subgraphs[0];
      const values = configured.nodes.find(
        (n) => n.type === sub.id,
      ).widgets_values;
      assert.deepEqual(
        values.slice(0, 7),
        family === "2.3"
          ? ["test motion", false, 1280, 720, 3, 24, 73]
          : ["test motion", false, 3, 1280, 720, 73, 24],
      );
      assert.equal(
        sub.nodes.find((n) => n.title === "Duration").widgets_values[0],
        3,
      );
      assert.equal(
        sub.nodes.find((n) => n.title === "Prompt").widgets_values[0],
        "test motion",
      );
      assert.equal(
        source.definitions.subgraphs[0].nodes.find(
          (n) => n.title === "Duration",
        ).widgets_values[0],
        5,
      );
      const outer = configured.nodes.find((n) => n.type === sub.id);
      const image = configured.nodes.find((n) => n.type === "LoadImage");
      assert.equal(image.widgets_values[0], "red-cup.png");
      if (family === "2.3") {
        assert.equal(image.widgets_values_named.image, "red-cup.png");
        assert.deepEqual(Object.values(outer.widgets_values_named), values);
        for (const n of sub.nodes.filter(
          (n) =>
            [
              "Prompt",
              "Duration",
              "Frame Rate",
              "Boolean (Enable Prompt Enhance)",
            ].includes(n.title) || n.type === "RandomNoise",
        ))
          assert.deepEqual(
            Object.values(n.widgets_values_named),
            n.widgets_values,
          );
      }
      const ids = new Set([
        sub.inputNode.id,
        sub.outputNode.id,
        ...sub.nodes.map((n) => n.id),
      ]);
      for (const link of sub.links)
        assert.ok(ids.has(link.origin_id) && ids.has(link.target_id));
      for (const [, from, , to] of configured.links)
        assert.ok(
          [from, to].every((id) => configured.nodes.some((n) => n.id === id)),
        );
      const report = graph.inspectGraph(configured);
      assert.deepEqual(
        report.files.map((f) => f.name).sort(),
        values.slice(7).sort(),
      );
      assert.ok(
        report.files.every(
          (f) => f.listed === null && f.dir !== "verify loader",
        ),
      );
      const models = sub.nodes.flatMap((n) => n.properties.models ?? []);
      for (const f of report.files)
        assert.ok(
          models.some((m) => m.name === f.name && m.directory === f.dir),
          f.name,
        );
      assert.ok(!JSON.stringify(report).includes("test motion"));
      assert.ok(
        report.files.some(
          (f) =>
            f.dir === (family === "2.3" ? "checkpoints" : "diffusion_models"),
        ),
      );
      assert.equal(report.warnings.length, 0);
      assert.throws(() => graph.configure(source, family, "", 5, 1));
      assert.throws(() =>
        graph.configure(source, family === "2.3" ? "2.5" : "2.3", "ok", 5, 1),
      );
    },
  );
test("API graph, filename-only inventory and invalid inputs", () => {
  const api = {
    prompt: {
      1: {
        class_type: "UNETLoader",
        inputs: { unet_name: "/private/path/ltx-2.5.safetensors" },
      },
      2: { class_type: "CLIPLoader", inputs: { clip_name: "gemma_3.gguf" } },
      3: { class_type: "UnknownNode", inputs: { text: "secret" } },
    },
  };
  const r = graph.inspectGraph(api);
  assert.equal(r.files[0].listed, null);
  assert.equal(r.files[0].name, "ltx-2.5.safetensors");
  assert.ok(r.warnings.length);
  assert.ok(!JSON.stringify(r).includes("private"));
  assert.ok(!JSON.stringify(r).includes("secret"));
  assert.deepEqual(
    graph.inspectGraph(api, "gemma_3.gguf").files.map((f) => f.listed),
    [false, true],
  );
  for (const bad of [
    null,
    {},
    [],
    { nodes: [null] },
    { nodes: Array(3001).fill({ type: "x" }) },
  ])
    assert.throws(() => graph.inspectGraph(bad));
});
test("all selectable settings cost at least six credits", () => {
  const quotes = cost.MODELS.flatMap((m) =>
    cost.resolutionsForModel(m.key).flatMap((resolution) =>
      cost.aspectsForModel(m.key).flatMap((aspect) =>
        cost.ALLOWED_DURATIONS.map((durationSeconds) =>
          cost.creditCostFor({
            model: m.key,
            resolution,
            aspect,
            durationSeconds,
            fps: 25,
          }),
        ),
      ),
    ),
  );
  assert.equal(Math.min(...quotes), 6);
  assert.deepEqual(Object.values(cost.browserQuotes()).sort(), quotes.sort());
});
test("aggregate conversion events are opt-in, de-duplicated and omit local keys", () => {
  const { track } = load("lib/events.ts");
  const map = new Map(),
    events = [];
  const localStorage = {
    getItem: (k) => map.get(k),
    setItem: (k, v) => map.set(k, v),
  };
  const location = { hostname: "localhost" };
  Object.assign(globalThis, {
    location,
    localStorage,
    window: { gtag: (...args) => events.push(args) },
  });
  try {
    track("credits_received", {}, "private-ref");
    location.hostname = "ltxworkflow.com";
    track("credits_received", {}, "private-ref");
    assert.equal(events.length, 0);
    map.set("ltx-analytics", "yes");
    for (let i = 0; i < 2; i++)
      track("credits_received", { kind: "pack" }, "private-ref");
    assert.deepEqual(events, [["event", "credits_received", { kind: "pack" }]]);
  } finally {
    for (const name of ["location", "localStorage", "window"])
      delete globalThis[name];
  }
});

test("sales alone, credentials alone and missing inference key cannot open either service", async () => {
  const before = { ...env };
  try {
    for (const [online, sales, key] of [
      ["", "", "old"],
      ["", "enabled", "old"],
      ["enabled", "", ""],
      ["enabled", "enabled", ""],
    ]) {
      Object.assign(env, {
        LTX_PAID_ONLINE: online,
        LTX_NEW_SALES: sales,
        FAL_KEY: key,
      });
      assert.equal(service.online(), false);
      assert.equal(service.checkout(), false);
      for (const name of [
        "generate",
        "upload",
        "checkout",
        "usage/check",
        "enhance-prompt",
        "suggest-prompts",
      ]) {
        const r = route(name, base);
        assert.equal((await (r.POST ?? r.GET)({})).status, 503);
      }
    }
  } finally {
    delete env.LTX_NEW_SALES;
    delete env.LTX_PAID_ONLINE;
    Object.assign(env, before);
  }
});

// Synthetic PostgREST boundary. SQL locking and role checks run separately in ledger_pg.py.
function fixture(scenario = "ok") {
  const cfg = {
    CREEM_WALLET_V1: "enabled",
    CREEM_WEBHOOK_SECRET: "secret",
    CREEM_STORE_ID: "s",
    CREEM_API_KEY: "creem_mock",
    CREEM_DELIVERY_VERIFIED: "enabled",
    CREEM_DELIVERY_FROM: "2026-01-01T00:00:00Z",
    LTX_SWEEP_SECRET: "x".repeat(32),
    GOOGLE_CLIENT_ID: "mock",
    GOOGLE_CLIENT_SECRET: "mock",
    AUTH_SECRET: "mock",
    LTX_REVIEWED_IMAGES: "enabled",
    LTX_REVIEW_USERS: "uid",
    LTX_REVIEW_PRODUCTS: "prod_PACK_S,prod_PRO",
    LTX_REVIEW_UNTIL:
      new Date(Date.now() + 3600000).toISOString().slice(0, 19) + "Z",
    LTX_PAID_ONLINE: "enabled",
    LTX_NEW_SALES: "enabled",
    FAL_KEY: "mock",
    NEXT_PUBLIC_SUPABASE_URL: "mock",
    SUPABASE_SERVICE_ROLE_KEY: "mock",
  };
  for (const key of ["PACK_S", "PACK_M", "PACK_L", "STARTER", "PRO", "STUDIO"])
    cfg["NEXT_PUBLIC_CREEM_" + key + "_ID"] = "prod_" + key;
  const user = {
    id: "uid",
    email: "test@example.invalid",
    billingVerified: true,
  };
  const row = {
    owner: user.id,
    account: "cca_1",
    customer: "cust_1",
    store: "s",
    held: false,
  };
  let failReceipt = scenario === "receipt retry";
  const events = new Map(),
    rows = new Map(),
    calls = [];
  const saved = [],
    remote = { status: "pending" };
  let bound = scenario !== "new";
  const client = {
    from(table) {
      const where = {};
      let insert, patch;
      return {
        select() {
          return this;
        },
        eq(k, v) {
          where[k] = v;
          return this;
        },
        order() {
          return this;
        },
        gt() {
          return this;
        },
        limit() {
          if (table === "creem_orders" || table === "creem_events")
            return {
              data: (table === "creem_orders"
                ? saved
                : [...events.values()]
              ).filter((o) =>
                Object.entries(where).every(([k, v]) => o[k] === v),
              ),
            };
          return { data: [{}] };
        },
        insert(v) {
          if (table === "creem_orders") {
            saved.push({ ...v, created_at: new Date().toISOString() });
            return {};
          }
          if (table === "creem_bindings") {
            bound = true;
            Object.assign(row, v);
          }
          insert = v;
          return this;
        },
        update(v) {
          patch = v;
          return this;
        },
        upsert(v) {
          assert.equal(table, "creem_events");
          if (failReceipt) {
            failReceipt = false;
            return { error: true };
          }
          if (!events.has(v.id)) events.set(v.id, v);
          return {};
        },
        maybeSingle() {
          if (table === "creem_events") return { data: this.limit().data[0] };
          return this.single();
        },
        single() {
          if (table === "creem_bindings")
            return {
              data:
                !bound || (where.customer && where.customer !== row.customer)
                  ? null
                  : row,
            };
          if (table === "reviewed_stills")
            return { data: scenario === "unapproved" ? null : {} };
          assert.equal(table, "generations");
          if (insert) {
            if (rows.has(insert.id)) return { error: true };
            rows.set(insert.id, insert);
            return { data: insert };
          }
          const old = rows.get(where.id);
          if (!old || Object.keys(where).some((k) => where[k] !== old[k]))
            return { data: null };
          const data = { ...old, ...patch };
          rows.set(data.id, data);
          return { data };
        },
      };
    },
  };
  let debit;
  const network = async (url, opts) => {
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    const path = url.replace("https://api.creem.io/v1/", "");
    calls.push({ path, body });
    const ok = (v) => Response.json(v);
    if (path === "customers" || path.startsWith("customers?"))
      return ok({
        mode: "prod",
        id: row.customer,
        email: user.email,
        external_id: scenario === "wrong owner" ? "other" : user.id,
      });
    if (
      path === "customer-credits/accounts" ||
      path === "customer-credits/accounts/cca_1"
    )
      return ok({
        id: row.account,
        store_id: scenario === "wrong store" ? "other" : "s",
        customer_id: row.customer,
        name: "generation",
        unit_label: "credits",
        status: scenario === "frozen" ? "frozen" : "active",
      });
    if (path.endsWith("/balance"))
      return ok({ balance: scenario === "empty" ? "5" : "60" });
    if (path === "moderation/prompt") {
      if (scenario === "timeout") throw Error("timeout");
      return ok({
        ...body,
        id: "mod_" + calls.length,
        object: "moderation_result",
        decision: ["deny", "flag", "bogus"].includes(scenario)
          ? scenario
          : "allow",
        prompt: scenario === "mismatch" ? "other" : body.prompt,
        store_id: scenario === "bad mod" ? "other" : "s",
      });
    }
    const tx = (id, side) => ({
      id,
      store_id: "s",
      entries: [
        {
          transaction_id: id,
          account_id: row.account,
          side,
          amount: body?.amount ?? "6",
        },
      ],
    });
    if (path.endsWith("/debit")) {
      if (scenario === "insufficient")
        return Response.json(
          { error: { code: "insufficient_balance" } },
          { status: 422 },
        );
      debit = { ...tx("cct_d", "debit"), ...body };
      if (scenario === "lost debit") throw Error();
      return ok(scenario === "invalid debit" ? {} : debit);
    }
    if (path.startsWith("customer-credits/transactions?"))
      return ok({ data: [debit] });
    if (path.endsWith("/reverse")) {
      if (
        scenario === "lost reversal" &&
        calls.filter((c) => c.path.endsWith("/reverse")).length === 1
      )
        throw Error();
      return ok({ ...tx("cct_r", "credit"), reversal_of: body.transaction_id });
    }
    if (path.startsWith("https://queue.fal.run/")) {
      if (path.endsWith("/status"))
        return ok({
          request_id: scenario === "other request" ? "other" : "job",
          error: scenario === "completed error" ? "rejected" : null,
          status: ["async", "lost reversal"].includes(scenario)
            ? "ERROR"
            : "COMPLETED",
        });
      if (!body) return ok({ video: { url: "https://v3.fal.media/clip.mp4" } });
      if (scenario === "lost submit") throw Error();
      if (scenario === "rejected") return new Response(null, { status: 422 });
      return ok({
        request_id: "job",
        status_url: "https://queue.fal.run/requests/job/status",
        response_url: "https://queue.fal.run/requests/job",
      });
    }
    if (path === "products/prod_PRO")
      return ok({
        mode: "prod",
        id: "prod_PRO",
        price: 2499,
        currency: "USD",
        billing_type: "recurring",
        billing_period: "every-month",
        recurring_interval: "month",
        recurring_interval_count: 1,
        status: "active",
        features: [
          {
            type: "customerCredits",
            customer_credits: {
              amount: "380",
              unit_label: "credits",
              requires_moderation: true,
              resets_each_period:
                scenario === "missing reset" ? undefined : scenario === "reset",
              bucket_name: scenario === "wrong bucket" ? "default" : null,
            },
          },
        ],
      });
    if (path === "products/prod_PACK_S")
      return ok({
        mode: "prod",
        id: "prod_PACK_S",
        price: 499,
        currency: "USD",
        billing_type: "onetime",
        billing_period: "once",
        status: "active",
        features:
          scenario === "no delivery"
            ? []
            : [
                {
                  type: "customerCredits",
                  customer_credits: {
                    amount: "60",
                    unit_label: "credits",
                    requires_moderation: true,
                    resets_each_period:
                      scenario === "missing reset"
                        ? undefined
                        : scenario === "reset",
                    bucket_name: scenario === "wrong bucket" ? "default" : null,
                  },
                },
              ],
      });
    if (path === "checkouts?checkout_id=ch_1")
      return ok({
        id: "ch_1",
        mode: "prod",
        customer: "cust_1",
        product: "prod_PACK_S",
        request_id: saved[0]?.request_id,
        ...remote,
      });
    if (path === "checkouts")
      return ok({
        id: "ch_1",
        request_id: body.request_id,
        mode: "prod",
        customer: scenario === "pending" ? undefined : body.customer,
        ...(scenario === "pending"
          ? { status: "pending", metadata: body.metadata }
          : {}),
        product: body.product_id,
        ...remote.createOverride,
        checkout_url: "https://creem.io/checkout",
      });
    if (path === "customers/billing")
      return ok({
        customer_portal_link: "https://creem.io/portal",
        expires_at: new Date(Date.now() + 60000).toISOString(),
      });
    throw Error("Unexpected request");
  };
  const libModule = (name, m = {}) =>
    load(
      "lib/" + name + ".ts",
      { "server-only": {}, "./creem-contract": contract, ...m },
      network,
      cfg,
    );
  const price = libModule("pricing"),
    svc = libModule("service", { "./pricing": price });
  const creem = libModule("creem", { ...db(client), "./service": svc });
  const stills = libModule("stills", { "./creem": creem });
  const fal = libModule("fal", { "./credit-cost": cost, "./service": svc });
  const jobs = libModule("jobs", {
    "./service": svc,
    "./creem": creem,
    "./stills": stills,
    "./fal": fal,
  });
  const handler = (name) =>
    load(
      "app/api/" + name + "/route.ts",
      {
        ...base,
        "@/auth": { auth: async () => ({ user }) },
        "@/lib/creem": creem,
        "@/lib/service": svc,
        "@/lib/pricing": price,
        "@/lib/jobs": jobs,
        "@/lib/stills": stills,
      },
      network,
      cfg,
    );
  const post = handler("generate").POST;
  const id = crypto.randomUUID();
  const request = (key = id, extra = {}) =>
    post(
      new Request(creem.site + "/api/generate", {
        method: "POST",
        headers: { origin: creem.site, "idempotency-key": key },
        body: JSON.stringify({
          mode: "i2v",
          model: "ltx-2.3-fast",
          image_url: "data:image/png;base64,AAAA",
          duration_seconds: 6,
          ...extra,
        }),
      }),
    );
  const matching = (end) => calls.filter((c) => c.path.endsWith(end));
  return {
    id,
    request,
    rows,
    events,
    calls,
    matching,
    user,
    handler,
    saved,
    remote,
    price,
    orders: libModule("orders", { "./creem": creem, "./service": svc }),
    creem,
    jobs,
    cfg,
    svc,
  };
}
test("actual fallback prompt, single debit and submission under replay, asynchronous success", async () => {
  const f = fixture();
  await Promise.all([f.request(), f.request()]);
  const [mod] = f.matching("/prompt"),
    [debit] = f.matching("/debit"),
    [submit] = f.matching("/fast");
  assert.equal(f.matching("/debit").length, 1);
  assert.equal(f.matching("/fast").length, 1);
  assert.equal(mod.body.prompt, submit.body.prompt);
  assert.equal(submit.body.enable_safety_checker, true);
  assert.deepEqual(debit.body, {
    amount: "6",
    moderation_id: f.rows.get(f.id).moderation_id,
    idempotency_key: "debit_" + f.id,
    reference: "gen:" + f.id,
  });
  assert.equal((await f.jobs.reconcile(f.rows.get(f.id))).phase, "completed");
  assert.equal((await f.request(f.id, { prompt: "changed" })).status, 409);
});
for (const scenario of [
  "wrong owner",
  "wrong store",
  "frozen",
  "empty",
  "unapproved",
  "deny",
  "flag",
  "bogus",
  "timeout",
  "mismatch",
  "bad mod",
  "invalid debit",
  "insufficient",
  "lost debit",
]) {
  test("fail closed: " + scenario, async () => {
    const f = fixture(scenario);
    assert.ok((await f.request()).status >= 400);
    assert.equal(f.matching("/fast").length, 0);
    if (!["invalid debit", "insufficient", "lost debit"].includes(scenario))
      assert.equal(f.matching("/debit").length, 0);
    if (scenario === "lost debit") {
      const j = await f.jobs.reconcile({
        ...f.rows.get(f.id),
        created_at: "2000-01-01",
      });
      assert.equal(j.reversal_id, "cct_r");
    }
  });
}
for (const scenario of [
  "rejected",
  "async",
  "completed error",
  "lost reversal",
  "lost submit",
]) {
  test("provider settlement: " + scenario, async () => {
    const f = fixture(scenario);
    await f.request();
    if (scenario === "lost reversal")
      await assert.rejects(f.jobs.reconcile(f.rows.get(f.id)));
    const row = await f.jobs.reconcile(f.rows.get(f.id));
    if (scenario === "lost submit") {
      assert.equal(row.phase, "submitting");
      await f.request();
      assert.equal(f.matching("/fast").length, 1);
      assert.equal(f.matching("/reverse").length, 0);
    } else {
      assert.equal(row.reversal_id, "cct_r");
      assert.equal(row.credits_charged, 0);
      for (const c of f.matching("/reverse"))
        assert.deepEqual(c.body, { transaction_id: "cct_d" });
      await f.request(crypto.randomUUID(), { prompt: "new attempt" });
      assert.equal(f.matching("/prompt").length, 2);
    }
  });
}
test("verified purchase and portal binding, delivery and credential gates", async () => {
  for (const scenario of [
    "ok",
    "no delivery",
    "missing reset",
    "wrong bucket",
    "reset",
    "wrong owner",
    "wrong store",
  ]) {
    const f = fixture(scenario);
    const req = () =>
      new Request(f.creem.site + "/api/checkout?productId=prod_PACK_S", {
        method: "POST",
        headers: { origin: f.creem.site },
      });
    assert.equal(
      (await f.handler("checkout").POST(req())).status,
      ["ok", "missing reset"].includes(scenario) ? 303 : 503,
    );
    if (["ok", "missing reset"].includes(scenario)) {
      assert.deepEqual(f.matching("checkouts")[0].body.customer, {
        id: "cust_1",
      });
      assert.equal(
        (await f.handler("billing").POST(req())).headers.get("location"),
        "https://creem.io/portal",
      );
      f.user.billingVerified = false;
      assert.equal((await f.request()).status, 401);
      await f.handler("billing").POST(req());
      assert.equal(f.matching("customers/billing").length, 1);
      f.cfg.CREEM_API_KEY = "";
      assert.equal(f.svc.online(), false);
    } else assert.equal(f.matching("checkouts").length, 0);
  }
});
test("raw signed events are receipts only, duplicated, old and unmapped deliveries", async () => {
  const f = fixture("receipt retry");
  const hook = f.handler("webhooks/creem").POST;
  const send = async (kind, obj = {}, at = Date.now(), bad = false) => {
    const body = JSON.stringify({
      eventType: kind,
      created_at: at,
      id: "evt_" + kind.replace(".", "_"),
      object: {
        id: "obj",
        mode: "prod",
        customer: "cust_1",
        product: "prod_PACK_S",
        order: { amount: 499, status: "paid", currency: "USD" },
        ...obj,
      },
    });
    const signature = createHmac("sha256", "secret").update(body).digest("hex");
    return (
      await hook(
        new Request("https://example.invalid", {
          method: "POST",
          body: bad ? body + " " : body,
          headers: { "creem-signature": signature },
        }),
      )
    ).status;
  };
  assert.equal(await send("checkout.completed", {}, Date.now(), true), 401);
  assert.equal(
    await send("credits.granted", {
      mode: "test",
      object: "customer_credits_grant",
      account_id: "cca_1",
      customer_id: "cust_1",
      bucket_name: "generation",
      unit_label: "credits",
      amount_minor_units: "60",
    }),
    503,
  );
  assert.equal(await send("checkout.completed"), 503);
  assert.equal(f.events.size, 0);
  for (const mismatch of [
    { amount: 1 },
    { amount_paid: 1 },
    { currency: "EUR" },
    { product: "prod_PACK_L" },
    { customer: "cust_other" },
  ]) {
    const order = { amount: 499, status: "paid", currency: "USD", ...mismatch };
    assert.equal(await send("checkout.completed", { order }), 503);
  }
  assert.equal(await send("checkout.completed", {}, 1), 503);
  assert.equal(await send("checkout.completed", { product: "legacy" }), 503);
  assert.equal(await send("checkout.completed", { customer: "cust_2" }), 503);
  for (let i = 0; i < 2; i++) {
    assert.equal(await send("checkout.completed"), 200);
    assert.equal(
      await send("subscription.paid", {
        product: "prod_PRO",
        last_transaction: { status: "paid", amount: 2499 },
      }),
      200,
    );
    assert.equal(
      await send("credits.granted", {
        object: "customer_credits_grant",
        account_id: "cca_1",
        customer_id: "cust_1",
        bucket_name: "generation",
        unit_label: "credits",
        amount_minor_units: "60",
      }),
      200,
    );
  }
  assert.equal(f.events.size, 3);
  assert.equal(f.calls.length, 0);
  f.cfg.CREEM_DELIVERY_VERIFIED = "";
  assert.equal(await send("checkout.completed"), 503);
});
test("first checkout creates an empty generation account with trusted external ID", async () => {
  const f = fixture("new");
  const r = await f.handler("checkout").POST(
    new Request(f.creem.site + "/api/checkout?productId=prod_PACK_S", {
      method: "POST",
      headers: { origin: f.creem.site },
    }),
  );
  assert.equal(r.status, 303);
  assert.deepEqual(f.matching("customers")[0].body, {
    email: f.user.email,
    external_id: f.user.id,
  });
  assert.deepEqual(f.matching("/accounts")[0].body, {
    customer_id: "cust_1",
    name: "generation",
    unit_label: "credits",
  });
});
test("no URL substitution, unreviewed model or late frame, exact prompt and fresh moderation", async () => {
  const f = fixture();
  for (const body of [
    { image_url: "https://example.invalid" },
    { end_image_url: "https://example.invalid" },
    { model: "ltx-2.5-pro" },
    { mode: "t2i" },
  ])
    assert.ok((await f.request(f.id, body)).status >= 400);
  assert.equal(f.calls.length, 0);
  await f.request(f.id, { prompt: "  leaves moving  " });
  assert.equal(f.matching("/prompt")[0].body.prompt, "leaves moving");
  assert.equal(f.matching("/fast")[0].body.prompt, "leaves moving");
});
test("monthly checkout remains disabled, validates rollover independently and blocks foreign origins", async () => {
  for (const scenario of ["ok", "reset", "missing reset"]) {
    const f = fixture(scenario);
    const request = (origin) =>
      new Request(f.creem.site + "/api/checkout?productId=prod_PRO", {
        method: "POST",
        headers: { origin },
      });
    const handler = f.handler("checkout");
    assert.equal(
      (await handler.POST(request("https://example.invalid"))).status,
      403,
    );
    assert.equal((await handler.POST(request(f.creem.site))).status, 400);
    const validate = () =>
      f.creem.product(f.price.findTierByProductId("prod_PRO"));
    if (scenario === "ok") await validate();
    else await assert.rejects(validate());
  }
});
test("upload authorization and image approval are independent gates", async () => {
  for (const [scenario, status] of [
    ["ok", 200],
    ["empty", 402],
    ["unapproved", 403],
  ]) {
    const f = fixture(scenario);
    const body = new FormData();
    body.set("file", new File(["mock"], "still.png", { type: "image/png" }));
    const response = await f.handler("upload").POST(
      new Request(f.creem.site + "/api/upload", {
        method: "POST",
        headers: { origin: f.creem.site },
        body,
      }),
    );
    assert.equal(response.status, status);
    assert.equal(f.matching("/fast").length, 0);
  }
});
test("new model paths require opt-in and never send an expanded prompt", async () => {
  for (const model of [
    "ltx-2.3-pro",
    "ltx-2.3-22b",
    "ltx-2.3-22b-distilled",
    "ltx-2.5-fast",
    "ltx-2.5-pro",
  ]) {
    const f = fixture();
    assert.equal((await f.request(f.id, { model })).status, 400);
    f.cfg.LTX_REVIEWED_MODELS = model;
    const r = await f.request(f.id, { model, prompt: "moving water" });
    const submits = f.calls.filter((c) =>
      c.path.startsWith("https://queue.fal.run/"),
    );
    if (model.startsWith("ltx-2.5")) {
      assert.equal(r.status, 400);
      assert.equal(f.calls.length, 0);
      continue;
    }
    assert.equal(r.status, 200);
    assert.equal(submits.length, 1);
    assert.equal(submits[0].body.enable_safety_checker, true);
    assert.equal(submits[0].body.prompt, f.matching("/prompt")[0].body.prompt);
    assert.equal(submits[0].body.fps, 25);
    if (model.includes("22b"))
      assert.equal(submits[0].body.enable_prompt_expansion, false);
  }
});
test("mismatched poll and concurrent failures do not grant a second debit or reversal", async () => {
  const other = fixture("other request");
  await other.request();
  const j = await other.jobs.reconcile(other.rows.get(other.id));
  assert.equal(j.phase, "queued");
  assert.equal(other.matching("/reverse").length, 0);
  const f = fixture("completed error");
  await f.request();
  const job = f.rows.get(f.id);
  await Promise.allSettled([f.jobs.reconcile(job), f.jobs.reconcile(job)]);
  assert.equal(f.rows.get(f.id).phase, "failed");
  assert.equal(f.matching("/reverse").length, 1);
  await f.request();
  assert.equal(f.matching("/debit").length, 1);
  assert.equal(f.matching("/fast").length, 1);
});
test("portal cannot be selected by request parameters or a mismatched customer", async () => {
  for (const scenario of ["ok", "wrong owner", "new"]) {
    const f = fixture(scenario);
    const handler = f.handler("billing");
    const request = new Request(
      f.creem.site + "/api/billing?customer_id=cust_other",
      { method: "POST", headers: { origin: f.creem.site } },
    );
    const response = await handler.POST(request);
    if (scenario === "ok") {
      assert.deepEqual(f.matching("customers/billing")[0].body, {
        customer_id: "cust_1",
      });
      assert.equal(response.headers.get("cache-control"), "no-store");
    } else {
      assert.equal(f.matching("customers/billing").length, 0);
      assert.equal(response.headers.get("location"), f.creem.site + "/contact");
    }
  }
});
test("review scope closes access before wallet, upload, moderation or checkout", async () => {
  for (const patch of [
    { LTX_REVIEW_USERS: "" },
    { LTX_REVIEW_USERS: "another" },
    { LTX_REVIEW_USERS: "uid,*" },
    { LTX_REVIEW_PRODUCTS: "prod_unknown" },
    { LTX_REVIEW_PRODUCTS: "" },
    { LTX_REVIEW_UNTIL: "" },
    { LTX_REVIEW_UNTIL: "2000-01-01T00:00:00Z" },
    { LTX_REVIEW_UNTIL: "2099-01-01T00:00:00Z" },
    { CREEM_TEST_ENABLED: "enabled" },
    { CREEM_TEST_API_KEY: "creem_test_mock" },
    { CREEM_API_KEY: "creem_test_mock" },
  ]) {
    const f = fixture();
    Object.assign(f.cfg, patch);
    assert.equal((await f.request()).status, 503);
    for (const name of ["upload", "checkout"])
      assert.equal(
        (
          await f
            .handler(name)
            .POST(
              new Request(
                f.creem.site + "/api/" + name + "?productId=prod_PACK_S",
                { method: "POST", headers: { origin: f.creem.site } },
              ),
            )
        ).status,
        503,
      );
    assert.equal(f.calls.length, 0);
  }
});
test("reviewer cannot purchase an unlisted tier and retains portal after expiry", async () => {
  const f = fixture();
  f.cfg.LTX_REVIEW_PRODUCTS = "prod_PRO";
  const req = () =>
    new Request(f.creem.site + "/api/checkout?productId=prod_PACK_S", {
      method: "POST",
      headers: { origin: f.creem.site },
    });
  assert.equal((await f.handler("checkout").POST(req())).status, 503);
  assert.equal(f.calls.length, 0);
  f.cfg.LTX_REVIEW_UNTIL = "";
  assert.equal((await f.handler("billing").POST(req())).status, 303);
});
test("pending checkout may omit customer only with the matching owner and no order", async () => {
  const f = fixture("pending");
  const buy = () =>
    f.handler("checkout").POST(
      new Request(f.creem.site + "/api/checkout?productId=prod_PACK_S", {
        method: "POST",
        headers: { origin: f.creem.site },
      }),
    );
  for (const patch of [
    { metadata: {} },
    { metadata: { referenceId: "other" } },
    { customer: "cust_other" },
    { status: "completed" },
    { order: { status: "paid" } },
  ]) {
    f.remote.createOverride = patch;
    assert.equal((await buy()).status, 503);
  }
  assert.equal(f.saved.length, 0);
  delete f.remote.createOverride;
  assert.equal((await buy()).status, 303);
  const { states, recentOrders } = f.orders;
  const status = async () =>
    (await recentOrders(f.user, f.saved[0].request_id))[0].state;
  f.remote.customer = undefined;
  assert.equal(await status(), states.unknown);
  f.remote.metadata = { referenceId: f.user.id };
  assert.equal(await status(), states.waiting);
  f.remote.status = "expired";
  assert.equal(await status(), states.expired);
  f.remote.status = "completed";
  assert.equal(await status(), states.unknown);
});

test("sales require active generation and delivery requires a matching signed grant", async () => {
  for (const scenario of ["ok", "no delivery", "wrong store", "wrong owner"]) {
    const f = fixture(scenario);
    f.cfg.LTX_PAID_ONLINE = "disabled";
    const buy = () =>
      f.handler("checkout").POST(
        new Request(f.creem.site + "/api/checkout?productId=prod_PACK_S", {
          method: "POST",
          headers: { origin: f.creem.site },
        }),
      );
    assert.equal((await buy()).status, 503);
    f.cfg.LTX_DEFERRED_PACKS_APPROVED = "enabled";
    assert.equal((await buy()).status, 503);
    assert.equal((await f.request()).status, 503);
    assert.equal((await f.handler("upload").POST()).status, 503);
    assert.equal(f.calls.length, 0);
    f.cfg.LTX_PAID_ONLINE = "enabled";
    assert.equal((await buy()).status, scenario === "ok" ? 303 : 503);
    assert.equal(f.saved.length, scenario === "ok" ? 1 : 0);
    assert.equal(
      f.matching("/debit").length +
        f.matching("/prompt").length +
        f.matching("/fast").length,
      0,
    );
    if (scenario !== "ok") continue;
    const row = f.saved[0];
    assert.equal(row.deferred_ack, false);
    assert.equal(
      f.matching("checkouts")[0].body.success_url,
      f.creem.site + "/success?request=" + row.request_id,
    );
    const { states, recentOrders } = f.orders;
    const state = async () =>
      (await recentOrders(f.user, row.request_id))[0].state;
    f.cfg.LTX_NEW_SALES = "";
    f.cfg.LTX_REVIEW_UNTIL = "";
    assert.equal(await state(), states.waiting);
    assert.deepEqual(await recentOrders(f.user, crypto.randomUUID()), []);
    await assert.rejects(
      recentOrders({ ...f.user, id: "other" }, row.request_id),
    );
    f.remote.status = "expired";
    assert.equal(await state(), states.expired);
    f.remote.status = "failed";
    assert.equal(await state(), states.failed);
    f.remote.status = "completed";
    f.remote.order = {
      mode: "prod",
      customer: "cust_1",
      status: "paid",
      currency: "USD",
      amount: 499,
      product: "prod_PACK_S",
      id: "ord_1",
    };
    assert.equal(await state(), states.paid);
    const hook = f.handler("webhooks/creem").POST;
    async function grant(id, reference, amount = "60", reverse = false) {
      const body = JSON.stringify({
        id,
        eventType: reverse ? "credits.reversed" : "credits.granted",
        created_at: Date.now(),
        object: {
          id: "cct_" + id,
          object: reverse
            ? "customer_credits_reversal"
            : "customer_credits_grant",
          account_id: "cca_1",
          customer_id: "cust_1",
          bucket_name: "generation",
          amount_minor_units: amount,
          unit_label: "credits",
          reference,
          ...(reverse
            ? { reversed_transaction_id: "cct_good", side: "debit" }
            : {}),
        },
      });
      const signature = createHmac("sha256", "secret")
        .update(body)
        .digest("hex");
      assert.equal(
        (
          await hook(
            new Request("https://example.invalid", {
              method: "POST",
              body,
              headers: { "creem-signature": signature },
            }),
          )
        ).status,
        200,
      );
    }
    await grant("old", "ord_2");
    assert.equal(f.events.get("old").grant_reference, "ord_2");
    await grant("bad_prefix", "manual:ord_1");
    await grant("bad_suffix", "order:ord_1:extra");
    assert.equal(f.events.get("bad_prefix").grant_reference, undefined);
    assert.equal(f.events.get("bad_suffix").grant_reference, undefined);
    assert.equal(await state(), states.paid);
    await grant("good", "order:ord_1");
    await grant("good", "order:ord_1");
    for (const patch of [
      { amount_paid: 1 },
      { currency: "EUR" },
      { amount: 1 },
      { product: "prod_PACK_L" },
      { customer: "cust_other" },
      { status: "canceled" },
    ]) {
      const original = f.remote.order;
      f.remote.order = { ...original, ...patch };
      assert.notEqual(await state(), states.delivered);
      f.remote.order = original;
    }
    assert.equal(f.events.size, 4);
    assert.equal(await state(), states.delivered);
    f.remote.customer = "cust_other";
    assert.equal(await state(), states.unknown);
    f.remote.customer = "cust_1";
    await grant("rev", "ord_1", "60", true);
    assert.equal(await state(), states.review);
    assert.equal(
      f.matching("/balance").length +
        f.matching("/grant").length +
        f.matching("/debit").length,
      0,
    );
  }
});
