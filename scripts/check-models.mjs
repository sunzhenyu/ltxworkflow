// Read public metadata only. Never request /resolve or follow weight URLs.
// Optional offline replay uses metadata and HEAD results from a previous audit.
// CACHE_DIR contains owner_repo.json responses and status lines "model-id access http location".
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { MODELS } from "../lib/models.ts";

const cache = process.env.CACHE_DIR;
const responses = new Map(
  cache
    ? readFileSync(cache + "/status", "utf8")
        .trim()
        .split("\n")
        .map((line) => {
          const [id, , status, location] = line.split(" ");
          return [
            id,
            {
              status: Number(status),
              ok: status === "200",
              headers: new Headers(location ? { location } : {}),
            },
          ];
        })
    : [],
);
const listings = new Map();
const rows = [];
for (const model of MODELS) {
  const url = new URL(model.hfUrl);
  assert.equal(url.origin, "https://huggingface.co");
  const repo = url.pathname.split("/").slice(1, 3).join("/");
  if (cache && !listings.has(repo)) {
    listings.set(
      repo,
      JSON.parse(
        readFileSync(cache + "/" + repo.replace("/", "_") + ".json", "utf8"),
      ),
    );
  }
  if (!listings.has(repo)) {
    const res = await fetch(
      "https://huggingface.co/api/models/" + repo + "?blobs=true",
      { signal: AbortSignal.timeout(30000) },
    );
    assert.ok(res.ok, repo + " " + res.status);
    listings.set(repo, await res.json());
  }
  const { siblings, gated, sha, id } = listings.get(repo);
  const exact = siblings.filter(
    (file) => file.rfilename.split("/").pop() === model.filename,
  );
  assert.equal(!!model.gated, !!gated, model.id + " gate");
  if (exact.length === 1) {
    const { rfilename, size } = exact[0];
    assert.equal(
      model.hfUrl,
      "https://huggingface.co/" + id + "/blob/main/" + rfilename,
      model.id,
    );
    assert.equal(
      model.size,
      size >= 1e9
        ? (size / 1e9).toFixed(2) + " GB"
        : (size / 1e6).toFixed(2) + " MB",
      model.id,
    );
  } else {
    assert.equal(model.hfUrl, url.origin + "/" + repo, model.id);
  }
  const head = cache
    ? responses.get(model.id)
    : await fetch(model.hfUrl, {
        method: "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(30000),
      });
  const moved =
    [301, 302, 307, 308].includes(head.status) &&
    head.headers.get("location") === "/" + id;
  assert.ok(
    head.ok || (gated && [401, 403].includes(head.status)) || moved,
    model.id + " HTTP " + head.status,
  );
  rows.push([
    model.id,
    model.filename,
    exact.length === 1 ? "file" : "repository",
    gated || "public",
    model.hfUrl,
    sha,
    head.status,
  ]);
}
console.log("id\tfilename\ttarget\taccess\turl\trevision\thttp");
for (const row of rows) console.log(row.join("\t"));
console.error({
  models: rows.length,
  files: rows.filter((row) => row[2] === "file").length,
  repositories: listings.size,
});
