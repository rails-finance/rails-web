// Position maps are drawn everywhere but production, by one rule
// (lib/shared/position-maps.ts) that the pages and their routes share.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { positionMapsShown } from "../../lib/shared/position-maps.ts";

test("held from production, drawn on preview and in local dev", () => {
  assert.equal(positionMapsShown({ VERCEL_ENV: "production" }), false);
  assert.equal(positionMapsShown({ VERCEL_ENV: "preview" }), true);
  assert.equal(positionMapsShown({}), true);
});

test("every position page and route that reads a map asks the rule", () => {
  for (const f of [
    "app/(app)/ethereum/liquity-v2/trove/[collateralType]/[troveId]/page.tsx",
    "app/(app)/ethereum/aave-v3/[wallet]/page.tsx",
    "app/api/liquity-v2/map-layer/route.ts",
    "app/api/aave-v3/map-layer/route.ts",
  ])
    assert.match(readFileSync(new URL(`../../${f}`, import.meta.url), "utf8"), /positionMapsShown\(\)/, f);
});
