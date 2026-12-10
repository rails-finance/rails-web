// A rail answer's fetch cache (ui-jobs 987, lib/shared/rail-map/fetch-cache.ts):
// a position page's map strip reads through Next's data cache for 60 s; the
// map pages and the line filters stay no-store. The loaders import through
// `@/`, so their calls are read as source.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const F = await import("../../lib/shared/rail-map/fetch-cache.ts");
const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("fetch cache: a strip's read keeps 60 s and is not no-store; a map's is no-store", () => {
  const strip = F.railFetchCache("strip");
  assert.equal(strip.cache, undefined);
  assert.deepEqual(strip, { next: { revalidate: 60 } });
  assert.deepEqual(F.railFetchCache("map"), { cache: "no-store" });
});

test("fetch cache: both rail loaders take their fetch options from the reader", () => {
  for (const p of ["lib/liquity-v2/rail-map-load.ts", "lib/aave-v3/rail-map-load.ts"]) {
    const s = src(p);
    assert.match(s, /\.\.\.railFetchCache\(use\)/, p);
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
