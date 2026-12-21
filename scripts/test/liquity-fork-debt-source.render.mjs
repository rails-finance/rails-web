// Run by scripts/test/liquity-fork-debt-source.test.mjs through tsx: Ebisu
// timeline rows are built from index rows, then the debt receipts are read off
// them: the per-event receipt (forkDebtMoveOps → debtDeltaProv), the redemption
// run's debt note, and the lifetime flows' receipts from the economics tower.
// Prints the receipts as JSON.
//
// The history: an open, a redemption with its TroveOperation, a redemption with
// none (its debt is the net change), and a repayment with its TroveOperation.
import { buildEbisuTimeline } from "@/lib/sources/api/ebisu-timeline";
import { forkDebtMove, forkDebtMoveOps, forkRedemptionRunSums } from "@/lib/shared/liquity-fork-ops";
import { forkRunDebtNote } from "@/lib/shared/liquity-fork-provenance";
import { debtDeltaProv } from "@/lib/ebisu/event-provenance";
import { computeEbisuEconomics } from "@/lib/ebisu/economics";
import { isEbisuEvent } from "@/lib/shared/types/event-shape";

const TROVE = "21781166688714527500296530723073532367309289490170189364186000463222194334739";
const E18 = 10n ** 18n;
const BRANCH = "lbtc";

/** One index row: collateral in 8-decimal base units, debt in whole ebUSD. */
function row(i, o) {
  const c = (v) => (v == null ? null : String(v));
  const d = (v) => (v == null ? null : (BigInt(Math.round(v * 1e4)) * (E18 / 10000n)).toString());
  return {
    block_timestamp: String(1_769_000_000 + i * 3600),
    block_number: String(24_300_000 + i),
    tx_index: 0,
    log_index: i,
    tx_hash: `0x${String(i + 1).padStart(64, "0")}`,
    tx_from: "0x0000000000000000000000000000000000000001",
    collateral: BRANCH,
    trove_id: TROVE,
    action: o.action,
    is_batched: false,
    was_batched: i === 0 ? null : false,
    batch_manager: null,
    coll_before: c(o.collBefore),
    coll_after: c(o.collAfter),
    debt_before: d(o.debtBefore),
    debt_after: d(o.debtAfter),
    stake: c(o.collAfter),
    annual_interest_rate: "50000000000000000",
    debt_change_from_operation: o.op ? d(o.op.debt) : null,
    debt_increase_from_upfront_fee: o.op ? d(0) : null,
    debt_increase_from_redist: o.op ? d(0) : null,
    coll_change_from_operation: o.op ? c(o.op.coll) : null,
    coll_increase_from_redist: o.op ? c(0) : null,
    redemption_branch_price: o.action === "redeemCollateral" ? (100_000n * 10n ** 28n).toString() : null,
  };
}

const HISTORY = [
  {
    action: "openTrove",
    collBefore: 0,
    collAfter: 5000000,
    debtBefore: 0,
    debtAfter: 3000,
    op: { debt: 3000, coll: 5000000 },
  },
  {
    action: "redeemCollateral",
    collBefore: 5000000,
    collAfter: 4900000,
    debtBefore: 3000,
    debtAfter: 2900,
    op: { debt: -100, coll: -100000 },
  },
  { action: "redeemCollateral", collBefore: 4900000, collAfter: 4850000, debtBefore: 2900, debtAfter: 2850 },
  {
    action: "adjustTrove",
    collBefore: 4850000,
    collAfter: 4850000,
    debtBefore: 2850,
    debtAfter: 2350,
    op: { debt: -500, coll: 0 },
  },
];

const events = buildEbisuTimeline(
  HISTORY.map((o, i) => row(i, o)),
  BRANCH,
  TROVE,
).events;
const coords = (e) => ({ txHash: e.txHash, blockNumber: e.blockNumber, collateralType: "LBTC", isBatched: false });
const receipt = (e) => {
  const ctx = e.context.data;
  return {
    fromOperation: forkDebtMove(ctx).fromOperation,
    prov: debtDeltaProv(coords(e), forkDebtMoveOps(ctx), ctx.origin?.debt),
  };
};

const redemptions = events.filter((e) => e.context.data.eventType === "redeemCollateral");
const matchedRun = forkRedemptionRunSums(redemptions.slice(0, 1), isEbisuEvent);
const mixedRun = forkRedemptionRunSums(redemptions, isEbisuEvent);

const tower = computeEbisuEconomics(
  {
    id: TROVE,
    collateralType: "LBTC",
    atBlock: 24_300_003,
    isBatched: false,
    collateral: 0.0485,
    debt: 2350,
    priceUsd: 100_000,
  },
  events,
);
const flowProv = (lines, key) => lines.find((l) => l.key === key)?.prov ?? null;

process.stdout.write(
  JSON.stringify({
    matched: receipt(redemptions[0]),
    unmatched: receipt(redemptions[1]),
    run: {
      matched: { ...matchedRun, note: forkRunDebtNote(matchedRun.debtNetCount) },
      mixed: { ...mixedRun, note: forkRunDebtNote(mixedRun.debtNetCount) },
    },
    lifetime: {
      redeemed: flowProv(tower.debt.liquidated, "debt-redeemed"),
      repaid: flowProv(tower.debt.exited, "debt-repaid"),
    },
  }),
);
