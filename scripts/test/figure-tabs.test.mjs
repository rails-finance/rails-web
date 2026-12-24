// The tabs under Figures: their order, the link that opens on one, and the
// query a tab writes (lib/shared/figure-tabs.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import {
  figureTabSearch,
  figureTabsOf,
  heldParts,
  linkedFigureTab,
  shownFigureTab,
} from "../../lib/shared/figure-tabs.ts";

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

test("a row's tabs are the sides it states and its risk or limits", () => {
  const side = (s) => ({ side: s });
  const panel = (p, n) => ({ panel: p, rows: Array.from({ length: n }) });
  // Balances alone, and a lender's row.
  assert.deepEqual(heldParts({ sides: [side("collateral"), side("debt")], panels: [] }), ["collateral", "debt"]);
  assert.deepEqual(heldParts({ sides: [side("collateral")], panels: [] }), ["collateral"]);
  assert.deepEqual(heldParts({ sides: [side("debt")], panels: [panel("limits", 1)] }), ["debt", "risk"]);
  assert.deepEqual(heldParts({ sides: [], panels: [panel("risk", 0), panel("to-date", 2)] }), []);
});

test("a tab the row has nothing for gives way to Overview, and stands again on one that has", () => {
  assert.equal(shownFigureTab("risk", ["collateral"]), "overview");
  assert.equal(shownFigureTab("risk", ["risk"]), "risk");
  assert.equal(shownFigureTab("risk", null), "risk");
});
