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
  FAL_KEY: "stale",
  CREEM_API_KEY: "stale",
  CREEM_WEBHOOK_SECRET: "mock",
  NEXT_PUBLIC_CREEM_PACK_S_ID: "pack",
};
const service = load("lib/service.ts");
const pricing = load("lib/pricing.ts");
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
            "@/lib/credits": { ...cost, hasPurchased: async () => false },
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
      const report = graph.inspectGraph(configured);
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
