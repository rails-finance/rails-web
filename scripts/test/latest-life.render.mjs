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
const { PositionCard } = await import("@/components/shared/position-card");
const { aaveV4SpokeShareCardModel } = await import("@/lib/aave-v4/share-card");
const { spokeToMarkdown } = await import("@/lib/aave-v4/spoke-to-markdown");
const { AaveV4ClosedExplanation } = await import("@/components/protocol/aave-v4/aave-v4-position-explanation");
const { useAaveV4SpokeCardSlots } = await import("@/components/protocol/aave-v4/aave-v4-spoke-card");
const { AaveV4EventCard } = await import("@/components/protocol/aave-v4/aave-v4-event-card");
const { aaveV4EventProse } = await import("@/lib/aave-v4/event-prose");
const { AaveV4DeploymentProvider, ETHEREUM_AAVE_V4 } = await import("@/lib/aave-v4/deployment");
const { patchSpokeCardWithChain } = await import("@/lib/aave-v4/apply-chain-truth");
const { dolomiteLatestLife } = await import("@/lib/dolomite/latest-life");
const { dolomiteLives } = await import("@/lib/dolomite/lives");
const { dolomiteLiquidationStories } = await import("@/lib/dolomite/closed-record");
const { dolomitePositionToMarkdown } = await import("@/lib/dolomite/position-to-markdown");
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
// A row with its raw amount: `amount` moved, `after` left, both in WETH.
const TRACE = "0.000000000000000003";
const wei = (t) => String(BigInt(Math.round(Number(t) * 1e6)) * BigInt(1e12) || (t === TRACE ? 3 : 0));
const moved = (day, eventType, amount, after) =>
  v4(day, eventType, {
    reserveId: 0,
    amount,
    supplyAfter: after,
    raw: { amount: wei(amount), supplyAfter: wei(after), supplySharesAfter: wei(after) },
  });
const taken = (from) => [supply(from), debt(from + 1, "borrow", "1000"), liq(from + 2)];
// Liquidated of all it supplied and owed, a few shares left on the supply.
const seizedTrace = [
  moved(0, "supply", "10", "10"),
  v4(1, "borrow", {
    reserveId: 1,
    reserveSymbol: "USDC",
    amount: "1000",
    debtAfter: "1000",
    raw: { amount: "1000000000", drawnSharesAfter: "1000" },
  }),
  liq(2, {
    supplyAfter: TRACE,
    debtAfter: "0",
    raw: { amount: "1000000000", liquidatedCollateralAmount: wei("10"), supplySharesAfter: "3", drawnSharesAfter: "0" },
  }),
];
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
    openUnknown: undefined,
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
/** The same surfaces with the card deciding open or closed. `read`: the
 *  oracle read, null while it is out; `chain`: the spoke's read. */
const v4Open = (events, { total = null, served = null, chain = null, read = null, prices = {} } = {}) => {
  const whole = total == null || events.length >= total;
  const built = buildAaveV4SpokeCards(events, undefined, prices, whole, served ? { Main: served } : undefined)[0];
  const card = { ...(chain ? patchSpokeCardWithChain(built, chain, prices) : built), oracleRead: read };
  let slots;
  const Card = () => {
    slots = useAaveV4SpokeCardSlots({ spoke: card, showInfo: false });
    return null;
  };
  const on = (el) => h(AaveV4DeploymentProvider, { value: ETHEREUM_AAVE_V4 }, el);
  renderToStaticMarkup(on(h(Card)));
  const share = aaveV4SpokeShareCardModel({ chain, events, spokeTotalEvents: total, servedStatus: served }, ME, {
    spokeName: "Main",
    market: "Main",
  });
  return {
    closed: card.isClosed,
    unknown: card.openUnknown === true,
    outcome: slots.outcome?.word ?? null,
    lifecycle: slots.lifecycle !== false,
    heads: slots.heads.map((x) => x.id),
    // Every word of the drawn card, its labels for a screen reader included.
    card: (() => {
      const html = renderToStaticMarkup(
        on(h(() => h(PositionCard, { slots: useAaveV4SpokeCardSlots({ spoke: card, showInfo: true }) }))),
      );
      const labels = [...html.matchAll(/(?:aria-label|title)="([^"]*)"/g)].map((m) => m[1]);
      return [html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " "), ...labels]
        .join(" ")
        .replace(/\s+/g, " ");
    })(),
    // The same card where neither the read nor the events say open or closed.
    unreadStatus: renderToStaticMarkup(
      on(
        h(() =>
          h(PositionCard, {
            slots: useAaveV4SpokeCardSlots({
              spoke: { ...card, isClosed: false, openUnknown: true },
              showInfo: true,
              statusUnread: true,
            }),
          }),
        ),
      ),
    )
      .replace(/<style[\s\S]*?<\/style>/g, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " "),
    pending: slots.heads.filter((x) => x.pending).map((x) => x.id),
    share: share?.status ?? null,
    shareStats: share?.stats.map((s) => s.label),
    md:
      spokeToMarkdown({
        spokeName: "Main",
        wallet: ME,
        card,
        reserves: [],
        events: [],
        generatedAt: new Date(0),
      }).match(/\*\*Status:\*\* (\w+)/)?.[1] ?? null,
  };
};
const WETH_ONLY = { "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": 3000 };
const BOTH = { ...WETH_ONLY, "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": 1 };
const WSTETH = "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0";
const FAILED = { prices: {}, blockNumber: null, blockTimestamp: null, failed: true };
const reserve = (supplyBalanceRaw) => ({
  reserveId: 0,
  symbol: "WETH",
  address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
  decimals: 18,
  supplyBalanceRaw,
  debtBalanceRaw: "0",
  isCollateral: true,
  lt: 0.8,
});
const chainOf = (raw) => ({ chainStale: false, blockNumber: 1, healthFactor: null, reserves: [reserve(raw)] });
/** The holding as the spoke reads it: 10 WETH against 1,000 USDC. */
const HOLDING_READ = {
  ...chainOf("10000000000000000000"),
  reserves: [
    reserve("10000000000000000000"),
    {
      reserveId: 1,
      symbol: "USDC",
      address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      decimals: 6,
      supplyBalanceRaw: "0",
      debtBalanceRaw: "1000000000",
      isCollateral: false,
      lt: 0,
    },
  ],
};
/** The holding with a second supply whose collateral factor was not read. */
const unreadBeside = (isCollateral) => ({
  ...HOLDING_READ,
  healthFactor: 1.5,
  reserves: [
    ...HOLDING_READ.reserves,
    { ...reserve("1000000000000000000"), reserveId: 2, symbol: "wstETH", address: WSTETH, isCollateral, lt: null },
  ],
});
/** What a card and its Markdown say of the risk, the chain read laid over. */
const riskOf = (chain) => {
  const prices = { ...BOTH, [WSTETH]: 3500 };
  const built = buildAaveV4SpokeCards(holding, undefined, prices, true, undefined)[0];
  const card = { ...patchSpokeCardWithChain(built, chain, prices), oracleRead: { ...FAILED, failed: false } };
  return {
    hf: card.healthFactor,
    basis: card.healthFactorBasis,
    levels: card.assetLiqPrices.map((a) => a.liqPrice),
    md: spokeToMarkdown({ spokeName: "Main", wallet: ME, card, reserves: [], events: [], generatedAt: new Date(0) }),
  };
};
const holding = [supply(0), debt(1, "borrow", "1000")];
const bare = (e) => ({ ...e, context: { ...e.context, data: { ...e.context.data, raw: undefined } } });
const snap = (e, allSupplies, allDebts) => ({
  ...bare(e),
  context: { ...e.context, data: { ...e.context.data, raw: undefined, allSupplies, allDebts } },
});
const WETH10 = [{ symbol: "WETH", amount: "10" }];
const USDC1000 = [{ symbol: "USDC", amount: "1000" }];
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

