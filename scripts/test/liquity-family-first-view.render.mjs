// Run by scripts/test/liquity-family-first-view.test.mjs through tsx: the
// Liquity family's position overview (Ebisu, Asymmetry, Base Dollar and
// Liquity V1) drawn to static markup in each state, open with and without
// the live read, closed, liquidated and fully redeemed. The rows take the
// listing summary's shape (`viewFromSummary`) and the fork live read's
// (`LiquityForkTroveChainResponse`); the Ebisu Trove is the real LBTC Trove
// of scripts/test/liquity-fork-act-coll.render.mjs, its collateral the
// 0.05988588 LBTC its redemption row left. Prints each state's text.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
// The strings files (content/<protocol>/*.yaml), parsed as the app's loader
// parses them (scripts/yaml-loader.cjs).
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { LiquityForkFirstView } = await import("@/components/protocol/liquity-fork/liquity-fork-first-view");
const { LiquityForkPositionNotice } = await import("@/components/protocol/liquity-fork/liquity-fork-position-notice");
const { PositionNoticeBox } = await import("@/components/protocol/liquity-family/position-notice-box");
const { redistributionWaiting } = await import("@/components/protocol/liquity-family/redistribution-waiting");
const { ShutdownBullet } = await import("@/components/protocol/liquity-family/shutdown-bullet");
const { branchShutdownState } = await import("@/lib/liquity-fork/shutdown");
const { dormantStatement } = await import("@/components/protocol/liquity-family/dormant-notice");
const { liquityV2Redistribution } = await import("@/lib/liquity-v2/redistribution");
const { LiquityV1PositionNotice } = await import("@/components/protocol/liquity-v1/liquity-v1-position-notice");
const { LiquityV1FirstView } = await import("@/components/protocol/liquity-v1/liquity-v1-first-view");
const { viewFromForkSummary, liveFromForkChain } = await import(
  "@/components/protocol/liquity-family/liquity-position-card"
);
const { forkRoomToBorrow, liquityForkPanelColumns } = await import(
  "@/components/protocol/liquity-fork/liquity-fork-risk-slot"
);
const { liquityForkFlowEvents } = await import("@/lib/shared/liquity-flows");
const { liquityV1FlowEvents } = await import("@/lib/liquity-v1/flows");
const { recordedShutdown, shutdownDateProv } = await import("@/lib/shared/liquity-family-shutdown");
const { liquityRedemptionOutcome } = await import("@/lib/liquity/economics-explanation");
const { liquityForkTroveToMarkdown } = await import("@/lib/shared/liquity-fork-position-markdown");
const { liquityFlowTimeline, liquityLiqLevel } = await import("@/lib/shared/liquity-flows");
const { isAsymmetryEvent, isBasedollarEvent, isEbisuEvent } = await import("@/lib/shared/types/event-shape");
const IS = { asymmetry: isAsymmetryEvent, basedollar: isBasedollarEvent, ebisu: isEbisuEvent };
const h = React.createElement;

const TROVE = "21781166688714527500296530723073532367309289490170189364186000463222194334739";
const T0 = 1_769_000_000;

function summary(o) {
  return {
    id: TROVE,
    status: "open",
    collateralType: "LBTC",
    collateral: 0.05988588,
    debt: 3200,
    peakCollateral: 0.08,
    peakDebt: 4100,
    interestRate: 5,
    isBatched: false,
    lastActivityAt: T0 + 86400 * 40,
    txCount: 6,
    liquidationCount: 0,
    redemptionCount: 1,
    owner: "0x0000000000000000000000000000000000000001",
    lastOwner: "0x0000000000000000000000000000000000000001",
    ownerEns: null,
    priceUsd: 98000,
    priceStale: false,
    collateralUsd: 0.05988588 * 98000,
    collateralRatio: (0.05988588 * 98000) / 3200,
    ...o,
  };
}

