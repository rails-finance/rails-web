// Run by scripts/test/loan-first-views.test.mjs through tsx: the position
// overviews of the families told loan by loan, drawn to static markup from
// recorded rows. Prints each state's text and markup.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const h = React.createElement;

const draw = (el) => {
  const html = renderToStaticMarkup(el);
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return { text, html };
};

// ── LlamaLend: scripts/verify/fixtures/llamalend-flows.json ────────────────
const { LlamalendFirstView } = await import("@/components/protocol/llamalend/llamalend-first-view");
const { llamalendLifeOf } = await import("@/lib/llamalend/life");
const { llamalendLiveView } = await import("@/lib/llamalend/live-view");
const LL = JSON.parse(readFileSync("scripts/verify/fixtures/llamalend-flows.json", "utf8")).fixtures;
const llFixture = (name) => LL.find((x) => x.name === name);
const llView = (name, o = {}) => {
  const f = llFixture(name);
  const { live } = f;
  return {
    controller: f.controller,
    user: f.user,
    amm: null,
    version: "v1",
    factory: "crvusd",
    marketLabel: `${f.collSymbol} / ${f.debtSymbol}`,
    collateralSymbol: f.collSymbol,
    collateralDecimals: 18,
    borrowedSymbol: f.debtSymbol,
    borrowedDecimals: 18,
    borrowedIsCrvusd: f.debtSymbol === "crvUSD",
    status: f.status,
    everLiquidated: f.events.some((e) => e.context.data.eventType === "liquidation"),
    liquidationCount: f.events.filter((e) => e.context.data.eventType === "liquidation").length,
    collateral: live.coll,
    collateralRaw: null,
    debt: live.debt,
    debtRaw: "0",
    stateBasis: "chain",
    converted: live.converted,
    convertedRaw: null,
    inSoftLiq: live.converted > 0,
    priceOracle: live.price,
    priceBlock: live.blockNumber,
    collateralUsd: null,
    debtUsd: null,
    eventCount: f.events.length,
    txCount: f.events.length,
    lastActivityAt: f.events.at(-1).timestamp,
    ...o,
  };
};
const llChain = (name, o = {}) => {
  const f = llFixture(name);
  const { live } = f;
  return {
    controller: f.controller,
    user: f.user,
    amm: "0x0000000000000000000000000000000000000001",
    blockNumber: live.blockNumber,
    version: "v1",
    collateralSymbol: f.collSymbol,
    collateralDecimals: 18,
    borrowedSymbol: f.debtSymbol,
    borrowedDecimals: 18,
    borrowedIsCrvusd: true,
    A: 100,
    hasLoan: live.debt > 0,
    collateral: live.coll,
    collateralRaw: null,
    converted: live.converted ?? 0,
    convertedRaw: null,
    debt: live.debt,
    debtRaw: null,
    bands: 10,
    inSoftLiq: live.converted > 0,
    fullyConverted: false,
    convertedCrossCheckExact: true,
    n1: "1",
    n2: "10",
    pUp: live.price * 0.8,
    pUpRaw: null,
    pDown: live.price * 0.7,
    pDownRaw: null,
    priceOracle: live.price,
    priceOracleRaw: null,
    health: 1.25,
    healthFull: 0.1,
    healthFullRaw: null,
    chainStale: false,
    ...o,
  };
};
const ll = (name, { v = {}, chain = null, pending = false, events, whole = true } = {}) =>
  draw(
    h(LlamalendFirstView, {
      v: llView(name, v),
      chain,
      chainPending: pending,
      events: events ?? llFixture(name).events,
      historyComplete: whole,
      priceAssets: [],
      menu: null,
    }),
  );
/** The fixture's rows again, a year and 2,000,000 blocks on. */
const llAgain = (name) =>
  llFixture(name).events.map((e) => ({
    ...e,
    id: `${e.id}-again`,
    blockNumber: e.blockNumber + 1e7,
    timestamp: e.timestamp + 86400 * 1200,
  }));
