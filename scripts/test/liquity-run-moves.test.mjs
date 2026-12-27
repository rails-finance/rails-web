// A run of small Liquity V2 adjustments is "No change" only where its balances
// did not change (rails-ops ui-jobs 1214): its title on the row, the card, the
// filter and the spine, read against the event before it.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { settleRunMoves } = await import("../../lib/liquity/run-moves.ts");
const { liquityEventProse, liquityL1Label, liquityT1Words } = await import("../../lib/liquity/event-prose.ts");
const { actionLabel, getEventActionKey, getEventActionLegs } = await import("../../lib/shared/event-filter-helpers.ts");
const { liquitySpine } = await import("../../components/protocol/liquity/liquity-spine.ts");

const ONE = 10n ** 18n;
const state = (coll, debt = 5000) => ({
  coll: Number(coll) / 1e18,
  debt,
  annualInterestRate: 5,
  collateralRatio: 200,
  raw: { coll: String(coll), debt: String(BigInt(debt) * ONE) },
});
const event = (id, block, coll, { run, debt } = {}) => ({
  id,
  txHash: "0x1",
  actionType: "adjustTrove",
  actionLabel: "Adjust Trove",
  blockNumber: block,
  timestamp: block * 12,
  flows: [],
  context: {
    protocol: "liquity-v2-troves",
    data: {
      operation: "adjustTrove",
      collateralType: "wstETH",
      assetType: "BOLD",
      collateralPrice: 2000,
      stateBefore: state(coll, debt),
      stateAfter: state(coll, debt),
      troveOperation: {
        collChangeFromOperation: run ? 0 : 1,
        debtChangeFromOperation: run?.totalDebtChange ?? 0,
        debtIncreaseFromUpfrontFee: 0,
        debtIncreaseFromRedist: 0,
        collIncreaseFromRedist: 0,
      },
      ...(run ? { noChangeRun: run } : {}),
    },
  },
});
const run = (over = {}) => ({
  count: 3,
  firstTimestamp: 1200,
  lastTimestamp: 1320,
  firstBlock: 100,
  lastBlock: 110,
  totalDebtChange: 0,
  totalGasEth: 0,
  totalGasUsd: 0,
  ...over,
});
const settled = (coll, r = run(), before = [event("a_1", 90, ONE)], debt) =>
  settleRunMoves([event("run", r.lastBlock, coll, { run: r, debt }), ...before]).find((e) => e.id === "run");
const said = (e) => {
  const ctx = e.context.data;
  return {
    title: liquityL1Label(ctx),
    row: liquityT1Words(ctx).kind,
    filter: actionLabel(getEventActionKey(e), "liquity-v2-troves"),
    prose: liquityEventProse({ ctx, event: e })
      .L4.map((s) => s.text)
      .join(" "),
  };
};

test("balances as before: No change, and the sentence claims what was read", () => {
  const e = settled(ONE);
  const s = said(e);
  assert.equal(s.title, "No change ×3");
  assert.equal(s.row, "No change ×3");
  assert.equal(s.filter, "No change");
  assert.match(s.prose, /collateral was the same after as before/);
  assert.match(s.prose, /stands for the adjustments on Jan 1, 70\./, "one day is named once");
  assert.equal(liquitySpine(e, false).icon, "no-change");
});

test("collateral taken out: Small adjustments, with the net", () => {
  const e = settled(ONE - 10_222_955_353_462_457n);
  const s = said(e);
  assert.equal(s.title, "Small adjustments ×3");
  assert.equal(s.row, "Small adjustments ×3");
  assert.equal(s.filter, "Small adjustments");
  assert.match(s.prose, /Together they took out 0\.0102 wstETH net\./);
  const [row] = liquitySpine(e, false).tokens;
  assert.equal(row.direction, "left");
  assert.equal(row.verb, "withdrawn");
  assert.equal(getEventActionLegs(e), null);
});

test("one wei is a change, and one adjustment is singular", () => {
  const s = said(settled(ONE - 1n, run({ count: 1 })));
  assert.equal(s.title, "Small adjustment");
  assert.match(s.prose, /stands for the adjustment on Jan 1, 70, under 0\.01 wstETH/);
  assert.match(s.prose, /It took out under 0\.00000001 wstETH net\./);
});

test("debt repaid at the minimum: Small adjustments, with the sum", () => {
  const e = settled(ONE, run({ totalDebtChange: -0.03 }), undefined, 2000);
  const s = said(e);
  assert.equal(s.title, "Small adjustments ×3");
  assert.match(s.prose, /Together they repaid 0\.03 BOLD net\./);
  assert.match(s.prose, /2,000 BOLD minimum/);
  const [row] = liquitySpine(e, false).tokens;
  assert.equal(row.direction, "right");
  assert.equal(row.verb, "repaid");
});

test("the event before is not loaded, or shares the run's one block, or holds no raw balance: never No change", () => {
  const alone = settled(ONE, run(), []);
  const oneBlock = settled(ONE, run({ firstBlock: 110 }), [event("a_1", 110, ONE)]);
  const bare = event("a_1", 90, ONE);
  delete bare.context.data.stateAfter.raw;
  for (const e of [alone, oneBlock, settled(ONE, run(), [bare])]) {
    const s = said(e);
    assert.equal(s.title, "Small adjustments ×3");
    assert.equal(s.filter, "Small adjustments");
    assert.match(s.prose, /not known/);
    assert.equal(liquitySpine(e, false).icon, "unknown");
  }
});

test("a run settled on a cut list is settled again when the older events arrive", () => {
  const first = settled(ONE, run(), []);
  const again = settleRunMoves([first, event("a_1", 90, ONE)])[0];
  assert.equal(liquityL1Label(again.context.data), "No change ×3");
});
