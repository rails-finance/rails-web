// Run by scripts/test/llamalend-position-page.test.mjs through tsx (the notice
// is .tsx and imports through `@/`): the notice, the overview and the listing's
// row over one position under each live read, rendered on the server and printed
// as JSON with the share image's figures.
import { readFileSync } from "node:fs";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { LlamalendPositionNotice } = await import("../../components/protocol/llamalend/llamalend-position-notice.tsx");
const { LlamalendFlowsNote } = await import("../../components/protocol/llamalend/llamalend-flows-note.tsx");
const { LlamalendFirstView } = await import("../../components/protocol/llamalend/llamalend-first-view.tsx");
const { LlamalendPositionCard, viewFromSummary } = await import(
  "../../components/protocol/llamalend/llamalend-position-card.tsx"
);
const { llamalendLiveView } = await import("../../lib/llamalend/live-view.ts");
const { llamalendHeldUsd } = await import("../../lib/llamalend/held-usd.ts");
const { llamalendShareCardModel } = await import("../../lib/llamalend/share-card.ts");

const { position, chain } = JSON.parse(
  readFileSync(new URL("../fixtures/llamalend-position-page/sample.json", import.meta.url), "utf8"),
);
const h = React.createElement;
const parts = { deposited: 22, withdrawn: 0, held: 17.5 };
const none = { lost: null, sold: null, over: "loan", parts };
const sold = { ...none, sold: 4.5 };
const clean = (html) => html.replace(/<!-- -->/g, "");
// Clear of the line at 5%.
const safe = { ...chain, healthFull: 0.12 };
const render = (read, soft = none, { view = position, settled = true } = {}) =>
  clean(renderToString(h(LlamalendPositionNotice, { view, chain: read, settled, soft })));
const above = { ...chain, healthFull: 0.3, priceOracle: chain.pUp * 1.2, converted: 0, collateral: 22 };
const under = { ...chain, healthFull: -0.02 };
// Owes more than its bands return.
const short = { ...under, debt: 60_000 };
const note = (factory) =>
  clean(renderToString(h(LlamalendFlowsNote, { facts: null, collSymbol: "WETH", debtSymbol: "crvUSD", factory })));
const router = { push() {}, replace() {}, prefetch() {}, refresh() {}, back() {}, forward() {} };
const onRoute = (node) =>
  h(
    AppRouterContext.Provider,
    { value: router },
    h(
      PathnameContext.Provider,
      { value: "/ethereum/llamalend" },
      h(SearchParamsContext.Provider, { value: new URLSearchParams() }, node),
    ),
  );
/** The position with these AMM balances, as each surface states it. */
const held = (over) => {
  const read = { ...chain, ...over };
  const usd = read.borrowedIsCrvusd ? llamalendHeldUsd(read.collateral, read.priceOracle, read.converted) : null;
  const row = {
    ...position,
    ...over,
    collateralUsd: usd,
    debtUsd: read.borrowedIsCrvusd ? position.debtUsd : null,
    marketLabel: `WETH / ${read.borrowedSymbol}`,
  };
  const v = llamalendLiveView(viewFromSummary(row), read, 0);
  const overview = h(LlamalendFirstView, {
    v,
    chain: read,
    chainPending: false,
    events: [],
    historyComplete: false,
    priceAssets: [],
    menu: null,
  });
  return {
    usd: v.collateralUsd,
    overview: clean(renderToString(onRoute(overview))),
    listing: clean(renderToString(onRoute(h(LlamalendPositionCard, { v: viewFromSummary(row), surface: "listing" })))),
    share: llamalendShareCardModel(row, position.user).stats,
  };
};
const all = { collateral: 0, collateralRaw: "0", converted: 50_000, convertedRaw: "50000000000000000000000" };
const nothing = { converted: 0, convertedRaw: "0", inSoftLiq: false };

process.stdout.write(
  JSON.stringify({
    nearInside: render({ ...chain, healthFull: 0.03 }, sold),
    above: render(above),
    waiting: render(null, none, { settled: false }),
    closed: render(null, none, { view: { ...position, status: "closed" } }),
    failed: render(null),
    stale: render({ ...chain, chainStale: true }),
    noHealth: render({ ...above, healthFull: null }),
    near: render({ ...above, healthFull: 0.03 }),
    noLoan: render({ ...chain, hasLoan: false, healthFull: null }),
    inside: render(safe, sold),
    untraded: render({ ...safe, converted: 0, inSoftLiq: false }),
    below: render({ ...safe, priceOracle: chain.pDown * 0.95, collateral: 0, fullyConverted: true }, sold),
    liquidatable: render(under, sold),
    short: render(short, sold),
    shortLend: render(short, sold, { view: { ...position, factory: "oneway" } }),
    stillConverted: render({ ...above, converted: 10_600, collateral: 17.5 }, sold),
    lostDust: render({ ...above, converted: 1e-15 }, { ...none, lost: 0.8 }),
    lost: render(above, { ...none, lost: 0.8 }),
    lostWindowed: render(above, { lost: 0.8, sold: null, over: "position", parts }),
    stillConvertedWindowed: render({ ...above, converted: 10_600, collateral: 17.5 }, { ...sold, over: "position" }),
    insideWindowed: render(safe, { ...sold, over: "position" }),
    noteMint: note("crvusd"),
    noteLend: note("oneway"),
    noteUnknown: note(null),
    held: {
      part: held({}),
      all: held({ ...all, fullyConverted: true }),
      nothing: held(nothing),
      dust: held({ converted: 1e-15, convertedRaw: "1000" }),
      notDollars: held({ borrowedIsCrvusd: false, borrowedSymbol: "CRV" }),
    },
  }),
);
