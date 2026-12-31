// Run by scripts/test/liquity-fork-l1-label.test.mjs through tsx: each case's
// fork event page title word (liquityForkL1Label, lib/liquity-fork/explorer.ts)
// beside Liquity V2's header label for the same act (liquityL1Label,
// lib/liquity/event-prose.ts). Prints the pairs as JSON.
import { liquityForkEventTitle, liquityForkL1Label } from "@/lib/liquity-fork/explorer";
import { liquityL1Label } from "@/lib/liquity/event-prose";
import { actionLabel } from "@/lib/shared/event-filter-helpers";

/** One act, as a fork context and as Liquity V2's: `coll`/`debt` the act's
 *  moves, `rate` the rate before and after. */
const CASES = {
  open: { op: "openTrove" },
  openJoin: { op: "openTroveAndJoinBatch" },
  close: { op: "closeTrove" },
  liquidate: { op: "liquidate" },
  noChange: { op: "adjustTrove", coll: 0, debt: 0 },
  add: { op: "adjustTrove", coll: 0.5, debt: 0 },
  withdraw: { op: "adjustTrove", coll: -0.5, debt: 0 },
  borrow: { op: "adjustTrove", coll: 0, debt: 100 },
  repay: { op: "adjustTrove", coll: 0, debt: -100 },
  addBorrow: { op: "adjustTrove", coll: 0.5, debt: 100 },
  withdrawRepay: { op: "adjustTrove", coll: -0.5, debt: -100 },
  rateUp: { op: "adjustTroveInterestRate", rate: [5, 6] },
  rateDown: { op: "adjustTroveInterestRate", rate: [6, 5] },
  rateUnknown: { op: "adjustTroveInterestRate" },
  applyDebt: { op: "applyPendingDebt" },
  redemption: { op: "redeemCollateral" },
  delegate: { op: "setInterestBatchManager" },
  leaveDelegate: { op: "removeFromBatch" },
  transfer: { op: "transferTrove" },
  batchRate: { op: "setBatchManagerAnnualInterestRate" },
};

function forkCtx(c) {
  return {
    eventType: c.op,
    collateralSymbol: "WBTC",
    collDelta: String(c.coll ?? 0),
    debtDelta: String(c.debt ?? 0),
    collAfter: "1",
    debtAfter: "1000",
    collBefore: "1",
    debtBefore: "1000",
    rateBefore: c.rate ? String(c.rate[0]) : undefined,
    interestRate: c.rate ? String(c.rate[1]) : "5",
    isBatched: false,
    isOpen: false,
  };
}

function v2Ctx(c) {
  return {
    operation: c.op,
    troveOperation:
      c.coll != null || c.debt != null
        ? { collChangeFromOperation: c.coll ?? 0, debtChangeFromOperation: c.debt ?? 0 }
        : undefined,
    stateBefore: c.rate ? { annualInterestRate: c.rate[0] } : undefined,
    stateAfter: c.rate ? { annualInterestRate: c.rate[1] } : undefined,
  };
}

const pairs = {};
for (const [k, c] of Object.entries(CASES))
  pairs[k] = { fork: liquityForkL1Label(forkCtx(c)), v2: liquityL1Label(v2Ctx(c)) };

const feeCut = {
  title: liquityForkL1Label(forkCtx({ op: "lowerBatchManagerAnnualFee" })),
  filter: actionLabel("lowerBatchManagerAnnualFee", "ebisu"),
};

/** The page title through the event: a leave-delegate row on Ebisu, and a
 *  no-change adjust as the timeline transform marks it. */
const event = (op, actionType = op, more = {}) => ({
  id: "t",
  txHash: "0x0",
  blockNumber: 1,
  timestamp: 1,
  wallet: "",
  actionType,
  actionLabel: "",
  flows: [],
  context: { protocol: "ebisu", data: { ...forkCtx({ op }), ...more } },
});
const titles = {
  leaveDelegate: liquityForkEventTitle(event("removeFromBatch"), "ebisu").kind,
  noChange: liquityForkEventTitle(event("adjustTrove", "adjustTrove_noChange"), "ebisu").kind,
  // 0.004 of net change: interest where no operation log says otherwise.
  interestOnly: liquityForkEventTitle(event("adjustTrove", "adjustTrove_noChange", { debtDelta: "0.004" }), "ebisu")
    .kind,
  smallRepay: liquityForkEventTitle(
    event("adjustTrove", "adjustTrove_noChange", {
      debtDelta: "-0.001",
      operation: { debtFromOperation: "-0.005", debtUpfrontFee: "0" },
    }),
    "ebisu",
  ).kind,
};

console.log(JSON.stringify({ pairs, feeCut, titles }));
