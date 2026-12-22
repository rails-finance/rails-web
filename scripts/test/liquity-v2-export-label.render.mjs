// Run by scripts/test/liquity-v2-export-label.test.mjs through tsx: the CSV's
// Action cell and the share image's verb for Liquity V2 rows carrying the
// server's labels, and for a fork row. Prints them as JSON.
import { exportActionLabel } from "@/lib/shared/event-filter-helpers";
import { eventCardModel } from "@/lib/share/event-model";
import { eventsToCsv } from "@/lib/shared/events-to-csv";

/** A Liquity V2 row as the server serves it: its operation and the server's
 *  label (rails-server liquity-v2-event.ts ACTION_LABELS). */
const STATE = { debt: 1000, coll: 1, annualInterestRate: 5, collateralRatio: 200 };
const v2 = (operation, serverLabel, extra = {}) => ({
  id: `${operation}-1`,
  txHash: "0x0",
  blockNumber: 1,
  timestamp: 1_700_000_000,
  wallet: "0x1",
  actionType: operation,
  actionLabel: serverLabel,
  flows: [],
  context: {
    protocol: "liquity-v2-troves",
    data: { collateralType: "WETH", troveId: "1", operation, stateBefore: STATE, stateAfter: STATE, ...extra },
  },
});

const ROWS = {
  openTrove: v2("openTrove", "Open Trove"),
  openTroveAndJoinBatch: v2("openTroveAndJoinBatch", "Open Trove + Join Batch"),
  closeTrove: v2("closeTrove", "Close Trove"),
  adjustTrove: v2("adjustTrove", "Adjust Trove", {
    troveOperation: { collChangeFromOperation: 1, debtChangeFromOperation: 0 },
  }),
  adjustTroveInterestRate: v2("adjustTroveInterestRate", "Adjust Interest Rate"),
  applyPendingDebt: v2("applyPendingDebt", "Apply Pending Debt"),
  liquidate: v2("liquidate", "Liquidate"),
  redeemCollateral: v2("redeemCollateral", "Redeem Collateral"),
  setInterestBatchManager: v2("setInterestBatchManager", "Set Batch Manager"),
  removeFromBatch: v2("removeFromBatch", "Leave Batch"),
  transferTrove: v2("transferTrove", "Transfer Trove"),
  setBatchManagerAnnualInterestRate: v2("setBatchManagerAnnualInterestRate", "Update Batch Rate"),
  adjustZombieTrove: v2("adjustZombieTrove", "Adjust Zombie Trove"),
};

const fork = {
  ...v2("x", "Withdraw"),
  context: { protocol: "ebisu", data: { eventType: "adjustTrove" } },
};

const labels = Object.fromEntries(Object.entries(ROWS).map(([k, e]) => [k, exportActionLabel(e)]));
const share = eventCardModel(ROWS.setInterestBatchManager, { session: "liquity-v2", subject: "Trove" }).actionLabel;
// The CSV's Action cell: the data line's third column.
const csv = eventsToCsv([ROWS.removeFromBatch]).split("\r\n")[1].split(",")[2];

console.log(JSON.stringify({ labels, share, csv, fork: exportActionLabel(fork) }));
