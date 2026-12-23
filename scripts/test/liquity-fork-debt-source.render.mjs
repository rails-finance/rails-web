// Run by scripts/test/liquity-fork-debt-source.test.mjs through tsx: Ebisu
// timeline rows are built from index rows, then the debt receipts are read off
// them: the per-event receipt (forkDebtMoveOps → debtDeltaProv), the redemption
// run's debt note, and the lifetime flows' receipts from the economics tower.
// A windowed page then reads the same history as the index's summed part below
// the cut plus the page's events, with and without the index's fallback count,
// and a served redemption folder's debt pair reads its note off the index's
// count. Prints the receipts as JSON.
//
// The history: an open, a redemption with its TroveOperation, a redemption with
// none (its debt is the net change), and a repayment with its TroveOperation.
import { buildEbisuTimeline } from "@/lib/sources/api/ebisu-timeline";
import { forkDebtMove, forkDebtMoveOps, forkRedemptionRunSums } from "@/lib/shared/liquity-fork-ops";
import { forkFolderLegNote, forkRunDebtNote } from "@/lib/shared/liquity-fork-provenance";
import { debtDeltaProv } from "@/lib/ebisu/event-provenance";
import { computeEbisuEconomics, ebisuLifetimeWithOpening } from "@/lib/ebisu/economics";
import { toServedFolder } from "@/lib/sources/api/timeline-folder-wire";
import { folderAggregates } from "@/lib/shared/timeline-folder";
import { mergeFlowBuckets } from "@/lib/shared/timeline-folder-reductions";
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

const VIEW = {
  id: TROVE,
  collateralType: "LBTC",
  atBlock: 24_300_003,
  isBatched: false,
  collateral: 0.0485,
  debt: 2350,
  priceUsd: 100_000,
};
const tower = computeEbisuEconomics(VIEW, events);
const flowProv = (lines, key) => lines.find((l) => l.key === key)?.prov ?? null;

// The index's summed part of a windowed page, in base units: the first `n`
// events of HISTORY, as the summary's flowsSql sums them. `netCounts` is the
// debt bucket's count of rows with no TroveOperation; null leaves the field
// out, as a server that predates it does.
const W = (v) => (BigInt(Math.round(v * 1e4)) * (E18 / 10000n)).toString();
function opening(n, netCounts) {
  const legs = { coll: {}, debt: {}, usd: {} };
  const add = (b, leg, v) => (legs[b][leg] = (legs[b][leg] ?? 0) + v);
  for (const o of HISTORY.slice(0, n)) {
    const dc = o.collAfter - o.collBefore;
    const dop = o.op ? o.op.debt : o.debtAfter - o.debtBefore;
    if (o.action === "redeemCollateral") {
      add("coll", "collRedeemed", -dc);
      add("debt", "debtRedeemed", -dop);
      add("usd", "collRedeemedUsd", -dc);
    } else {
      if (dc > 0) add("coll", "deposited", dc);
      if (dop > 0) add("debt", "borrowed", dop);
      if (dop < 0) add("debt", "repaid", -dop);
    }
  }
  const bucket = (key, decimals, l, conv) => ({
    key,
    keyKind: "position",
    decimals,
    epoch: null,
    legs: Object.fromEntries(Object.entries(l).map(([k, v]) => [k, conv(v)])),
  });
  return {
    flows: [
      bucket("collateral", 8, legs.coll, String),
      { ...bucket("debt", 18, legs.debt, W), ...(netCounts ? { netCounts } : {}) },
      bucket("collateralUsd", 36, legs.usd, (v) => (BigInt(v) * 100_000n * 10n ** 28n).toString()),
    ],
  };
}
/** The redeemed-debt receipt of a page whose window opens after `n` events. */
const windowed = (n, netCounts) => {
  const page = events.slice(n);
  const life = ebisuLifetimeWithOpening(page, opening(n, netCounts));
  return flowProv(computeEbisuEconomics(VIEW, page, life).debt.liquidated, "debt-redeemed");
};

// A served redemption folder of five, as rails-server sends it: the debt pair
// with the index's count, or without one from an older server.
const upstreamFolder = (netCount) => ({
  id: "f1",
  kind: "redemption",
  count: 5,
  txCount: 5,
  ordinalFirst: 2,
  ordinalLast: 6,
  firstAt: 1_769_003_600,
  lastAt: 1_769_018_000,
  firstBlock: 24_300_001,
  lastBlock: 24_300_005,
  legs: [
    {
      verb: "Cleared",
      asset: "debt",
      assetKeyKind: "position",
      amount: W(500),
      count: 5,
      ...(netCount != null ? { netCount } : {}),
      provWhat: "Debt cleared",
    },
    {
      verb: "Reduced",
      asset: "collateral",
      assetKeyKind: "position",
      amount: "500000",
      count: 5,
      provWhat: "Collateral sent to redeemers",
    },
  ],
  counts: [{ key: "redeemCollateral", count: 5 }],
  other: 0,
  stateBefore: null,
  stateAfter: null,
  outlier: null,
  flows: null,
  actors: null,
  byDay: [],
});
const servedNotes = (netCount) => {
  const folder = toServedFolder(upstreamFolder(netCount), {
    symbol: () => undefined,
    decimals: (k) => (k === "debt" ? 18 : 8),
  });
  // The fork register's `legNote` (lib/shared/liquity-fork-timeline-runs.tsx).
  return folderAggregates(folder, { legNote: forkFolderLegNote }).map((a) => ({
    verb: a.verb,
    value: a.value,
    provNote: a.provNote ?? null,
  }));
};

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
    windowed: {
      // The fallback below the cut, counted by the index; none on the page.
      serverOnly: windowed(3, { borrowed: 0, debtRedeemed: 1 }),
      // The same window from a server that sends no count.
      serverOnlyOld: windowed(3, null),
      // The fallback on the page; the index counted none below the cut.
      pageOnly: windowed(2, { borrowed: 0, debtRedeemed: 0 }),
      pageOnlyOld: windowed(2, null),
      // The index's count is added to the page's: 1 below the cut (stated
      // for the sum's sake; HISTORY's first two events matched) and the
      // page's 1.
      summed: windowed(2, { borrowed: 0, debtRedeemed: 1 }),
    },
    served: { one: servedNotes(1), none: servedNotes(0), old: servedNotes(null) },
    // The summary's debt bucket merged with a folder's: counts add while both
    // carry them, and one without leaves the merge without.
    merged: (() => {
      const debt = (legs, netCounts) => ({
        key: "debt",
        decimals: 18,
        epoch: null,
        legs,
        ...(netCounts ? { netCounts } : {}),
      });
      const summary = debt({ debtRedeemed: "5", borrowed: "2" }, { debtRedeemed: 1, borrowed: 0 });
      const folder = debt({ debtRedeemed: "3", repaid: "1" }, { debtRedeemed: 2, repaid: 0 });
      return {
        both: mergeFlowBuckets([summary], [folder])[0],
        folderOld: mergeFlowBuckets([summary], [debt({ debtRedeemed: "3" }, null)])[0],
        summaryUntouched: summary.netCounts,
      };
    })(),
  }),
);
