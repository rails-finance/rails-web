// Run by scripts/test/alchemix-unread-fee.test.mjs through tsx (the parts are
// .tsx and import through `@/`): the terms, a repay's card and a redemption's
// words, each with a fee that was read, one read as zero and one that was not,
// printed as JSON.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
const { AlchemixTerms } = await import("../../components/protocol/alchemix/alchemix-terms.tsx");
const { useAlchemixDetail } = await import("../../components/protocol/alchemix/alchemix-event-detail.tsx");
const { AlchemixPositionExplanation } = await import(
  "../../components/protocol/alchemix/alchemix-position-explanation.tsx"
);
const { alchemixEventClauses } = await import("../../lib/alchemix/explainer-clauses.tsx");
const { resolvedAtCaptureProv } = await import("../../lib/alchemix/event-provenance.ts");
const { alchemixFlowEvents } = await import("../../lib/alchemix/flows.ts");

const h = React.createElement;
const load = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/alchemix-position-page/${name}.json`, import.meta.url), "utf8"));
const words = (node) =>
  renderToString(node)
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|’/g, "'")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:;%)])/g, "$1")
    .trim();

const sample = load("sample");
const live = { ...sample.live, earmarked: { raw: "1000000000000000000000", formatted: 1000 } };
live.collateral = {
  ...live.collateral,
  underlying: { ...live.collateral.underlying, symbol: "USDC", decimals: 6, sharePriceRaw: "1000000" },
};
const terms = (chainId, lineKey) =>
  words(
    h(AlchemixTerms, {
      live,
      mytSymbol: "mixUSDC",
      syntheticSymbol: "alUSD",
      coords: { chainId, lineKey, tokenId: "1", emitter: "0x0000000000000000000000000000000000000001" },
    }),
  );
const explanation = (feeBps) =>
  words(
    h(AlchemixPositionExplanation, {
      live,
      syntheticSymbol: "alUSD",
      mytSymbol: "mixUSDC",
      redemptions: { count: 0, stated: 0, cleared: 0, taken: null },
      feeBps,
    }),
  );

const repaid = load("repaid").timeline.events.find((e) => e.context.data.eventType === "repay");
const withFee = (collateralFee) => {
  const data = repaid.context.data;
  const resolvedAtCapture = { ...data.resolvedAtCapture, collateralFee };
  return { ...repaid, context: { ...repaid.context, data: { ...data, resolvedAtCapture } } };
};
const clauses = (ctx, opts) =>
  words(
    h(
      "div",
      null,
      alchemixEventClauses(ctx, [], undefined, { mytSymbol: "mixUSDC", ...opts }).map((c, i) =>
        h("p", { key: i }, c.node),
      ),
    ),
  );
const Notes = ({ e }) => {
  const { chainId, lineKey, tokenId, emitter } = e.context.data;
  const coords = { chainId, lineKey, tokenId, emitter, txHash: e.txHash, blockNumber: e.blockNumber };
  return h("div", null, useAlchemixDetail({ legs: [e], mytSymbol: "mixUSDC", coordsFor: () => coords }).notes);
};
const repay = (fee) => {
  const e = withFee(fee);
  const [row] = alchemixFlowEvents([e], 6);
  return {
    clauses: clauses(e.context.data, { protocolFeeBps: 25 }),
    notes: words(h(Notes, { e })),
    feeLegs: row.legs.filter((l) => l.bucket === "ax-repay-fee").length,
    unstated: row.unstated,
  };
};

const redemptionCtx = {
  ...repaid.context.data,
  eventType: "redemption",
  scope: "line",
  tokenId: null,
  raw: { swept: "true", amount: "5000000000000000000" },
  resolvedAtCapture: undefined,
  debtClearedFromReadings: {
    status: "stated",
    amountRaw: "2000000000000000000",
    fromBlock: 1,
    atBlock: 2,
    reason: null,
  },
};
const redemption = (protocolFeeBps, collateralTakenRaw) =>
  clauses(redemptionCtx, { protocolFeeBps, collateralTakenRaw });
/** The redemption's sentences one by one, over what its readings say. */
const redemptionLines = (cleared, collateralTakenRaw, swept = "true") =>
  alchemixEventClauses(
    { ...redemptionCtx, raw: { ...redemptionCtx.raw, swept }, debtClearedFromReadings: cleared },
    [],
    undefined,
    { mytSymbol: "mixUSDC", protocolFeeBps: 25, collateralTakenRaw },
  ).map((c) => words(h("p", null, c.node)));
const unstated = (reason) => ({ status: "unavailable", amountRaw: null, fromBlock: null, atBlock: null, reason });
const clearedHere = (amountRaw) => ({ ...redemptionCtx.debtClearedFromReadings, amountRaw });
const receipt = (what, raw) => {
  const { summary, formula, scaling, verify } = resolvedAtCaptureProv(what, "mixUSDC", raw, {
    chainId: 1,
    lineKey: "eth-alusd",
    tokenId: "1",
    emitter: "0x0000000000000000000000000000000000000001",
  });
  return { summary, formula, scaling, verify: verify.kind };
};
const three = (f) => ({ read: f(25), zero: f(0), unread: f(null) });

process.stdout.write(
  JSON.stringify({
    terms: { read: terms(1, "eth-alusd"), zero: terms(8453, "base-alusdb"), unread: terms(1, "a-new-market") },
    receipts: {
      fee: receipt("collateral fee", null),
      debt: receipt("debt credit", null),
      zero: receipt("collateral fee", "0"),
    },
    explanation: three(explanation),
    repay: { read: repay("2500000000000000"), zero: repay("0"), unread: repay(null) },
    redemption: three((bps) => redemption(bps, "1900000000000000000")),
    redemptionUntaken: three((bps) => redemption(bps, null)),
    redemptionLines: {
      taken: redemptionLines(clearedHere("2000000000000000000"), "1900000000000000000"),
      untaken: redemptionLines(clearedHere("2000000000000000000"), null),
      none: redemptionLines(clearedHere("0"), "0"),
      step: redemptionLines(unstated("step-between-readings"), null),
      noPrior: redemptionLines(unstated("no-prior-reading"), null),
      noReading: redemptionLines(unstated("no-reading-at-block"), null),
      absent: redemptionLines(undefined, null),
      unswept: redemptionLines(unstated("no-reading-at-block"), null, "false"),
    },
  }),
);
