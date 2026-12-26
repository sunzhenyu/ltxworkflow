// Usage: npm run check:site -- http://127.0.0.1:3000 (or omit for production).
import assert from "node:assert/strict";
import { pages } from "./public-pages.mjs";
import { MODELS } from "../lib/models.ts";

const canonical = "https://ltxworkflow.com";
const base = process.argv[2] || canonical;
const problems = new Set();
const urls = new Set();
const links = new Map();
const titles = new Map();
const descriptions = new Set();
const byPath = new Map(MODELS.map((m) => ["/models/" + m.id, m]));
async function get(path) {
  const response = await fetch(new URL(path, base), {
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
  });
  assert.equal(response.status, 200, path + " " + response.status);
  return response.text();
}
const xml = await get("/sitemap.xml");
assert.ok(xml === (await get("/sitemap.xml")), "Sitemap changed between reads");
const robots = await get("/robots.txt");
assert.ok(robots.includes("Sitemap: " + canonical + "/sitemap.xml"));
const blocked = Array.from(
  robots.matchAll(/^Disallow:\s*(\/\S*)/gim),
  (m) => m[1],
);
for (const [, loc] of xml.matchAll(/<loc>(.*?)<\/loc>/g)) {
  const { origin, pathname } = new URL(loc);
  assert.equal(origin, canonical);
  assert.ok(
    !urls.has(pathname) &&
      !blocked.some((prefix) => pathname.startsWith(prefix)),
    loc,
  );
  urls.add(pathname);
}
for (const path of [...pages, ...byPath.keys()])
  if (!urls.has(path)) problems.add("Missing " + path);
async function inspect(path) {
  const html = await get(path);
  const title = html.match(/<title>(.*?)<\/title>/s)?.[1];
  const tags = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)];
  if (tags.length !== 1 || new URL(tags[0][1]).href !== canonical + path)
    problems.add("Canonical " + path + " " + tags[0]?.[1]);
  if (/<meta name="robots" content="[^"]*noindex/i.test(html))
    problems.add("Noindex " + path);
  if (!title || titles.has(title))
    problems.add("Title " + path + " " + titles.get(title));
  titles.set(title, path);
  const model = byPath.get(path);
  if (model) {
    const desc = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
    if (!desc || descriptions.has(desc) || /direct download/i.test(desc))
      problems.add("Description " + path);
    descriptions.add(desc);
    if (!html.includes('href="' + model.hfUrl + '"'))
      problems.add("Source " + path);
  }
  for (const [, href] of html.matchAll(/<a\b[^>]*?\shref="([^"]+)"/g)) {
    const target = new URL(href, canonical + path);
    // Cloudflare rewrites mailto anchors at the edge, then decodes them client-side.
    if (target.pathname === "/cdn-cgi/l/email-protection" && target.hash)
      continue;
    if (
      target.origin === canonical &&
      !/^\/(api\/|checkout|profile|success|sign-in|dashboard)/.test(
        target.pathname,
      )
    )
      links.set(target.pathname, path);
  }
}
async function check(paths, fn) {
  const pending = [...paths];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (pending.length) {
        const path = pending.shift();
        try {
          await fn(path);
        } catch (e) {
          problems.add(path + " " + e.message);
        }
      }
    }),
  );
}
await check(urls, inspect);
await check(
  [...links.keys()].filter((p) => !urls.has(p)),
  async (p) => {
    try {
      await get(p);
      if (!/\.[a-z0-9]+$/i.test(p))
        problems.add("Linked page outside sitemap " + p);
    } catch {
      problems.add("Broken " + p + " from " + links.get(p));
    }
  },
);
console.log({
  urls: urls.size,
  titles: titles.size,
  models: descriptions.size,
  linkedPaths: links.size,
});
for (const issue of problems) console.error(issue);
if (problems.size) process.exitCode = 1;
