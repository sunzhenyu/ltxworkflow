import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { MODELS } from "../lib/models.ts";
import { cards, diagnose } from "../lib/local-help.ts";
import { pages } from "../scripts/public-pages.mjs";
import * as analytics from "../lib/events.ts";
const { track } = analytics;

test("desktop memory variants remain selectable and laptop guesses stay out", () => {
  assert.deepEqual(
    cards("RTX 4060 Ti").map((c) => c.gb),
    [8, 16],
  );
  assert.deepEqual(
    cards("5060ti 16gb").map((c) => c.gb),
    [16],
  );
  assert.deepEqual(cards("RTX 4090 laptop"), []);
});
test("local error categories are bounded even for combined private messages", () => {
  assert.deepEqual(
    diagnose(
      "CUDA out of memory /private/abc missing nodes value not in list size mismatch",
    ).map((x) => x[0]),
    ["memory", "nodes", "file", "shape"],
  );
  assert.deepEqual(diagnose("unrecognized"), []);
});
test("model filenames, repository fallbacks and two-stage versions", () => {
  assert.equal(new Set(MODELS.map((m) => m.id)).size, MODELS.length);
  const sources = Object.fromEntries(MODELS.map((m) => [m.id, m.hfUrl]));
  assert.equal(
    sources["ltx23-text-projection"],
    "https://huggingface.co/Kijai/LTX2.3_comfy/blob/main/text_encoders/ltx-2.3_text_projection_bf16.safetensors",
  );
  assert.equal(
    sources["ltx23-gemma-fp4"],
    "https://huggingface.co/Comfy-Org/ltx-2/blob/main/split_files/text_encoders/gemma_3_12B_it_fp4_mixed.safetensors",
  );
  assert.equal(
    sources["ltx23-spatial-upscaler-x2-11"],
    "https://huggingface.co/Lightricks/LTX-2.3/blob/main/ltx-2.3-spatial-upscaler-x2-1.1.safetensors",
  );
  assert.equal(
    sources["ltx23-spatial-upscaler"],
    "https://huggingface.co/Lightricks/LTX-2.3",
  );
  for (const m of MODELS)
    if (m.hfUrl.includes("/blob/"))
      assert.ok(m.hfUrl.endsWith("/" + m.filename));
});
test("public page registry covers tools and excludes private routes", () => {
  assert.deepEqual(
    pages,
    JSON.parse(readFileSync("lib/public-pages.json", "utf8")),
  );
  for (const path of [
    "/models",
    "/workflow-checker",
    "/workflows",
    "/feedback",
    "/aup",
  ])
    assert.ok(pages.includes(path));
  for (const path of [
    "/checkout",
    "/success",
    "/profile",
    "/sign-in",
    "/dashboard",
  ])
    assert.ok(!pages.includes(path));
});

test("consent, route transitions, single source event and double-click suppression", () => {
  const out = {},
    last = { current: "" },
    scripts = [],
    listeners = new Set();
  let consent = false;
  class Anchor {
    hostname = "huggingface.co";
    pathname = "/author/model/blob/main/file";
    dataset = { model: "ltx23-gemma-fp4" };
    closest() {
      return this;
    }
  }
  const document = {
    cookie: "",
    head: { append: (s) => scripts.push(s) },
    createElement: () => ({}),
    getElementById: (id) => scripts.find((s) => s.id === id),
    addEventListener: (_, cb) => listeners.add(cb),
    removeEventListener: (_, cb) => listeners.delete(cb),
  };
  const location = new URL("https://ltxworkflow.com/models?private=value");
  const window = new EventTarget(),
    localStorage = { getItem: () => (consent ? "yes" : "no") };
  Object.assign(globalThis, { window, localStorage, location, document });
  try {
    const js = ts.transpileModule(
      readFileSync("components/Metrics.tsx", "utf8"),
      {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.CommonJS,
          jsx: ts.JsxEmit.ReactJSX,
        },
      },
    ).outputText;
    const effects = [];
    const dependencies = {
      "react/jsx-runtime": { jsx: () => null, jsxs: () => null },
      "next/navigation": { usePathname: () => location.pathname },
      "@/lib/events": analytics,
      react: {
        useRef: () => last,
        useEffect: (cb) => effects.push(cb),
        useSyncExternalStore: (_, snapshot) => snapshot(),
      },
    };
    new Function("exports", "require", "document", "Element", js)(
      out,
      (id) => dependencies[id],
      document,
      Anchor,
    );
    let cleanup = [];
    function render(path) {
      location.pathname = path;
      cleanup.forEach((fn) => fn());
      effects.length = 0;
      out.default();
      cleanup = effects.map((fn) => fn()).filter(Boolean);
    }
    render("/models");
    assert.equal(scripts.filter((s) => s.id === "ltx-ga").length, 0);
    consent = true;
    for (const path of ["/models", "/models", "/workflows", "/models"])
      render(path);
    assert.equal(scripts.filter((s) => s.id === "ltx-ga").length, 1);
    assert.equal(listeners.size, 1);
    const configs = window.dataLayer.filter((args) => args[0] === "config");
    assert.equal(configs.length, 1);
    assert.equal(configs[0][1], "G-JM08TXQFMM");
    assert.equal(configs[0][2].send_page_view, false);
    assert.equal(scripts.find((s) => s.id === "ltx-ga").src,
      "https://www.googletagmanager.com/gtag/js?id=" + configs[0][1]);
    for (let i = 0; i < 2; i++) {
      listeners.forEach((fn) => fn({ target: new Anchor() }));
      track("setup_selected", { vram: 16 });
      track("json_prepared", { family: "2.3" });
      track("error_checked", { category: "memory" });
    }
    const events = window.dataLayer.filter((args) => args[0] === "event");
    assert.deepEqual(
      events.map((args) => args[1]),
      [
        "page_view",
        "page_view",
        "page_view",
        "model_source_click",
        "setup_selected",
        "json_prepared",
        "error_checked",
      ],
    );
    assert.ok(!JSON.stringify(window.dataLayer).includes("private"));
  } finally {
    for (const key of ["window", "location", "localStorage", "document"])
      delete globalThis[key];
  }
});
