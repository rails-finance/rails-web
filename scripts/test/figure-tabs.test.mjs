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

test("the query holds the open tab beside its other params, and goes with it", () => {
  assert.equal(figureTabSearch("?market=prime", "debt"), "?market=prime&figures=debt");
  assert.equal(figureTabSearch("?market=prime&figures=debt", "overview"), "?market=prime&figures=overview");
  assert.equal(figureTabSearch("?figures=debt", null), "");
});

test("a row's tabs are the sides it holds or moves and its risk or limits", () => {
  const side = (s) => ({ side: s, rows: [{}] });
  const panel = (p, n) => ({ panel: p, rows: Array.from({ length: n }) });
  // Balances alone, and a lender's row.
  assert.deepEqual(heldParts({ sides: [side("collateral"), side("debt")], panels: [] }), ["collateral", "debt"]);
  assert.deepEqual(heldParts({ sides: [side("collateral")], panels: [] }), ["collateral"]);
  assert.deepEqual(heldParts({ sides: [side("debt")], panels: [panel("limits", 1)] }), ["debt", "risk"]);
  assert.deepEqual(heldParts({ sides: [], panels: [panel("risk", 0), panel("to-date", 2)] }), []);
});

test("a side with nothing before, nothing after and no move has no tab", () => {
  const held = (debt) =>
    heldParts({
      sides: [
        { side: "collateral", rows: [{}] },
        { side: "debt", rows: [], ...debt },
      ],
      panels: [],
    }).includes("debt");
  const zero = { amount: { text: "0", value: "0" }, usd: { text: "$0.00" } };
  assert.equal(held({ icons: [], carry: [], total: { none: "Not read for this row" } }), false);
  assert.equal(held({ carry: [zero], before: zero, assets: [zero], total: { text: "$0" } }), false);
  // Held before it, held after it, held in part of a cent, or still being read.
  assert.equal(held({ before: { usd: { text: "$12" } }, total: { text: "$0" } }), true);
  assert.equal(held({ icons: ["USDC"], total: { none: "Not read for this row" } }), true);
  assert.equal(held({ total: { text: "$0", value: "0.0004" } }), true);
  assert.equal(held({ total: { text: {} } }), true);
});

test("a tab the row has nothing for gives way to Overview, and stands again on one that has", () => {
  assert.equal(shownFigureTab("risk", ["collateral"]), "overview");
  assert.equal(shownFigureTab("risk", ["risk"]), "risk");
  assert.equal(shownFigureTab("risk", null), "risk");
});