const say = (x) => ({ text: JSON.stringify(x), html: "" });
const llLast = (name) => llFixture(name).events;

// ── f(x): scripts/verify/fixtures/fx-flows.json ─────────────────────────────
const { FxOverview, FxFirstView } = await import("@/components/protocol/fx/fx-first-view");
const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");
const { toFxSummary } = await import("@/lib/sources/api/fx-positions");
const { fxFlowRows, replayFx } = await import("@/lib/fx/flows");
const { fxLatestView } = await import("@/lib/fx/latest-view");
const { FxPositionCard } = await import("@/components/protocol/fx/fx-position-card");
const { fxEndedLiquidated } = await import("@/lib/fx/loans");
const { settledCollateralProv, settledDebtProv, settledDebtRatioProv } = await import("@/lib/fx/event-provenance");
const FX = JSON.parse(readFileSync("scripts/verify/fixtures/fx-flows.json", "utf8")).fixtures;
const fxFixture = (name) => FX.find((x) => x.name === name);
const fxEvents = (name) => buildFxTimeline(fxFixture(name).resp).events;
const fxView = (name, o = {}) => ({ ...buildFxTimeline(fxFixture(name).resp).position, ...o });
const fxReplayed = (name) => {
  const f = fxFixture(name);
  const r = replayFx(fxFlowRows(fxEvents(name)), f.reads, {
    normalizes: f.pool === "wsteth",
  });
  return r.ok ? r.replayed : null;
};
const wad = (n) => String(Math.round(n * 1e6)) + "0".repeat(12);
/** The pool's lines and the oracle's legs, `price` the anchor's. */
const fxReads = (price, min = price) => ({
  terms: {
    settled: true,
    value: {
      block: 1,
      maxBorrowRatio: 0.855,
      rebalanceRatio: 0.88,
      rebalanceBonus: 0.025,
      liquidateRatio: 0.95,
      liquidateBonus: 0.04,
      expenseRatio: 0.1,
      fundingRatio: 0,
      fees: { supply: 0, withdraw: 0, borrow: 0, repay: 0 },
      routers: [],
      redeemAllowed: false,
    },
  },
  prices: { settled: true, value: { anchorPrice: wad(price), minPrice: wad(min), tick: 1, ticksAbove: 3 } },
});
const FX_OUT = { terms: { settled: false, value: null }, prices: { settled: false, value: null } };
const FX_FAILED = { terms: { settled: true, value: null }, prices: { settled: true, value: null } };
const fxv = (
  name,
  { v = {}, reads = FX_FAILED, events = fxEvents(name), whole = true, replayed = fxReplayed(name), out = false } = {},
) =>
  draw(
    h(FxOverview, {
      v: fxView(name, v),
      reads,
      events,
      historyComplete: whole,
      flowRows: replayed,
      flowsPending: out,
      priceAssets: [],
      menu: null,
    }),
  );
/** What the pool holds of the fixture's position now. */
const fxNow = (name, price) => {
  const { coll, debt } = fxFixture(name).live;
  return {
    status: "open",
    settled: {
      ...fxView(name).settled,
      colls: coll,
      collsRaw: wad(coll),
      debts: debt,
      debtsRaw: wad(debt),
      debtRatio: debt / (coll * price),
    },
  };
};
const fxOpen = (name, price, min) => fxv(name, { v: fxNow(name, price), reads: fxReads(price, min) });
/** The rows with a liquidation row's facts changed. */
const fxPatched = (name, at, patch) =>
  fxEvents(name).map((e, i) =>
    i === at ? { ...e, context: { ...e.context, data: { ...e.context.data, ...patch } } } : e,
  );
const fxPart = (() => {
  // The liquidation leaves collateral behind, and the debt it cleared was all.
  const events = fxEvents("liquidated-closed");
  const at = events.findLastIndex((e) => e.context.data.eventType === "liquidation");
  return fxPatched("liquidated-closed", at, { emptiesPosition: false, collShares: "5", collAfter: "0.05" });
})();
const fxHeld = (debts) => ({
  status: "open",
  settled: { ...fxView("liquidated-closed").settled, colls: 0.05, collsRaw: wad(0.05), debts, debtsRaw: wad(debts) },
});

