// The rows fx-pool-rows.test.mjs reads: recorded rebalances, a redemption and a
// pool-wide liquidation (scripts/verify/fixtures/fx-flows.json), their
// Explanation and their export row. Run through tsx, because the components
// import through `@/`.
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");
const { fxEventSlots } = await import("@/lib/fx/explainer-clauses");
const { fxEventHeading } = await import("@/lib/fx/explorer");
const { fxBeforeAfter } = await import("@/lib/fx/use-event-state");
const { fxPositionToMarkdown } = await import("@/lib/fx/position-to-markdown");
const { composeBullets, eventClauses } = await import("@/lib/shared/explainer-prose");

const FILE = JSON.parse(readFileSync("scripts/verify/fixtures/fx-flows.json", "utf8")).fixtures;
const text = (n) =>
  renderToStaticMarkup(React.createElement(React.Fragment, null, n))
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

const find = (name, block) => {
  const f = FILE.find((x) => x.name === name);
  const { events } = buildFxTimeline(f.resp);
  const e = events.find((x) => x.blockNumber === block && x.context.data.eventType !== "operate");
  return { f, e };
};
const said = ({ f, e }, { reads = f.reads, ctx = {}, ...read } = {}) =>
  composeBullets(
    eventClauses(
      fxEventSlots(
        { ...e.context.data, ...ctx },
        { txHash: e.txHash, blockNumber: e.blockNumber, positionId: f.id },
        { ...fxBeforeAfter({ reads }, e.blockNumber), ...read },
      ),
    ),
  ).map(text);
/** The fixture's reads with one block's fields changed. */
const readsWith = (f, block, o) => ({ ...f.reads, [block]: { ...f.reads[block], ...o } });
const without = (f, ...blocks) =>
  Object.fromEntries(Object.entries(f.reads).filter(([b]) => !blocks.includes(Number(b))));

const mdRow = ({ f, e }, reads = f.reads) =>
  fxPositionToMarkdown({
    view: {
      pool: f.pool,
      positionId: f.id,
      normalizedSymbol: f.pool === "wsteth" ? "stETH" : "WBTC",
      status: "open",
      settled: { colls: null, debts: null, block: null, debtRatio: null },
      impliedDebt: { amount: 0 },
      activity: { eventCount: 1 },
      liquidationCount: 0,
    },
    events: [e],
    reads,
    generatedAt: new Date(0),
  })
    .split("\n")
    .find((l) => l.startsWith("| 1 |"));

const pool = find("busiest", 24356697);
const tick = find("busiest", 21797126);
const wbtc = find("pool-rebalances", 23845935);
const redemption = find("redemptions", 22143095);
const liquidation = find("pool-liquidation", 22081528);
const raw = ({ f, e }) => ({
  before: f.reads[e.blockNumber - 1],
  after: f.reads[e.blockNumber],
  ctx: e.context.data,
});
process.stdout.write(
  JSON.stringify({
    raw: {
      pool: raw(pool),
      tick: raw(tick),
      wbtc: raw(wbtc),
      redemption: raw(redemption),
      liquidation: raw(liquidation),
    },
    pool: said(pool),
    peers: said(pool, { blockPeers: 2 }),
    tick: said(tick),
    wbtc: said(wbtc),
    redemption: said(redemption),
    liquidation: said(liquidation),
    partLiquidated: said(tick, { ctx: { eventType: "liquidation", poolWide: true } }),
    noRate: said(pool, { reads: readsWith(pool.f, 24356697, { rate: null }) }),
    unread: said(pool, { reads: without(pool.f, 24356696, 24356697) }),
    noBefore: said(pool, { reads: without(pool.f, 24356696) }),
    noColl: said(pool, { reads: readsWith(pool.f, 24356697, { colls: null }) }),
    rose: said(pool, {
      reads: readsWith(pool.f, 24356697, {
        debts: String(BigInt(pool.f.reads["24356696"].debts) + BigInt(10) ** BigInt(18)),
      }),
    }),
    // One wei apart: the two print alike.
    wei: said(pool, {
      reads: readsWith(pool.f, 24356697, { debts: String(BigInt(pool.f.reads["24356696"].debts) - BigInt(1)) }),
    }),
    reading: said(pool, { reads: {}, reading: true }),
    headings: [pool, tick, redemption, liquidation].map((x) => fxEventHeading(x.e)),
    md: {
      pool: mdRow(pool),
      tick: mdRow(tick),
      wbtc: mdRow(wbtc),
      redemption: mdRow(redemption),
      liquidation: mdRow(liquidation),
      unread: mdRow(pool, {}),
    },
  }),
);
