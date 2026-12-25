// The pane's tabs: no part, no tab; a part being read or failed keeps its tab
// and says so (lib/shared/pane-tabs.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { FLOWS_PARTS, hasPaneTab, paneWhy, shownPaneTab, withRetry } from "../../lib/shared/pane-tabs.ts";

const ALL = ["chart", "figures", "activity", "map"];
const drawn = { chart: "drawn", flows: "drawn" };

test("a position with no flows has no Chart or activity tab", () => {
  assert.deepEqual(
    ALL.filter((t) => hasPaneTab(t, FLOWS_PARTS.none)),
    ["figures", "map"],
  );
  assert.equal(shownPaneTab("chart", FLOWS_PARTS.none), "figures");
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
    assert.ok(paneWhy("chart", FLOWS_PARTS[k]), k);
    assert.equal(paneWhy("figures", FLOWS_PARTS[k]), null, k);
  }
});

test("with no tab asked for the pane stands on Chart where there is one to draw or wait for", () => {
  assert.equal(shownPaneTab(null, drawn), "chart");
  assert.equal(shownPaneTab(null, FLOWS_PARTS.reading), "chart");
  assert.equal(
    shownPaneTab(
      null,
      withRetry(FLOWS_PARTS.failed, () => {}),
    ),
    "chart",
  );
  for (const k of ["none", "failed", "unread"]) assert.equal(shownPaneTab(null, FLOWS_PARTS[k]), "figures", k);
  assert.equal(shownPaneTab(null, { chart: "drawn", flows: { why: "Every event is on one day." } }), "figures");
});

test("a drawn tab says nothing", () => {
  for (const t of ALL) assert.equal(paneWhy(t, drawn), null);
});

test("a failed history the page can read again keeps its tab and hands over the ask", () => {
  let asks = 0;
  const parts = withRetry(FLOWS_PARTS.failed, () => asks++);
  const said = paneWhy("chart", parts);
  said.again();
  assert.equal(asks, 1);
  assert.doesNotMatch(said.why, /Reload/);
  assert.equal(
    withRetry(drawn, () => {}),
    drawn,
  );
});
