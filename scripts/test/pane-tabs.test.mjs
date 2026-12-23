// The pane's tabs: no part, no tab; a part being read or failed keeps its tab
// and says so (lib/shared/pane-tabs.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { FLOWS_PARTS, hasPaneTab, paneWhy, shownPaneTab } from "../../lib/shared/pane-tabs.ts";

const ALL = ["chart", "flows", "activity", "explanation", "figures", "map"];
const drawn = { chart: "drawn", flows: "drawn" };

test("a position with no flows has no Chart, Flows or activity tab", () => {
  assert.deepEqual(
    ALL.filter((t) => hasPaneTab(t, FLOWS_PARTS.none)),
    ["explanation", "figures", "map"],
  );
  assert.equal(shownPaneTab("chart", FLOWS_PARTS.none), "explanation");
  assert.equal(shownPaneTab("figures", FLOWS_PARTS.none), "figures");
});

test("a history being read, failed or unread keeps every tab and says so", () => {
  for (const k of ["reading", "failed", "unread"]) {
    assert.deepEqual(
      ALL.filter((t) => hasPaneTab(t, FLOWS_PARTS[k])),
      ALL,
      k,
    );
    assert.equal(shownPaneTab("chart", FLOWS_PARTS[k]), "chart", k);
    assert.ok(paneWhy("chart", FLOWS_PARTS[k]) && paneWhy("flows", FLOWS_PARTS[k]), k);
    assert.equal(paneWhy("figures", FLOWS_PARTS[k]), null, k);
  }
});

test("a drawn tab says nothing", () => {
  for (const t of ALL) assert.equal(paneWhy(t, drawn), null);
});
