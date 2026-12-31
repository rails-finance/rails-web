// Run by scripts/test/liquity-fork-act-coll.test.mjs through tsx: each fork's
// timeline transform builds rows from index rows, then the redemption run's
// totals and the adjust rows' classification are read off the events. Prints
// the figures as JSON.
//
// The redemption row's collateral figures are the real Ebisu LBTC row the
// redistribution flows test uses (trove 21781166…4739, block 24311707):
// coll_before 4578239, coll_after 5988588, coll_change_from_operation −5330,
// coll_increase_from_redist 1415679, at 8 decimals. Asymmetry and Base Dollar
// take the same amounts at 18 decimals.
import { buildEbisuTimeline } from "@/lib/sources/api/ebisu-timeline";
import { buildAsymmetryTimeline } from "@/lib/sources/api/asymmetry-timeline";
import { buildBasedollarTimeline } from "@/lib/sources/api/basedollar-timeline";
import { forkRedemptionRunSums } from "@/lib/shared/liquity-fork-ops";
import { isAsymmetryEvent, isBasedollarEvent, isEbisuEvent } from "@/lib/shared/types/event-shape";
import { getEventActionKey, getEventActionLegs } from "@/lib/shared/event-filter-helpers";

const TROVE = "21781166688714527500296530723073532367309289490170189364186000463222194334739";
const E18 = 10n ** 18n;

const FORKS = {
  ebisu: { build: buildEbisuTimeline, is: isEbisuEvent, branch: "lbtc", dec: 8 },
  asymmetry: { build: buildAsymmetryTimeline, is: isAsymmetryEvent, branch: "tbtc", dec: 18 },
  basedollar: { build: buildBasedollarTimeline, is: isBasedollarEvent, branch: "wcbbtc", dec: 18 },
};

/** One index row. Collateral amounts are given in 8-decimal base units and
 *  scaled to the branch's decimals; debt amounts are whole stablecoin units. */
function row(fork, i, o) {
  const k = 10n ** BigInt(fork.dec - 8);
  const c = (v) => (v == null ? null : (BigInt(v) * k).toString());
  const d = (v) => (v == null ? null : (BigInt(Math.round(v * 1e4)) * (E18 / 10000n)).toString());
  return {
    block_timestamp: String(1_769_000_000 + i * 3600),
    block_number: String(o.block ?? 24_300_000 + i),
    tx_index: 0,
    log_index: i,
    tx_hash: o.tx ?? `0x${String(i + 1).padStart(64, "0")}`,
    tx_from: "0x0000000000000000000000000000000000000001",
    collateral: fork.branch,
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
    debt_increase_from_upfront_fee: o.op ? d(o.op.fee ?? 0) : null,
    debt_increase_from_redist: o.op ? d(o.op.debtRedist ?? 0) : null,
    coll_change_from_operation: o.op ? c(o.op.coll) : null,
    coll_increase_from_redist: o.op ? c(o.op.collRedist ?? 0) : null,
    redemption_branch_price:
      o.action === "redeemCollateral" ? (100_000n * 10n ** BigInt(36 - fork.dec)).toString() : null,
  };
}

const OPEN = {
  action: "openTrove",
  collBefore: 0,
  collAfter: 4578239,
  debtBefore: 0,
  debtAfter: 2000,
  op: { debt: 2000, coll: 4578239 },
};

/** The real LBTC redemption, then an ordinary one: 0.001 taken. */
const REDEMPTIONS = [
  OPEN,
  {
    action: "redeemCollateral",
    block: 24311707,
    tx: "0xecad83a1b381510c646095c5baa4f9eaef5813ebd27636ee2fd76cadd57b6e83",
    collBefore: 4578239,
    collAfter: 5988588,
    debtBefore: 2000,
    debtAfter: 2995.9,
    op: { debt: -5.3, debtRedist: 1000, coll: -5330, collRedist: 1415679 },
  },
  {
    action: "redeemCollateral",
    collBefore: 5988588,
    collAfter: 5888588,
    debtBefore: 2995.9,
    debtAfter: 2895.9,
    op: { debt: -100, coll: -100000 },
  },
];

/** Owner adjusts, each after the open:
 *  - redistOnly: applies a pending redistribution, no collateral act, no debt act;
 *  - smallUnderRedist, small: a debt move under 0.01, with and without a redistribution;
 *  - interestNoLog: a net change under 0.01 with no TroveOperation;
 *  - zero: a touch that moves nothing;
 *  - withdrawUnderRedist: withdraws 0.00005330 while a redistribution adds
 *    0.01415679, so the net change is positive. */
const ADJUSTS = {
  redistOnly: {
    action: "adjustTrove",
    collBefore: 4578239,
    collAfter: 5993918,
    debtBefore: 2000,
    debtAfter: 3000,
    op: { debt: 0, debtRedist: 1000, coll: 0, collRedist: 1415679 },
  },
  // Repays 0.005 while a redistribution adds 0.1.
  smallUnderRedist: {
    action: "adjustTrove",
    collBefore: 4578239,
    collAfter: 4578239,
    debtBefore: 2000,
    debtAfter: 2000.095,
    op: { debt: -0.005, debtRedist: 0.1, coll: 0 },
  },
  small: {
    action: "adjustTrove",
    collBefore: 4578239,
    collAfter: 4578239,
    debtBefore: 2000,
    debtAfter: 1999.995,
    op: { debt: -0.005, coll: 0 },
  },
  // 0.004 of interest, with no operation log to say so.
  interestNoLog: {
    action: "adjustTrove",
    collBefore: 4578239,
    collAfter: 4578239,
    debtBefore: 2000,
    debtAfter: 2000.004,
  },
  zero: {
    action: "adjustTrove",
    collBefore: 4578239,
    collAfter: 4578239,
    debtBefore: 2000,
    debtAfter: 2000,
    op: { debt: 0, coll: 0 },
  },
  withdrawUnderRedist: {
    action: "adjustTrove",
    collBefore: 4578239,
    collAfter: 5988588,
    debtBefore: 2000,
    debtAfter: 3000,
    op: { debt: 0, debtRedist: 1000, coll: -5330, collRedist: 1415679 },
  },
};

function build(fork, history) {
  const rows = history.map((o, i) => row(fork, i, o));
  return fork.build(rows, fork.branch, TROVE).events;
}

const out = {};
for (const [name, fork] of Object.entries(FORKS)) {
  const events = build(fork, REDEMPTIONS).filter((e) => e.context.data.eventType === "redeemCollateral");
  const lbtc = forkRedemptionRunSums(events.slice(0, 1), fork.is);
  const pair = forkRedemptionRunSums(events, fork.is);
  const adjusts = {};
  for (const [k, o] of Object.entries(ADJUSTS)) {
    const e = build(fork, [OPEN, o])[1];
    adjusts[k] = {
      actionType: e.actionType,
      actionLabel: e.actionLabel,
      actionKey: getEventActionKey(e),
      legs: getEventActionLegs(e),
      flows: e.flows.map((f) => ({ symbol: f.symbol, direction: f.direction })),
    };
  }
  out[name] = {
    lbtc: { ...lbtc, oldColl: Math.abs(Number(events[0].context.data.collDelta)) },
    pair,
    adjusts,
  };
}
process.stdout.write(JSON.stringify(out));
