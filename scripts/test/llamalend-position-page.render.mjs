// Run by scripts/test/llamalend-position-page.test.mjs through tsx (the notice
// is .tsx and imports through `@/`): the notice over one position under each
// live read, rendered on the server and printed as JSON.
import { readFileSync } from "node:fs";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { LlamalendPositionNotice } = await import("../../components/protocol/llamalend/llamalend-position-notice.tsx");
const { LlamalendFlowsNote } = await import("../../components/protocol/llamalend/llamalend-flows-note.tsx");

const { position, chain } = JSON.parse(
  readFileSync(new URL("../fixtures/llamalend-position-page/sample.json", import.meta.url), "utf8"),
);
const h = React.createElement;
const none = { lost: null, sold: null, over: "loan" };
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
    lost: render(above, { ...none, lost: 0.8 }),
    lostWindowed: render(above, { lost: 0.8, sold: null, over: "position" }),
    stillConvertedWindowed: render({ ...above, converted: 10_600, collateral: 17.5 }, { ...sold, over: "position" }),
    insideWindowed: render(safe, { ...sold, over: "position" }),
    noteMint: note("crvusd"),
    noteLend: note("oneway"),
    noteUnknown: note(null),
  }),
);
