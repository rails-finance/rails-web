// The tabs under Figures: their order, the link that opens on one, and the
// query a tab writes (lib/shared/figure-tabs.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { figureTabSearch, figureTabsOf, linkedFigureTab } from "../../lib/shared/figure-tabs.ts";

test("a protocol's tabs stand in one order after Overview", () => {
  assert.deepEqual(
    figureTabsOf(["risk", "collateral"]).map((t) => t.key),
    ["overview", "collateral", "risk"],
  );
});

test("a link opens on a tab the protocol has", () => {
  assert.equal(linkedFigureTab("?market=prime&figures=debt", ["debt"]), "debt");
  assert.equal(linkedFigureTab("?figures=risk", ["debt"]), null);
  assert.equal(linkedFigureTab("", ["debt"]), null);
});

test("the query holds the open tab beside its other params, and Overview needs none", () => {
  assert.equal(figureTabSearch("?market=prime", "debt"), "?market=prime&figures=debt");
  assert.equal(figureTabSearch("?market=prime&figures=debt", "overview"), "?market=prime");
  assert.equal(figureTabSearch("?figures=debt", null), "");
});