function chain(protocol, symbol, dec, o = {}) {
  return {
    protocol,
    branch: symbol.toLowerCase(),
    symbol,
    troveId: TROVE,
    blockNumber: 24_400_000,
    status: "active",
    entireDebtRaw: "3201000000000000000000",
    entireDebt: 3201,
    entireCollRaw: (5988588n * 10n ** BigInt(dec - 8)).toString(),
    entireColl: 0.05988588,
    collDecimals: dec,
    accruedInterest: 1,
    accruedBatchManagementFee: 0,
    redistDebtGain: 0,
    redistCollGain: 0,
    recordedDebt: 3200,
    annualInterestRatePct: 5,
    annualInterestRateRaw: "50000000000000000",
    priceUsd: 98000,
    priceStale: false,
    oracleDown: false,
    icr: (0.05988588 * 98000) / 3201,
    mcr: 1.1,
    ccr: 1.5,
    scr: 1.1,
    liqPriceUsd: (3201 * 1.1) / 0.05988588,
    branchDebt: null,
    branchColl: null,
    branchTcr: null,
    inSortedList: true,
    redeemedFirst: false,
    debtInFront: 120000,
    trovesAhead: 14,
    chainStale: false,
    ...o,
  };
}

/** A fork event in the shape the timeline builders give it
 *  (lib/sources/api/ebisu-timeline.ts): absolutes before and after, the
 *  operation row's facts, the rate as a fraction. */
function fe(protocol, i, eventType, o) {
  return {
    id: `${protocol}-${i}`,
    timestamp: T0 + i * 86400 * 10,
    txHash: `0x${String(i + 1).padStart(64, "0")}`,
    blockNumber: 24_300_000 + i,
    context: {
      protocol,
      data: {
        eventType,
        collateralSymbol: "X",
        collBefore: String(o.cb ?? 0),
        collAfter: String(o.ca ?? 0),
        debtBefore: String(o.db ?? 0),
        debtAfter: String(o.da ?? 0),
        collDelta: String((o.ca ?? 0) - (o.cb ?? 0)),
        debtDelta: String((o.da ?? 0) - (o.db ?? 0)),
        interestRate: o.rate ?? "5",
        isBatched: false,
        ...(o.op
          ? {
              operation: {
                debtFromOperation: String(o.op.debt),
                debtUpfrontFee: String(o.op.fee ?? 0),
                debtFromRedist: String(o.op.redist ?? 0),
                collFromOperation: "0",
                collFromRedist: "0",
              },
            }
          : {}),
        ...(o.surplus != null ? { liquidation: { collSurplus: String(o.surplus) } } : {}),
      },
    },
  };
}

