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
  const { LiquityForkEventCard } = await import("@/components/protocol/liquity-fork/liquity-fork-event-card");
  const { getEventActionKey } = await import("@/lib/shared/event-filter-helpers");
  const { InTimeline } = await import("./spine-flank-caption.providers.tsx");
  const { timelineRow } = await import("./timeline-row-name.mjs");
  const { EventSheetView } = await import("@/components/shared/event-sheet");
  const { liquityForkL1Label } = await import("@/lib/liquity-fork/explorer");
  const { liquityForkT1Words } = await import("@/lib/shared/liquity-fork-head-words");
  const e = eventsOf(saved("liquity-fork-trove-page", "ebisu-sample")).find(
    (x) => x.context.data.eventType === "adjustTrove",
  );
  const rowOf = (x, more = {}) => {
    const event = { ...x, context: { ...x.context, data: { ...x.context.data, ...more } } };
    const card = h(LiquityForkEventCard, { event, isLast: false, eventNumber: 1, fork });
    return timelineRow(renderToStaticMarkup(h(InTimeline, null, card)));
  };
  // `redist`: the debt a liquidation passed in; `log`: the operation log holds the row.
  const draw = (moved, debtAfter, { redist = "0", log = true, quiet = true } = {}) => {
    const debtDelta = String(Number(debtAfter) - 2500);
    const ctx = { ...e.context.data, collDelta: "0", debtBefore: "2500", debtDelta, debtAfter };
    ctx.collBefore = ctx.collAfter;
    ctx.operation = {
      ...{ debtFromOperation: moved, debtUpfrontFee: "0", debtFromRedist: redist },
      ...{ collFromOperation: "0", collFromRedist: "0", accruedInterest: "0" },
    };
    if (!log) delete ctx.operation;
    const actionType = quiet ? "adjustTrove_noChange" : "adjustTrove";
    const event = { ...e, actionType, flows: [], context: { ...e.context, data: ctx } };
    const coords = forkEventCoords(event);
    const facts = forkEventFacts(fork.family, event);
    const sheet = liquityForkSheet({
      ...{ ctx, coords, debtSymbol: "ebUSD", provs: fork.provs, actionLabel: "", flows: [] },
      ...{ branch: fork.branch?.(ctx.collateralSymbol), escrow: fork.escrow, terms: fork.words.terms },
    });
    const row = h(LiquityForkEventCard, { event, isLast: true, eventNumber: 1, fork });
    const card = renderToStaticMarkup(row);
    const drawn = renderToStaticMarkup(h(EventSheetView, { sheet, breakdown: true }));
    return {
      debt: debtOf(sheet),
      touched: [...drawn.matchAll(/data-sheet-side="debt" data-sheet-touched="([^"]*)"/g)].map((m) => m[1]),
      titles: [liquityForkL1Label(ctx, quiet), liquityForkT1Words(ctx, { noChange: quiet }).kind],
      row: timelineRow(renderToStaticMarkup(h(InTimeline, null, row))),
      filter: getEventActionKey(event),
      equals: card.includes("lucide-equal"),
      legs: [...card.matchAll(/data-spine-leg-value="">([^<]*)</g)].map((m) => m[1]),
      said: renderToStaticMarkup(
        h("p", null, liquityForkExplainerTeaser(ctx, coords, fork.words, fork.provs, facts)),
      ).replace(/<[^>]+>/g, ""),
    };
  };
  out.fork = {
    small: draw("-0.003", "2499.997"),
    none: draw("0", "2500"),
    // Repaid 0.005 while a liquidation passed 0.1 in; then took in the 0.1 alone.
    joined: draw("-0.005", "2500.095", { redist: "0.1", quiet: false }),
    tookIn: draw("0", "2500.1", { redist: "0.1", quiet: false }),
    // 0.004 of interest, with no operation log to say so.
    applied: rowOf(
      { ...e, actionType: "applyPendingDebt", flows: [] },
      {
        ...{ eventType: "applyPendingDebt", collDelta: "0.05", debtBefore: "2500", debtDelta: "4", debtAfter: "2504" },
        operation: {
          ...{ debtFromOperation: "0", debtUpfrontFee: "0", debtFromRedist: "3" },
          ...{ collFromOperation: "0", collFromRedist: "0.05", accruedInterest: "1" },
        },
      },
    ),
    redeemed: rowOf(
      eventsOf(saved("liquity-fork-trove-page", "ebisu-sample")).find(
        (x) => x.context.data.eventType === "redeemCollateral",
      ),
    ),
    noLog: draw("0", "2500.004", { log: false }),
  };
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
