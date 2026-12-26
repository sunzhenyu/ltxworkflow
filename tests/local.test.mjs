import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
const resolve = createRequire(import.meta.url);
const read = (f) => readFileSync(f, "utf8");
// Transpile the real handlers, injecting only their boundaries. No network or live environment.
function load(file, mocks = {}) {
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
    () => assert.fail("Network call"),
    { env },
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
const service = load("lib/service.ts", {"./pricing": pricing});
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
const base = {
  ...auth,
  ...db({}),
  "@/lib/service": service,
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
test("paid access never follows merely from a legacy balance", async () => {
  env.LTX_PAID_ONLINE = "enabled";
  try {
    assert.equal(service.checkout(), false);
    for (const name of ["generate", "upload"])
      assert.equal(
        (
          await route(name, {
            ...base,
            "@/lib/credits": { ...cost, getPaidBalance: async () => 0 },
          }).POST({})
        ).status,
        402,
      );
    env.LTX_NEW_SALES = "enabled";
    assert.equal(service.checkout(), true);
    assert.equal(
      (
        await route("checkout", base).GET({
          nextUrl: new URL("https://example.invalid/?productId=unknown"),
        })
      ).status,
      400,
    );
  } finally {
    delete env.LTX_PAID_ONLINE;
    delete env.LTX_NEW_SALES;
  }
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
test("paused checkout still honors signed paid callbacks", async () => {
  let grant;
  const body = JSON.stringify({
    eventType: "checkout.completed",
    object: {
      id: "order",
      order: {status:"paid", amount:499},
      product_id: "pack",
      metadata: { user_email: "test@example.invalid" },
    },
  });
  const handler = route("webhooks/creem", {
    ...base,
    "@/lib/credits": {
      grantPurchaseCreditsIdempotent: async (...args) => {
        grant = args;
        return { granted: true };
      },
    },
  });
  const send = (sig) =>
    handler.POST(
      new Request("http://localhost", {
        method: "POST",
        headers: { "creem-signature": sig },
        body,
      }),
    );
  assert.equal((await send("bad")).status, 401);
  delete env.LTX_VERIFIED_LEDGER;
  try {
    env.LTX_PAID_ONLINE = env.LTX_NEW_SALES = "enabled";
    assert.equal(service.online(), false);
    assert.equal(service.checkout(), false);
    assert.equal((await send(createHmac("sha256", "mock").update(body).digest("hex"))).status, 503);
  } finally {
    delete env.LTX_PAID_ONLINE;
    delete env.LTX_NEW_SALES;
    env.LTX_VERIFIED_LEDGER = "enabled";
  }
  assert.equal(grant, undefined);
  assert.equal(
    (await send(createHmac("sha256", "mock").update(body).digest("hex")))
      .status,
    200,
  );
  assert.deepEqual(grant, ["test@example.invalid", 60, "creem-checkout-order"]);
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
      const outer = configured.nodes.find(n => n.type === sub.id);
      const image = configured.nodes.find(n => n.type === "LoadImage");
      assert.equal(image.widgets_values[0], "red-cup.png");
      if (family === "2.3") {
        assert.equal(image.widgets_values_named.image, "red-cup.png");
        assert.deepEqual(Object.values(outer.widgets_values_named), values);
        for (const n of sub.nodes.filter(n => ["Prompt","Duration","Frame Rate","Boolean (Enable Prompt Enhance)"].includes(n.title) || n.type === "RandomNoise"))
          assert.deepEqual(Object.values(n.widgets_values_named), n.widgets_values);
      }
      const ids = new Set([sub.inputNode.id, sub.outputNode.id, ...sub.nodes.map(n => n.id)]);
      for (const link of sub.links) assert.ok(ids.has(link.origin_id) && ids.has(link.target_id));
      for (const [, from,, to] of configured.links)
        assert.ok([from, to].every(id => configured.nodes.some(n => n.id === id)));
      const report = graph.inspectGraph(configured);
      assert.deepEqual(report.files.map(f => f.name).sort(), values.slice(7).sort());
      assert.ok(report.files.every(f => f.listed === null && f.dir !== "verify loader"));
      const models = sub.nodes.flatMap(n => n.properties.models ?? []);
      for (const f of report.files)
        assert.ok(models.some(m => m.name === f.name && m.directory === f.dir), f.name);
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
      ["", "", "old"], ["", "enabled", "old"], ["enabled", "", ""], ["enabled", "enabled", ""],
    ]) {
      Object.assign(env, { LTX_PAID_ONLINE: online, LTX_NEW_SALES: sales, FAL_KEY: key });
      assert.equal(service.online(), false);
      assert.equal(service.checkout(), false);
      for (const name of ["generate", "upload", "checkout", "usage/check", "enhance-prompt", "suggest-prompts"]) {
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

function ledger(client) {
  return load("lib/credits.ts", {
    ...db(client), "server-only": {}, "./credits-constants": { WELCOME_CREDITS: 0 }, "./credit-cost": cost,
  });
}

test("verified credit alone funds the full quote, including concurrent depletion", async () => {
  env.LTX_PAID_ONLINE = "enabled";
  try {
    for (const [scenario, balance, paid, hold, expected] of [
      ["legacy", 99, undefined, undefined, 402], ["never paid", 15, 0, false, 402],
      ["spent paid portion", 15, 0, false, 402], ["gift stacking", 20, 5, false, 402],
      ["reversal", 40, 12, true, 402], ["unmatched refund", 30, 0, false, 402],
      ["depleted while submitting", 21, 6, false, 402], ["verified refund", 21, 6, false, 200],
      ["paid", 27, 12, false, 200],
    ]) {
      let calls = 0, id;
      const client = {
        from() { return this; }, select() { return this; }, eq() { return this; },
        in() { return {count:0}; }, update() { return this; },
        maybeSingle() { return { data: { balance, paid_balance: paid, billing_hold: hold } }; },
        insert(row) { assert.equal(row.id, id); return this; }, single() { return {data:{id}}; },
        rpc(name, args) {
          assert.equal(name, "apply_paid_credit");
          assert.equal(args.p_amount, 6);
          assert.equal(args.p_reason, "spend");
          id = args.p_ref_id;
          assert.ok(id);
          return { data: scenario === "depleted while submitting" ? -1 : paid - 6 };
        },
      };
      const mocks = { ...base, ...db(client), "@/lib/credits": ledger(client),
        "@/lib/fal": { submitI2V: () => { calls++; return {requestId:"mock"}; } } };
      const response = await route("generate", mocks).POST({json:async () => ({
        mode:"i2v", model:cost.MODELS[0].key, prompt:"test", image_url:"http://localhost/mock", duration_seconds:6,
      })});
      assert.equal(response.status, expected, scenario);
      assert.equal(calls, expected === 200 ? 1 : 0);
      if (expected === 200) assert.equal((await response.json()).balanceAfter, paid - 6);
      if (!id) assert.equal((await route("upload", mocks).POST({})).status, 402);
    }
  } finally { delete env.LTX_PAID_ONLINE; }
});

test("failed grants retry, lost replies and duplicate paid periods credit once", async () => {
  let fail = true, lost = false, balance = 0, hold = false, updates = 0;
  const rows = new Map();
  const client = {
    from(table) {
      let ref;
      return {
        select() { return this; }, update() { updates++; return this; },
        upsert(row) { if (row.billing_hold) hold = true; return this; },
        throwOnError() {},
        like(_, pattern) {
          assert.equal(pattern, "creem-sub-renew-sub\\_test-%");
          const data = [...rows.values()].filter(r => r.ref_id.startsWith("creem-sub-renew-sub_test-"));
          return {data, count:data.length};
        },
        eq(key,value) { if (key === "ref_id") ref = value; return this; },
        maybeSingle() { return {data:table === "user_credits" ? {balance} : rows.get(ref)}; },
      };
    },
    rpc(name, {p_user_id, p_ref_id, p_amount}) {
      assert.equal(name,"apply_paid_credit");
      if (fail || rows.has(p_ref_id)) return {error:"synthetic failure"};
      rows.set(p_ref_id,{user_id:p_user_id,ref_id:p_ref_id,delta:p_amount});
      balance += p_amount;
      return lost ? {error:"reply lost"} : {data:balance};
    },
  };
  const handler = route("webhooks/creem", {...base, ...db(client), "@/lib/credits":ledger(client)});
  async function deliver(eventType, fields = {}) {
    const body = JSON.stringify({ eventType, object: {id:"sub_test",product_id:"sub",
      current_period_start:"2026-01-01T00:00:00Z",metadata:{user_email:"test@example.invalid"}, ...fields} });
    const sig = createHmac("sha256","mock").update(body).digest("hex");
    return (await handler.POST(new Request("http://localhost",{method:"POST",headers:{"creem-signature":sig},body}))).status;
  }
  const order = {id:"one",product_id:"pack",order:{status:"paid",amount:499}};
  assert.equal(await deliver("checkout.completed",{...order,order:{status:"pending"}}),500);
  assert.equal(await deliver("checkout.completed",order),500);
  assert.equal(balance,0);
  fail = false;
  for (let i=0;i<2;i++) assert.equal(await deliver("checkout.completed",order),200);
  assert.equal(balance,60);
  for (const type of ["subscription.created","subscription.active"]) assert.equal(await deliver(type),200);
  assert.equal(balance,60);
  lost = true;
  assert.equal(await deliver("subscription.paid",{amount:0}),500);
  assert.equal(await deliver("subscription.paid"),200);
  assert.equal(await deliver("subscription.renewed",{amount:999,current_period_start:"2026-01-01T00:00:00.000Z"}),200);
  assert.equal(balance,210);
  assert.equal(rows.size,2);
  assert.equal(updates,1);
  const raw = "creem-sub-renew-sub_test-2026-02-01T08:00:00+08:00";
  rows.set(raw, {ref_id:raw, user_id:"test@example.invalid",delta:150});
  assert.equal(await deliver("subscription.paid",{current_period_start:"2026-02-01T00:00:00Z"}),200);
  assert.equal(balance,210);
  assert.equal(updates,1);
  assert.equal(await deliver("subscription.paid",{current_period_start:"2026-03-01T00:00:00Z"}),200);
  assert.equal(balance,360);
  assert.equal(updates,2);
  const unknown = "creem-sub-renew-sub_test-legacy-event";
  rows.set(unknown, {ref_id:unknown, user_id:"test@example.invalid",delta:150});
  assert.equal(await deliver("subscription.paid",{current_period_start:"2026-04-01T00:00:00Z"}),500);
  assert.equal(updates,2);
  assert.equal(await deliver("subscription.paid",{current_period_start:null}),500);
  assert.equal(await deliver("refund.created"),200);
  assert.ok(hold);
  assert.equal(balance,360);
});

test("generation failures only confirm a committed refund and reuse the debit reference", async () => {
  env.LTX_PAID_ONLINE = "enabled";
  try {
    for (const scenario of ["lost refund response", "refund unavailable", "failed transition", "refunded"]) {
      let jobId, attempts = 0;
      const insertFailed = scenario === "lost refund response" || scenario === "refund unavailable";
      const client = {
        from() { return this; }, select() { return this; }, eq() { return this; },
        in() { return {count: 0}; },
        insert(row) { jobId = row.id; return this; },
        single() { return insertFailed ? {error:"mock"} : {data:{id:jobId}}; },
        update(row) { assert.equal(row.status,"failed"); return this; },
        maybeSingle() { return scenario === "failed transition" ? {error:"mock"} : {data:{id:jobId}}; },
      };
      const mocks = {
        ...base, ...db(client),
        "@/lib/credits": {
          ...cost, getPaidBalance: async () => 6,
          tryDeductCredits: async () => ({ok:true, newBalance:0}),
          grantCredits: async (_, amount, reason, id) => {
            attempts++;
            assert.deepEqual([id, reason, amount], [jobId, "refund", 6]);
            if (attempts === 1 || scenario === "refund unavailable") throw Error("mock");
            return 6;
          },
        },
        "@/lib/fal": { submitI2V: async () => { throw Error("mock"); } },
      };
      const response = await route("generate", mocks).POST({json:async () => ({
        mode:"i2v", model:cost.MODELS[0].key, prompt:"test", image_url:"http://localhost/mock", duration_seconds:6,
      })});
      assert.equal(attempts, insertFailed ? 2 : 0);
      const message = (await response.json()).error;
      if (scenario === "refund unavailable" || scenario === "failed transition") {
        assert.equal(response.status, 503);
        assert.match(message, /not confirmed/);
      } else {
        assert.equal(response.status, insertFailed ? 500 : 502);
        assert.match(message, /refunded/);
      }
    }
  } finally { delete env.LTX_PAID_ONLINE; }
});