// The live Asymmetry Trove's life: opened with 3,000 USDaf and a 10 USDaf
// fee, a rate change, a redemption of 100, 3,201 owed today.
const ASYM_LIFE = [
  fe("asymmetry", 0, "openTrove", { ca: 0.08, da: 3010, op: { debt: 3000, fee: 10 } }),
  fe("asymmetry", 1, "adjustTroveInterestRate", {
    cb: 0.08,
    ca: 0.08,
    db: 3010,
    da: 3290,
    rate: "6",
    op: { debt: 0 },
  }),
  fe("asymmetry", 2, "redeemCollateral", { cb: 0.08, ca: 0.05988588, db: 3300, da: 3200, op: { debt: -100 } }),
];
// The closed Base Dollar Trove: opened with 4,100 BD (20 of it fee), closed
// repaying 4,180.
const BD_LIFE = [
  fe("basedollar", 0, "openTrove", { ca: 0.08, da: 4100, op: { debt: 4080, fee: 20 } }),
  fe("basedollar", 30, "closeTrove", { cb: 0.08, db: 4180, op: { debt: -4180 } }),
];
// The liquidated Ebisu Trove: 0.004 LBTC of its 0.08 left for the owner.
const EBISU_LIFE = [
  fe("ebisu", 0, "openTrove", { ca: 0.08, da: 4100, op: { debt: 4100 } }),
  fe("ebisu", 4, "liquidate", { cb: 0.08, db: 4150, surplus: 0.004 }),
];
// The same Trove liquidated with its operation row: 60 ebUSD of
// redistributed debt and 40 of interest since its opening, 4,200 cleared;
// the surplus claimed a year later is not part of its life.
const EBISU_REDIST = [
  fe("ebisu", 0, "openTrove", { ca: 0.08, da: 4100, op: { debt: 4100 } }),
  fe("ebisu", 4, "liquidate", { cb: 0.08, db: 4200, surplus: 0.004, op: { debt: -4200, redist: 60 } }),
  fe("ebisu", 40, "claimCollateral", {}),
];
// An opening with no operation row: its debt cannot be split from interest.
const EBISU_NO_OP_OPEN = [
  fe("ebisu", 0, "openTrove", { ca: 0.08, da: 5000 }),
  fe("ebisu", 4, "closeTrove", { cb: 0.08, db: 5050, op: { debt: -5050 } }),
];
// Liquity V1: opened with 11,000 LUSD, 50 of it the borrowing fee, then
// three redemptions to zero.
const v1e = (i, eventType, o) => ({
  id: `v1-${i}`,
  timestamp: T0 - (4 - i) * 86400 * 30,
  txHash: `0x${String(i + 7).padStart(64, "0")}`,
  blockNumber: 18_000_000 + i,
  context: {
    protocol: "liquity-v1",
    data: {
      eventType,
      collBefore: String(o.cb ?? 0),
      collAfter: String(o.ca ?? 0),
      debtBefore: String(o.db ?? 0),
      debtAfter: String(o.da ?? 0),
      collDelta: "0",
      debtDelta: "0",
      ...(o.fee != null ? { borrowingFee: String(o.fee) } : {}),
    },
  },
});
// A wallet that closed a Trove and opened another: its life is the second.
const V1_REOPENED = [
  v1e(0, "openTrove", { ca: 14, da: 11000, fee: 50 }),
  v1e(1, "closeTrove", { cb: 14, db: 11000 }),
  v1e(3, "openTrove", { ca: 12.5, da: 9000, fee: 25 }),
];
const V1_REOPENED_CLOSED = [...V1_REOPENED, v1e(5, "closeTrove", { cb: 12.5, db: 9000 })];
const V1_LIFE = [
  v1e(0, "openTrove", { ca: 14, da: 11000, fee: 50 }),
  v1e(1, "redemption", { cb: 14, ca: 10, db: 11000, da: 6000 }),
  v1e(2, "redemption", { cb: 10, ca: 6, db: 6000, da: 2000 }),
  v1e(4, "redemption", { cb: 6, ca: 5.2, db: 2000, da: 0 }),
];

const V1_LIQUIDATED = [
  v1e(0, "openTrove", { ca: 14, da: 11000, fee: 50 }),
  v1e(4, "liquidation", { cb: 14, ca: 0, db: 11000, da: 0 }),
];
// The same end with its receipt: 4 of the 14 ETH was set aside for the owner.
const V1_CAPPED = structuredClone(V1_LIQUIDATED);
Object.assign(V1_CAPPED[1].context.data, {
  collDelta: "-14",
  eventRead: { liquidation: { share: "trove", surplusEth: "4" } },
});
const V1_CLAIMED = {
  pool: "0x3D32e8b97Ed5881324241Cf03b2DA5E2EBcE5521",
  blockNumber: 24_400_000,
  surplus: 5.2,
  claimable: 0,
  claimableRaw: "0",
  claimed: { block: 24_400_100, txHash: null, timestamp: T0 + 6 * 86400 },
};

const assets = [{ symbol: "BTC", price: 98000 }];
const text = (el) =>
  renderToStaticMarkup(el)
    // A sign that follows a number's markup directly stands against it.
    .replace(/(?:<[^>]+>)+%/g, "%")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const markup = (el) => renderToStaticMarkup(el);

function fork(protocol, s, live, history = null, more = {}, over = {}) {
  const v = viewFromForkSummary(protocol, summary(s));
  const c = live ? chain(protocol, v.collateralType, live, over) : null;
  const el = h(LiquityForkFirstView, {
    protocol,
    v,
    live: c ? liveFromForkChain(c) : null,
    panel: c ? liquityForkPanelColumns(c, v.isBatched ? (more.delegateFee ?? null) : undefined) : undefined,
    room: c ? forkRoomToBorrow(c) : null,
    priceAssets: assets,
    readBlock: c?.blockNumber ?? null,
    menu: null,
    flowEvents: history ? liquityForkFlowEvents(history, IS[protocol]) : null,
    ...more,
  });
  return { text: text(el), html: markup(el) };
}