// The liquidation took the last collateral with 400 USDC still owed.
const seizedAll = [...holding, liq(2, { supplyLeft: "0", debtLeft: "400" })];

// ── Dolomite ──
/** A row's id opens with its log's action, one for every leg. */
const ACTION = { seize_out: "liquidation", trade_taker: "trade", trade_maker: "trade" };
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
    says: dolomitePositionToMarkdown({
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
      open: {
        pricesOut: v4Open(holding),
        pricesFailed: v4Open(holding, { read: FAILED }),
        debtUnpriced: v4Open(holding, { chain: HOLDING_READ, prices: WETH_ONLY, read: { ...FAILED, failed: false } }),
        debtPriced: v4Open(holding, { chain: HOLDING_READ, prices: BOTH, read: { ...FAILED, failed: false } }),
        legUnread: riskOf(unreadBeside(true)),
        plainUnread: riskOf(unreadBeside(false)),
        factorUnread: v4Open(holding, { prices: BOTH, read: { ...FAILED, failed: false } }),
        emptied: v4Open(repaid(0)),
        emptiedFailed: v4Open(repaid(0), { read: FAILED }),
        chainHolds: v4Open(repaid(0), { chain: chainOf("5000000000000000000") }),
        chainDust: v4Open(repaid(0), { chain: chainOf("1") }),
        chainEmpty: v4Open(holding, { chain: chainOf("0") }),
        sharesDust: v4Open([supply(0, "0.000000000000000001", "1")]),
        // The owner took the principal and left a trace, then the interest.
        trace: v4Open([moved(0, "supply", "10", "10"), moved(1, "withdraw", "10", TRACE)]),
        interestLeft: v4Open([moved(0, "supply", "10", "10"), moved(1, "withdraw", "10", "0.5")]),
        // 11 out of 10 supplied, then 0.5 supplied: the amounts add up to less than nothing.
        deficit: v4Open([
          moved(0, "supply", "10", "10"),
          moved(1, "withdraw", "11", "0"),
          moved(2, "supply", "0.5", "0.5"),
        ]),
        seizedTrace: v4Open(seizedTrace),
        writtenOff: v4Open(seizedAll),
        neverLiquidated: v4Open([debt(1, "borrow", "1000")]),
        writtenOffChain: v4Open(seizedAll, { chain: chainOf("5000000000000000000") }),
        writtenOffSnapshot: v4Open([
          ...holding.map(bare),
          snap(liq(2, { supplyAfter: "0", debtAfter: "400" }), [], [{ symbol: "USDC", amount: "400" }]),
        ]),
        collateralLeft: v4Open([...holding, liq(2, { supplyLeft: "4", debtLeft: "400" })]),
        servedOpen: v4Open(holding.map(bare), { served: "open" }),
        servedClosed: v4Open(repaid(0).map(bare), { served: "closed" }),
        snapshot: v4Open([bare(supply(0)), snap(debt(1, "borrow", "1000"), WETH10, USDC1000)]),
        snapshotEmpty: v4Open([bare(supply(0)), snap(withdraw(1), [], [])]),
        nothingSays: v4Open(holding.map(bare)),
      },
      sentRow: eventRow(sent[0]),
      sentRepay: eventRow(sent[1]),
      ownRow: eventRow(supply(0)),
      seizedTrace: v4State(seizedTrace),
      writtenOff: v4State(seizedAll),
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
