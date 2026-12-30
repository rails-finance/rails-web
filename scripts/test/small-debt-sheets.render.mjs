// Run by scripts/test/small-debt-sheets.test.mjs through tsx: one saved event
// each of Liquity V1, a Liquity fork, MakerDAO and f(x), made to repay 0.003 of
// debt and move no collateral, then to move nothing. Prints each sheet's debt
// side, and the fork's title and first sentence.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const h = React.createElement;
const saved = (dir, name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${dir}/${name}.json`, import.meta.url), "utf8"));
const eventsOf = (d) => d.events ?? d.timeline.events ?? d.timeline;
const read = (use, wrap = (x) => x) => {
  let out;
  const Read = () => {
    out = use();
    return null;
  };
  renderToStaticMarkup(wrap(h(Read)));
  return out;
};
const debtOf = (sheet) => {
  const s = sheet.sides.find((x) => x.side === "debt" && !x.id);
  return {
    rows: s.rows.length,
    before: s.before?.amount.text ?? null,
    total: s.totalAmount.text,
    untouched: s.untouched ?? null,
  };
};
const out = {};

// ── Liquity V1 ──
{
  const { useLiquityV1Sheet } = await import("@/components/protocol/liquity-v1/liquity-v1-sheet");
  const e = eventsOf(saved("liquity-v1-trove-page", "sample")).find((x) => x.context.data.eventType === "adjustTrove");
  const draw = (debtDelta, debtAfter) => {
    const ctx = { ...e.context.data, collDelta: "0", debtBefore: "2500", debtDelta, debtAfter };
    const args = { ctx, txHash: undefined, blockNumber: e.blockNumber, wallet: e.wallet, active: true };
    return debtOf(read(() => useLiquityV1Sheet(args)));
  };
  out.v1 = { small: draw("-0.003", "2499.997"), none: draw("0", "2500") };
}

// ── A Liquity fork ──
{
  const { liquityForkSheet } = await import("@/components/protocol/liquity-fork/liquity-fork-sheet");
  const { EBISU_DEPLOYMENT: fork } = await import("@/components/protocol/ebisu/ebisu-event-card");
  const { forkEventCoords, forkEventFacts } = await import("@/lib/liquity-fork/export-events");
  const { liquityForkExplainerTeaser } = await import("@/lib/shared/liquity-fork-explainer-clauses");
  const { liquityForkL1Label } = await import("@/lib/liquity-fork/explorer");
  const { liquityForkT1Words } = await import("@/lib/shared/liquity-fork-head-words");
  const e = eventsOf(saved("liquity-fork-trove-page", "ebisu-sample")).find(
    (x) => x.context.data.eventType === "adjustTrove",
  );
  const draw = (moved, debtAfter) => {
    const ctx = { ...e.context.data, collDelta: "0", debtBefore: "2500", debtDelta: moved, debtAfter };
    ctx.collBefore = ctx.collAfter;
    ctx.operation = {
      ...{ debtFromOperation: moved, debtUpfrontFee: "0", debtFromRedist: "0" },
      ...{ collFromOperation: "0", collFromRedist: "0", accruedInterest: "0" },
    };
    const event = { ...e, actionType: "adjustTrove_noChange", flows: [], context: { ...e.context, data: ctx } };
    const coords = forkEventCoords(event);
    const facts = forkEventFacts(fork.family, event);
    return {
      debt: debtOf(
        liquityForkSheet({
          ...{ ctx, coords, debtSymbol: "ebUSD", provs: fork.provs, actionLabel: "", flows: [] },
          ...{ branch: fork.branch?.(ctx.collateralSymbol), escrow: fork.escrow, terms: fork.words.terms },
        }),
      ),
      titles: [liquityForkL1Label(ctx, true), liquityForkT1Words(ctx, { noChange: true }).kind],
      said: renderToStaticMarkup(
        h("p", null, liquityForkExplainerTeaser(ctx, coords, fork.words, fork.provs, facts)),
      ).replace(/<[^>]+>/g, ""),
    };
  };
  out.fork = { small: draw("-0.003", "2499.997"), none: draw("0", "2500") };
}

// ── MakerDAO ──
{
  const { useMakerSheet } = await import("@/components/protocol/makerdao/makerdao-sheet");
  const { MakerVaultHistoryProvider, useMakerVaultHistory } = await import("@/lib/makerdao/vault-history");
  const e = eventsOf(saved("makerdao-position-page", "sample")).find(
    (x) => x.context.data.debtAfter != null && x.context.data.inkAfter != null && !x.context.data.isOpen,
  );
  const block = e.blockNumber;
  const ilkAt = new Map([[block, { block, priceUsd: 2000, priceExact: "2000", mat: 1.5, dustDai: 7500 }]]);
  const Held = ({ children }) =>
    h(MakerVaultHistoryProvider, { value: { ...useMakerVaultHistory(), ilkAt } }, children);
  const draw = (debtChange, debtAfter) => {
    const ctx = { ...e.context.data, dink: "0", debtChange, debtAfter, interestSincePrevious: "0" };
    return debtOf(
      read(
        () => useMakerSheet(ctx, { txHash: e.txHash, blockNumber: block, urn: ctx.urn, ilk: ctx.ilk }),
        (x) => h(Held, null, x),
      ),
    );
  };
  out.maker = { small: draw("-0.003", "9999.997"), none: draw("0", "10000") };
}

// ── f(x) ──
{
  const { fxSheet } = await import("@/components/protocol/fx/fx-sheet");
  const { FX_POOLS } = await import("@/lib/fx/asset-catalog");
  const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");
  const e = buildFxTimeline(saved("fx-position-page", "sample").timeline).events.find(
    (x) => x.context.data.eventType === "operate" && !x.context.data.isOpen,
  );
  const draw = (debtDelta, debtAfter) => {
    const ctx = { ...e.context.data, collDelta: "0", debtBefore: "2500", debtDelta, debtAfter };
    ctx.collBefore = ctx.collAfter;
    const { normalizedSymbol } = FX_POOLS[ctx.pool];
    return debtOf(
      fxSheet({ ctx, txHash: e.txHash, blockNumber: e.blockNumber, normalizedSymbol }, { value: null, settled: true }),
    );
  };
  out.fx = { small: draw("-0.003", "2499.997"), none: draw("0", "2500") };
}
console.log(JSON.stringify(out));
