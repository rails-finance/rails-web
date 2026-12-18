// Run by scripts/test/liquity-fork-redist-flows.test.mjs through tsx: each
// fork's Trove histories built by its timeline transform from index rows, then
// replayed into the lifetime flows and the tower. Prints the figures as JSON.
//
// The redemption row's collateral figures are a real Ebisu LBTC row (trove
// 21781166…4739, block 24311707, tx 0xecad83a1…6e83): coll_before 4578239,
// coll_after 5988588, coll_change_from_operation −5330,
// coll_increase_from_redist 1415679, at 8 decimals. Its debt figures and the
// price are synthetic. Asymmetry and Base Dollar have no 8-decimal branch, so
// they take the same amounts at 18 decimals.
import { buildEbisuTimeline } from "@/lib/sources/api/ebisu-timeline";
import { buildAsymmetryTimeline } from "@/lib/sources/api/asymmetry-timeline";
import { buildBasedollarTimeline } from "@/lib/sources/api/basedollar-timeline";
import { computeEbisuEconomics, ebisuLifetimeWithOpening } from "@/lib/ebisu/economics";
import { computeAsymmetryEconomics, asymmetryLifetimeWithOpening } from "@/lib/asymmetry/economics";
import { computeBasedollarEconomics, basedollarLifetimeWithOpening } from "@/lib/basedollar/economics";

const TROVE = "21781166688714527500296530723073532367309289490170189364186000463222194334739";
const E18 = 10n ** 18n;

const FORKS = {
  ebisu: {
    build: buildEbisuTimeline,
    merge: ebisuLifetimeWithOpening,
    tower: computeEbisuEconomics,
    branch: "lbtc",
    symbol: "LBTC",
    dec: 8,
  },
  asymmetry: {
    build: buildAsymmetryTimeline,
    merge: asymmetryLifetimeWithOpening,
    tower: computeAsymmetryEconomics,
    branch: "tbtc",
    symbol: "tBTC",
    dec: 18,
  },
  basedollar: {
    build: buildBasedollarTimeline,
    merge: basedollarLifetimeWithOpening,
    tower: computeBasedollarEconomics,
    branch: "wcbbtc",
    symbol: "wcbBTC",
    dec: 18,
  },
};

/** One index row. Collateral amounts are given in 8-decimal base units and
 *  scaled to the branch's decimals; debt amounts are whole ebUSD-like units. */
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
    // 100,000 USD at the fork price scale 1e(36 − decimals); synthetic.
    redemption_branch_price:
      o.action === "redeemCollateral" ? (100_000n * 10n ** BigInt(36 - fork.dec)).toString() : null,
  };
}

/** The real row's history: an open at the row's coll_before, then the redemption. */
const LBTC_HISTORY = [
  {
    action: "openTrove",
    collBefore: 0,
    collAfter: 4578239,
    debtBefore: 0,
    debtAfter: 2000,
    op: { debt: 2000, coll: 4578239 },
  },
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
];

/** An ordinary redemption with no redistribution: open 1.0, 0.1 redeemed. */
const PLAIN_HISTORY = [
  {
    action: "openTrove",
    collBefore: 0,
    collAfter: 100000000,
    debtBefore: 0,
    debtAfter: 50000,
    op: { debt: 50000, coll: 100000000 },
  },
  {
    action: "redeemCollateral",
    collBefore: 100000000,
    collAfter: 90000000,
    debtBefore: 50000,
    debtAfter: 40000,
    op: { debt: -10000, coll: -10000000 },
  },
];

/** An adjust that applies a pending redistribution: 0.5 added by the owner,
 *  0.2 passed in by the redistribution on the same touch. */
const ADJUST_HISTORY = [
  {
    action: "openTrove",
    collBefore: 0,
    collAfter: 100000000,
    debtBefore: 0,
    debtAfter: 50000,
    op: { debt: 50000, coll: 100000000 },
  },
  {
    action: "adjustTrove",
    collBefore: 100000000,
    collAfter: 170000000,
    debtBefore: 50000,
    debtAfter: 50000,
    op: { debt: 0, coll: 50000000, collRedist: 20000000 },
  },
];