// ── Lido Lend: lib/lido-lend/fixtures.ts ───────────────────────────────────
const { LidoLendFirstView } = await import("@/components/protocol/lido-lend/lido-lend-first-view");
const { FIXTURE_ACCOUNTS, fixtureHeadRaw, fixturePositions, fixtureTimeline } = await import(
  "@/lib/lido-lend/fixtures"
);
const { buildLidoLendTimeline, lidoLendSummary } = await import("@/lib/lido-lend/rows");
const { lidoLendHead } = await import("@/lib/lido-lend/head");
const { lidoLendLiveSummary } = await import("@/lib/lido-lend/live-view");
const { lidoLendEndedStatus, lidoLendSettles, lidoLendSideLife } = await import("@/lib/lido-lend/life");
const { settleSelfTransfers } = await import("@/lib/lido-lend/self-transfer");
const { WETH_WSTETH_MARKET: LM } = await import("@/lib/lido-lend/deployment");
const lidoSummary = (who) => lidoLendSummary(fixturePositions({ user: FIXTURE_ACCOUNTS[who] }).rows);
const lidoRows = (who) =>
  buildLidoLendTimeline(fixtureTimeline(FIXTURE_ACCOUNTS[who])).events.map((e) => ({
    id: e.id,
    ts: e.timestamp,
    block: e.blockNumber,
    tx: e.txHash,
    owner: FIXTURE_ACCOUNTS[who],
    row: e.context.data,
  }));
const lidoHead = (who, as = who) => ({
  ...lidoLendHead(fixtureHeadRaw(FIXTURE_ACCOUNTS[who]), LM, FIXTURE_ACCOUNTS[who]),
  user: FIXTURE_ACCOUNTS[as],
});
/** The rows again, 1,000,000 blocks on. */
const lidoAgain = (rows) =>
  rows.map((r) => ({ ...r, id: `${r.id}-again`, tx: `${r.tx}-again`, block: r.block + 1e6, ts: r.ts + 12e6 }));
const lido = (who, o = {}) =>
  draw(
    h(LidoLendFirstView, {
      p: { ...lidoSummary(who), ...o.p },
      live: "live" in o ? o.live : lidoHead(who),
      rows: o.rows === undefined ? lidoRows(who) : o.rows,
      priceAssets: [],
      menu: null,
    }),
  );
// The liquidated borrower with a supply of theirs that ended `later` blocks on.
const lidoServed = (who) => fixturePositions({ user: FIXTURE_ACCOUNTS[who] }).rows;
const lidoLendAfter = (later) => {
  const [b] = lidoServed("liquidated");
  const [l] = lidoServed("lender");
  const last = String(Number(b.last_block) + later);
  // The lend side is served first: the order must not decide a tie.
  return lidoLendSummary([
    { ...l, owner: b.owner, borrower: b.borrower, ssh_raw: "0", supplied_raw: "0", status: "closed", last_block: last },
    b,
  ]);
};
const lidoSide = (who, side) => lidoSummary(who)[side];
// The settled then liquidated account, borrowing once more and closing by its
// own hand: the second time is the banned account's collateral, in and out.
const lidoTwice = [...lidoRows("liquidated"), ...lidoAgain(lidoRows("banned"))];
// A liquidation that took part of the collateral and all of the debt.
const lidoPart = lidoRows("liquidated").map((r) =>
  r.row.src === "liquidation" ? { ...r, row: { ...r.row, coll_after: "1000000000000000000" } } : r,
);

