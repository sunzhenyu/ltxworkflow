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
    fileName: file,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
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
const noWaffo = {
  pancake: () => null,
  waffoOnline: () => false,
  waffoWallet: async () => null,
};
const base = {
  "@/lib/waffo": noWaffo,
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
    "checkout/waffo",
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
test("2.5 GGUF model pages separate manual loaders from the INT8 export", async () => {
  const { renderToStaticMarkup } = resolve("react-dom/server");
  const catalog = load("lib/models.ts");
  const common = {
    "react/jsx-runtime": resolve("react/jsx-runtime"),
    "next/link": "a",
    "@/lib/models": catalog,
  };
  const page = load("app/models/[id]/page.tsx", {
    ...common,
    "next/navigation": {},
    "@/components/SetupNotes": load("components/SetupNotes.tsx", common),
    "@/components/Nav": () => null,
    "@/components/Footer": () => null,
    "@/components/EmailSubscribe": () => null,
    "@/components/CopyFilenameButton": () => null,
  }).default;
  const render = async (id) =>
    renderToStaticMarkup(await page({ params: Promise.resolve({ id }) }));
  const files = catalog.MODELS.filter(
    (m) => catalog.familyOf(m) === "2.5" && m.filename.endsWith(".gguf"),
  );
  assert.ok(files.length >= 7);
  for (const { id, filename } of files) {
    const html = await render(id);
    const header = html.match(/<header.*?<\/header>/s)[0];
    assert.match(header, /Manual GGUF setup required/);
    assert.match(header, /Distilled INT8.*Gemma 4 INT8/);
    assert.match(header, /ltx-2-5-comfyui/);
    assert.match(header, /ltx-2-5-gguf-comfyui/);
    assert.ok(header.includes(filename.startsWith("gemma")
      ? "CLIP Loader (GGUF)" : "Unet Loader (GGUF)"));
    assert.match(html, /Compare the INT8 I2V preset/);
    assert.doesNotMatch(html, /Compare preset &amp; download JSON|I2V files &amp; export/);
  }
  for (const id of ["ltx25-distilled-int8", "ltx25-gemma4-int8"]) {
    const html = await render(id);
    assert.doesNotMatch(html, /Manual GGUF setup/);
    assert.match(html, /Compare preset &amp; download JSON/);
    assert.match(html, /I2V files &amp; export/);
  }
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
      if (family === "2.5") {
        assert.ok(sub.nodes.some((n) => n.type === "UNETLoader" &&
          n.widgets_values[0].includes("distilled-transformer-comfy-int8")));
        assert.ok(sub.nodes.some((n) => n.type === "CLIPLoader" &&
          n.widgets_values[0].includes("gemma4-12b-with-proj-ltx-2.5-comfy-int8")));
        assert.doesNotMatch(JSON.stringify(configured), /gguf/i);
      }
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
    document: { cookie: "" },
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
    for (const name of ["location", "localStorage", "window", "document"])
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
function fixture(scenario = "ok", safety = noWaffo) {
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
    "./waffo": safety,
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
test("no URL substitution, unknown model or late frame, exact prompt and fresh moderation", async () => {
  const f = fixture();
  for (const body of [
    { image_url: "https://example.invalid" },
    { end_image_url: "https://example.invalid" },
    { model: "unknown-model" },
    { model: "ltx-2.5-pro", fps: 48 },
    { model: "ltx-2.5-pro", resolution: "2160p" },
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
test("LTX 2.5 and 2.3 models work by default with exact OpenAPI schemas and optional LTX_REVIEWED_MODELS override", async () => {
  assert.deepEqual(
    cost.MODELS.slice(0, 3).map((m) => m.key),
    ["ltx-2.5-fast", "ltx-2.5-pro", "ltx-2.3-fast"],
  );
  for (const model of [
    "ltx-2.5-fast",
    "ltx-2.5-pro",
    "ltx-2.3-fast",
    "ltx-2.3-pro",
    "ltx-2.3-22b",
    "ltx-2.3-22b-distilled",
  ]) {
    const f = fixture();
    // Optional override restricts to only the listed model
    f.cfg.LTX_REVIEWED_MODELS =
      model === "ltx-2.5-fast" ? "ltx-2.3-fast" : "ltx-2.5-fast";
    assert.equal((await f.request(f.id, { model })).status, 400);
    assert.equal(f.calls.length, 0);

    // Unset override allows all supported LTX 2.5 and 2.3 models by default
    delete f.cfg.LTX_REVIEWED_MODELS;
    const r = await f.request(f.id, { model, prompt: "moving water" });
    const submits = f.calls.filter((c) =>
      c.path.startsWith("https://queue.fal.run/"),
    );
    assert.equal(r.status, 200);
    assert.equal(submits.length, 1);
    assert.equal(submits[0].body.prompt, f.matching("/prompt")[0].body.prompt);
    assert.equal(submits[0].body.fps, 25);
    if (model.startsWith("ltx-2.5")) {
      assert.ok(
        submits[0].path.startsWith(
          "https://queue.fal.run/lightricks/ltx-2.5/image-to-video/",
        ),
      );
      assert.equal(
        Object.hasOwn(submits[0].body, "enable_safety_checker"),
        false,
      );
    } else {
      assert.equal(submits[0].body.enable_safety_checker, true);
    }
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

test("without Pancake configuration the old schema needs no Waffo tables", async () => {
  const w = load("lib/waffo.ts", {
    "node:crypto": resolve("node:crypto"),
    "server-only": {},
    "./pricing": pricing,
    "./creem": { ...contract, db: { from: () => assert.fail("Waffo table access") } },
    "@waffo/pancake-ts": resolve("@waffo/pancake-ts"),
  });
  assert.deepEqual(await w.packsFor("existing"), []);
  assert.deepEqual(await w.waffoOrders("existing"), []);
  assert.equal(await w.waffoWallet("existing"), null);
  assert.equal(w.waffoOnline("existing"), false);
  const webhook = route("webhooks/waffo/[mode]", { "@/lib/waffo": w });
  for (const mode of ["prod", "test"]) {
    const result = await webhook.POST({}, { params: Promise.resolve({ mode }) });
    assert.equal(result.status, 404);
  }
});

test("Pancake SDK checkout, RSA delivery, GraphQL binding and fail-closed routing", async () => {
  const sdk = resolve("@waffo/pancake-ts");
  const crypto = resolve("node:crypto");
  const keys = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const id = "a".repeat(22);
  const ref = crypto.randomUUID(),
    user = { id: "u", email: "qa@example.invalid" };
  const cfg = {};
  let row,
    checkoutBody,
    remote,
    calls = 0;
  const writes = [];
  const mocked = {
    from(table) {
      let filter = {};
      return {
        select() {
          return this;
        },
        gt() {
          return this;
        },
        limit() {
          return table === "reviewed_stills"
            ? { data: [{}] }
            : { data: row.owner === filter.owner ? [row] : [] };
        },
        order() {
          return this;
        },
        insert(data) {
          row = {
            ...data,
            state: "pending",
            created_at: new Date().toISOString(),
          };
          return {};
        },
        update(data) {
          Object.assign(row, data);
          return this;
        },
        is() {
          return this;
        },
        eq(k, v) {
          filter[k] = v;
          return this;
        },
        match(data) {
          filter = data;
          return this;
        },
        maybeSingle() {
          if (
            table === "waffo_events" &&
            writes.some(
              (w) =>
                w.p_ref === filter.ref &&
                w.p_event === filter.event &&
                w.p_kind === filter.kind,
            )
          )
            return { data: { ref: filter.ref } };
          return {};
        },
        single() {
          return {
            data: Object.entries(filter).every(([k, v]) => row[k] === v)
              ? row
              : null,
          };
        },
      };
    },
    rpc(name, args) {
      assert.equal(name, "waffo_apply");
      writes.push(args);
      return {};
    },
  };
  const network = async (url, init) => {
    calls++;
    const body = JSON.parse(init.body);
    assert.ok(init.headers["X-Signature"]);
    assert.equal(init.redirect, "error");
    if (url === "https://api.waffo.ai/v1/graphql") {
      assert.equal(body.variables.storeId, cfg.WAFFO_TEST_STORE_ID);
      return Response.json({
        data: body.query.includes("onetimeProducts")
          ? { onetimeProducts: [{ id: "PROD_" + id }] }
          : { onetimeOrders: [remote] },
      });
    }
    assert.equal(
      url,
      "https://api.waffo.ai/v1/actions/checkout/create-session",
    );
    assert.equal(init.headers["X-Idempotency-Key"], ref);
    checkoutBody = body;
    return Response.json({
      data: {
        sessionId: "cs_mock",
        checkoutUrl:
          "https://pancake.waffo.ai/store/test/checkout/cs_mock?test=true",
        expiresAt: new Date(Date.now() + 100000).toISOString(),
      },
    });
  };
  const w = load(
    "lib/waffo.ts",
    {
      "node:crypto": crypto,
      "server-only": {},
      "./pricing": pricing,
      "./creem": { ...contract, db: mocked, site: "https://ltxworkflow.com" },
      "@waffo/pancake-ts": {
        ...sdk,
        verifyWebhook: (raw, sig, opts) =>
          sdk.verifyWebhook(raw, sig, {
            ...opts,
            publicKey: keys.publicKey.export({ type: "spki", format: "pem" }),
          }),
      },
    },
    network,
    cfg,
  );
  assert.equal(w.pancake(), null);
  Object.assign(cfg, {
    WAFFO_MODE: "test",
    WAFFO_TEST_ORIGIN: "http://127.0.0.1:3000",
    WAFFO_TEST_MERCHANT_ID: "MER_" + id,
    WAFFO_TEST_STORE_ID: "STO_" + id,
    WAFFO_TEST_PRIVATE_KEY: keys.privateKey.export({
      type: "pkcs8",
      format: "pem",
    }),
    WAFFO_TEST_PACK_60: "PROD_" + id,
    WAFFO_TEST_PACK_200: "PROD_" + "b".repeat(22),
    WAFFO_TEST_PACK_600: "PROD_" + "c".repeat(22),
    LTX_REVIEW_USERS: "u",
    LTX_REVIEW_UNTIL: new Date(Date.now() + 600000).toISOString(),
    AUTH_SECRET: "qa",
    GOOGLE_CLIENT_ID: "qa",
    GOOGLE_CLIENT_SECRET: "qa",
    NEXT_PUBLIC_SUPABASE_URL: "mock",
    SUPABASE_SERVICE_ROLE_KEY: "mock",
    LTX_NEW_SALES: "enabled",
    LTX_REVIEWED_IMAGES: "enabled",
  });
  assert.deepEqual(await w.packsFor("u"), []);
  assert.equal(calls, 0);
  cfg.WAFFO_TEST_SALES = "enabled";
  cfg.WAFFO_PROD_PRIVATE_KEY = "mixed";
  assert.equal(w.pancake(), null);
  delete cfg.WAFFO_PROD_PRIVATE_KEY;
  const c = w.pancake();
  assert.ok(c);
  assert.equal(w.waffoOnline("u"), false);
  assert.deepEqual(await w.packsFor("another"), []);
  await assert.rejects(w.createSession(c, user, "starter", ref));
  const response = await w.createSession(c, user, "pack-small", ref);
  assert.equal(response.status, 303);
  assert.equal(row.credits, 60);
  assert.equal(checkoutBody.priceSnapshot.amount, "4.99");
  assert.equal(checkoutBody.buyerEmail, user.email);
  assert.equal(checkoutBody.lockBuyerEmail, true);
  assert.equal(checkoutBody.allowPromotionCodes, false);
  assert.equal(checkoutBody.orderMerchantExternalId, ref);
  const snapshot = {
    currency: "USD",
    subtotal: "4.99",
    taxAmount: "0.40",
    total: "5.39",
  };
  remote = {
    id: "ORD_mock",
    testMode: true,
    buyerEmail: user.email,
    currency: "USD",
    orderMerchantExternalId: ref,
    status: "completed",
    onetimeProduct: { id: row.product },
    priceSnapshot: snapshot,
    payments: [
      {
        id: "PAY_mock",
        status: "succeeded",
        orderId: "ORD_mock",
        orderMerchantExternalId: ref,
        snapshotAmountDetails: snapshot,
        refundStatus: "none",
        refunds: [],
      },
    ],
  };
  assert.deepEqual(await w.waffoOrders("other", ref), []);
  assert.match(
    (await w.waffoOrders("u", ref))[0].state,
    /awaiting verified delivery/,
  );
  assert.equal(writes.length, 0);
  const event = {
    id: "PAY_mock",
    eventId: "PAY_mock",
    eventType: "order.completed",
    mode: "test",
    storeId: c.store,
    storeName: "QA",
    timestamp: new Date().toISOString(),
    data: {
      orderId: "ORD_mock",
      orderStatus: "completed",
      paymentId: "PAY_mock",
      paymentStatus: "succeeded",
      orderMerchantExternalId: ref,
      orderMetadata: { reference: ref },
      buyerEmail: user.email,
      currency: "USD",
      chargedAmount: "5.39",
      listPrice: { subtotal: "4.99", taxAmount: "0.40", total: "5.39" },
    },
  };
  const raw = JSON.stringify(event, null, 2);
  function stamp(body, t = Date.now()) {
    return (
      "t=" +
      t +
      ",v1=" +
      crypto
        .sign("RSA-SHA256", Buffer.from(t + "." + body), keys.privateKey)
        .toString("base64")
    );
  }
  assert.throws(() => w.signed(c, raw + " ", stamp(raw)));
  assert.throws(() => w.signed(c, raw, stamp(raw, Date.now() - 46 * 60000)));
  assert.throws(() => w.signed({ ...c, mode: "prod" }, raw, stamp(raw)));
  assert.throws(() => w.signed({ ...c, store: "other" }, raw, stamp(raw)));
  for (const diff of [
    { chargedAmount: "4.99" },
    { currency: "EUR" },
    { buyerEmail: "other@example.invalid" },
    { orderStatus: "pending" },
    { paymentId: "PAY_other" },
  ]) {
    await assert.rejects(
      w.deliver(c, { ...event, data: { ...event.data, ...diff } }),
    );
  }
  const sessionId = row.session_id;
  row.session_id = null;
  await assert.rejects(w.deliver(c, event));
  row.session_id = sessionId;
  const good = remote;
  const payment = good.payments[0];
  for (const change of [
    { testMode: false },
    { testMode: undefined },
    { orderMerchantExternalId: crypto.randomUUID() },
    { onetimeProduct: undefined },
    { onetimeProduct: { id: "PROD_other" } },
    { priceSnapshot: { ...snapshot, total: "4.99" } },
    { payments: [payment, payment] },
    ...[
      { orderId: "ORD_other" },
      { orderMerchantExternalId: undefined },
      { id: "PAY_other" },
      { status: "pending" },
      { refundStatus: undefined },
      { refundStatus: "pending" },
      { refunds: undefined },
      { snapshotAmountDetails: undefined },
      { snapshotAmountDetails: { ...snapshot, currency: "EUR" } },
      { snapshotAmountDetails: { ...snapshot, subtotal: "4.98" } },
      { snapshotAmountDetails: { ...snapshot, taxAmount: "0" } },
    ].map((diff) => ({ payments: [{ ...payment, ...diff }] })),
  ]) {
    remote = { ...good, ...change };
    await assert.rejects(w.deliver(c, event));
  }
  remote = good;
  remote.payments[0].refundStatus = "partial";
  remote.payments[0].refunds = [{ id: "REF_1", status: "succeeded" }];
  await assert.rejects(w.deliver(c, event));
  remote.payments[0].refunds = [];
  remote.payments[0].refundStatus = "none";
  assert.equal(writes.length, 0);
  const handler = load("app/api/webhooks/waffo/[mode]/route.ts", {
    "@/lib/waffo": w,
  });
  const post = (body, mode = "test", sig = stamp(body)) =>
    handler.POST(
      new Request("https://example.invalid", {
        method: "POST",
        headers: { "X-Waffo-Signature": sig },
        body,
      }),
      { params: Promise.resolve({ mode }) },
    );
  assert.equal((await post(raw, "prod")).status, 404);
  assert.equal((await post(raw, "test", "bogus")).status, 401);
  assert.equal((await post(raw)).status, 200);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].p_kind, "order.completed");
  row.payment = "PAY_mock";
  row.remote_id = "ORD_mock";
  row.charged_cents = 539;
  assert.equal((await post(raw)).status, 200);
  assert.equal((await post(raw.replace("ORD_mock", "ORD_other"))).status, 503);
  const changedCharge = raw.replaceAll("5.39", "5.40").replace("0.40", "0.41");
  assert.equal((await post(changedCharge)).status, 503);
  assert.equal(writes.length, 1);
  const linked = JSON.stringify({
    ...event,
    eventId: "cs_mock",
    eventType: "checkout.completed",
    data: { orderId: "ORD_mock", sessionId: "cs_mock", status: "completed" },
  });
  assert.equal((await post(linked)).status, 200);
  assert.equal(writes[0].p_facts.charged, 539);
  const complaint = {
    ...event,
    id: "DSP_case",
    eventId: "DSP_case",
    eventType: "dispute.created",
    data: {
      dispute: {
        disputeId: "DSP_case",
        paymentId: row.payment,
        orderId: null,
        status: "open",
        description: "private",
      },
    },
  };
  assert.equal((await post(JSON.stringify(complaint))).status, 200);
  assert.equal(writes.pop().p_facts.description, undefined);
  const refund = {
    ...event,
    id: "REF_1",
    eventId: "REF_1",
    eventType: "refund.succeeded",
    data: {
      ...event.data,
      refundStatus: "succeeded",
      refundedAmount: "1.21",
      originalChargedAmount: "5.39",
      total: "5.39",
    },
  };
  assert.equal((await post(JSON.stringify(refund))).status, 200);
  assert.equal(writes.at(-1).p_facts.refund, 121);
  assert.equal(writes.at(-1).p_facts.original, 539);
  const priorOrder = writes.shift();
  remote.payments[0].refundStatus = "partial";
  remote.payments[0].refunds = [{ id: "REF_1", status: "succeeded" }];
  assert.equal((await post(raw)).status, 200);
  assert.deepEqual(writes.pop(), priorOrder);
  writes.unshift(priorOrder);
  assert.equal((await post(raw)).status, 200);
  assert.equal(writes.length, 3);
  for (const value of [undefined, "bad", "1.234", "0", 5.39]) {
    const missing = {
      ...refund,
      id: "REF_other",
      eventId: "REF_other",
      data: { ...refund.data, refundedAmount: value, amount: "5.39" },
    };
    assert.equal((await post(JSON.stringify(missing))).status, 200);
    assert.equal(writes.pop().p_facts.refund, null);
  }
  assert.equal(
    (
      await post(
        JSON.stringify({
          ...refund,
          eventType: "refund.failed",
          data: { ...refund.data, refundStatus: "failed" },
        }),
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await post(
        JSON.stringify({
          ...refund,
          id: "REF_invalid",
          eventId: "REF_invalid",
          eventType: "refund.failed",
        }),
      )
    ).status,
    503,
  );
  for (const kind of ["chargeback.filed", "chargeback.updated"]) {
    const body = JSON.stringify({
      ...event,
      id: "CHB_case",
      eventType: kind,
      eventId:
        kind === "chargeback.filed"
          ? "CHB_case"
          : "CHB_case-" + event.timestamp,
      data: {
        ...event.data,
        orderMerchantExternalId: undefined,
        chargeback: {
          chargebackId: "CHB_case",
          lifeCycle: "FIRST_CYCLE",
          status: kind === "chargeback.filed" ? "ACTION_REQUIRED" : "WITHDRAWN",
          disputedAmount: "5.39",
          currency: "USD",
        },
      },
    });
    assert.equal((await post(body)).status, 200);
    assert.equal(writes.at(-1).p_facts.case, "CHB_case");
  }
  assert.deepEqual(
    writes.map((x) => x.p_kind),
    [
      "order.completed",
      "checkout.completed",
      "refund.succeeded",
      "refund.failed",
      "chargeback.filed",
      "chargeback.updated",
    ],
  );
});
test("Waffo jobs screen before debit and never expose unreviewed media", async () => {
  const owner = { email: "qa@example.invalid", id: "u" };
  const params = {
    prompt: "Clouds",
    imageUrl: "demo",
    model: "demo",
    resolution: "1080p",
    durationSeconds: 6,
  };
  for (const result of [
    "review",
    "block",
    "unavailable",
    "reject",
    "output-block",
    "allow",
  ]) {
    let row, output;
    const calls = [];
    const db = {
      from(table) {
        if (table === "waffo_outputs")
          return {
            select() {
              return this;
            },
            eq() {
              return this;
            },
            maybeSingle() {
              return { data: output };
            },
            upsert(data) {
              output = data;
              return {};
            },
          };
        assert.equal(table, "generations");
        return {
          insert(data) {
            row = data;
            return this;
          },
          update(data) {
            this.patch = data;
            return this;
          },
          eq(k, v) {
            assert.equal(row[k], v);
            return this;
          },
          select() {
            return this;
          },
          single() {
            row = { ...row, ...this.patch };
            return { data: row };
          },
        };
      },
      rpc(name, args) {
        assert.equal(name, "waffo_charge");
        assert.equal(args.p_owner, "u");
        assert.equal(row.sift.action, "allow");
        calls.push(args.p_reverse ? "reverse" : "debit");
        row.phase = args.p_reverse ? "failed" : "submitting";
        return { data: true };
      },
    };
    const rejected = new Error("rejected");
    const fal = {
      rejected,
      submitI2V: async () => {
        calls.push("submit");
        if (result === "reject") throw rejected;
        return { requestId: "id" };
      },
      getStatusByUrl: async () => ({
        kind: "ok",
        status: { request_id: "id", status: "COMPLETED" },
      }),
      getResultByUrl: async () => ({
        kind: "ok",
        result: { video: { url: "https://x.fal.media/video.mp4" } },
      }),
    };
    const config = {
      mode: "prod",
      store: "s",
      get: (key) => (key === "OUTPUT_REVIEW" ? "manual" : ""),
      client: {
        contentSafety: {
          scanPrompt: async ({ prompt }) => {
            calls.push("sift");
            assert.equal(prompt, params.prompt);
            if (result === "unavailable") throw Error();
            return {
              requestId: "REQ_1",
              action: ["review", "block"].includes(result) ? result : "allow",
            };
          },
        },
      },
    };
    const jobs = load("lib/jobs.ts", {
      "./creem-contract": contract,
      "./creem": { db, ...contract, insufficient: Error() },
      "./fal": fal,
      "./waffo": {
        pancake: () => config,
        waffoOnline: () => true,
        waffoWallet: async () => ({ available: 60 }),
      },
      "./service": {},
      "./stills": { digest: () => "digest", reviewed: async () => true },
    });
    const response = await jobs.start(
      crypto.randomUUID(),
      owner,
      "waffo",
      params,
      6,
      true,
    );
    if (["review", "block", "unavailable"].includes(result)) {
      assert.equal(response.status, 403);
      assert.deepEqual(calls, ["sift"]);
      continue;
    }
    if (result === "reject") {
      assert.equal(response.status, 422);
      assert.deepEqual(calls, ["sift", "debit", "submit", "reverse"]);
      continue;
    }
    assert.equal(response.status, 200);
    assert.deepEqual(calls, ["sift", "debit", "submit"]);
    await jobs.reconcile(row);
    await jobs.reconcile(row);
    assert.equal(row.video_url, undefined);
    assert.ok(output);
    output.decision = result === "allow" ? "allow" : "block";
    const final = await jobs.reconcile(row);
    if (result === "allow") {
      assert.equal(final.video_url, output.url);
      assert.equal(final.phase, "completed");
    } else {
      assert.equal(final.phase, "failed");
      assert.equal(calls.at(-1), "reverse");
      assert.equal(final.video_url, undefined);
    }
  }
});

test("Dual-provider screening preserves Creem moderation and debit ownership", async () => {
  for (const action of ["allow", "review", "block"]) {
    const safety = {
      pancake: () => ({
        mode: "prod",
        get: (key) => (key === "OUTPUT_REVIEW" ? "manual" : "enabled"),
        client: {
          contentSafety: {
            scanPrompt: async () => ({ action, requestId: "REQ_case" }),
          },
        },
      }),
    };
    const f = fixture("ok", safety);
    Object.assign(f.cfg, {
      WAFFO_MODE: "prod",
      WAFFO_PROD_GENERATION: "enabled",
    });
    const response = await f.request();
    const job = f.rows.get(f.id);
    assert.equal(job.sift.action, action);
    assert.equal(job.waffo_owner, undefined);
    if (action === "allow") {
      assert.equal(response.status, 200);
      assert.equal(
        f.matching("/debit")[0].body.moderation_id,
        job.moderation_id,
      );
      assert.notEqual(job.sift.requestId, job.moderation_id);
    } else {
      assert.equal(response.status, 403);
      assert.equal(f.matching("/debit").length, 0);
      assert.equal(f.matching("/fast").length, 0);
    }
  }
});

test("Waffo prod opens to all verified signed-in users without review whitelist, while Creem sales stay closed", async () => {
  const sdk = resolve("@waffo/pancake-ts");
  const crypto = resolve("node:crypto");
  const keys = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const id = "d".repeat(22);
  const cfg = {
    WAFFO_MODE: "prod",
    WAFFO_PROD_MERCHANT_ID: "MER_" + id,
    WAFFO_PROD_STORE_ID: "STO_" + id,
    WAFFO_PROD_PRIVATE_KEY: keys.privateKey.export({
      type: "pkcs8",
      format: "pem",
    }),
    WAFFO_PROD_PACK_60: "PROD_" + id,
    WAFFO_PROD_PACK_200: "PROD_" + "e".repeat(22),
    WAFFO_PROD_PACK_600: "PROD_" + "f".repeat(22),
    WAFFO_PROD_SALES: "enabled",
    WAFFO_PROD_GENERATION: "enabled",
    LTX_NEW_SALES: "enabled",
    LTX_PAID_ONLINE: "enabled",
    FAL_KEY: "fal_mock_key",
    LTX_SWEEP_SECRET: "s".repeat(32),
    AUTH_SECRET: "qa",
    GOOGLE_CLIENT_ID: "qa",
    GOOGLE_CLIENT_SECRET: "qa",
    NEXT_PUBLIC_SUPABASE_URL: "mock",
    SUPABASE_SERVICE_ROLE_KEY: "mock",
  };
  let row;
  const mocked = {
    from(table) {
      if (table === "reviewed_stills")
        assert.fail("reviewed_stills should not be queried in open mode");
      return {
        select() {
          return this;
        },
        match() {
          return this;
        },
        maybeSingle() {
          return { data: { balance: 60, reserved: 0 } };
        },
        insert(data) {
          row = { ...data, state: "pending" };
          return {};
        },
        update(data) {
          Object.assign(row, data);
          return this;
        },
        is() {
          return this;
        },
        single() {
          return { data: row };
        },
      };
    },
  };
  const network = async (url, init) => {
    const body = JSON.parse(init.body);
    if (url === "https://api.waffo.ai/v1/graphql") {
      return Response.json({
        data: {
          onetimeProducts: [
            { id: cfg.WAFFO_PROD_PACK_60, hasProdVersion: true },
            { id: cfg.WAFFO_PROD_PACK_200, hasProdVersion: true },
            { id: cfg.WAFFO_PROD_PACK_600, hasProdVersion: true },
          ],
        },
      });
    }
    assert.equal(
      url,
      "https://api.waffo.ai/v1/actions/checkout/create-session",
    );
    assert.equal(body.buyerEmail, "regular-user@example.invalid");
    return Response.json({
      data: {
        sessionId: "cs_prod1",
        checkoutUrl: "https://checkout.waffo.ai/store/ltx/checkout/cs_prod1",
        expiresAt: new Date(Date.now() + 100000).toISOString(),
      },
    });
  };
  const w = load(
    "lib/waffo.ts",
    {
      "node:crypto": crypto,
      "server-only": {},
      "./pricing": pricing,
      "./creem": { ...contract, db: mocked, site: "https://ltxworkflow.com" },
      "@waffo/pancake-ts": sdk,
    },
    network,
    cfg,
  );
  const svc = load("lib/service.ts", { "./pricing": pricing }, network, cfg);
  assert.equal(svc.checkout(), false);
  assert.equal(svc.online(), false);
  assert.equal(w.waffoOnlineReady(), true);
  assert.equal(w.waffoPublicOnline(), true);
  assert.equal(w.waffoPublicSales(), true);
  assert.equal(w.waffoOnline("any-user-123"), true);
  const packs = await w.packsFor("any-user-123");
  assert.equal(packs.length, 3);
  const ref = crypto.randomUUID();
  const res = await w.createSession(
    w.pancake(),
    { id: "any-user-123", email: "regular-user@example.invalid" },
    "pack-small",
    ref,
  );
  assert.equal(res.status, 303);
  assert.equal(row.owner, "any-user-123");
  // Optional review restriction still fail-closes if set
  cfg.LTX_REVIEW_USERS = "only-reviewer";
  assert.equal(w.waffoPublicOnline(), false);
  assert.equal(w.waffoOnline("any-user-123"), false);
});

test("Open mode validates real PNG/JPEG stills and rejects fake bytes or external URLs", async () => {
  const stills = load("lib/stills.ts", { "./creem": { db: {} } }, undefined, {});
  const validPng =
    "data:image/png;base64," +
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]).toString(
      "base64",
    );
  const validJpg =
    "data:image/jpeg;base64," +
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]).toString("base64");
  const fakePng =
    "data:image/png;base64," + Buffer.from("not-a-png").toString("base64");
  assert.equal(await stills.reviewed(validPng), true);
  assert.equal(await stills.reviewed(validJpg), true);
  assert.equal(await stills.reviewed(fakePng), false);
  assert.equal(await stills.reviewed("https://example.invalid/a.png"), false);
});

test("Waffo prod delivers video automatically without manual output review and refunds on fal 402/403-balance/429/5xx", async () => {
  const validPng =
    "data:image/png;base64," +
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]).toString(
      "base64",
    );
  const owner = { email: "buyer@example.invalid", id: "buyer_1" };
  const params = {
    prompt: "Ocean waves gently crashing at sunset",
    imageUrl: validPng,
    model: "ltx-2.3-fast",
    resolution: "1080p",
    durationSeconds: 6,
    aspect: "auto",
    fps: 25,
    generateAudio: true,
  };
  for (const mode of [
    "ok",
    "fal-402",
    "fal-403-balance",
    "fal-429",
    "fal-503",
    "poll-402",
  ]) {
    let row;
    const calls = [];
    const db = {
      from(table) {
        if (table === "waffo_outputs")
          assert.fail("waffo_outputs must not be used unless OUTPUT_REVIEW=manual");
        assert.equal(table, "generations");
        return {
          insert(data) {
            row = data;
            return this;
          },
          update(data) {
            this.patch = data;
            return this;
          },
          eq(k, v) {
            assert.equal(row[k], v);
            return this;
          },
          select() {
            return this;
          },
          single() {
            row = { ...row, ...this.patch };
            return { data: row };
          },
        };
      },
      rpc(name, args) {
        assert.equal(name, "waffo_charge");
        calls.push(args.p_reverse ? "reverse" : "debit");
        row.phase = args.p_reverse ? "failed" : "submitting";
        row.status = args.p_reverse ? "failed" : row.status;
        row.credits_charged = args.p_reverse ? 0 : row.quote;
        return { data: true };
      },
    };
    const falNet = async (url, opts) => {
      if (url.endsWith("/status")) {
        if (mode === "poll-402")
          return new Response("Exhausted balance", { status: 402 });
        return Response.json({ request_id: "req_1", status: "COMPLETED" });
      }
      if (!opts?.body)
        return Response.json({ video: { url: "https://v3.fal.media/ok.mp4" } });
      if (mode === "fal-402")
        return new Response("Payment required", { status: 402 });
      if (mode === "fal-403-balance")
        return new Response(
          JSON.stringify({ detail: "User is locked. Exhausted balance." }),
          { status: 403 },
        );
      if (mode === "fal-429")
        return new Response("Too many requests", { status: 429 });
      if (mode === "fal-503")
        return new Response("Service unavailable", { status: 503 });
      return Response.json({
        request_id: "req_1",
        status_url: "https://queue.fal.run/requests/req_1/status",
        response_url: "https://queue.fal.run/requests/req_1",
      });
    };
    const cfg = { FAL_KEY: "mock" };
    const svc = load("lib/service.ts", { "./pricing": pricing }, falNet, cfg);
    const fal = load(
      "lib/fal.ts",
      { "server-only": {}, "./credit-cost": cost, "./service": svc },
      falNet,
      cfg,
    );
    const stills = load("lib/stills.ts", { "./creem": { db } }, falNet, cfg);
    const wConfig = {
      mode: "prod",
      store: "s",
      get: () => "",
      client: {
        contentSafety: {
          scanPrompt: async () => {
            calls.push("sift");
            return { requestId: "REQ_open1", action: "allow" };
          },
        },
      },
    };
    const jobs = load(
      "lib/jobs.ts",
      {
        "./creem-contract": contract,
        "./creem": { db, ...contract, insufficient: Error() },
        "./fal": fal,
        "./waffo": {
          pancake: () => wConfig,
          waffoOnline: () => true,
          waffoWallet: async () => ({ available: 60 }),
        },
        "./service": svc,
        "./stills": stills,
      },
      falNet,
      cfg,
    );
    const res = await jobs.start(
      crypto.randomUUID(),
      owner,
      "waffo",
      params,
      6,
      true,
    );
    if (mode.startsWith("fal-")) {
      const body = await res.json();
      assert.equal(body.reversed, true);
      assert.match(body.error, /refunded in full/i);
      assert.deepEqual(calls, ["sift", "debit", "reverse"]);
      assert.equal(row.phase, "failed");
      assert.equal(row.credits_charged, 0);
      continue;
    }
    assert.equal(res.status, 200);
    const settled = await jobs.reconcile(row);
    if (mode === "poll-402") {
      assert.equal(settled.phase, "failed");
      assert.equal(settled.credits_charged, 0);
      assert.deepEqual(calls, ["sift", "debit", "reverse"]);
    } else {
      assert.equal(settled.phase, "completed");
      assert.equal(settled.video_url, "https://v3.fal.media/ok.mp4");
      assert.deepEqual(calls, ["sift", "debit"]);
    }
  }
});

test("Waffo domain verification file exists with exact token and pause banner is removed", () => {
  assert.equal(
    read("public/.well-known/waffo-verify.txt"),
    "26daf7e41125ae207c6150a6a3348c69",
  );
  assert.ok(read("proxy.ts").includes("\\.well-known/"));
  for (const file of [
    "app/page.tsx",
    "app/pricing/page.tsx",
    "app/generate/page.tsx",
    "components/Footer.tsx",
    "components/Nav.tsx",
  ]) {
    assert.ok(
      !read(file).includes("Online generation is paused"),
      file + " still contains pause banner",
    );
  }
});

test("Waffo checkout emits redacted diagnostic logs and redirects browser forms with 303 while preserving API status codes", async () => {
  const sdk = resolve("@waffo/pancake-ts");
  const crypto = resolve("node:crypto");
  const keys = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = keys.privateKey.export({ type: "pkcs8", format: "pem" });
  const id = "g".repeat(22);
  const cfg = {
    WAFFO_MODE: "prod",
    WAFFO_PROD_MERCHANT_ID: "MER_" + id,
    WAFFO_PROD_STORE_ID: "STO_" + id,
    WAFFO_PROD_PRIVATE_KEY: pem,
    WAFFO_PROD_PACK_60: "PROD_" + id,
    WAFFO_PROD_PACK_200: "PROD_" + "h".repeat(22),
    WAFFO_PROD_PACK_600: "PROD_" + "i".repeat(22),
    WAFFO_PROD_SALES: "enabled",
    WAFFO_PROD_GENERATION: "enabled",
    LTX_NEW_SALES: "enabled",
    LTX_PAID_ONLINE: "enabled",
    FAL_KEY: "fal_mock_key",
    LTX_SWEEP_SECRET: "s".repeat(32),
    AUTH_SECRET: "qa",
    GOOGLE_CLIENT_ID: "qa",
    GOOGLE_CLIENT_SECRET: "qa",
    NEXT_PUBLIC_SUPABASE_URL: "mock",
    SUPABASE_SERVICE_ROLE_KEY: "mock",
  };

  let failMode = "waffo-403";
  let currentUser = {
    id: "buyer_42",
    email: "secret-buyer@example.invalid",
    billingVerified: true,
  };
  const mocked = {
    from(table) {
      return {
        select() {
          return this;
        },
        match() {
          return this;
        },
        maybeSingle() {
          return { data: { balance: 0, reserved: 0 } };
        },
        insert() {
          if (failMode === "insert-error") {
            return {
              error: {
                code: "23505",
                message: "duplicate key for secret-buyer@example.invalid",
              },
            };
          }
          return {};
        },
        update() {
          return this;
        },
        is() {
          return this;
        },
        single() {
          return { data: { ref: "ok" } };
        },
      };
    },
  };
  const network = async (url) => {
    if (url === "https://api.waffo.ai/v1/graphql") {
      return Response.json({
        data: {
          onetimeProducts: [
            { id: cfg.WAFFO_PROD_PACK_60, hasProdVersion: true },
            { id: cfg.WAFFO_PROD_PACK_200, hasProdVersion: true },
            { id: cfg.WAFFO_PROD_PACK_600, hasProdVersion: true },
          ],
        },
      });
    }
    if (failMode === "waffo-403") {
      return new Response(
        JSON.stringify({
          code: "STORE_NOT_APPROVED",
          message:
            "Checkout blocked for secret-buyer@example.invalid at https://checkout.waffo.ai/secret-token " +
            "x".repeat(300),
        }),
        { status: 403 },
      );
    }
    if (failMode === "bad-url") {
      return Response.json({
        data: {
          sessionId: "cs_bad",
          checkoutUrl: "https://unexpected.waffo.ai/checkout/cs_bad?token=secret123",
          expiresAt: new Date(Date.now() + 100000).toISOString(),
        },
      });
    }
    throw new Error("unexpected");
  };

  const w = load(
    "lib/waffo.ts",
    {
      "node:crypto": crypto,
      "server-only": {},
      "./pricing": pricing,
      "./creem": {
        ...contract,
        db: mocked,
        site: "https://ltxworkflow.com",
        principal: (s) => (s?.user?.billingVerified ? s.user : null),
      },
      "@waffo/pancake-ts": sdk,
    },
    network,
    cfg,
  );
  const handler = load(
    "app/api/checkout/waffo/route.ts",
    {
      "@/auth": { auth: async () => ({ user: currentUser }) },
      "@/lib/creem": {
        site: "https://ltxworkflow.com",
        principal: (s) => (s?.user?.billingVerified ? s.user : null),
      },
      "@/lib/service": service,
      "@/lib/waffo": w,
    },
    network,
    cfg,
  );

  const logs = [];
  const origError = console.error;
  console.error = (...args) => logs.push(args);
  try {
    const makeReq = (headers, formOverrides = {}) => {
      const fd = new FormData();
      fd.set("tier", formOverrides.tier ?? "pack-small");
      fd.set("mode", formOverrides.mode ?? "prod");
      fd.set("ref", formOverrides.ref ?? crypto.randomUUID());
      return new Request("https://ltxworkflow.com/api/checkout/waffo", {
        method: "POST",
        headers: { origin: "https://ltxworkflow.com", ...headers },
        body: fd,
      });
    };

    // 1. Browser form failure on Waffo API 403 -> 303 redirect + redacted log
    failMode = "waffo-403";
    const browserRes = await handler.POST(
      makeReq({
        accept: "text/html,application/xhtml+xml",
        "sec-fetch-dest": "document",
      }),
    );
    assert.equal(browserRes.status, 303);
    assert.equal(
      browserRes.headers.get("location"),
      "https://ltxworkflow.com/pricing?waffo_error=unavailable#packs",
    );
    assert.equal(browserRes.headers.get("cache-control"), "no-store");
    assert.equal(browserRes.headers.get("referrer-policy"), "no-referrer");

    const apiLog = logs.find(
      ([tag, meta]) => tag === "[waffo.checkout]" && meta?.stage === "waffo_api",
    );
    assert.ok(apiLog, "expected [waffo.checkout] waffo_api log");
    assert.equal(apiLog[1].status, 403);
    assert.equal(apiLog[1].code, "STORE_NOT_APPROVED");
    assert.ok(apiLog[1].detail.length <= 200);
    const serializedAll = JSON.stringify(logs);
    assert.ok(!serializedAll.includes("secret-buyer@example.invalid"));
    assert.ok(!serializedAll.includes("https://checkout.waffo.ai/secret-token"));
    assert.ok(!serializedAll.includes("BEGIN PRIVATE KEY"));

    // 2. Non-browser JSON probe on same failure -> preserves 503 JSON
    const apiRes = await handler.POST(
      makeReq({ accept: "application/json" }),
    );
    assert.equal(apiRes.status, 503);
    assert.match((await apiRes.json()).error, /Service unavailable/);

    // 3. Session URL validation failure logs host/flags without leaking full checkoutUrl
    failMode = "bad-url";
    const badUrlRes = await handler.POST(
      makeReq({ accept: "application/json" }),
    );
    assert.equal(badUrlRes.status, 503);
    const valLog = logs.find(
      ([tag, meta]) =>
        tag === "[waffo.checkout]" && meta?.stage === "session_validation",
    );
    assert.ok(valLog);
    assert.equal(valLog[1].host, "unexpected.waffo.ai");
    assert.equal(valLog[1].originOk, false);
    assert.ok(!JSON.stringify(valLog).includes("secret123"));

    // 4. Foreign origin ALWAYS returns 403 even for browser document requests
    const evilRes = await handler.POST(
      makeReq({
        origin: "https://evil.example",
        accept: "text/html",
        "sec-fetch-dest": "document",
      }),
    );
    assert.equal(evilRes.status, 403);

    // 5. Unauthenticated: browser -> 303 ?waffo_error=auth#packs, API -> 401
    currentUser = null;
    const unauthBrowser = await handler.POST(
      makeReq({ "sec-fetch-dest": "document" }),
    );
    assert.equal(unauthBrowser.status, 303);
    assert.equal(
      unauthBrowser.headers.get("location"),
      "https://ltxworkflow.com/pricing?waffo_error=auth#packs",
    );
    const unauthApi = await handler.POST(makeReq({ accept: "application/json" }));
    assert.equal(unauthApi.status, 401);

    // 6. Invalid ref/mode: browser -> 303 ?waffo_error=invalid#packs, API -> 400
    currentUser = {
      id: "buyer_42",
      email: "secret-buyer@example.invalid",
      billingVerified: true,
    };
    const invalidBrowser = await handler.POST(
      makeReq({ accept: "text/html" }, { ref: "not-a-uuid" }),
    );
    assert.equal(invalidBrowser.status, 303);
    assert.equal(
      invalidBrowser.headers.get("location"),
      "https://ltxworkflow.com/pricing?waffo_error=invalid#packs",
    );
    const invalidApi = await handler.POST(
      makeReq({ accept: "application/json" }, { ref: "not-a-uuid" }),
    );
    assert.equal(invalidApi.status, 400);

    // 7. waffo_orders insert error redacts email from error detail
    failMode = "insert-error";
    const insertRes = await handler.POST(
      makeReq({ accept: "application/json" }),
    );
    assert.equal(insertRes.status, 503);
    const insLog = logs.find(
      ([tag, meta]) =>
        tag === "[waffo.checkout]" && meta?.stage === "order_insert",
    );
    assert.ok(insLog);
    assert.equal(insLog[1].code, "23505");
    assert.ok(!JSON.stringify(insLog).includes("secret-buyer@example.invalid"));
  } finally {
    console.error = origError;
  }

  // 8. Verify /pricing whitelist never echoes raw query string
  const pricingSource = read("app/pricing/page.tsx");
  assert.ok(pricingSource.includes("WAFFO_ERROR_MESSAGES"));
  assert.ok(pricingSource.includes("Object.hasOwn(WAFFO_ERROR_MESSAGES"));
  assert.ok(!pricingSource.includes("{rawError}"));
});

test("LTX 2.5 VRAM guide renders tier links and the same FAQ in HTML and JSON-LD", () => {
  const { renderToStaticMarkup } = resolve("react-dom/server");
  const guide = load("app/guide/ltx-2-5-vram-requirements/page.tsx", {
    "react/jsx-runtime": resolve("react/jsx-runtime"),
    "next/link": "a",
    "@/components/Nav": () => null,
    "@/components/Footer": () => null,
  });
  const html = renderToStaticMarkup(guide.default());
  const body = html.match(/<article.*?<\/article>/s)[0];
  for (const gb of [16, 24, 32, 48]) {
    assert.ok(body.includes('id="' + gb + 'gb"'));
    assert.ok(body.includes('href="#' + gb + 'gb"'));
  }
  for (const term of ["68.28", "UnetLoaderGGUF", "CLIPLoaderGGUF", "ltxv", "/workflow-checker", "/workflows#workflow", "/models#vram"]) {
    assert.ok(body.includes(term), term);
  }
  const faq = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.equal(faq["@type"], "FAQPage");
  assert.equal(faq.mainEntity.length, 4);
  for (const { name, acceptedAnswer } of faq.mainEntity) {
    assert.ok(body.includes(name));
    assert.ok(body.includes(acceptedAnswer.text));
  }
});

test("analytics respects prior choices, blocked storage and revocation across tabs", () => {
  const { analyticsPreference, subscribeAnalytics, chooseAnalytics, track, measurementId } =
    load("lib/events.ts");
  let saved = null;
  const sent = [];
  const window = Object.assign(new EventTarget(), {
    gtag: (...args) => sent.push(args),
  });
  const document = { cookie: "", getElementById: () => ({}) };
  const location = { hostname: "ltxworkflow.com" };
  const localStorage = {
    getItem: () => saved,
    setItem: (_, value) => { saved = value; },
  };
  Object.assign(globalThis, { window, document, location, localStorage });
  const unsubscribe = subscribeAnalytics(() => {});
  try {
    assert.equal(analyticsPreference(), "unset");
    track("export_click");
    chooseAnalytics("no");
    assert.equal(analyticsPreference(), "no");
    track("model_source_click");
    assert.deepEqual(sent, []);
    chooseAnalytics("yes");
    for (let i = 0; i < 2; i++) {
      track("model_source_click", { model_id: "test" });
      track("export_click", { family: "2.5" });
      track("json_prepared", { family: "2.5" });
    }
    assert.deepEqual(sent.map((e) => e[1]), [
      "model_source_click", "export_click", "json_prepared",
    ]);
    saved = "no";
    window.dispatchEvent(Object.assign(new Event("storage"), { key: "ltx-analytics" }));
    assert.equal(window["ga-disable-" + measurementId], true);
    track("page_view");
    saved = null;
    assert.equal(analyticsPreference(), "no");
    saved = "yes";
    localStorage.setItem = () => { throw Error("quota"); };
    chooseAnalytics("no");
    assert.equal(analyticsPreference(), "no");
    localStorage.getItem = () => { throw Error("blocked"); };
    assert.equal(analyticsPreference(), null);
    track("page_view");
    assert.equal(sent.length, 3);
  } finally {
    unsubscribe();
    for (const key of ["window", "document", "location", "localStorage"])
      delete globalThis[key];
  }
});

test("LTX 2.5 & 2.3 workflows classify required vs switched-off prompt-enhance models and compare lists accurately", () => {
  const { renderToStaticMarkup } = resolve("react-dom/server");
  const catalog = load("lib/models.ts");
  const reportMod = load("components/GraphReport.tsx", {
    react: resolve("react"),
    "react/jsx-runtime": resolve("react/jsx-runtime"),
    "@/lib/models": catalog,
    "@/lib/local-graph": graph,
    "@/lib/events": { track: () => {} },
  });

  const raw25 = JSON.parse(read("public/example_workflows/ltx25.json"));
  const configured25 = graph.configure(raw25, "2.5", graph.examplePrompt, 5, 42);
  const requiredNames25 = [
    "ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors",
    "ltx-2.5-video-vae-bf16.safetensors",
    "ltx-2.5-audio-vae-bf16.safetensors",
    "gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors",
    "ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors",
  ];
  const e2bName = "gemma4_e2b_it_int8_convrot.safetensors";

  for (const sample of [raw25, configured25]) {
    const r = graph.inspectGraph(sample);
    assert.equal(r.requiredFiles.length, 5);
    assert.equal(r.optionalFiles.length, 1);
    assert.deepEqual(
      r.files.slice(0, 5).map((f) => f.name).sort(),
      [...requiredNames25].sort(),
    );
    assert.equal(r.files[5].name, e2bName);
    assert.equal(r.files[5].required, false);
    assert.equal(r.files[5].status, "switched_off");
    assert.match(r.files[5].reason, /ComfySwitchNode.*switch = false/);
  }

  // Compare list with 5 required files (including relative paths) reports all required matched
  const inv25 = [
    "models/diffusion_models/ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors",
    "models/vae/ltx-2.5-video-vae-bf16.safetensors",
    "ltx-2.5-audio-vae-bf16.safetensors",
    "text_encoders/gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors",
    "ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors",
  ].join("\n");
  const compared25 = graph.inspectGraph(configured25, inv25);
  assert.equal(compared25.summary.inventoryProvided, true);
  assert.equal(compared25.summary.required, 5);
  assert.equal(compared25.summary.requiredListed, 5);
  assert.equal(compared25.summary.requiredMissing, 0);
  assert.equal(compared25.summary.optional, 1);
  assert.equal(compared25.summary.optionalListed, 0);
  const html = renderToStaticMarkup(reportMod.GraphReport({ report: compared25 }));
  assert.match(html, /All 5 required files matched your list\./);
  assert.match(html, /Not required while inactive/);
  assert.doesNotMatch(html, /Absent from your list/);

  // Enabling prompt enhance flips E2B back to required/active
  const enabled25 = structuredClone(configured25);
  const sub25 = enabled25.definitions.subgraphs[0];
  const outer25 = enabled25.nodes.find((n) => n.type === sub25.id);
  outer25.widgets_values[1] = true;
  sub25.nodes.find((n) => n.title === "Boolean (Enable Prompt Enhance)").widgets_values[0] = true;
  const rEnabled = graph.inspectGraph(enabled25, inv25);
  assert.equal(rEnabled.requiredFiles.length, 6);
  assert.equal(rEnabled.optionalFiles.length, 0);
  assert.equal(rEnabled.summary.requiredMissing, 1);

  // LTX 2.3 preset separates switched-off abliterated LoRA; original 2.3 records bypassed GemmaAPITextEncode
  const raw23 = JSON.parse(read("public/example_workflows/ltx23.json"));
  const r23 = graph.inspectGraph(raw23);
  assert.equal(r23.requiredFiles.length, 4);
  assert.equal(r23.optionalFiles.length, 1);
  assert.equal(
    r23.optionalFiles[0].name,
    "gemma-3-12b-it-abliterated_lora_rank64_bf16.safetensors",
  );
  assert.equal(r23.optionalFiles[0].status, "switched_off");

  const orig23 = JSON.parse(
    read("public/example_workflows/LTX-2.3_T2V_I2V_Single_Stage_Distilled_Full.json"),
  );
  const rOrig23 = graph.inspectGraph(orig23);
  assert.ok(
    rOrig23.inactiveNodes.some(
      (n) => n.node === "GemmaAPITextEncode" && n.status === "bypassed",
    ),
  );
});

test("muted (mode 2), bypassed (mode 4), subgraph mode, shared active/muted files and GGUF loaders", () => {
  const uiGraph = {
    nodes: [
      { id: 1, type: "UNETLoader", mode: 0, widgets_values: ["ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors", "default"] },
      { id: 2, type: "LoraLoaderModelOnly", mode: 2, widgets_values: ["muted-lora.safetensors", 0.5] },
      { id: 3, type: "LoraLoaderModelOnly", mode: 4, widgets_values: ["bypassed-lora.safetensors", 0.5] },
      // Same file referenced by muted node AND active node -> must remain required/active
      { id: 4, type: "VAELoader", mode: 2, widgets_values: ["ltx-2.5-video-vae-bf16.safetensors"] },
      { id: 5, type: "VAELoader", mode: 0, widgets_values: ["ltx-2.5-video-vae-bf16.safetensors"] },
      { id: 6, type: "sub-muted", mode: 2, widgets_values: [] },
    ],
    definitions: {
      subgraphs: [
        {
          id: "sub-muted",
          nodes: [
            { id: 10, type: "CLIPLoader", mode: 0, widgets_values: ["sub-clip.safetensors", "ltxv"] },
          ],
          links: [],
        },
      ],
    },
  };
  const r = graph.inspectGraph(uiGraph);
  assert.deepEqual(
    r.requiredFiles.map((f) => f.name),
    [
      "ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors",
      "ltx-2.5-video-vae-bf16.safetensors",
    ],
  );
  const optByName = new Map(r.optionalFiles.map((f) => [f.name, f]));
  assert.equal(optByName.get("muted-lora.safetensors")?.status, "muted");
  assert.equal(optByName.get("bypassed-lora.safetensors")?.status, "bypassed");
  assert.equal(optByName.get("sub-clip.safetensors")?.status, "muted");
  assert.match(optByName.get("sub-clip.safetensors")?.reason ?? "", /Subgraph.*mode 2/);

  // Fully active GGUF graph resolves expected folders and emits ComfyUI-GGUF reminder without stock-loader mismatch
  const ggufActive = {
    nodes: [
      { id: 1, type: "UnetLoaderGGUF", mode: 0, widgets_values: ["LTX-2.5-Distilled-Q4_K_M.gguf"] },
      { id: 2, type: "CLIPLoaderGGUF", mode: 0, widgets_values: ["gemma4-12b-with-proj-ltx-2.5-Q5_K_M.gguf", "ltxv"] },
      { id: 3, type: "VAELoader", mode: 0, widgets_values: ["ltx-2.5-video-vae-conv-bf16.safetensors"] },
      { id: 4, type: "ModelPatchLoader", mode: 0, widgets_values: ["ltx-2.5-duration-head-bf16.safetensors"] },
    ],
  };
  const rGguf = graph.inspectGraph(ggufActive);
  assert.equal(rGguf.requiredFiles.length, 4);
  assert.equal(rGguf.optionalFiles.length, 0);
  const dirByName = new Map(rGguf.files.map((f) => [f.name, f.dir]));
  assert.equal(dirByName.get("LTX-2.5-Distilled-Q4_K_M.gguf"), "diffusion_models");
  assert.equal(dirByName.get("gemma4-12b-with-proj-ltx-2.5-Q5_K_M.gguf"), "text_encoders");
  assert.equal(dirByName.get("ltx-2.5-video-vae-conv-bf16.safetensors"), "vae");
  assert.equal(dirByName.get("ltx-2.5-duration-head-bf16.safetensors"), "model_patches");
  assert.ok(rGguf.warnings.some((w) => w.includes("ComfyUI-GGUF")));
  assert.ok(!rGguf.warnings.some((w) => w.includes("stock loader node")));

  // GGUF inside stock UNETLoader emits mismatch warning; API ComfySwitchNode detects switched-off branch
  const ggufStockMismatch = {
    prompt: {
      1: { class_type: "UNETLoader", inputs: { unet_name: "LTX-2.5-Distilled-Q4_K_M.gguf" } },
      2: { class_type: "CLIPLoader", inputs: { clip_name: "gemma4_e2b_it_int8_convrot.safetensors" } },
      3: { class_type: "TextGenerateLTX2Prompt", inputs: { clip: ["2", 0] } },
      4: { class_type: "PrimitiveBoolean", inputs: { value: false } },
      5: { class_type: "ComfySwitchNode", inputs: { switch: ["4", 0], on_true: ["3", 0], on_false: "raw prompt" } },
      6: { class_type: "CLIPTextEncode", inputs: { text: ["5", 0] } },
    },
  };
  const rMismatch = graph.inspectGraph(ggufStockMismatch);
  assert.equal(rMismatch.requiredFiles.length, 1);
  assert.equal(rMismatch.optionalFiles.length, 1);
  assert.equal(rMismatch.optionalFiles[0].name, "gemma4_e2b_it_int8_convrot.safetensors");
  assert.equal(rMismatch.optionalFiles[0].status, "switched_off");
  assert.ok(rMismatch.warnings.some((w) => w.includes("stock loader node")));
});

test("/workflow-checker renders GEO guidance, internal links and 1:1 matching FAQPage JSON-LD", () => {
  const { renderToStaticMarkup } = resolve("react-dom/server");
  const pageMod = load("app/workflow-checker/page.tsx", {
    "react/jsx-runtime": resolve("react/jsx-runtime"),
    "next/link": "a",
    "@/components/Nav": () => null,
    "@/components/Footer": () => null,
    "@/components/ErrorHelp": () => null,
    "./Checker": () => null,
  });
  const html = renderToStaticMarkup(pageMod.default());
  const article = html.match(/<article.*?<\/article>/s)[0];
  for (const link of [
    "/models",
    "/guide/ltx-2-5-comfyui",
    "/guide/ltx-2-5-gguf-comfyui",
    "/guide/ltx-2-5-vram-requirements",
    "/models/ltx25-distilled-gguf-q4km",
    "/workflows",
  ]) {
    assert.ok(article.includes('href="' + link + '"'), "Missing link " + link);
  }
  for (const term of [
    "UNETLoader",
    "CLIPLoader",
    "UnetLoaderGGUF",
    "CLIPLoaderGGUF",
    "ltxv",
    "Gemma 4",
    "Gemma 3",
    "gemma4_e2b_it_int8_convrot.safetensors",
  ]) {
    assert.ok(article.includes(term), "Missing term " + term);
  }
  const faq = JSON.parse(
    html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1],
  );
  assert.equal(faq["@type"], "FAQPage");
  assert.equal(faq.mainEntity.length, 5);
  for (const { name, acceptedAnswer } of faq.mainEntity) {
    assert.ok(article.includes(name), "Missing FAQ question: " + name);
    assert.ok(article.includes(acceptedAnswer.text), "Missing FAQ answer: " + acceptedAnswer.text);
  }
});

test("/guide/ltx-2-5-gguf-comfyui renders loaders, folders, access, sources, 1:1 FAQ/HowTo JSON-LD and sitemap entry", async () => {
  const { renderToStaticMarkup } = resolve("react-dom/server");
  const catalog = load("lib/models.ts");
  const common = {
    "react/jsx-runtime": resolve("react/jsx-runtime"),
    "next/link": "a",
    "@/lib/models": catalog,
    "@/components/Nav": () => null,
    "@/components/Footer": () => null,
  };
  const ggufGuide = load("app/guide/ltx-2-5-gguf-comfyui/page.tsx", common);
  const html = renderToStaticMarkup(ggufGuide.default());
  const article = html.match(/<article.*?<\/article>/s)[0];

  assert.equal(
    ggufGuide.metadata.alternates.canonical,
    "https://ltxworkflow.com/guide/ltx-2-5-gguf-comfyui",
  );

  for (const term of [
    "UnetLoaderGGUF",
    "Unet Loader (GGUF)",
    "CLIPLoaderGGUF",
    "ltxv",
    "UNETLoader",
    "CLIPLoader",
    "VAELoader",
    "ComfyUI/models/diffusion_models/",
    "ComfyUI/models/text_encoders/",
    "ComfyUI/models/vae/",
    "ComfyUI/models/latent_upscale_models/",
    "Lightricks/LTX-2.5",
    "Agree and Access",
    "401",
    "LTX-2.5-Distilled-Q4_K_M.gguf",
    "gemma4-12b-with-proj-ltx-2.5-Q5_K_M.gguf",
    "ltx-2.5-video-vae-bf16.safetensors",
    "ltx-2.5-audio-vae-bf16.safetensors",
    "ltx-2.5-22b-distilled-lora-450-bf16.safetensors",
  ]) {
    assert.ok(article.includes(term), "Missing term: " + term);
  }

  for (const href of [
    "https://github.com/city96/ComfyUI-GGUF",
    "https://huggingface.co/Lightricks/LTX-2.5",
    "https://huggingface.co/Abiray/LTX-2.5-Distilled-GGUF",
    "https://huggingface.co/elix3r/gemma4-12b-with-proj-ltx-2.5-GGUF",
    "https://huggingface.co/elix3r/LTX-2.5-22b-distilled-GGUF",
    "/workflow-checker",
    "/workflows",
    "/models",
    "/guide/ltx-2-5-comfyui",
    "/guide/ltx-2-5-vram-requirements",
  ]) {
    assert.ok(article.includes('href="' + href + '"'), "Missing href: " + href);
  }

  const ldScripts = [
    ...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs),
  ].map((m) => JSON.parse(m[1]));
  const howTo = ldScripts.find((s) => s["@type"] === "HowTo");
  const faq = ldScripts.find((s) => s["@type"] === "FAQPage");
  assert.ok(howTo, "Missing HowTo JSON-LD");
  assert.equal(howTo.url, "https://ltxworkflow.com/guide/ltx-2-5-gguf-comfyui");
  assert.ok(Array.isArray(howTo.step) && howTo.step.length >= 4);
  assert.ok(faq, "Missing FAQPage JSON-LD");
  assert.equal(faq.mainEntity.length, 5);
  const decodeHtml = (s) =>
    s
      .replaceAll("&#x27;", "'")
      .replaceAll("&quot;", '"')
      .replaceAll("&amp;", "&");
  const visibleArticle = decodeHtml(article);
  for (const { name, acceptedAnswer } of faq.mainEntity) {
    assert.ok(
      visibleArticle.includes(name),
      "Missing visible FAQ question: " + name,
    );
    assert.ok(
      visibleArticle.includes(acceptedAnswer.text),
      "Missing visible FAQ answer: " + acceptedAnswer.text,
    );
  }

  // Verify /guide/ltx-2-5-comfyui links to the new GGUF guide
  const setupGuide = load("app/guide/ltx-2-5-comfyui/page.tsx", common);
  const setupHtml = renderToStaticMarkup(setupGuide.default());
  assert.ok(setupHtml.includes('href="/guide/ltx-2-5-gguf-comfyui"'));

  // Verify app/sitemap.ts includes /guide/ltx-2-5-gguf-comfyui
  const publicPages = JSON.parse(read("lib/public-pages.json"));
  assert.ok(publicPages.includes("/guide/ltx-2-5-gguf-comfyui"));
  const staticResources = load("lib/static-resources.ts");
  const sitemapMod = load("app/sitemap.ts", {
    "@/lib/public-pages.json": publicPages,
    "@/lib/models": catalog,
    "@/lib/static-resources": staticResources,
    "@/lib/supabase/server": {
      createClient: async () => {
        throw new Error("offline");
      },
    },
  });
  const entries = await sitemapMod.default();
  assert.ok(
    entries.some(
      (e) => e.url === "https://ltxworkflow.com/guide/ltx-2-5-gguf-comfyui",
    ),
  );
});

test("new LTX 2.5 IC-LoRAs, Unsloth GGUF quants, /resources copy and sitemap coverage", async () => {
  const { renderToStaticMarkup } = resolve("react-dom/server");
  const catalog = load("lib/models.ts");
  const byId = Object.fromEntries(catalog.MODELS.map((m) => [m.id, m]));
  const common = {
    "react/jsx-runtime": resolve("react/jsx-runtime"),
    "next/link": "a",
    "@/lib/models": catalog,
    "@/components/Nav": () => null,
    "@/components/Footer": () => null,
  };
  const detailPage = load("app/models/[id]/page.tsx", {
    ...common,
    "next/navigation": {},
    "@/components/SetupNotes": load("components/SetupNotes.tsx", common),
    "@/components/EmailSubscribe": () => null,
    "@/components/CopyFilenameButton": () => null,
  }).default;
  const modelsIndexPage = load("app/models/page.tsx", {
    ...common,
    "@/components/VramMatcher": () => null,
    "@/components/FileFinder": () => null,
  }).default;
  const modelsHtml = renderToStaticMarkup(modelsIndexPage());

  const officialIcLoras = [
    {
      id: "ltx25-ic-lora-layout-to-render",
      filename: "ltx-2.5-22b-ic-lora-layout-to-render-1.0.safetensors",
      repo: "Lightricks/LTX-2.5-22b-IC-LoRA-Layout-To-Render",
      loader: "LoRA loader for this graph",
    },
    {
      id: "ltx25-ic-lora-refine-details",
      filename: "ltx-2.5-22b-ic-lora-refine-details-1.0.safetensors",
      repo: "Lightricks/LTX-2.5-22b-IC-LoRA-Refine-Details",
      loader: "LoRA loader for this graph",
    },
    {
      id: "ltx25-ic-lora-alpha-gen",
      filename: "ltx-2.5-22b-ic-lora-alpha-gen-0.9.safetensors",
      repo: "Lightricks/LTX-2.5-22b-IC-LoRA-Alpha-Gen",
      loader: "LoRA loader for this graph",
    },
    {
      id: "ltx25-ic-lora-restore",
      filename: "ltx-2.5-22b-ic-lora-restore-1.0.safetensors",
      repo: "Lightricks/LTX-2.5-22b-IC-LoRA-Restore",
      loader: "LoRA loader for this graph",
    },
    {
      id: "ltx25-ic-lora-sdr-to-hdr",
      filename: "ltx-2.5-22b-ic-lora-sdr-to-hdr-1.0.safetensors",
      repo: "Lightricks/LTX-2.5-22b-IC-LoRA-SDR-To-HDR",
      loader: "LoRA loader for this graph",
    },
    {
      id: "ltx25-ic-lora-sdr-to-hdr-emb",
      filename: "ltx-2.5-22b-ic-lora-sdr-to-hdr-scene-emb.safetensors",
      repo: "Lightricks/LTX-2.5-22b-IC-LoRA-SDR-To-HDR",
      loader: "HDR scene embedding input",
    },
  ];

  for (const item of officialIcLoras) {
    const m = byId[item.id];
    assert.ok(m, "Missing official IC-LoRA: " + item.id);
    assert.equal(catalog.familyOf(m), "2.5");
    assert.equal(m.type, "lora");
    assert.equal(m.gated, true);
    assert.equal(m.filename, item.filename);
    assert.equal(
      m.hfUrl,
      `https://huggingface.co/${item.repo}/blob/main/${item.filename}`,
    );
    assert.ok(modelsHtml.includes(`href="/models/${item.id}"`), `/models missing ${item.id}`);
    const html = renderToStaticMarkup(
      await detailPage({ params: Promise.resolve({ id: item.id }) }),
    );
    assert.ok(html.includes("ComfyUI/models/loras/"), item.id + " folder");
    assert.ok(html.includes(item.loader), item.id + " loader");
    assert.ok(html.includes("Gated"), item.id + " gated label");
  }

  const unslothGgufs = [
    {
      id: "ltx25-unsloth-distilled-ud-q4kxl",
      filename: "ltx-2.5-22b-distilled-UD-Q4_K_XL.gguf",
    },
    {
      id: "ltx25-unsloth-distilled-q4km",
      filename: "ltx-2.5-22b-distilled-Q4_K_M.gguf",
    },
    {
      id: "ltx25-unsloth-distilled-q5km",
      filename: "ltx-2.5-22b-distilled-Q5_K_M.gguf",
    },
    {
      id: "ltx25-unsloth-distilled-q8",
      filename: "ltx-2.5-22b-distilled-Q8_0.gguf",
    },
  ];

  for (const item of unslothGgufs) {
    const m = byId[item.id];
    assert.ok(m, "Missing Unsloth GGUF: " + item.id);
    assert.equal(catalog.familyOf(m), "2.5");
    assert.equal(m.type, "gguf");
    assert.equal(m.gated, false);
    assert.equal(m.filename, item.filename);
    assert.equal(
      m.hfUrl,
      `https://huggingface.co/unsloth/LTX-2.5-GGUF/blob/main/distilled/${item.filename}`,
    );
    assert.ok(modelsHtml.includes(`href="/models/${item.id}"`), `/models missing ${item.id}`);
    const html = renderToStaticMarkup(
      await detailPage({ params: Promise.resolve({ id: item.id }) }),
    );
    assert.ok(html.includes("ComfyUI/models/diffusion_models/"), item.id + " folder");
    assert.ok(html.includes("Unet Loader (GGUF)"), item.id + " loader");
    assert.ok(html.includes("Public listing"), item.id + " public label");
  }

  // Verify /resources and /resources/tutorials metadata & H1 cover LTX 2.5 & LTX 2.3
  const staticResources = load("lib/static-resources.ts");
  const resourcesLib = load("lib/resources.ts", {
    "@/lib/static-resources": staticResources,
    "@/lib/supabase/server": {
      createClient: async () => {
        throw new Error("offline");
      },
    },
  });
  const resourcesPage = load("app/resources/page.tsx", {
    ...common,
    "@/lib/resources": resourcesLib,
  });
  const resourcesHtml = renderToStaticMarkup(await resourcesPage.default());
  assert.match(resourcesPage.metadata.title, /LTX 2\.5 & LTX 2\.3 Resources/);
  assert.match(resourcesPage.metadata.description, /LTX 2\.5/);
  assert.match(resourcesHtml, /<h1[^>]*>LTX 2\.5 &amp; LTX 2\.3 Resources<\/h1>/);

  const tutorialsPage = load("app/resources/tutorials/page.tsx", {
    "react/jsx-runtime": resolve("react/jsx-runtime"),
    "@/components/ResourceListPage": { ResourceListPage: () => null },
  });
  assert.match(tutorialsPage.metadata.title, /LTX 2\.5 & LTX 2\.3/);
  assert.match(tutorialsPage.metadata.description, /LTX 2\.5/);

  assert.match(resourcesLib.sectionMeta.tutorials.description, /LTX 2\.5/);
  assert.match(resourcesLib.sectionMeta.tools.description, /LTX 2\.5/);

  // Verify sitemap includes every newly added model detail route
  const publicPages = JSON.parse(read("lib/public-pages.json"));
  const sitemapMod = load("app/sitemap.ts", {
    "@/lib/public-pages.json": publicPages,
    "@/lib/models": catalog,
    "@/lib/static-resources": staticResources,
    "@/lib/supabase/server": {
      createClient: async () => {
        throw new Error("offline");
      },
    },
  });
  const sitemapUrls = new Set((await sitemapMod.default()).map((e) => e.url));
  for (const id of [
    ...officialIcLoras.map((x) => x.id),
    ...unslothGgufs.map((x) => x.id),
  ]) {
    assert.ok(
      sitemapUrls.has(`https://ltxworkflow.com/models/${id}`),
      "Sitemap missing /models/" + id,
    );
  }
});

test("hybrid static + Supabase resource merge, pagination, fallback, and LTX 2.5 tutorials", async () => {
  const { renderToStaticMarkup } = resolve("react-dom/server");
  const catalog = load("lib/models.ts");
  const modelIds = new Set(catalog.MODELS.map((m) => m.id));
  const staticResources = load("lib/static-resources.ts");

  // 1. Pure merge + deduplication + cross-page pagination tests
  const makeItem = (slug, created_at, overrides = {}) => ({
    id: slug,
    slug,
    title: "Title " + slug,
    excerpt: "Excerpt " + slug,
    content: "Body " + slug,
    tags: ["ltx-2.5"],
    author_name: "ltx workflow",
    source_url: null,
    source_title: null,
    source_published_at: null,
    video_url: null,
    created_at,
    is_published: true,
    seo_title: null,
    seo_description: null,
    ...overrides,
  });

  const offlineResources = load("lib/resources.ts", {
    "@/lib/static-resources": staticResources,
    "@/lib/supabase/server": {
      createClient: async () => {
        throw new Error("Supabase unavailable");
      },
    },
  });

  const staticSample = [
    makeItem("static-newest", "2026-12-31T10:00:00.000Z", { title: "Static Newest" }),
    makeItem("shared-slug", "2026-12-20T10:00:00.000Z", { title: "Static Override Wins" }),
    makeItem("draft-static", "2026-12-31T12:00:00.000Z", { is_published: false }),
  ];
  const remoteSample = Array.from({ length: 26 }, (_, i) => {
    const day = String(26 - i).padStart(2, "0");
    return makeItem(
      i === 5 ? "shared-slug" : `remote-${String(i + 1).padStart(2, "0")}`,
      `2026-06-${day}T00:00:00.000Z`,
      i === 5 ? { title: "Remote Old Version" } : {},
    );
  });
  remoteSample.push(makeItem("draft-remote", "2026-12-31T11:00:00.000Z", { is_published: false }));

  const merged = offlineResources.mergeResourceItems(staticSample, remoteSample);
  // 2 published static + 25 non-overlapping published remote = 27 total
  assert.equal(merged.length, 27);
  assert.equal(merged[0].slug, "static-newest");
  assert.equal(merged[1].slug, "shared-slug");
  assert.equal(merged[1].title, "Static Override Wins");
  assert.equal(merged.filter((x) => x.slug === "shared-slug").length, 1);
  assert.ok(!merged.some((x) => x.slug.startsWith("draft-")));

  // Verify chronological descending order across all 3 pages with zero duplicates/gaps
  const p1 = offlineResources.mergeAndPaginateResources(staticSample, remoteSample, 1, 12);
  const p2 = offlineResources.mergeAndPaginateResources(staticSample, remoteSample, 2, 12);
  const p3 = offlineResources.mergeAndPaginateResources(staticSample, remoteSample, 3, 12);
  assert.equal(p1.total, 27);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.items.length, 12);
  assert.equal(p2.items.length, 12);
  assert.equal(p3.items.length, 3);
  const allPaginatedSlugs = [...p1.items, ...p2.items, ...p3.items].map((x) => x.slug);
  assert.deepEqual(allPaginatedSlugs, merged.map((x) => x.slug));
  assert.equal(new Set(allPaginatedSlugs).size, 27);
  assert.equal(offlineResources.normalizePage("abc"), 1);
  assert.equal(offlineResources.normalizePage(0), 1);
  assert.equal(offlineResources.normalizePage(-4), 1);
  assert.equal(offlineResources.normalizePage("2"), 2);

  // 2. Graceful degradation when Supabase throws/is offline
  const offlineList = await offlineResources.getResourceItems("tutorials", 1);
  assert.equal(offlineList.total, 4);
  assert.equal(offlineList.totalPages, 1);
  assert.deepEqual(
    offlineList.items.map((x) => x.slug),
    [
      "ltx-2-5-multishot-prompting-and-synchronized-audio-guide",
      "ltx-2-5-multiple-subject-and-audio-reference-msr-comfyui",
      "ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio",
      "ltx-2-5-ic-lora-guide-layout-to-render-refine-alpha-restore-hdr",
    ],
  );
  const offlineCounts = await offlineResources.getResourceSectionCounts();
  assert.equal(offlineCounts.tutorials, 4);
  assert.equal(offlineCounts.community, 0);
  assert.equal(
    (await offlineResources.getResourceItem("tutorials", "ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio"))?.slug,
    "ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio",
  );
  assert.equal(
    await offlineResources.getResourceItem("tutorials", "non-existent-slug"),
    null,
  );

  // 3. Verify live-like Supabase mock: list query omits heavy `content`, static hit skips DB,
  //    static overrides duplicate slug, and section counts deduplicate.
  const selectedColumns = [];
  let dbItemHits = 0;
  const mockSupabaseData = {
    tutorials: [
      makeItem("ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio", "2026-07-01T00:00:00.000Z", {
        title: "Stale DB Copy",
      }),
      makeItem("legacy-ltx-23-tutorial", "2026-07-06T00:00:00.000Z", {
        title: "Legacy LTX 2.3 Tutorial",
      }),
    ],
    tools: [makeItem("legacy-tool-1", "2026-05-01T00:00:00.000Z")],
    community: [],
    showcase: [],
    research: [],
  };
  const onlineResources = load("lib/resources.ts", {
    "@/lib/static-resources": staticResources,
    "@/lib/supabase/server": {
      createClient: async () => ({
        from(table) {
          let wantedSlug = null;
          return {
            select(cols) {
              selectedColumns.push({ table, cols });
              return this;
            },
            eq(col, val) {
              if (col === "slug") wantedSlug = val;
              return this;
            },
            order() {
              return { data: mockSupabaseData[table] || [], error: null };
            },
            single() {
              dbItemHits++;
              const hit = (mockSupabaseData[table] || []).find((r) => r.slug === wantedSlug) || null;
              return { data: hit, error: hit ? null : { message: "not found" } };
            },
            then(resolveFn) {
              return Promise.resolve({ data: mockSupabaseData[table] || [], error: null }).then(resolveFn);
            },
          };
        },
      }),
    },
  });

  const mergedList = await onlineResources.getResourceItems("tutorials", 1);
  assert.equal(mergedList.total, 5);
  assert.deepEqual(
    mergedList.items.map((x) => x.slug),
    [
      "ltx-2-5-multishot-prompting-and-synchronized-audio-guide",
      "ltx-2-5-multiple-subject-and-audio-reference-msr-comfyui",
      "ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio",
      "ltx-2-5-ic-lora-guide-layout-to-render-refine-alpha-restore-hdr",
      "legacy-ltx-23-tutorial",
    ],
  );
  assert.notEqual(mergedList.items[2].title, "Stale DB Copy");
  // List select must not fetch heavy `content` column
  assert.ok(
    selectedColumns.some((c) => c.table === "tutorials" && !c.cols.includes("content") && c.cols !== "*"),
    "List query should omit heavy content column",
  );
  // Static detail hit must not touch Supabase
  dbItemHits = 0;
  const staticHit = await onlineResources.getResourceItem(
    "tutorials",
    "ltx-2-5-ic-lora-guide-layout-to-render-refine-alpha-restore-hdr",
  );
  assert.ok(staticHit);
  assert.equal(dbItemHits, 0);
  // Non-static detail falls back to Supabase
  const remoteHit = await onlineResources.getResourceItem("tutorials", "legacy-ltx-23-tutorial");
  assert.equal(remoteHit?.title, "Legacy LTX 2.3 Tutorial");
  assert.equal(dbItemHits, 1);

  const onlineCounts = await onlineResources.getResourceSectionCounts();
  assert.equal(onlineCounts.tutorials, 5);
  assert.equal(onlineCounts.tools, 1);

  // 4. Verify /resources hub renders merged latest tutorials and merged counts
  const resourcesHub = load("app/resources/page.tsx", {
    "react/jsx-runtime": resolve("react/jsx-runtime"),
    "next/link": "a",
    "@/components/Nav": () => null,
    "@/components/Footer": () => null,
    "@/lib/resources": onlineResources,
  });
  const hubHtml = renderToStaticMarkup(await resourcesHub.default());
  assert.ok(hubHtml.includes("ltx-2-5-multishot-prompting-and-synchronized-audio-guide"));
  assert.ok(hubHtml.includes("ltx-2-5-multiple-subject-and-audio-reference-msr-comfyui"));
  assert.ok(hubHtml.includes("ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio"));
  assert.ok(hubHtml.includes("5 published guides"));

  // 5. Verify all 4 static LTX 2.5 tutorials content, metadata, primary sources, and internal links
  const allStaticTutorials = staticResources.getStaticResourceItems("tutorials");
  assert.equal(allStaticTutorials.length, 4);
  const tutorialSlugs = allStaticTutorials.map((t) => t.slug);
  assert.equal(new Set(tutorialSlugs).size, tutorialSlugs.length, "Duplicate static tutorial slugs");

  const t1 = staticResources.getStaticResourceItem(
    "tutorials",
    "ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio",
  );
  const t2 = staticResources.getStaticResourceItem(
    "tutorials",
    "ltx-2-5-ic-lora-guide-layout-to-render-refine-alpha-restore-hdr",
  );
  assert.ok(t1 && t2);
  for (const t of [t1, t2]) {
    assert.ok(t.title.length > 20);
    assert.ok(t.excerpt.length > 40);
    assert.ok(t.content.length > 1500);
    assert.ok(t.seo_title && t.seo_description);
    assert.ok(t.source_url && t.source_title);
    assert.ok(Number.isFinite(Date.parse(t.created_at)));
    assert.ok(Array.isArray(t.tags) && t.tags.includes("ltx-2.5"));
    // Every /models/<id> internal link must match a real model in lib/models.ts
    for (const [, id] of t.content.matchAll(/\]\(\/models\/([a-z0-9-]+)\)/g)) {
      assert.ok(modelIds.has(id), `Broken model link /models/${id} in ${t.slug}`);
    }
  }
  // Tutorial 1 primary sources & required internal links
  for (const required of [
    "https://docs.comfy.org/tutorials/video/ltx/ltx-2-5",
    "https://huggingface.co/Lightricks/LTX-2.5",
    "(/models)",
    "(/workflows)",
    "(/workflow-checker)",
    "(/guide/ltx-2-5-comfyui)",
    "(/guide/ltx-2-5-gguf-comfyui)",
    "(/guide/ltx-2-5-vram-requirements)",
  ]) {
    assert.ok(t1.content.includes(required), "Tutorial 1 missing: " + required);
  }
  // Tutorial 2 primary sources, hard constraints, & required IC-LoRA detail links
  for (const required of [
    "https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-Layout-To-Render",
    "https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-Refine-Details",
    "https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-Alpha-Gen",
    "https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-Restore",
    "https://huggingface.co/Lightricks/LTX-2.5-22b-IC-LoRA-SDR-To-HDR",
    "(/models/ltx25-ic-lora-layout-to-render)",
    "(/models/ltx25-ic-lora-refine-details)",
    "(/models/ltx25-ic-lora-alpha-gen)",
    "(/models/ltx25-ic-lora-restore)",
    "(/models/ltx25-ic-lora-sdr-to-hdr)",
    "(/models/ltx25-ic-lora-sdr-to-hdr-emb)",
    "(/workflow-checker)",
    "LTXVTiledFusionSampler",
    "145",
    "0.95",
    "scene-emb",
  ]) {
    assert.ok(t2.content.includes(required), "Tutorial 2 missing: " + required);
  }

  // 6. Verify app/sitemap.ts includes static tutorials offline AND deduplicates online
  const publicPages = JSON.parse(read("lib/public-pages.json"));
  const sitemapOffline = load("app/sitemap.ts", {
    "@/lib/public-pages.json": publicPages,
    "@/lib/models": catalog,
    "@/lib/static-resources": staticResources,
    "@/lib/supabase/server": {
      createClient: async () => {
        throw new Error("offline");
      },
    },
  });
  const offlineEntries = await sitemapOffline.default();
  const offlineUrls = offlineEntries.map((e) => e.url);
  assert.equal(new Set(offlineUrls).size, offlineUrls.length);
  for (const slug of tutorialSlugs) {
    assert.ok(
      offlineUrls.includes(`https://ltxworkflow.com/resources/tutorials/${slug}`),
      "Offline sitemap missing tutorial: " + slug,
    );
  }

  const sitemapOnline = load("app/sitemap.ts", {
    "@/lib/public-pages.json": publicPages,
    "@/lib/models": catalog,
    "@/lib/static-resources": staticResources,
    "@/lib/supabase/server": {
      createClient: async () => ({
        from(table) {
          return {
            select() {
              return this;
            },
            eq() {
              return this;
            },
            order() {
              if (table === "tutorials") {
                return {
                  data: [
                    {
                      slug: "ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio",
                      created_at: "2026-07-01T00:00:00.000Z",
                      updated_at: null,
                    },
                    {
                      slug: "legacy-ltx-23-tutorial",
                      created_at: "2026-07-06T00:00:00.000Z",
                      updated_at: null,
                    },
                  ],
                };
              }
              return { data: [] };
            },
          };
        },
      }),
    },
  });
  const onlineEntries = await sitemapOnline.default();
  const onlineUrls = onlineEntries.map((e) => e.url);
  assert.equal(new Set(onlineUrls).size, onlineUrls.length, "Duplicate URLs in online sitemap");
  for (const slug of [...tutorialSlugs, "legacy-ltx-23-tutorial"]) {
    assert.ok(
      onlineUrls.includes(`https://ltxworkflow.com/resources/tutorials/${slug}`),
      "Online sitemap missing tutorial: " + slug,
    );
  }
});

