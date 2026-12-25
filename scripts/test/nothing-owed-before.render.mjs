// Prints what Frankencoin and Fluid say of a debt drawn again after the one
// before it was repaid in full (nothing-owed-before.test.mjs).
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
const { frankencoinEventProse } = await import("../../lib/frankencoin/event-prose.ts");
const { fluidEventSlots } = await import("../../lib/fluid/explainer-clauses.tsx");
const load = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), "utf8"));

// A saved row, its debt set to what stood after a full repayment and a new draw.
const mint = load("frankencoin-position-page/sample").timeline.events.find((e) => e.context.data.eventType === "mint");
const zchf = (mintedBefore) =>
  frankencoinEventProse({
    ctx: { ...mint.context.data, mintedBefore, minted: String(Number(mintedBefore) + 5000) },
    facts: null,
  }).L4.map((x) => x.text);
const page = load("fluid-position-page/reopened");
const drew = page.events.find((e) => e.context.data.eventType === "borrow");
const fluid = (before) => {
  const data = { ...drew.context.data, debtBefore: String(before), debtDelta: "350", debtAfter: String(before + 350) };
  const row = { ...drew, context: { ...drew.context, data } };
  const slots = fluidEventSlots(
    data,
    { txHash: row.txHash, blockNumber: row.blockNumber, nftId: page.nft },
    [row],
    row,
  );
  return JSON.stringify(slots.happened, (k, v) => (React.isValidElement(v) ? renderToStaticMarkup(v) : v));
};
// The second of two hubs' debts in one token, as saved, alone, and with no list of debts.
const { aaveV4EventProse } = await import("../../lib/aave-v4/event-prose.ts");
const { events } = load("aave-v4-position-page/two-hubs").timeline;
const second = events.map((e) => e.context.data).filter((d) => d.eventType === "borrow" && d.hub === "prime")[0];
const v4 = (allDebts) => aaveV4EventProse({ ctx: { ...second, allDebts } }).L4.map((x) => x.text);
const hubs = [v4(second.allDebts), v4(second.allDebts.filter((d) => d.hub === "prime")), v4(undefined)];
// Prime's debt repaid and its supply withdrawn while Core has both, as saved,
// and with other lists.
const last = load("aave-v4-position-page/one-hub-repaid").timeline.events.map((e) => e.context.data);
const text = (ctx) => aaveV4EventProse({ ctx }).L4.map((x) => x.text);
const repay = last.find((d) => d.eventType === "repay");
const withdraw = last.find((d) => d.eventType === "withdraw");
const [core] = repay.allDebts;
const repaid = {
  other: text(repay),
  otherAndGho: text({ ...repay, allDebts: [core, { symbol: "GHO", amount: "100", hub: "core" }] }),
  two: text({ ...repay, allDebts: [core, { ...core, amount: "100", hub: "plus" }] }),
  unnamed: text({ ...repay, allDebts: [{ ...core, hub: undefined }] }),
  none: text({ ...repay, allDebts: [] }),
  unlisted: text({ ...repay, allDebts: undefined }),
};
const eth = { symbol: "WETH", amount: "1", hub: "core" };
const withdrew = {
  other: text(withdraw),
  none: text({ ...withdraw, allSupplies: [eth] }),
  unlisted: text({ ...withdraw, allSupplies: undefined }),
};
const liq = { ...repay, eventType: "liquidation", debtToCover: repay.amount };
const liquidated = { other: text(liq), none: text({ ...liq, allDebts: [] }) };
console.log(
  JSON.stringify({
    zchf: [zchf("0"), zchf("9000")],
    fluid: [fluid(0), fluid(100)],
    hubs,
    repaid,
    withdrew,
    liquidated,
  }),
);
