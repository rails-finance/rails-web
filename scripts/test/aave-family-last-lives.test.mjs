// A closed account's last life by the pages' rule, on the saved lives the
// server's rule is held to (rails-server fixtures/aave-family-last-lives.json.br,
// the same file).
// Run: npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { brotliDecompressSync } from "node:zlib";

const ROOT = pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..") + "/").href;
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(spec, ctx, next) {
  const url = spec.startsWith("@/") ? ${JSON.stringify(ROOT)} + spec.slice(2) : /^\\.\\.?\\//.test(spec) ? new URL(spec, ctx.parentURL).href : null;
  if (!url) return spec === "server-only" ? { url: "data:text/javascript,", shortCircuit: true } : next(spec, ctx);
  const ext = /\\.[a-z]+$/.test(url) ? "" : [".ts", ".tsx", "/index.ts"].find((x) => existsSync(fileURLToPath(url + x)));
  return next(url + (ext ?? ""), ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));
const { pageLastLife } = await import("./last-lives.mjs");
const { aaveFamilyPlaceOf, opensOnWholeLife } = await import("@/lib/aave-v3/family-place");
const { lastLifeLiquidated, peakKey } = await import("@/lib/aave-family/last-life");

const file = new URL("../fixtures/aave-family-last-lives.json.br", import.meta.url);
const { cases } = JSON.parse(brotliDecompressSync(readFileSync(file)).toString("utf8"));

test("the pages' rule gives each saved life the last life saved with it", async () => {
  assert.ok(cases.length > 0);
  for (const c of cases) assert.deepEqual(await pageLastLife(c), c.lastLife, c.name);
});

test("the page takes the backend's last life in each reserve's units, and leaves out one it cannot scale", () => {
  const { lastLife } = cases.find((c) => c.lastLife?.liquidatedAt && c.lastLife.peaks.length > 0);
  const [first] = lastLife.peaks;
  const metas = (unresolved) =>
    new Map(lastLife.peaks.map(({ reserve }) => [reserve, { address: reserve, symbol: "T", decimals: 0, unresolved }]));
  const got = aaveFamilyPlaceOf({ lastLife }, "0xaa", metas(false)).lastLife;
  assert.deepEqual(got.peaks[peakKey(first.side === "borrow" ? "debt" : "supply", first.reserve)], {
    amount: first.amount,
    raw: first.amount,
  });
  assert.deepEqual({ ...got, peaks: lastLife.peaks }, lastLife);
  assert.equal(lastLifeLiquidated(null, [], got), true);
  assert.equal(aaveFamilyPlaceOf({ lastLife }, "0xaa", metas(true)).lastLife, null);
  assert.equal(aaveFamilyPlaceOf({}, "0xaa", metas(false)).lastLife, null);
});

test("a closed account opens on its whole history only where its last life is not known", () => {
  const place = { totalEvents: 900, plan: [], events: [] };
  const opens = (lastLife, status = "closed") => opensOnWholeLife({ place, whole: false, lastLife }, status);
  assert.equal(opens(null), true);
  assert.equal(opens({ peaks: {} }), false);
  assert.equal(opens(null, "open"), false);
});