const EMPTY_OPENING = {
  cutoffBlock: 1,
  totalEvents: 0,
  firstTimestamp: null,
  lastTimestamp: null,
  firstBlock: null,
  lastBlock: null,
  byAction: [],
  byDay: [],
  byAsset: null,
  actors: null,
  flows: [],
  omitted: [],
};

function viewOf(fork, events) {
  const last = events[events.length - 1].context.data;
  return {
    id: TROVE,
    collateralType: fork.symbol,
    atBlock: 24311707,
    isBatched: false,
    priceUsd: 100000,
    collateral: Number(last.collAfter),
    debt: Number(last.debtAfter),
  };
}

function figures(fork, f, tower) {
  const line = (lines, key) => (lines ?? []).find((l) => l.key === key)?.amount ?? null;
  return {
    flows: f,
    tower: {
      redeemed: line(tower.collateral.liquidated, "coll-redeemed"),
      redist: line(tower.collateral.received, "coll-redist"),
      redistLabel: tower.collateral.received?.[0]?.flowLabel ?? null,
      redistProv: tower.collateral.received?.[0]?.prov?.via ?? null,
      deposited: tower.collateral.lifetimeInflow,
      collTaken: tower.redemptionOutcome?.collTaken ?? null,
    },
  };
}

function run(fork, history) {
  const rows = history.map((o, i) => row(fork, i, o));
  const { events } = fork.build(rows, fork.branch, TROVE);
  const f = fork.merge(events, EMPTY_OPENING, null);
  const view = viewOf(fork, events);
  const tower = fork.tower(view, events);
  return {
    ...figures(fork, f, tower),
    collAfter: view.collateral,
    // The old sum, max(−collDelta, 0) on each redemption row, for comparison.
    oldRedeemed: events
      .map((e) => e.context.data)
      .filter((c) => c.eventType === "redeemCollateral")
      .reduce((s, c) => s + Math.max(-Number(c.collDelta), 0), 0),
  };
}

/** The real history summarised below a cut, as the server's opening legs
 *  carry it: every leg in base units under its TroveFlows name. */
function windowed(fork) {
  const k = 10n ** BigInt(fork.dec - 8);
  const opening = {
    ...EMPTY_OPENING,
    cutoffBlock: 24311708,
    totalEvents: 2,
    flows: [
      {
        key: "collateral",
        keyKind: "position",
        decimals: fork.dec,
        epoch: null,
        legs: {
          deposited: (4578239n * k).toString(),
          collRedeemed: (5330n * k).toString(),
          collFromRedist: (1415679n * k).toString(),
        },
      },
      {
        key: "debt",
        keyKind: "position",
        decimals: 18,
        epoch: null,
        legs: { borrowed: (30012n * 10n ** 17n).toString(), debtRedeemed: (53n * 10n ** 17n).toString() },
      },
      {
        key: "collateralUsd",
        keyKind: "position",
        decimals: 36,
        epoch: null,
        legs: { collRedeemedUsd: (5330n * k * 100_000n * 10n ** BigInt(36 - fork.dec)).toString() },
      },
    ],
  };
  const f = fork.merge([], opening, null);
  const view = {
    id: TROVE,
    collateralType: fork.symbol,
    atBlock: 24311707,
    isBatched: false,
    priceUsd: 100000,
    collateral: 0.05988588,
    debt: 2995.9,
  };
  return figures(fork, f, fork.tower(view, [], f));
}

const out = {};
for (const [name, fork] of Object.entries(FORKS)) {
  out[name] = {
    lbtc: run(fork, LBTC_HISTORY),
    plain: run(fork, PLAIN_HISTORY),
    adjust: run(fork, ADJUST_HISTORY),
    windowed: windowed(fork),
  };
}
process.stdout.write(JSON.stringify(out));
