// The standing inspector's route allow-list (lib/shared/prov-preference-routes.ts;
// rails-ops decision 0062 point 6, ui-jobs 571): every entry is a route app/
// serves, and a template matches only the route that served the path.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { PROV_PREFERENCE_ROUTES, provPreferenceAllows, routeMatches } from "../../lib/shared/prov-preference-routes.ts";
import { MAPS_HELD, PROV_PREFERENCE_OFF } from "../../lib/shared/prov-preference-off.ts";
import { FULL_MAP_EXITS, fullMapShown } from "../../lib/shared/position-maps.ts";

/** Every page.tsx under app/, as a template without route groups. */
function appTemplates(dir = "app", at = []) {
  const out = new Set();
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name.startsWith("@") || name.startsWith("_")) continue;
      const next = /^\(.+\)$/.test(name) ? at : [...at, name];
      for (const t of appTemplates(p, next)) out.add(t);
    } else if (/^page\.(tsx|ts|jsx|js)$/.test(name)) out.add("/" + at.join("/"));
  }
  return out;
}

test("every allow-listed route is a page app/ serves", () => {
  const served = appTemplates();
  for (const t of PROV_PREFERENCE_ROUTES) assert.ok(served.has(t), `${t} is not an app/ route`);
});

test("no route is listed twice", () => {
  assert.equal(new Set(PROV_PREFERENCE_ROUTES).size, PROV_PREFERENCE_ROUTES.length);
});

test("a dynamic segment matches only the param the route served", () => {
  assert.ok(routeMatches("/base/morpho/vaults/[vault]", "/base/morpho/vaults/0xabc", { vault: "0xabc" }));
  // The static sibling serves no `vault` param.
  assert.ok(!routeMatches("/base/morpho/vaults/[vault]", "/base/morpho/vaults/info", {}));
  assert.ok(!routeMatches("/base/morpho/vaults/[vault]", "/base/morpho/vaults/0xabc/0xdef", { vault: "0xabc" }));
  assert.ok(routeMatches("/", "/", {}));
  assert.ok(!routeMatches("/", "/vaults", {}));
  assert.ok(routeMatches("/vaults", "/vaults", {}));
  assert.ok(routeMatches("/x/[a]", "/x/a%20b", { a: "a b" }));
});

test("catch-all segments", () => {
  assert.ok(routeMatches("/start/[[...path]]", "/start", {}));
  assert.ok(routeMatches("/start/[[...path]]", "/start/a/b", { path: ["a", "b"] }));
  assert.ok(!routeMatches("/start/[...path]", "/start", {}));
});

test("a map page is left off only while its map is held", () => {
  const held = Object.keys(PROV_PREFERENCE_OFF).filter((r) => PROV_PREFERENCE_OFF[r] === MAPS_HELD);
  assert.ok(held.length > 0);
  for (const route of held) {
    const exit = FULL_MAP_EXITS[route.replace(/\/\[address\]$/, "")];
    assert.ok(exit, `${route} is no held map page`);
    assert.ok(
      !fullMapShown(exit.family),
      `${route} opens again: sweep it for figures without a receipt, then move it to prov-preference-routes.ts`,
    );
  }
});

test("the allow-list reads", () => {
  assert.ok(provPreferenceAllows("/vaults", {}));
  assert.ok(provPreferenceAllows("/ethereum/yearn/vaults", {}));
  assert.ok(provPreferenceAllows("/vaults/compare", {}));
  assert.ok(!provPreferenceAllows("/vaults/fronts", {}));
  assert.ok(!provPreferenceAllows("/ethereum/vaults/sbold", {}));
  assert.ok(!provPreferenceAllows(null, {}));
  // Every page that mounts the inspector layer is listed (ui-jobs 625): an
  // event page, an info page, a market page.
  assert.ok(provPreferenceAllows("/ethereum/aave-v3/0xabc/event/0x1_2", { wallet: "0xabc", eventId: "0x1_2" }));
  assert.ok(provPreferenceAllows("/ethereum/spark/info", {}));
  assert.ok(provPreferenceAllows("/ethereum/lido-lend/info", {}));
  assert.ok(provPreferenceAllows("/ethereum/ipor-fusion/vaults/info", {}));
  assert.ok(provPreferenceAllows("/ethereum/aave-v3/vaults/info", {}));
  assert.ok(provPreferenceAllows("/ethereum/yearn/vaults/info", {}));
  assert.ok(provPreferenceAllows("/arbitrum/aave-v3/markets", {}));
  // Polaris's deposit and reserve-loan pages, beside its CDP pages.
  assert.ok(
    provPreferenceAllows("/sepolia/polaris/stability-pool/usdp/7704/event/sp_op%3A0x1%3A8", {
      market: "usdp",
      id: "7704",
      eventId: "sp_op:0x1:8",
    }),
  );
  assert.ok(provPreferenceAllows("/sepolia/polaris/reserve-loans/12", { id: "12" }));
});