// The position page's notice under the overview.
function notice(protocol, s, live, over = {}, surplus = null) {
  const v = viewFromForkSummary(protocol, summary(s));
  const c = live ? { ...chain(protocol, v.collateralType, live), ...over } : null;
  const el = h(LiquityForkPositionNotice, { protocol, v, chain: c, shutdown: null, surplus });
  return { text: text(el), html: markup(el) };
}

const V1_CHAIN = JSON.parse(
  readFileSync(new URL("../fixtures/liquity-v1-trove-page/sample.json", import.meta.url), "utf8"),
).chain;
function v1Notice(over, surplus = null, priceUsd = null) {
  const el = h(LiquityV1PositionNotice, { chain: over ? { ...V1_CHAIN, ...over } : null, surplus, priceUsd });
  return { text: text(el), html: markup(el) };
}

// A delegate the names list has, and one it does not.
const ARM = JSON.parse(readFileSync(new URL("../../data/batch-managers.json", import.meta.url), "utf8"))
  .batch_managers[0].address;
const OTHER = "0x00000000000000000000000000000000000000d1";
const surplusOf = (claimable) => ({
  surplus: claimable,
  surplusRaw: "1",
  claimable,
  claimableRaw: "1",
  decimals: 18,
  pool: OTHER,
  blockNumber: 1,
  claimed: null,
});
function dormant(redeemedFirst, owes = true) {
  const said = [
    dormantStatement({
      protocol: "liquity-v2",
      coll: 1.5,
      symbol: "WETH",
      owes,
      redeemedFirst,
      reserve: "0.0375 ETH",
    }),
  ];
  const el = h(PositionNoticeBox, { said });
  return { text: text(el), html: markup(el) };
}

const shutLive = () =>
  branchShutdownState(null, {
    shutDown: true,
    at: 1797120000,
    raw: "1797120000",
    source: { contract: "TroveManager", address: OTHER, call: "shutdownTime()", block: 1 },
  });
function shutNotice(protocol, symbol, debtSymbol) {
  const state = shutLive();
  const said = [h(ShutdownBullet, { key: "s", protocol, state, symbol, debtSymbol, coll: 10, debt: 2500 })];
  const el = h(PositionNoticeBox, { said });
  return { text: text(el), html: markup(el) };
}

function v2Redistribution(coll, debt) {
  const state = { collateral: { redistGain: coll }, debt: { redistGain: debt } };
  const el = h(PositionNoticeBox, { said: redistributionWaiting(...liquityV2Redistribution(state, "wstETH")) });
  return { text: text(el), html: markup(el) };
}

// Each draw's receipt read, with its borrowing fee.
const v1Flow = (rows) =>
  liquityV1FlowEvents({
    events: rows,
    reads: new Map(
      rows.map((r) => [r.txHash.toLowerCase(), { priceUsd: 3000, borrowingFee: r.context.data.borrowingFee ?? null }]),
    ),
    daily: null,
    surplus: null,
  });

function v1(o, endedBy, history = null, live = null, more = {}) {
  const v = {
    wallet: "0x0000000000000000000000000000000000000002",
    status: "open",
    collateral: 12.5,
    debt: 9000,
    peakCollateral: 14,
    peakDebt: 11000,
    liquidationCount: 0,
    redemptionCount: 0,
    txCount: 4,
    lastActivityAt: T0,
    ...o,
  };
  const el = h(LiquityV1FirstView, {
    v,
    priceUsd: 3000,
    ...(live ? { live: true, chain: live } : {}),
    endedBy,
    priceAssets: [{ symbol: "ETH", price: 3000 }],
    readBlock: null,
    menu: null,
    flow: history ? v1Flow(history) : null,
    ...more,
  });
  return { text: text(el), html: markup(el) };
}

const UNPRICED = { priceUsd: null, collateralUsd: null, collateralRatio: null };

