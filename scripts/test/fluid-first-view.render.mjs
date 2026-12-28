// The states fluid-first-view.test.mjs reads: a Fluid position's overview drawn
// to static markup from recorded rows (scripts/verify/fixtures/fluid-flows.json),
// the vault's limits composed. Run through tsx, because the components import
// through `@/`.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { FluidFirstView } = await import("@/components/protocol/fluid/fluid-first-view");
const { fluidLifeOf } = await import("@/lib/fluid/life");
const { fluidLiveView } = await import("@/lib/fluid/live-view");

const FILE = JSON.parse(readFileSync("scripts/verify/fixtures/fluid-flows.json", "utf8")).fixtures;
const fixture = (name) => FILE.find((f) => f.name === name);
const isLiq = (e) => ["liquidated", "absorbed"].includes(e.context.data.eventType);

const view = (f, o = {}) => ({
  nftId: f.nft,
  vault: f.events[0].context.data.vault,
  pair: `${f.collSymbol} / ${f.debtSymbol}`,
  vaultKindLabel: "Standard pair",
  supplySymbol: f.collSymbol,
  borrowSymbol: f.debtSymbol,
  supplyPoolPair: null,
  borrowPoolPair: null,
  status: f.status,
  wasLiquidated: f.events.some(isLiq),
  lastLifeLiquidated: f.events.some(isLiq),
  fullyLiquidated: f.events.some((e) => e.context.data.fullyLiquidated),
  colNet: String(f.live.coll),
  debtNet: String(f.live.debt),
  settled: { supply: String(f.live.coll), borrow: String(f.live.debt), updatedBlock: f.live.block },
  owner: "0x" + "a".repeat(40),
  eventCount: f.events.length,
  txCount: f.events.length,
  liquidationCount: f.events.filter(isLiq).length,
  peakCol: "999999",
  peakDebt: "999999",
  peakBasis: "chain",
  lastActivityAt: f.events.at(-1).timestamp,
  ...o,
});

/** The vault's read: the recorded balances and price, limits of 87/92/95%. */
const chain = (f, o = {}) => {
  const { coll, debt, block } = f.live;
  const price = o.price ?? f.live.price;
  const [cf, lt] = [0.87, 0.92];
  return {
    nftId: f.nft,
    blockNumber: block,
    found: true,
    vault: f.events[0].context.data.vault,
    vaultId: 1,
    vaultType: 10000,
    isSmartCol: false,
    isSmartDebt: false,
    owner: null,
    isLiquidated: false,
    isSupplyPosition: debt === 0,
    isEmpty: coll === 0 && debt === 0,
    tick: debt > 0 ? -512 : null,
    supplyRaw: "0",
    supply: coll,
    supplyExact: String(coll),
    borrowRaw: "0",
    borrow: debt,
    borrowExact: String(debt),
    supplySymbol: f.collSymbol,
    supplyDecimals: 18,
    borrowSymbol: f.debtSymbol,
    borrowDecimals: 6,
    supplyPoolPair: null,
    borrowPoolPair: null,
    collateralFactor: cf,
    liquidationThreshold: lt,
    liquidationMaxLimit: 0.95,
    liquidationPenalty: 0.01,
    oracle: "0x" + "b".repeat(40),
    oraclePriceOperateRaw: "0",
    oraclePriceLiquidateRaw: "0",
    oraclePriceDebtPerCol: price,
    oraclePriceLiquidateDebtPerCol: price,
    ratio: debt > 0 ? debt / (coll * price) : null,
    liqPriceDebtPerCol: debt > 0 ? debt / (coll * lt) : null,
    colValueInDebt: coll * price,
    supplyRatePct: 1.81,
    borrowRatePct: 6.36,
    vaultTotalPositions: 1,
    vaultTotalSupply: 1,
    vaultTotalBorrow: 1,
    chainStale: false,
    ...o.chain,
  };
};

