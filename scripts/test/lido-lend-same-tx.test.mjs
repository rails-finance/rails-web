// Lido Lend: a controller activation step logged in the same transaction as a
// core action of the position draws on that action's card, one row for both
// (lib/lido-lend/same-tx.ts, lib/lido-lend/timeline-runs.tsx). Settled through
// the timeline's own row pass (lib/shared/timeline-chunks.ts) with the spec's
// match and sameRun. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { lidoLendRiderAnchors } = await import("../../lib/lido-lend/same-tx.ts");
const { settleRunRows } = await import("../../lib/shared/timeline-chunks.ts");
const { lidoLendRiderLine } = await import("../../lib/lido-lend/words.ts");
const { lidoLendView } = await import("../../lib/lido-lend/view.ts");
const { WETH_WSTETH_MARKET } = await import("../../lib/lido-lend/deployment.ts");

let ts = 1_700_000_000;
/** One row: [tx, log index, kind, side?]; each tx a later time. */
function events(spec) {
  const at = new Map();
  return spec.map(([tx, log, src, side = "borrow"]) => {
    if (!at.has(tx)) at.set(tx, (ts += 60));
    return {
      id: `${tx}:${log}:${side}`,
      txHash: tx,
      timestamp: at.get(tx),
      context: { data: { src, side, log_index: log } },
    };
  });
}

/** The page's rows, newest first, as the timeline settles them. */
function rows(list) {
  const anchors = lidoLendRiderAnchors(list);
  const spec = {
    asOneEvent: true,
    match: (e) => anchors.has(e.id),
    min: 2,
    sameRun: (a, b) => anchors.get(a.id) === anchors.get(b.id),
  };
  const newestFirst = [...list].reverse();
  return settleRunRows(newestFirst, anchors.size ? [spec] : [], () => true).map((r) =>
    r.kind === "run" ? r.events.map((e) => e.context.data.src).sort() : [r.event.context.data.src],
  );
}

test("the example position: activation started merges into Added collateral, activated into Borrowed; 8 rows become 6", () => {
  const list = events([
    ["0x01", 0, "supply_collateral"],
    ["0x02", 0, "supply_collateral"],
    ["0x03", 0, "borrow"],
    ["0x04", 0, "repay"],
    ["0x7c45", 3, "collateral_activating"],
    ["0x7c45", 4, "supply_collateral"],
    ["0xdd8e", 7, "collateral_activated"],
    ["0xdd8e", 8, "borrow"],
  ]);
  const r = rows(list);
  assert.equal(r.length, 6);
  assert.deepEqual(r[0], ["borrow", "collateral_activated"]);
  assert.deepEqual(r[1], ["collateral_activating", "supply_collateral"]);
});

test("a step logged after its core action rides it too", () => {
  const r = rows(
    events([
      ["0xa", 0, "supply_collateral"],
      ["0xa", 1, "collateral_dusted"],
    ]),
  );
  assert.deepEqual(r, [["collateral_dusted", "supply_collateral"]]);
});

test("two core actions in one transaction stay two rows; each takes its own step", () => {
  const r = rows(
    events([
      ["0xb", 0, "collateral_activating"],
      ["0xb", 1, "supply_collateral"],
      ["0xb", 2, "collateral_activated"],
      ["0xb", 3, "borrow"],
    ]),
  );
  assert.deepEqual(r, [
    ["borrow", "collateral_activated"],
    ["collateral_activating", "supply_collateral"],
  ]);
  // With no step, two core actions are untouched.
  assert.deepEqual(
    rows(
      events([
        ["0xc", 0, "supply_collateral"],
        ["0xc", 1, "borrow"],
      ]),
    ),
    [["borrow"], ["supply_collateral"]],
  );
});

test("a step with no core action of the position in its transaction keeps its own row", () => {
  const r = rows(
    events([
      ["0xd", 0, "supply_collateral"],
      ["0xe", 0, "collateral_activated"],
      // A lender's settlement is the lend side: no borrow-side core action.
      ["0xf", 0, "collateral_drained"],
      ["0xf", 1, "settle", "lend"],
    ]),
  );
  assert.deepEqual(r, [["settle"], ["collateral_drained"], ["collateral_activated"], ["supply_collateral"]]);
});

test("the step's line on the card, in Lido Lend's words", () => {
  const M = WETH_WSTETH_MARKET;
  const row = (src, amount, position = {}) => ({
    src,
    side: "borrow",
    detail: { amount, position },
  });
  const view = (src, amount, position) => lidoLendView(row(src, amount, position), M);
  assert.equal(
    lidoLendRiderLine(
      view("collateral_activating", "16570000000000000000", {
        activating: "16570000000000000000",
        activatingStart: "1764923160",
        activatingDelay: "86400",
      }),
      "supply_collateral",
    ),
    "Activation started: can activate from 6 Dec 2025, 08:26 UTC.",
  );
  assert.equal(
    lidoLendRiderLine(view("collateral_activated", "16570000000000000000"), "borrow"),
    "16.57 wstETH activated first, so it could back this loan.",
  );
  assert.match(
    lidoLendRiderLine(view("collateral_dusted", "500000000000000000"), "supply_collateral"),
    /^Held as dust: 0\.5 wstETH/,
  );
  assert.match(
    lidoLendRiderLine(view("collateral_drained", "500000000000000000"), "withdraw_collateral"),
    /^Inactive collateral withdrawn: 0\.5 wstETH/,
  );
});
