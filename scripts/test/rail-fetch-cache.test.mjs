// A rail answer's fetch cache (ui-jobs 987, lib/shared/rail-map/fetch-cache.ts):
// a position page's map strip reads through Next's data cache for 60 s,
// and none older; the map pages and the line filters stay no-store. The loaders import through
// `@/`, so their calls are read as source.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const ROOT = new URL("../../", import.meta.url).href;
register(
  "data:text/javascript," +
    encodeURIComponent(
      `export const resolve = (s, c, next) => next(s.startsWith("@/") ? ${JSON.stringify(ROOT)} + s.slice(2) + ".ts" : s, c);`,
    ),
);

const F = await import("../../lib/shared/rail-map/fetch-cache.ts");
const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("fetch cache: a strip's read keeps 60 s and is not no-store; a map's is no-store", () => {
  const reader = { Authorization: "Bearer x", "X-Rails-Reader-IP": "192.0.2.1" };
  const strip = F.railFetchCache("strip", reader, 1000);
  assert.equal(strip.cache, undefined);
  assert.deepEqual(strip.next, { revalidate: 60 });
  // The minute is in the key, beside the reader's headers.
  const sent = new Headers(strip.headers);
  assert.match(sent.get("X-Rails-Kept"), /^60:\d+$/);
  for (const [k, v] of Object.entries(reader)) assert.equal(sent.get(k), v);
  assert.ok(strip.signal instanceof AbortSignal);
  const map = F.railFetchCache("map", reader, 1000);
  assert.equal(map.cache, "no-store");
  assert.deepEqual(map.headers, reader);
});

test("fetch cache: both rail loaders take their fetch options from the reader", () => {
  for (const p of ["lib/liquity-v2/rail-map-load.ts", "lib/aave-v3/rail-map-load.ts"]) {
    const s = src(p);
    assert.match(s, /railFetchCache\(use, hop\.headers, /, p);
    assert.doesNotMatch(s, /cache: "no-store"/, p);
  }
});

test("fetch cache: the strip loaders read as strips, the map pages and line filters as maps", () => {
  assert.match(src("lib/liquity-v2/trove-map-strip-load.ts"), /loadLiquityRail\(address, "strip"\)/);
  assert.match(src("lib/aave-v3/account-map-strip-load.ts"), /loadAaveRail\(wallet, "strip"\)/);
  const maps = [
    ["app/(map)/ethereum/liquity-v2/map/[address]/page.tsx", /loadLiquityRail\(address\)/],
    ["app/(map)/ethereum/aave-v3/map/[address]/page.tsx", /loadAaveRail\(address\)/],
    ["app/(app)/ethereum/aave-v3/[wallet]/page.tsx", /loadAaveRail\(by\)/],
    ["lib/liquity-v2/rail-map-load.ts", /loadLiquityRail\(raw\.toLowerCase\(\)\)/],
  ];
  for (const [p, re] of maps) {
    const s = src(p);
    assert.match(s, re, p);
    assert.doesNotMatch(s, /load(Liquity|Aave)Rail\([^)]*"strip"\)/, p);
  }
});

test("fetch cache: every read kept a minute on a page drawn at each visit has the minute in its key", () => {
  for (const p of [
    "lib/wallet/liquidity/hop.ts",
    "lib/wallet/families/visit.ts",
    "lib/api/fetch-morpho-market-liquidations.ts",
    "lib/api/fetch-metamorpho-changes.ts",
  ]) {
    const s = src(p);
    assert.match(s, /keptRead\(60/, p);
    assert.doesNotMatch(s, /next: \{ revalidate/, p);
  }
  assert.match(src("lib/api/fetch-asset-prices-now.ts"), /keptInterval\(NOW_REVALIDATE_S\)/);
});
