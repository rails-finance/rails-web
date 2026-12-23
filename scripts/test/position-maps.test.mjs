// Position maps are drawn on a preview and in `next dev`, by one rule
// (lib/shared/position-maps.ts) that the pages and their routes share.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { positionView } from "../../lib/shared/position-view.ts";
import { positionMapsShown } from "../../lib/shared/position-maps.ts";

test("held from production, drawn on preview and in local dev", () => {
  assert.equal(positionMapsShown({ VERCEL_ENV: "production" }), false);
  assert.equal(positionMapsShown({ VERCEL_ENV: "preview" }), true);
  assert.equal(positionMapsShown({ VERCEL_ENV: "preview", NODE_ENV: "production" }), true);
  assert.equal(positionMapsShown({ NODE_ENV: "development" }), true);
  assert.equal(positionMapsShown({ VERCEL_ENV: "production", NODE_ENV: "production" }), false);
});

test("held where the deployment does not name itself", () => {
  assert.equal(positionMapsShown({}), false);
  assert.equal(positionMapsShown({ NODE_ENV: "production" }), false);
  assert.equal(positionMapsShown({ VERCEL_ENV: "" }), false);
});

test("where maps are held, both pages ignore `?view=first`", () => {
  for (const [f, asked] of [
    ["app/(app)/ethereum/liquity-v2/trove/[collateralType]/[troveId]/page.tsx", "query?.view"],
    ["app/(app)/ethereum/aave-v3/[wallet]/page.tsx", "sp.view"],
  ])
    assert.ok(
      readFileSync(new URL(`../../${f}`, import.meta.url), "utf8").includes(
        `positionView(maps ? ${asked} : undefined, false`,
      ),
      f,
    );
  assert.equal(positionView(undefined, false).detail, true);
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