// Liquity V2's own overview, its Trove's rate set by a delegate no longer
// maintained (data/batch-managers.json).
const { TroveFirstView } = await import("@/components/trove/TroveFirstView");
const V2_ID = "10851767869639799745630534548176706472384436299647911680437434736210555500720";
const v2 = (over = {}, queue = undefined, more = {}) => {
  const el = h(TroveFirstView, {
    trove: {
      id: V2_ID,
      status: "open",
      collateralType: "wstETH",
      assetType: "BOLD",
      collateral: { amount: 10, peakAmount: 10 },
      debt: { current: 12000, peak: 12000 },
      metrics: { interestRate: 5 },
      batch: { isMember: true, manager: "0x8869a6fb59a8df330f90d9fbf46ebfaff6d4bc14", managementFee: 0 },
      activity: { transactionCount: 2, redemptionCount: 0, lastActivityAt: T0, createdAt: T0 },
      ...over,
    },
    prices: { wsteth: 3600 },
    ...(queue !== undefined ? { queue } : {}),
    priceAssets: [],
    menu: null,
    flowTimeline: null,
    readBlock: null,
    events: [],
    whole: false,
    map: null,
    mapHref: null,
    ...more,
  });
  return { text: text(el), html: markup(el) };
};

// The markdown export's lines on a liquidation, on a shut-down branch.
function shutMarkdown(protocol, protocolLabel, debtSymbol, shutdown) {
  const view = viewFromForkSummary(protocol, summary({ collateralType: "tBTC" }));
  const md = liquityForkTroveToMarkdown({
    protocolLabel,
    debtSymbol,
    view,
    chain: chain(protocol, "tBTC", 18),
    events: [],
    shutdown,
    generatedAt: new Date(1797200000000),
  });
  return md.split("\n").filter((l) => /Liquidation price:|LTV:/.test(l)).length;
}

// 1,000 BOLD redeemed for 0.5 WETH, repriced at $1,450.
const redemptionOutcome = (shutDown) =>
  renderToStaticMarkup(
    liquityRedemptionOutcome(
      {
        redemption: {
          totalDebtCleared: 1000,
          totalCollateralLost: 0.5,
          totalCollateralValueAtRedemption: 990,
          realizedPL: 10,
        },
      },
      1450,
      shutDown,
    ),
  )
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'");

// One borrow, the branch shut down on day 10, read on day 20.
function shutLevels() {
  const at = 86400 * 100;
  const shutdownAt = at + 86400 * 10;
  const event = {
    id: "o",
    tx: "0x1",
    ts: at,
    block: 1000,
    kind: "adjust",
    price: 2000,
    rate: 5,
    fee: 0,
    collAfter: 10,
    debtAfter: 10000,
    collOp: 10,
    debtOp: 10000,
  };
  const level = (endsAtShutdown) => {
    const l = liquityLiqLevel([event], { collateralType: "WETH", now: at + 86400 * 20, shutdownAt, endsAtShutdown });
    return { end: l.end, days: l.points.length, last: l.points.at(-1)[1] };
  };
  // 110% of the debt with ten days' interest, over 10 WETH.
  return { on: level(false), emptied: level(true), atShut: (10000 * (1 + (0.05 * 10) / 365) * 1.1) / 10 };
}