// ── The glance, by family and state ────────────────────────────────────────
const { GLANCE_NOT_READ, glanceShare } = await import("@/components/shared/first-view/slots");
const { skyVaultGlance } = await import("@/components/protocol/sky-savings/sky-savings-first-view");
const SKY = JSON.parse(readFileSync("scripts/fixtures/sky-savings-position-page/sample.json", "utf8")).position;
const skyGlance = (gate = {}) => {
  const { share, unavailable, tip, tipFigures } = skyVaultGlance(SKY.data, SKY.asOf, { ...SKY.gate, ...gate });
  const total = tipFigures?.find((f) => f.label === "Vault total");
  return {
    drawn: share != null,
    unavailable,
    ...(/counted at block [\d,]+/.test(tip) ? { names: true } : {}),
    ...(total ? { receipt: total.info.formula, apart: /The two blocks differ/.test(total.info.summary) } : {}),
  };
};
const lidoAt = (position) => {
  const head = lidoHead("borrower");
  return lido("borrower", { live: { ...head, position: { ...head.position, ...position } } });
};
const fxHolds = (settled) => {
  const f = FX.find((x) => fxView(x.name).status === "open").name;
  const v = fxNow(f, 3000);
  return fxv(f, { v: { ...v, settled: { ...v.settled, ...settled } }, reads: fxReads(3000) });
};
const llOpen = LL.find((x) => x.status === "open").name;
const llAt = (o) => ll(llOpen, { chain: llChain(llOpen, o) });