test("Licon MSR V2, Unsloth Diffusers/torchao models, and 2027-01-02 LTX 2.5 tutorials", async () => {
  const { renderToStaticMarkup } = resolve("react-dom/server");
  const catalog = load("lib/models.ts");
  const byId = Object.fromEntries(catalog.MODELS.map((m) => [m.id, m]));
  const modelIds = new Set(catalog.MODELS.map((m) => m.id));
  const common = {
    "react/jsx-runtime": resolve("react/jsx-runtime"),
    "next/link": "a",
    "@/lib/models": catalog,
    "@/components/Nav": () => null,
    "@/components/Footer": () => null,
  };
  const modelsPage = load("app/models/page.tsx", {
    ...common,
    "@/components/VramMatcher": () => null,
    "@/components/FileFinder": () => null,
  }).default;
  const detailMod = load("app/models/[id]/page.tsx", {
    ...common,
    "next/navigation": {},
    "@/components/SetupNotes": load("components/SetupNotes.tsx", common),
    "@/components/EmailSubscribe": () => null,
    "@/components/CopyFilenameButton": () => null,
  });
  const detailPage = detailMod.default;
  const modelsHtml = renderToStaticMarkup(modelsPage());

  // 1. Licon MSR V2 (public Apache-2.0 ComfyUI custom-node LoRA)
  const msr = byId["ltx25-licon-msr-v2"];
  assert.ok(msr, "Missing ltx25-licon-msr-v2");
  assert.equal(catalog.familyOf(msr), "2.5");
  assert.equal(msr.type, "lora");
  assert.equal(msr.gated, false);
  assert.equal(msr.filename, "LTX-2.5-Licon-MSR-V2.safetensors");
  assert.equal(msr.size, "2.22 GB");
  assert.equal(
    msr.hfUrl,
    "https://huggingface.co/LiconStudio/LTX-2.5-Multiple-Subject-Reference/blob/main/LTX-2.5-Licon-MSR-V2.safetensors",
  );
  assert.ok(modelsHtml.includes('href="/models/ltx25-licon-msr-v2"'));
  assert.ok(modelsHtml.includes("Community Multi-Reference &amp; Audio LoRAs"));

  const msrHtml = renderToStaticMarkup(
    await detailPage({ params: Promise.resolve({ id: "ltx25-licon-msr-v2" }) }),
  );
  assert.ok(msrHtml.includes("ComfyUI/models/loras/"));
  assert.ok(msrHtml.includes("ComfyUI-LTX2.5-MSR IC-LoRA Loader"));
  assert.ok(msrHtml.includes("Public listing"));
  assert.ok(msrHtml.includes("/resources/tutorials/ltx-2-5-multiple-subject-and-audio-reference-msr-comfyui"));
  const msrMeta = await detailMod.generateMetadata({
    params: Promise.resolve({ id: "ltx25-licon-msr-v2" }),
  });
  assert.match(msrMeta.title, /LTX-2\.5-Licon-MSR-V2\.safetensors/);
  assert.match(msrMeta.description, /models\/loras\//);

  // 2. Unsloth Diffusers / torchao quants (explicitly NOT ComfyUI UNETLoader)
  const diffusersQuants = [
    {
      id: "ltx25-unsloth-int8-convrot-diffusers",
      filename: "LTX-2.5-INT8-ConvRot.safetensors",
      size: "25.11 GB",
      type: "int8",
    },
    {
      id: "ltx25-unsloth-fp8-diffusers",
      filename: "LTX-2.5-FP8.safetensors",
      size: "19.06 GB",
      type: "fp8",
    },
  ];
  for (const item of diffusersQuants) {
    const m = byId[item.id];
    assert.ok(m, "Missing " + item.id);
    assert.equal(catalog.familyOf(m), "2.5");
    assert.equal(m.type, item.type);
    assert.equal(m.runtime, "diffusers-torchao");
    assert.equal(m.gated, false);
    assert.equal(m.filename, item.filename);
    assert.equal(m.size, item.size);
    assert.equal(
      m.hfUrl,
      `https://huggingface.co/unsloth/LTX-2.5-FP8/blob/main/${item.filename}`,
    );
    assert.ok(modelsHtml.includes(`href="/models/${item.id}"`));

    const html = renderToStaticMarkup(
      await detailPage({ params: Promise.resolve({ id: item.id }) }),
    );
    assert.ok(html.includes("Diffusers / Python (torchao) only"), item.id + " runtime banner");
    assert.ok(html.includes("unflatten_tensor_state_dict"), item.id + " torchao loader");
    assert.ok(html.includes("/models/ltx25-distilled-int8"), item.id + " ComfyUI INT8 alt");
    assert.ok(html.includes("/models/ltx25-unsloth-distilled-ud-q4kxl"), item.id + " ComfyUI GGUF alt");
    assert.ok(!html.includes("Install path:</span> <span class=\"text-gray-200\">ComfyUI/models/diffusion_models/"), item.id + " must not show ComfyUI install path");

    const meta = await detailMod.generateMetadata({
      params: Promise.resolve({ id: item.id }),
    });
    assert.match(meta.title, /Diffusers \/ torchao setup/);
    assert.match(meta.description, /not ComfyUI UNETLoader/);
  }

  // 3. Verify 2027-01-02 tutorials metadata, primary sources, internal links, and 4 + 27 = 31 pagination
  const staticResources = load("lib/static-resources.ts");
  const resourcesLib = load("lib/resources.ts", {
    "@/lib/static-resources": staticResources,
    "@/lib/supabase/server": {
      createClient: async () => {
        throw new Error("offline");
      },
    },
  });

  const tMultishot = staticResources.getStaticResourceItem(
    "tutorials",
    "ltx-2-5-multishot-prompting-and-synchronized-audio-guide",
  );
  const tMsr = staticResources.getStaticResourceItem(
    "tutorials",
    "ltx-2-5-multiple-subject-and-audio-reference-msr-comfyui",
  );
  assert.ok(tMultishot && tMsr, "Missing 2027-01-02 tutorials");
  assert.ok(tMultishot.created_at.startsWith("2027-01-02T"));
  assert.ok(tMsr.created_at.startsWith("2027-01-02T"));

  for (const t of [tMultishot, tMsr]) {
    assert.ok(t.title.length > 30);
    assert.ok(t.excerpt.length > 50);
    assert.ok(t.content.length > 2000);
    assert.ok(t.seo_title && t.seo_description);
    assert.ok(t.source_url && t.source_title);
    assert.ok(t.tags.includes("ltx-2.5"));
    for (const [, id] of t.content.matchAll(/\]\(\/models\/([a-z0-9-]+)\)/g)) {
      assert.ok(modelIds.has(id), `Broken model link /models/${id} in ${t.slug}`);
    }
  }

  for (const required of [
    "https://docs.comfy.org/tutorials/video/ltx/ltx-2-5",
    "https://huggingface.co/Lightricks/LTX-2.5",
    "(/resources/tutorials/ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio)",
    "(/workflows)",
    "(/generate)",
    "(/models)",
    "(/guide/ltx-2-5-comfyui)",
    "Gemma 4 12B",
  ]) {
    assert.ok(tMultishot.content.includes(required), "Multishot tutorial missing: " + required);
  }

  for (const required of [
    "https://huggingface.co/LiconStudio/LTX-2.5-Multiple-Subject-Reference",
    "https://github.com/liconstudio/ComfyUI-LTX2.5-MSR",
    "(/models/ltx25-licon-msr-v2)",
    "(/models/ltx25-ic-lora-ingredients)",
    "(/workflow-checker)",
    "(/guide/ltx-2-5-vram-requirements)",
    "audio_ref1",
    "audio_ref2",
    "LTXV Audio VAE Encode",
    "LTXVCropGuides",
  ]) {
    assert.ok(tMsr.content.includes(required), "MSR tutorial missing: " + required);
  }

  // Simulate 4 static tutorials + 27 historical Supabase tutorials = 31 total across 3 pages (12, 12, 7)
  const staticAll = staticResources.getStaticResourceItems("tutorials");
  const historical27 = Array.from({ length: 27 }, (_, i) => {
    const day = String(27 - i).padStart(2, "0");
    return {
      id: `hist-${i + 1}`,
      slug: `historical-tutorial-${String(i + 1).padStart(2, "0")}`,
      title: `Historical Tutorial ${i + 1}`,
      excerpt: "Historical excerpt",
      content: "Historical body",
      tags: ["ltx-2.3"],
      author_name: "ltx workflow",
      source_url: null,
      source_title: null,
      source_published_at: null,
      video_url: null,
      created_at: `2026-07-${day}T00:00:00.000Z`,
      is_published: true,
      seo_title: null,
      seo_description: null,
    };
  });
  const p1 = resourcesLib.mergeAndPaginateResources(staticAll, historical27, 1, 12);
  const p2 = resourcesLib.mergeAndPaginateResources(staticAll, historical27, 2, 12);
  const p3 = resourcesLib.mergeAndPaginateResources(staticAll, historical27, 3, 12);
  assert.equal(p1.total, 31);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.items.length, 12);
  assert.equal(p2.items.length, 12);
  assert.equal(p3.items.length, 7);
  assert.deepEqual(
    p1.items.slice(0, 4).map((x) => x.slug),
    [
      "ltx-2-5-multishot-prompting-and-synchronized-audio-guide",
      "ltx-2-5-multiple-subject-and-audio-reference-msr-comfyui",
      "ltx-2-5-comfyui-official-workflows-t2v-i2v-flf2v-audio",
      "ltx-2-5-ic-lora-guide-layout-to-render-refine-alpha-restore-hdr",
    ],
  );
  const combined = [...p1.items, ...p2.items, ...p3.items].map((x) => x.slug);
  assert.equal(new Set(combined).size, 31);

  // 4. Verify sitemap includes all 3 new models and all 4 static tutorials without duplicates
  const publicPages = JSON.parse(read("lib/public-pages.json"));
  const sitemapMod = load("app/sitemap.ts", {
    "@/lib/public-pages.json": publicPages,
    "@/lib/models": catalog,
    "@/lib/static-resources": staticResources,
    "@/lib/supabase/server": {
      createClient: async () => {
        throw new Error("offline");
      },
    },
  });
  const urls = (await sitemapMod.default()).map((e) => e.url);
  assert.equal(new Set(urls).size, urls.length);
  for (const expected of [
    "https://ltxworkflow.com/models/ltx25-licon-msr-v2",
    "https://ltxworkflow.com/models/ltx25-unsloth-int8-convrot-diffusers",
    "https://ltxworkflow.com/models/ltx25-unsloth-fp8-diffusers",
    "https://ltxworkflow.com/resources/tutorials/ltx-2-5-multishot-prompting-and-synchronized-audio-guide",
    "https://ltxworkflow.com/resources/tutorials/ltx-2-5-multiple-subject-and-audio-reference-msr-comfyui",
  ]) {
    assert.ok(urls.includes(expected), "Sitemap missing: " + expected);
  }
});