const draw = (name, { v = {}, c = {}, live, pending = false, events, whole = true } = {}) => {
  const f = fixture(name);
  const html = renderToStaticMarkup(
    React.createElement(FluidFirstView, {
      v: view(f, v),
      chain: live === undefined ? chain(f, c) : live,
      chainPending: pending,
      events: events ?? f.events,
      historyComplete: whole,
      priceAssets: [],
      menu: null,
    }),
  );
  return {
    html,
    text: html
      .replace(/<[^>]+>/g, " ")
      .replace(/&#x27;/g, "'")
      .replace(/\s+/g, " ")
      .trim(),
  };
};
/** The rows again, 1,200 days and ten million blocks on. */
const again = (events) =>
  events.map((e) => ({
    ...e,
    id: `${e.id}-again`,
    blockNumber: e.blockNumber + 1e7,
    timestamp: e.timestamp + 86_400 * 1200,
  }));
const events = (name) => fixture(name).events;
const SHARES = {
  v: { supplySymbol: null, borrowSymbol: null, supplyPoolPair: ["wstETH", "ETH"], borrowPoolPair: ["USDC", "USDT"] },
  c: {
    chain: {
      vaultType: 40000,
      isSmartCol: true,
      isSmartDebt: true,
      supplySymbol: null,
      borrowSymbol: null,
      supplyPoolPair: ["wstETH", "ETH"],
      borrowPoolPair: ["USDC", "USDT"],
      borrowRatePct: null,
      supplyRatePct: null,
    },
  },
};
const { fluidRoomProv } = await import("@/lib/fluid/live-provenance");
const { FLUID_FIRST_VIEW } = await import("@/lib/fluid/first-view-words");
const { fluidRoom } = await import("@/lib/fluid/room");
const liveOf = (name) => fixture(name).live;
const life = (name, open = false) => fluidLifeOf(events(name), true, open);

process.stdout.write(
  JSON.stringify({
    marketTip: FLUID_FIRST_VIEW.marketTip("ETH / GHO"),
    roomFormula: fluidRoomProv("WBTC", "USDC", { ...chain(fixture("open-interest")), vault: "0x" + "b".repeat(40) })
      .formula,
    open: draw("liquidated-open"),
    never: draw("open-interest"),
    past: draw("open-interest", { c: { price: (liveOf("open-interest").debt / liveOf("open-interest").coll) * 1.05 } }),
    reading: draw("liquidated-open", { live: null, pending: true }),
    failed: draw("liquidated-open", { live: null }),
    // No read since its last event: the index's row states no amount, a live read does.
    notRead: draw("liquidated-open", { v: { settled: null, unread: true, colNet: "7", debtNet: "8" }, live: null }),
    notReadLive: draw("liquidated-open", { v: { settled: null, unread: true, colNet: "7", debtNet: "8" } }),
    // A repayment another address signed and sent.
    paidIn: draw("liquidated-open", {
      events: events("liquidated-open").map((e) =>
        e.context.data.eventType === "payback"
          ? {
              ...e,
              context: {
                ...e.context,
                data: {
                  ...e.context.data,
                  ownerAt: "0x" + "a".repeat(40),
                  txFrom: "0x" + "c".repeat(40),
                  initiator: "0x" + "c".repeat(40),
                },
              },
            }
          : e,
      ),
    }),
    // The oracle's price for a borrow, a tenth under its price for a liquidation.
    twoPrices: draw("liquidated-open", {
      c: { chain: { oraclePriceDebtPerCol: liveOf("liquidated-open").price * 0.9 } },
    }),
    noBorrowPrice: draw("liquidated-open", { c: { chain: { oraclePriceDebtPerCol: null } } }),
    rooms: (() => {
      const { coll, debt, price } = liveOf("liquidated-open");
      const at = (p) => fluidRoom({ supply: coll, borrow: debt, collateralFactor: 0.87, oraclePriceDebtPerCol: p });
      return { debt, coll, price, low: at(price * 0.9), none: at(null), past: at(1e-12) };
    })(),
    noLiqPrice: draw("liquidated-open", { c: { chain: { liqPriceDebtPerCol: null } } }),
    noPrice: draw("liquidated-open", {
      c: {
        chain: { oraclePriceDebtPerCol: null, oraclePriceLiquidateDebtPerCol: null, ratio: null, colValueInDebt: null },
      },
    }),
    supplyOnly: draw("supply-only"),
    owesOnly: draw("supply-only", {
      v: { settled: { supply: "0", borrow: "50", updatedBlock: 1 }, colNet: "0", debtNet: "50" },
      c: { chain: { supply: 0, supplyExact: "0", borrow: 50, borrowExact: "50" } },
    }),
    owesOnlyFailed: draw("supply-only", {
      v: { settled: { supply: "0", borrow: "50", updatedBlock: 1 }, colNet: "0", debtNet: "50" },
      live: null,
    }),
    // An amount that does not parse.
    unparsed: draw("supply-only", { v: { settled: { supply: "?", borrow: "50", updatedBlock: 1 } }, live: null }),
    debtUnparsed: draw("supply-only", { v: { settled: { supply: "5", borrow: "?", updatedBlock: 1 } }, live: null }),
    supplyReading: draw("supply-only", { live: null, pending: true }),
    dust: draw("unrecorded-fall"),
    closed: draw("closed-repaid"),
    ownerClosed: draw("liquidated-ten-closed"),
    absorbed: draw("absorbed"),
    reopened: draw("absorbed-transfers"),
    // Liquidated in its first life, closed by its owner in its second.
    refunded: draw("liquidated-ten-closed", {
      events: [...events("liquidated-ten-closed"), ...again(events("closed-repaid"))],
    }),
    // Its last withdrawal a day after its last liquidation.
    laterClosed: draw("liquidated-ten-closed", {
      events: events("liquidated-ten-closed").map((e, i, all) =>
        i === all.length - 1 ? { ...e, timestamp: e.timestamp + 86_400 } : e,
      ),
    }),
    neverBorrowed: draw("supply-only", {
      v: { status: "closed" },
      live: null,
      events: [
        ...events("supply-only"),
        {
          ...events("supply-only").at(-1),
          id: "withdraw:1",
          timestamp: events("supply-only").at(-1).timestamp + 86_400 * 10,
          context: {
            protocol: "fluid",
            data: {
              ...events("supply-only").at(-1).context.data,
              eventType: "withdraw",
              colBefore: "193.95976510364443",
              colAfter: "0",
              colDelta: "-193.95976510364443",
            },
          },
        },
      ],
    }),
    closedUnread: draw("absorbed", { whole: false }),
    // The index says its liquidations were in a life before the last one.
    earlierUnread: draw("liquidated-ten-closed", { whole: false, v: { lastLifeLiquidated: false } }),
    openUnread: draw("liquidated-open", { whole: false }),
    // The index has it open; the vault finds it empty.
    emptied: draw("closed-repaid", { v: { status: "open" } }),
    shares: draw("liquidated-open", SHARES),
    sharesClosed: draw("absorbed", SHARES),
    lives: {
      absorbed: life("absorbed").life,
      reopened: life("absorbed-transfers"),
      ownerClosed: life("liquidated-ten-closed").life,
      // Funded again, its new rows not listed yet.
      unlisted: life("absorbed", true),
    },
    liveView: [10, 30].map(
      (updatedBlock) =>
        fluidLiveView(
          { status: "open", settled: { updatedBlock } },
          { found: true, chainStale: false, isEmpty: true, blockNumber: 20 },
        ).status,
    ),
  }),
);
