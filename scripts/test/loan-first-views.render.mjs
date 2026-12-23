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

const states = {
  llOpen: ll("open-in-bands", { chain: llChain("open-in-bands") }),
  llInside: ll("open-in-bands", { chain: llChain("open-in-bands", { pUp: 1e4, pDown: 1, converted: 500 }) }),
  llBelow: ll("open-in-bands", {
    v: { collateral: 0, converted: 19000 },
    chain: llChain("open-in-bands", { pUp: 1e6, pDown: 1e5, collateral: 0, converted: 19000 }),
  }),
  llReading: ll("open-in-bands", { pending: true }),
  llFailed: ll("open-in-bands"),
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
      ahead: status(closed, loan, loan.blockNumber),
      older: status(closed, loan, loan.blockNumber + 1),
      noLoan: status(closed, { ...loan, hasLoan: false }, 0),
      noRow: status(null, loan, 0),
      unread: status(closed, null, 0),
    });
  })(),
};

process.stdout.write(JSON.stringify(states));