process.stdout.write(
  JSON.stringify({
    // Asymmetry's tBTC branch at 18 decimals, read live.
    asymmetryLive: fork("asymmetry", { collateralType: "tBTC" }, 18, ASYM_LIFE),
    // The live read still out, with the listing's price and without one; then
    // the read ended with no answer.
    asymmetryWaiting: fork("asymmetry", { collateralType: "tBTC" }, 0, null, { livePending: true }),
    asymmetryWaitingUnpriced: fork("asymmetry", { collateralType: "tBTC", ...UNPRICED }, 0, null, {
      livePending: true,
    }),
    asymmetryFailedUnpriced: fork("asymmetry", { collateralType: "tBTC", ...UNPRICED }, 0),
    v2Deprecated: v2(),
    ...Object.fromEntries(
      Object.entries({
        v2Queue: [{}, {}],
        v2QueueZero: [{}, { debtInFront: 0, trovesAhead: 0 }],
        v2QueueReading: [{}, { debtInFront: null, trovesAhead: null, lastZombieTroveId: null, loading: true }],
        v2QueueUnread: [{}, { debtInFront: null, trovesAhead: null, lastZombieTroveId: null }],
        v2DormantFirst: [{ isZombie: true }, { lastZombieTroveId: V2_ID }],
        v2DormantOther: [{ isZombie: true }, {}],
        v2DormantUnread: [{ isZombie: true }, { debtInFront: null, trovesAhead: null, lastZombieTroveId: null }],
        v2DormantReading: [{ isZombie: true }, { lastZombieTroveId: null, loading: true }],
        v2QueueNoTotal: [{}, { queueDebtTotal: null }],
        v2Delegate: [{ batch: { isMember: true, manager: ARM, managementFee: 0.1 } }, {}],
        v2OwnRate: [{ batch: { isMember: false, manager: null } }, {}],
        v2DelegateFree: [{ batch: { isMember: true, manager: OTHER, managementFee: 0 } }, {}],
        v2QueueClosed: [{ status: "closed" }, {}],
      }).map(([name, [over, answer]]) => [
        name,
        v2(over, {
          debtInFront: 2_700_000,
          trovesAhead: 1041,
          queueDebtTotal: 10_800_000,
          lastZombieTroveId: "0",
          loading: false,
          ...answer,
        }),
      ]),
    ),
    asymmetryQueueZero: fork("asymmetry", { collateralType: "tBTC" }, 18, null, {}, { debtInFront: 0, trovesAhead: 0 }),
    asymmetryQueueUnread: fork(
      "asymmetry",
      { collateralType: "tBTC" },
      18,
      null,
      {},
      {
        debtInFront: null,
        trovesAhead: null,
      },
    ),
    asymmetryDormantFirst: fork(
      "asymmetry",
      { collateralType: "tBTC" },
      18,
      null,
      {},
      {
        status: "zombie",
        redeemedFirst: true,
        debtInFront: 0,
        trovesAhead: 0,
      },
    ),
    asymmetryDormantOther: fork(
      "asymmetry",
      { collateralType: "tBTC" },
      18,
      null,
      {},
      {
        status: "zombie",
        debtInFront: null,
        trovesAhead: null,
      },
    ),
    asymmetryDormantUnread: fork(
      "asymmetry",
      { collateralType: "tBTC" },
      18,
      null,
      {},
      {
        status: "zombie",
        redeemedFirst: null,
      },
    ),
    // The listing's debt behind a borrow.
    asymmetryLagging: fork("asymmetry", { collateralType: "tBTC", debt: 0 }, 0, null, { livePending: true }),
    asymmetryDelegate: fork("asymmetry", { collateralType: "tBTC", isBatched: true, delegate: OTHER }, 18, null, {
      delegateFee: { pct: 0.25, at: { block: 1, txHash: "0x1" } },
    }),
    asymmetryDelegateUnread: fork("asymmetry", { collateralType: "tBTC", isBatched: true, delegate: OTHER }, 18),
    asymmetryDelegateUnnamed: fork("asymmetry", { collateralType: "tBTC", isBatched: true }, 18),
    v1TrovesUnread: v1({}, null, null, { ...V1_CHAIN, trovesAhead: null }),
    v2Shut: v2({ batch: { isMember: true, manager: ARM, managementFee: 0.1 } }, null, {
      shutDown: true,
      prices: { wsteth: 3000 },
    }),
    v2ShutUnread: v2({}, null, { shutDown: true, prices: {} }),
    asymmetryShut: fork("asymmetry", { collateralType: "tBTC" }, 18, null, { shutdown: shutLive() }),
    asymmetryShutNotice: shutNotice("asymmetry", "tBTC", "USDaf"),
    shutLevels: shutLevels(),
    shutOutcome: [false, true].map(redemptionOutcome),
    shutExport: {
      ebisuReceipt: shutdownDateProv("ebisu", "sUSDe", branchShutdownState(recordedShutdown("ebisu", "sUSDe"), null))
        .summary,
      live: shutMarkdown("asymmetry", "Asymmetry", "USDaf", shutLive()),
      emptied: shutMarkdown("asymmetry", "Asymmetry", "USDaf", {
        ...shutLive(),
        record: { by: "admin", shutdown: { at: 1, tx: "0x1", block: 1 }, withdrawal: { at: 2, tx: "0x2", block: 2 } },
      }),
    },
    v2ShutNotice: shutNotice("liquity-v2", "WETH", "BOLD"),
    dormantFirst: dormant(true),
    dormantOther: dormant(false),
    dormantUnread: dormant(null),
    dormantNoDebt: dormant(null, false),
    v1Surplus: v1Notice({}, surplusOf(2), 3000),
    v1SurplusUnpriced: v1Notice({}, surplusOf(2)),
    noticeSurplusUnpriced: notice(
      "ebisu",
      { status: "liquidated", collateral: 0, debt: 0, priceUsd: null },
      0,
      {},
      surplusOf(0.004),
    ),
    v2NoDebt: v2({ debt: { current: 0, peak: 12000 }, batch: { isMember: false, manager: null } }),
    v2OwesOnly: v2({ collateral: { amount: 0, peakAmount: 10 } }),
    v2Closed: v2({ status: "closed" }),
    asymmetryNoDebt: fork("asymmetry", { collateralType: "tBTC", ...UNPRICED, debt: 0 }, 0),
    // Read live, its branch's price missing and not.
    v1Waiting: v1({}, null, null, null, { riskPending: true }),
    v1Unpriced: v1({}, null, null, V1_CHAIN, { priceUsd: null }),
    ebisuFailedUnpriced: fork("ebisu", UNPRICED, 0),
    // The live read answered, its branch's price missing.
    asymmetryUnpriced: fork("asymmetry", { collateralType: "tBTC", ...UNPRICED }, 18, null, {
      live: { ...liveFromForkChain(chain("asymmetry", "tBTC", 18)), priceUsd: null, icrPct: null },
    }),
    ebisuWaiting: fork("ebisu", {}, 0, null, { livePending: true }),
    // Every Ebisu branch is shut down (lib/ebisu/asset-catalog.ts).
    ebisuShut: fork("ebisu", {}, 8),
    // A minimum whose percent a float product misses: 1.15 × 100.
    ebisuMcr115: fork("ebisu", { collateralType: "sUSDe" }, 0),
    basedollarUnread: fork(
      "basedollar",
      { collateralType: "WETH", collateral: 2.5, priceUsd: 3000, collateralUsd: 7500, collateralRatio: 7500 / 3200 },
      0,
    ),
    basedollarClosed: fork(
      "basedollar",
      { status: "closed", collateral: 0, debt: 0, collateralType: "WETH", lastActivityAt: T0 + 86400 * 300 },
      0,
      BD_LIFE,
    ),
    // The same, before its history is read.
    basedollarClosedUnread: fork(
      "basedollar",
      { status: "closed", collateral: 0, debt: 0, collateralType: "WETH", lastActivityAt: T0 + 86400 * 300 },
      0,
    ),
    ebisuLiquidated: fork(
      "ebisu",
      { status: "liquidated", collateral: 0, debt: 0, liquidationCount: 1, redemptionCount: 0 },
      0,
      EBISU_LIFE,
    ),
    ebisuLiquidatedRedist: fork(
      "ebisu",
      { status: "liquidated", collateral: 0, debt: 0, liquidationCount: 1, redemptionCount: 0 },
      0,
      EBISU_REDIST,
    ),
    ebisuNoOpOpen: fork(
      "ebisu",
      { status: "closed", collateral: 0, debt: 0, liquidationCount: 0, redemptionCount: 0 },
      0,
      EBISU_NO_OP_OPEN,
    ),
    v1Live: v1({}, null, V1_REOPENED, V1_CHAIN),
    noticeRedist: notice("asymmetry", { collateralType: "tBTC" }, 18, {
      redistCollGain: 0.0021,
      redistDebtGain: 140.5,
    }),
    v1NoticeRedist: v1Notice({ pendingEthReward: 0.31, pendingLusdReward: 512.25 }),
    v2Redist: v2Redistribution(0.31, 512.25),
    v2RedistNone: v2Redistribution(0, 0),
    v1NoticeNone: v1Notice({}),
    v1NoticeRecovery: v1Notice({ recoveryMode: true, tcr: 1.42, icr: 1.45 }),
    v1NoticeBand: v1Notice({ recoveryMode: true, tcr: 1.42, icr: 1.3 }),
    v1NoticeSuperseded: v1Notice({ troveStatus: "closedByRedemption" }),
    noticeNone: notice("asymmetry", { collateralType: "tBTC" }, 18),
    noticeWarned: notice("asymmetry", { collateralType: "tBTC" }, 18, {
      status: "zombie",
      redeemedFirst: true,
      branchTcr: 1.42,
      priceStale: true,
    }),
    noticeSurplus: notice(
      "ebisu",
      { status: "liquidated", collateral: 0, debt: 0 },
      0,
      {},
      {
        surplus: 0.004,
        surplusRaw: "400000",
        claimable: 0.004,
        claimableRaw: "400000",
        decimals: 8,
        pool: "0x0000000000000000000000000000000000000003",
        blockNumber: 1,
        claimed: null,
      },
    ),
    noticeClaimed: notice(
      "ebisu",
      { status: "liquidated", collateral: 0, debt: 0 },
      0,
      {},
      {
        surplus: 0.004,
        surplusRaw: "400000",
        claimable: 0.004,
        claimableRaw: "400000",
        decimals: 8,
        pool: "0x0000000000000000000000000000000000000003",
        blockNumber: 1,
        claimed: { timestamp: 1, blockNumber: 1, txHash: "0x1" },
      },
    ),
    v1Open: v1({}),
    // The live read ended with nothing fresh.
    asymmetryUnread: fork("asymmetry", { collateralType: "tBTC" }),
    v1Unread: v1({}, null, null, null, { priceUsd: null, chain: null, riskPending: false }),
    v1Reopened: v1({}, null, V1_REOPENED),
    v1ReopenedClosed: v1({ status: "closed", collateral: 0, debt: 0 }, null, V1_REOPENED_CLOSED),
    v1Redeemed: v1({ status: "closed", collateral: 0, debt: 0, redemptionCount: 3 }, "redemption", V1_LIFE),
    v1RedeemedClaimed: v1(
      { status: "closed", collateral: 0, debt: 0, redemptionCount: 3 },
      "redemption",
      V1_LIFE,
      null,
      { surplus: V1_CLAIMED },
    ),
    v1Capped: v1({ status: "liquidated", collateral: 0, debt: 0 }, null, V1_CAPPED),
    v1Kept: v1({ status: "liquidated", collateral: 0, debt: 0 }, null, V1_LIQUIDATED, null, {
      ownerOutcome: { lusdReceived: 10750, lusdRepaid: 1000 },
    }),
    v1KeptAll: v1({ status: "liquidated", collateral: 0, debt: 0 }, null, V1_LIQUIDATED, null, {
      ownerOutcome: { lusdReceived: 10750, lusdRepaid: 0 },
    }),
    v1KeptLess: v1({ status: "liquidated", collateral: 0, debt: 0 }, null, V1_LIQUIDATED, null, {
      ownerOutcome: { lusdReceived: 2000, lusdRepaid: 2100 },
    }),
    v1KeptNone: v1({ status: "liquidated", collateral: 0, debt: 0 }, null, V1_LIQUIDATED, null, {
      ownerOutcome: { lusdReceived: 2000, lusdRepaid: 2000.004 },
    }),
    carried: {
      ...Object.fromEntries(
        [
          ["v1", "ETH", "LUSD"],
          ["v2", "WETH", "BOLD"],
        ].map(([family, collSymbol, debtSymbol]) => {
          const t = liquityFlowTimeline(v1Flow(V1_LIFE).events, {
            collSymbol,
            debtSymbol,
            family,
            now: T0 + 9 * 86400,
            dailyColl: [[Math.floor(T0 / 86400), 3000, 24_400_000]],
            live: null,
          });
          return [family, [Object.values(t.carriedWhy)[0], t.priceSource]];
        }),
      ),
      panel: Object.fromEntries(
        [
          ["active", {}],
          ["zombie", { status: "zombie", redeemedFirst: null }],
        ].map(([k, over]) => [
          k,
          liquityForkPanelColumns(chain("asymmetry", "tBTC", 18, over))
            .flat()
            .map((r) => (r.value === "—" ? `${r.id} —` : r.value == null ? `${r.id} blank` : r.id)),
        ]),
      ),
    },
    v1LiveBand: v1({}, null, null, { ...V1_CHAIN, recoveryMode: true, tcr: V1_CHAIN.icr + 0.05 }),
    noticeDebtAlone: v1Notice({ pendingEthReward: 0, pendingLusdReward: 512.25 }),
  }),
);
