// The states latest-life.test.mjs reads: an Aave V4 spoke position's card,
// Explanation, export and share image, and a Dolomite account's Explanation
// and export, over composed rows. Run through tsx, because the components
// import through `@/`.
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
const { buildAaveV4SpokeCards } = await import("@/lib/aave-v4/spoke-cards");
const { aaveV4SpokeShareCardModel } = await import("@/lib/aave-v4/share-card");
const { spokeToMarkdown } = await import("@/lib/aave-v4/spoke-to-markdown");
const { AaveV4ClosedExplanation } = await import("@/components/protocol/aave-v4/aave-v4-position-explanation");
const { useAaveV4SpokeCardSlots } = await import("@/components/protocol/aave-v4/aave-v4-spoke-card");
const { AaveV4EventCard } = await import("@/components/protocol/aave-v4/aave-v4-event-card");
const { aaveV4EventProse } = await import("@/lib/aave-v4/event-prose");
const { AaveV4DeploymentProvider, ETHEREUM_AAVE_V4 } = await import("@/lib/aave-v4/deployment");
const { dolomiteLatestLife } = await import("@/lib/dolomite/latest-life");
const { dolomiteLives } = await import("@/lib/dolomite/lives");
const { dolomiteLiquidationStories } = await import("@/lib/dolomite/closed-record");
const { dolomitePositionToMarkdown } = await import("@/lib/dolomite/position-to-markdown");
const { DolomitePositionExplanation, DolomiteClosedPositionExplanation } = await import(
  "@/components/protocol/dolomite/dolomite-position-explanation"
);
const h = React.createElement;
const say = (el) =>
  renderToStaticMarkup(el)
    .replace(/<\/(p|li)>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/•/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

const DAY = 86_400;
const T0 = 1_750_000_000;

// ── Aave V4 ──
const ME = "0x00000000000000000000000000000000000000aa";
const OTHER = "0x00000000000000000000000000000000000000bb";
const v4 = (day, eventType, data) => ({
  id: `0x${day}-1`,
  txHash: `0x${day}`,
  blockNumber: 1000 + day,
  timestamp: day < 0 ? 0 : T0 + day * DAY,
  wallet: ME,
  actionType: eventType,
  actionLabel: eventType,
  flows: [],
  context: { protocol: "aave-v4", data: { eventType, spokeName: "Main", reserveSymbol: "WETH", ...data } },
});
const supply = (day, amount = "10", after = amount) =>
  v4(day, "supply", { reserveId: 0, amount, supplyBefore: "0", supplyAfter: after, raw: { supplySharesAfter: after } });
const withdraw = (day, after = "0") =>
  v4(day, "withdraw", {
    reserveId: 0,
    amount: "10",
    supplyBefore: "10",
    supplyAfter: after,
    raw: { supplySharesAfter: after },
  });
const debt = (day, eventType, after) =>
  v4(day, eventType, {
    reserveId: 1,
    reserveSymbol: "USDC",
    amount: "1000",
    debtAfter: after,
    raw: { drawnSharesAfter: after },
  });
const liq = (day, { supplyLeft = "0", debtLeft = "0", ...rest } = {}) =>
  v4(day, "liquidation", {
    reserveId: 1,
    reserveSymbol: "USDC",
    collateralReserveId: 0,
    collateralSymbol: "WETH",
    liquidator: OTHER,
    collateralAmount: "10",
    debtAmount: "1000",
    amount: "1000",
    raw: { supplySharesAfter: supplyLeft, drawnSharesAfter: debtLeft },
    ...rest,
  });
const taken = (from) => [supply(from), debt(from + 1, "borrow", "1000"), liq(from + 2)];
const repaid = (from) => [
  supply(from),
  debt(from + 1, "borrow", "1000"),
  debt(from + 2, "repay", "0"),
  withdraw(from + 3),
];

const v4State = (events, { total = null, served = null } = {}) => {
  const whole = total == null || events.length >= total;
  const card = {
    ...buildAaveV4SpokeCards(events, undefined, {}, whole, served ? { Main: served } : undefined)[0],
    isClosed: true,
  };
  let slots;
  const Card = () => {
    slots = useAaveV4SpokeCardSlots({ spoke: card, showInfo: false });
    return null;
  };
  const on = (el) => h(AaveV4DeploymentProvider, { value: ETHEREUM_AAVE_V4 }, el);
  renderToStaticMarkup(on(h(Card)));
  const life = card.lastLife && { ...card.lastLife, events: card.lastLife.events.length };
  return {
    life,
    txCount: card.txCount,
    supplied: card.suppliedSymbolsEver,
    history: card.debtReserveHistory,
    word: slots.outcome.word,
    count: slots.counters.liquidationCount,
    says: say(on(h(AaveV4ClosedExplanation, { spoke: card, embedded: true }))),
    earlierLine:
      renderToStaticMarkup(on(h(AaveV4ClosedExplanation, { spoke: card, embedded: true }))).match(
        /data-aave-v4-earlier="".{0,200}/,
      )?.[0] ?? null,
    ...(({ status, stats }) => ({ share: status, shareStats: stats }))(
      aaveV4SpokeShareCardModel(
        { chain: { chainStale: false, reserves: [] }, events, spokeTotalEvents: total, servedStatus: served },
        ME,
        { spokeName: "Main", market: "Main" },
      ) ?? {},
    ),
    md: spokeToMarkdown({ spokeName: "Main", wallet: ME, card, reserves: [], events: [], generatedAt: new Date(0) }),
  };
};
const bareRepay = v4(2, "repay", { reserveId: 1, reserveSymbol: "USDC", amount: "1000" });
// Rows the wallet sent for another account's position.
const forOther = (e) => ({
  ...e,
  id: `${e.id}-other`,
  txHash: `${e.txHash}ff`,
  context: { ...e.context, data: { ...e.context.data, owner: OTHER, caller: ME, txFrom: ME } },
});
const sent = [forOther(supply(2, "500")), forOther(debt(2, "repay", "7000"))];
const eventRow = (e) => ({
  head: say(h(AaveV4DeploymentProvider, { value: ETHEREUM_AAVE_V4 }, h(AaveV4EventCard, { event: e, isLast: true }))),
  prose: JSON.stringify(aaveV4EventProse({ ctx: e.context.data, siblings: [], self: e })),
});
const noShares = v4(1, "borrow", { reserveId: 1, reserveSymbol: "USDC", amount: "1000" });

// ── Dolomite ──
/** A row's id opens with its log's action, one for every leg. */
const ACTION = { seize_out: "liquidation", trade_taker: "trade", trade_maker: "trade" };
/** The live read of an account that lends only. */
const dlChain = {
  balances: [{ marketId: 0, symbol: "WETH", wei: 10, priceUsd: null, supplyAprPct: null, marginPremium: 0 }],
  adjBorrowValueUsd: 0,
  collateralization: null,
  requiredCollateralization: 1.15,
  override: { active: false },
};
const dl = (day, log, leg, eventType, marketId, par, more = {}) => ({
  id: `${ACTION[eventType] ?? eventType}:0x${day}:${log}:${leg}`,
  txHash: `0x${day}`,
  blockNumber: 1000 + day,
  timestamp: day < 0 ? 0 : T0 + day * DAY,
  wallet: ME,
  actionType: eventType,
  actionLabel: eventType,
  flows: [],
  context: {
    protocol: "dolomite",
    data: {
      eventType,
      marketId,
      marketSymbol: marketId === 0 ? "WETH" : "USDC",
      decimals: 0,
      parAfter: par,
      raw: { parAfter: par },
      ...more,
    },
  },
});
const seized = (day) => [
  dl(day, 5, "liquid_owed", "liquidation", 1, "0", { weiDelta: "1000", balanceBefore: "-1000", balanceAfter: "0" }),
  dl(day, 5, "liquid_held", "seize_out", 0, "0"),
];
const open = (day) => [
  dl(day, 1, "a", "deposit", 0, "10"),
  dl(day + 1, 1, "a", "withdraw", 1, "-1000", { parBefore: "0" }),
];
const close = (day) => [
  dl(day, 1, "a", "deposit", 1, "0", { parBefore: "-1000" }),
  dl(day + 1, 1, "a", "withdraw", 0, "0"),
];
const dlState = (events, status, { whole = true, count } = {}) => {
  const lastLife = whole ? dolomiteLatestLife(events, status === "open") : null;
  const stories = dolomiteLiquidationStories(events);
  const v = {
    owner: ME,
    accountNumber: "0",
    accountLabel: "Dolomite Balance",
    isDolomiteBalance: true,
    status,
    everLiquidated: stories.length > 0,
    supplies: [],
    borrows: [],
    peakSupplies: [],
    peakBorrows: [],
    liquidationCount: count ?? stories.length,
    txCount: events.length,
    lastActivityAt: T0 + 90 * DAY,
    liquidations: whole ? stories : undefined,
  };
  return {
    life: lastLife,
    says: say(
      status === "open"
        ? h(DolomitePositionExplanation, { chain: dlChain, liquidationCount: v.liquidationCount, lastLife })
        : h(DolomiteClosedPositionExplanation, { v, lastLife }),
    ),
    md: dolomitePositionToMarkdown({
      owner: ME,
      accountNumber: "0",
      view: v,
      chain: null,
      events,
      lastLife,
      generatedAt: new Date(0),
    }),
  };
};
// A vaporization ends the first life: a liquidation with no story.
const writtenOff = (day) => [
  dl(day, 5, "a", "vaporize", 1, "0", { weiDelta: "1000", balanceBefore: "-1000", balanceAfter: "0" }),
  dl(day + 1, 1, "a", "withdraw", 0, "0"),
];
const trade = [
  dl(0, 1, "a", "deposit", 0, "10"),
  dl(1, 2, "taker", "trade_taker", 0, "0"),
  dl(1, 2, "maker", "trade_maker", 1, "20"),
  dl(2, 1, "a", "withdraw", 1, "0"),
];

console.log(
  JSON.stringify({
    v4: {
      reopened: v4State([...taken(0), ...repaid(10)]),
      reopenedSupply: v4State([...taken(0), supply(10), withdraw(11)]),
      twice: v4State([...taken(0), ...taken(10), ...repaid(20)]),
      undated: v4State([supply(-1), debt(-1, "borrow", "1000"), liq(-1), ...repaid(10)]),
      ended: v4State(taken(0)),
      both: v4State([...taken(0), ...taken(10)]),
      survived: v4State([
        supply(0),
        debt(1, "borrow", "1000"),
        liq(2, { supplyLeft: "5", debtLeft: "500" }),
        debt(3, "repay", "0"),
        withdraw(4),
      ]),
      // Interest between: the withdrawal clears the amount and leaves shares.
      sharesLeft: v4State([
        ...taken(0).slice(0, 2),
        debt(2, "repay", "0"),
        v4(3, "withdraw", { reserveId: 0, amount: "10", supplyAfter: "0", raw: { supplySharesAfter: "3" } }),
        debt(4, "borrow", "1000"),
        liq(5),
      ]),
      // A liquidation empties WETH and USDC while DAI stays supplied.
      oneReserve: v4State([
        ...taken(0).slice(0, 2),
        v4(1, "supply", { reserveId: 2, reserveSymbol: "DAI", amount: "7", raw: { supplySharesAfter: "7" } }),
        liq(2),
        v4(20, "withdraw", { reserveId: 2, reserveSymbol: "DAI", amount: "7", raw: { supplySharesAfter: "0" } }),
      ]),
      // The emptying repayment states no shares; the index then keeps it held.
      noSharesHeld: v4State([...taken(0).slice(0, 2), bareRepay, withdraw(3), ...taken(10)], { served: "liquidated" }),
      windowed: v4State([...taken(0), ...repaid(10)], { total: 40 }),
      windowedClosed: v4State([...taken(0), ...repaid(10)], { total: 40, served: "closed" }),
      windowedUnseen: v4State(repaid(10), { total: 40, served: "liquidated" }),
      windowedOpen: v4State([...taken(0), ...repaid(10)], { total: 40, served: "open" }),
      eventsFirst: v4State(taken(0), { served: "closed" }),
      noSharesClosed: v4State([supply(0), noShares, liq(2), ...repaid(10)], { served: "closed" }),
      alone: v4State(repaid(0)),
      withSent: v4State([...repaid(0).slice(0, 2), ...sent, ...repaid(0).slice(2)]),
      onlySent: buildAaveV4SpokeCards(sent, undefined, {}, true).length,
      sentRow: eventRow(sent[0]),
      sentRepay: eventRow(sent[1]),
      ownRow: eventRow(supply(0)),
      noShares: v4State([supply(0), noShares, liq(2), ...repaid(10)]),
    },
    dl: {
      writtenOff: dlState([...open(0), ...writtenOff(5), ...open(10), ...seized(15)], "liquidated"),
      before564: dlState([...open(0), ...seized(5), ...open(10), ...close(15)], "liquidated"),
      after564: dlState([...open(0), ...seized(5), ...open(10), ...close(15)], "closed"),
      openAgain: dlState([...open(0), ...seized(5), ...open(10)], "open"),
      notReached: dlState([...open(0), ...seized(5)], "open"),
      survivor: dlState([...open(0), ...seized(5).slice(0, 1)], "open"),
      ended: dlState([...open(0), ...seized(5)], "liquidated"),
      both: dlState([...open(0), ...seized(5), ...open(10), ...seized(15)], "liquidated"),
      undated: dlState([...open(-1), ...seized(-1), ...open(10), ...close(15)], "closed"),
      windowed: dlState([...open(0), ...seized(5), ...open(10), ...close(15)], "liquidated", { whole: false }),
      tradeLives: dolomiteLives(
        trade.map((e) => ({
          id: e.id,
          ts: e.timestamp,
          market: String(e.context.data.marketId),
          after: Number(e.context.data.parAfter),
        })),
      ),
    },
  }),
);