const states = {
  glanceRule: say({
    share: glanceShare(200, 50),
    over: glanceShare(50, 200),
    repaid: glanceShare(200, 0),
    repaidUnpriced: glanceShare(null, 0),
    emptied: glanceShare(0, 50),
    heldUnpriced: glanceShare(null, 50),
    owedUnpriced: glanceShare(200, null),
    notRead: GLANCE_NOT_READ,
  }),
  glanceSky: say({
    read: skyGlance(),
    otherBlock: skyGlance({ block: SKY.asOf.block - 1 }),
    noSupply: skyGlance({ totalSupply: "0" }),
  }),
  glanceLido: lidoAt({}),
  glanceLidoRepaid: lidoAt({ ltv: null, borrowShares: "0" }),
  glanceLidoUnpriced: lidoAt({ ltv: null }),
  glanceLlama: llAt({}),
  glanceLlamaRepaid: llAt({ debt: 0 }),
  glanceLlamaUnpriced: llAt({ priceOracle: null }),
  glanceLlamaConverted: llAt({ priceOracle: null, collateral: 0, converted: 100, debt: 50 }),
  glanceLlamaReading: ll(llOpen, { pending: true }),
  glanceLlamaFailed: ll(llOpen),
  ...Object.fromEntries(
    [
      ["glanceFxUnpriced", { ...FX_FAILED, prices: { settled: true, value: { anchorPrice: null, minPrice: null } } }],
      ["glanceFxFailed", FX_FAILED],
      ["glanceFxReading", FX_OUT],
    ].map(([k, reads]) => {
      const now = fxNow("open-funding", 1);
      const v = { ...now, settled: { ...now.settled, basis: "event", debtRatio: null } };
      return [k, fxv("open-funding", { v, reads })];
    }),
  ),
  lidoOpen: lido("borrower"),
  lidoReading: lido("borrower", { live: null }),
  lidoFailed: lido("borrower", { live: undefined }),
  lidoLender: lido("lender"),
  lidoLenderReading: lido("lender", { live: null }),
  lidoVault: lido("holder"),
  lidoSettled: lido("depositor"),
  lidoLiquidated: lido("liquidated"),
  lidoClosed: lido("banned"),
  lidoUnread: lido("liquidated", { rows: null }),
  lidoLater: lido("liquidated", { rows: lidoTwice }),
  lidoEnded: lido("liquidated", {
    rows: lidoPart,
    live: undefined,
    p: {
      status: "open",
      borrow: {
        ...lidoSide("liquidated", "borrow"),
        status: "open",
        collateral: { raw: "1000000000000000000", n: 1, text: "1" },
      },
    },
  }),
  lidoBoth: lido("borrower", { p: { lend: lidoSide("lender", "lend"), vault: lidoSide("holder", "vault") } }),
  // Its borrowing was liquidated; it has a supply open.
  lidoSupplyAfter: lido("liquidated", {
    live: undefined,
    p: { status: "open", lend: lidoSide("lender", "lend") },
    rows: [...lidoRows("liquidated"), ...lidoRows("lender")],
  }),
  // The index has the position liquidated; the head read finds a new one.
  lidoAhead: lido("liquidated", { live: lidoHead("borrower", "liquidated") }),
  // Its supply ended after its borrowing was liquidated, with the history and without.
  lidoLentLast: lido("liquidated", { live: undefined, p: lidoLendAfter(10) }),
  lidoLentLastUnread: lido("liquidated", { live: undefined, p: lidoLendAfter(10), rows: null }),
  lidoLasts: say([10, 0, -10].map((n) => [lidoLendAfter(n).lastSide, lidoLendAfter(n).status])),
  lidoVaultRows: (() => {
    const leg = (log_index, src, vsh, vsh_after, detail = null) => ({
      id: `${log_index}:${src}`,
      ts: 1_800_000_000 + log_index,
      block: 26_600_000 + log_index,
      tx: `0x${log_index}`,
      owner: FIXTURE_ACCOUNTS.holder,
      row: { ...lidoRows("holder")[0].row, tx: `0x${log_index}`, src, vsh, vsh_after, log_index, detail },
    });
    // The two legs of one log; either can state a balance the account never held.
    const self = [leg(3, "vault_transfer_out", "-20", "0"), leg(3, "vault_transfer_in", "20", "40")];
    const drawn = (flows) => {
      const { rows, pairs } = settleSelfTransfers(
        flows.map((f) => f.row),
        true,
      );
      return { pairs, flows: rows.map((row) => ({ ...flows.find((f) => f.tx === row.tx), row })) };
    };
    // Settled in part, sent to oneself, then deposited and left.
    const settledPart = [
      leg(1, "vault_transfer_in", "40", "40"),
      leg(2, "vault_settle", "-20", "20", { collateralSeized: "0" }),
    ];
    const word = (legs) =>
      lidoLendSideLife(
        drawn([...settledPart, ...legs, leg(4, "vault_deposit", "5", "25"), leg(5, "vault_transfer_out", "-25", "0")])
          .flows,
        "vault",
        false,
        LM,
      )?.status ?? null;
    const last = (legs) => {
      const d = drawn([...settledPart, ...legs]);
      const r = d.flows.at(-1).row;
      return [d.pairs, d.flows.length, r.src, r.vsh, r.vsh_after];
    };
    const exit = (sharesSettled) => leg(5, "fallback_exit", "0", "0", { sharesSettled }).row;
    return say({
      selfTransfer: [word(self), word([...self].reverse())],
      selfLast: [last(self), last([...self].reverse())],
      exits: ["0", "5"].map((n) => [
        lidoLendSettles(exit(n)),
        lidoLendEndedStatus(
          [leg(1, "vault_transfer_in", "5", "5").row, leg(4, "vault_transfer_out", "-5", "0").row, exit(n)],
          {
            first: 0,
          },
        ),
      ]),
    });
  })(),
  lidoWords: (() => {
    const life = (who, side, rows = lidoRows(who)) => lidoLendSideLife(rows, side, false, LM)?.status ?? null;
    const p = lidoSummary("liquidated");
    const ahead = lidoHead("borrower", "liquidated");
    const older = { ...ahead, market: { ...ahead.market, blockNumber: p.lastBlock - 1 } };
    return say({
      liquidated: life("liquidated", "borrow"),
      settled: life("depositor", "vault"),
      closed: life("banned", "borrow"),
      reopened: life("liquidated", "borrow", lidoTwice),
      served: Object.fromEntries(Object.keys(FIXTURE_ACCOUNTS).map((who) => [who, lidoSummary(who).status])),
      ahead: lidoLendLiveSummary(p, ahead).status,
      older: lidoLendLiveSummary(p, older).status,
      sameBlock: lidoLendLiveSummary(p, { ...ahead, market: { ...ahead.market, blockNumber: p.lastBlock } }).status,
      dust: ["1000000", "1000001"].map(
        (borrowShares) =>
          lidoLendLiveSummary(p, {
            ...ahead,
            position: { ...ahead.position, collateral: { raw: "0", n: 0 }, supplyShares: "0", borrowShares },
          }).status,
      ),
      unread: lidoLendLiveSummary(p, null).status,
    });
  })(),
  fxOpen: fxOpen("open-funding", 2696.96, 2690),
  fxPastRebalance: fxOpen("open-funding", 1230, 1225),
  fxPastLiquidate: fxOpen("open-funding", 1150, 1140),
  fxReading: fxv("open-funding", { v: fxNow("open-funding", 2696.96), reads: FX_OUT }),
  fxFailed: fxv("open-funding", { v: fxNow("open-funding", 2696.96) }),
  fxBefore: fxOpen("redemptions", 2696.96, 2690),
  fxUnsettled: fxv("open-funding", {
    v: { status: "unknown", settled: { ...fxView("open-funding").settled, colls: null, debts: null, debtRatio: null } },
  }),
  fxClosed: fxv("closed-withdrawn"),
  fxClosedOut: fxv("closed-withdrawn", { replayed: null, out: true }),
  fxClosedFailed: fxv("closed-withdrawn", { replayed: null }),
  fxLiquidated: fxv("liquidated-closed"),
  fxPoolLiquidated: fxv("pool-liquidation"),
  fxLater: fxv("liquidated-many"),
  fxUnread: fxv("liquidated-many", {
    whole: false,
    events: fxEvents("liquidated-many").map((e) => ({
      ...e,
      context: { ...e.context, data: { ...e.context.data, loanNumber: undefined } },
    })),
  }),
  fxNoEvents: fxv("closed-withdrawn", {
    events: [],
    v: { activity: { firstBlock: null, lastBlock: null, firstTs: null, lastTs: null, eventCount: 0 } },
  }),
  fxPartial: fxv("liquidated-closed", { v: fxHeld(1), events: fxPart }),
  fxEndedBorrowing: fxv("liquidated-closed", { v: fxHeld(0), events: fxPart }),
  // The same, its price read at the event's block, and that read out.
  ...Object.fromEntries(
    [
      ["fxFundedPriced", fxReads(2696.96, 2690)],
      ["fxFundedReading", FX_OUT],
    ].map(([k, reads]) => {
      const v = fxView("open-funding");
      const behind = { ...v, status: "closed", settled: { ...v.settled, colls: 0, debts: 0, debtRatio: 0, block: 1 } };
      return [k, fxv("open-funding", { v: fxLatestView(behind, fxEvents("open-funding")), reads })];
    }),
  ),
  // The info bar's read: the sweep's row, one whose block's time is known, an
  // event's figures over the sweep's, and a closed position.
  fxTaken: (() => {
    const resp = fxFixture("open-funding").resp;
    const v = toFxSummary({ ...resp.position, chain_refreshed_at: "2026-10-01T22:35:20.713Z" });
    const bar = (view) =>
      renderToStaticMarkup(
        h(FxFirstView, {
          v: view,
          events: fxEvents("open-funding"),
          historyComplete: true,
          flowRows: null,
          flowsPending: true,
          priceAssets: [],
          menu: null,
        }),
      ).match(/data-read-taken="(\d+)"/)?.[1] ?? null;
    return {
      sweep: bar(v),
      timed: bar({ ...v, settled: { ...v.settled, blockTime: 1790894100 } }),
      event:
        fxLatestView({ ...v, settled: { ...v.settled, block: 1 } }, fxEvents("open-funding")).settled.takenAt ?? null,
      closed: bar({ ...v, status: "closed", settled: { ...v.settled, colls: 0, debts: 0, debtRatio: 0 } }),
      listing: toFxSummary({ ...resp.position, chain_refreshed_at: undefined }).settled.takenAt ?? null,
    };
  })(),
  // The sweep still calls it closed; the rows list its next loan.
  fxFundedAgain: draw(
    h(FxFirstView, {
      v: {
        ...fxView("open-funding"),
        status: "closed",
        settled: { ...fxView("open-funding").settled, colls: 0, debts: 0, block: 1 },
      },
      events: fxEvents("open-funding"),
      historyComplete: true,
      flowRows: null,
      flowsPending: true,
      priceAssets: [],
      menu: null,
    }),
  ),
  fxLatest: (() => {
    const events = fxEvents("closed-withdrawn");
    const at = (block, rows) => {
      const v = fxView("closed-withdrawn", { status: "open" });
      const r = fxLatestView({ ...v, settled: { ...v.settled, block, colls: 9 } }, rows);
      return { status: r.status, colls: r.settled.colls, raw: r.settled.collsRaw };
    };
    // Served open; a liquidation after the sweep empties it on a page without the whole history.
    const liq = fxEvents("liquidated-closed");
    const served = { ...fxView("liquidated-closed", { status: "open" }), lastLoanLiquidated: false };
    const ended = fxLatestView({ ...served, settled: { ...served.settled, block: 1 } }, liq);
    // The block's read on a keeper's call that moved nothing, after the operate.
    const op = events[0];
    const with_ = (e, data) => ({ ...e, context: { ...e.context, data: { ...e.context.data, ...data } } });
    const later = [
      with_(op, { collAfter: undefined, debtAfter: undefined }),
      with_(op, { eventType: "liquidation", liqColls: "0", collAfter: "0.05", debtAfter: "7" }),
    ];
    const unread = events.at(-2);
    return say({
      swept: at(events.at(-1).blockNumber, events),
      emptied: at(events.at(-2).blockNumber, events),
      funded: at(1, events.slice(0, -1)),
      laterRead: at(1, later),
      ended: { status: ended.status, liquidated: fxEndedLiquidated(ended) },
      basis: [ended.settled.basis ?? null, served.settled.basis ?? null],
      notStated: at(1, [
        ...events.slice(0, -2),
        { ...unread, context: { ...unread.context, data: { ...unread.context.data, collAfter: undefined } } },
      ]),
    });
  })(),
  fxReceipts: say(
    ["event", undefined].map((b) =>
      [
        settledCollateralProv("wsteth", "stETH", 5, b),
        settledDebtProv("wsteth", 5, b),
        settledDebtRatioProv("wsteth", 5, b, { sym: "wstETH" }),
      ].map((p) => ({
        kind: p.kind,
        sweep: p.summary.includes("settled sweep"),
        event: p.summary.includes("newest event"),
      })),
    ),
  ),
  // The rows' last loan, then the served word, then the whole record.
  fxEndedOrder: say([
    fxEndedLiquidated({ everLiquidated: true, lastLoanLiquidated: true, lastLoan: { liquidations: 0, before: null } }),
    fxEndedLiquidated({
      everLiquidated: false,
      lastLoanLiquidated: false,
      lastLoan: { liquidations: 1, before: null },
    }),
    fxEndedLiquidated({ everLiquidated: true, lastLoanLiquidated: false, lastLoan: null }),
    fxEndedLiquidated({ everLiquidated: true, lastLoan: null }),
    fxEndedLiquidated({ everLiquidated: false }),
  ]),
  // A server before the status word: the card reads the record.
  fxNullStatus: draw(
    h(FxPositionCard, {
      v: { ...toFxSummary({ ...fxFixture("liquidated-closed").resp.position, status: null }), owner: null },
      surface: "listing",
    }),
  ),
  fxStatus: say(
    ["open", "closed", "liquidated", null, undefined].map((status) => {
      const r = toFxSummary({ ...fxFixture("closed-withdrawn").resp.position, status });
      return r.lastLoanLiquidated ?? null;
    }),
  ),
  llOpen: ll("open-in-bands", { chain: llChain("open-in-bands") }),
  llInside: ll("open-in-bands", { chain: llChain("open-in-bands", { pUp: 1e4, pDown: 1, converted: 500 }) }),
  llBelow: ll("open-in-bands", {
    v: { collateral: 0, converted: 19000 },
    chain: llChain("open-in-bands", { pUp: 1e6, pDown: 1e5, collateral: 0, converted: 19000 }),
  }),
  llReading: ll("open-in-bands", { pending: true }),
  llFailed: ll("open-in-bands"),
  // The live read finds no loan.
  llOwesOnly: ll("open-in-bands", { v: { collateral: 0, collateralRaw: "0" }, chain: llChain("open-in-bands") }),
  llDebtFailed: ll("open-in-bands", { v: { debt: 0, debtRaw: "0" } }),
  // The index owes nothing and the Controller has a loan.
  llLoanUntold: ll("open-in-bands", { v: { debt: 0, debtRaw: "0" }, chain: llChain("open-in-bands") }),
  llUnstated: ll("open-in-bands", { v: { collateral: null, collateralRaw: null }, chain: llChain("open-in-bands") }),
  fxOwesOnly: fxHolds({ colls: 0, collsRaw: "0" }),
  fxUnstated: fxHolds({ colls: null, collsRaw: null }),
  fxNoDebt: fxHolds({ debts: 0, debtsRaw: "0" }),
  // The market's totals were not read, so its shares have no amount.
  lidoDebtUnstated: lido("borrower", {
    live: null,
    p: { borrow: { ...lidoSummary("borrower").borrow, debt: null } },
  }),
  lidoOwesOnly: lidoAt({ collateral: { n: 0, raw: "0" } }),
  llNoLoanAgreed: ll("open-in-bands", {
    v: { debt: 0, debtRaw: "0" },
    chain: llChain("open-in-bands", { hasLoan: false, blockNumber: 24_400_000 }),
  }),
  llNoLoan: ll("open-in-bands", {
    chain: llChain("open-in-bands", { hasLoan: false, blockNumber: 24_400_000 }),
  }),
  llReopened: ll("open-interest", { chain: llChain("open-interest") }),
  llPartial: ll("partial-last", { chain: llChain("partial-last") }),
  llPartialWindow: ll("partial-last", { chain: llChain("partial-last"), whole: false }),
  llRepaid: ll("closed-repaid"),
  llSeveral: ll("tbtc-borrowed"),
  llLiquidated: ll("liquidated-twice"),
  llSelfClosed: ll("liquidated-partial"),
  llUnread: ll("liquidated-twice", { whole: false }),
  llUnended: ll("closed-repaid", { events: llLast("closed-repaid").slice(0, -1) }),
  // A liquidated loan, then one the owner repaid: the index still says liquidated.
  llLater: ll("liquidated-twice", { events: [...llLast("liquidated-twice"), ...llAgain("closed-repaid")] }),
  // A liquidated loan, then one whose events are not listed.
  llUnlisted: ll("open-in-bands", {
    chain: llChain("open-in-bands"),
    events: llLast("liquidated-twice"),
  }),
  llLives: say(
    Object.fromEntries(
      LL.map((f) => {
        const { life } = llamalendLifeOf(f.events, true, f.status === "open");
        return [
          f.name,
          life && {
            ended: life.to != null,
            interest: life.interest,
            peakDebt: life.peakDebt,
            liquidations: life.liquidations.length,
            endedByLiquidation: life.endedByLiquidation,
          },
        ];
      }),
    ),
  ),
  llLiveView: (() => {
    const closed = llView("closed-repaid");
    const loan = llChain("open-in-bands");
    const status = (view, chain, newest) => llamalendLiveView(view, chain, newest)?.status ?? null;
    return say({
      ahead: status(closed, loan, loan.blockNumber - 1),
      sameBlock: status(closed, loan, loan.blockNumber),
      liquidated: status({ ...closed, status: "liquidated" }, loan, loan.blockNumber),
      older: status(closed, loan, loan.blockNumber + 1),
      noLoan: status(closed, { ...loan, hasLoan: false }, 0),
      noRow: status(null, loan, 0),
      unread: status(closed, null, 0),
    });
  })(),
};

process.stdout.write(JSON.stringify(states));
