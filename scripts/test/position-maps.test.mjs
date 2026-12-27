// Position maps are drawn for Liquity V2 on a preview and in `next dev`, by one
// rule (lib/shared/position-maps.ts) that the pages and their routes share.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { positionView } from "../../lib/shared/position-view.ts";
import { positionMapsShown } from "../../lib/shared/position-maps.ts";

const shown = (env) => positionMapsShown("liquity-v2", env);

test("held from production, drawn on preview and in local dev", () => {
  assert.equal(shown({ VERCEL_ENV: "production" }), false);
  assert.equal(shown({ VERCEL_ENV: "preview" }), true);
  assert.equal(shown({ VERCEL_ENV: "preview", NODE_ENV: "production" }), true);
  assert.equal(shown({ NODE_ENV: "development" }), true);
  assert.equal(shown({ VERCEL_ENV: "production", NODE_ENV: "production" }), false);
});

test("held where the deployment does not name itself", () => {
  assert.equal(shown({}), false);
  assert.equal(shown({ NODE_ENV: "production" }), false);
  assert.equal(shown({ VERCEL_ENV: "" }), false);
});

test("Liquity V2 alone draws a position map; Aave V3's is held everywhere", () => {
  assert.equal(positionMapsShown("aave-v3", { VERCEL_ENV: "preview" }), false);
  assert.equal(positionMapsShown("aave-v3", { NODE_ENV: "development" }), false);
});

test("where maps are held, and on an event's address, both pages ignore `?view=first`", () => {
  for (const [f, when, asked] of [
    ["app/(app)/ethereum/liquity-v2/trove/[collateralType]/[troveId]/page.tsx", "maps && !eventId", "query?.view"],
    ["app/(app)/ethereum/aave-v3/[wallet]/page.tsx", "maps && !eventId", "sp.view"],
  ])
    assert.ok(
      readFileSync(new URL(`../../${f}`, import.meta.url), "utf8").includes(
        `positionView(${when} ? ${asked} : undefined, false`,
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
    assert.match(
      readFileSync(new URL(`../../${f}`, import.meta.url), "utf8"),
      /positionMapsShown\("(liquity-v2|aave-v3)"\)/,
      f,
    );
});
