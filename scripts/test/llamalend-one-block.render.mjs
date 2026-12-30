// Run by scripts/test/llamalend-one-block.test.mjs through tsx: what a card
// prints for LlamaLend events that share a block, two saved blocks and some
// made up. Prints JSON.
import { readFileSync } from "node:fs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { llamalendSheet } = await import("@/components/protocol/llamalend/llamalend-sheet");
const { llamalendBlockPlaces, llamalendEventFigures, llamalendPreviousStatedMap } = await import(
  "@/lib/llamalend/event-figures"
);
const { llamalendEventSlots } = await import("@/lib/llamalend/explainer-clauses");
const { composeBullets, eventClauses, ProseExplainer } = await import("@/lib/shared/explainer-prose");
const { buildLlamalendTimeline } = await import("@/lib/sources/api/llamalend-timeline");

const figure = (label, amount) => [label, amount?.text ?? null, amount?.value ?? null];
/** Every sentence a sheet holds, with where it stands: labels, tips, receipts. */
function sentences(sheet) {
  const out = [];
  const seen = new Set();
  const walk = (x, at) => {
    if (typeof x === "string") out.push([at, x]);
    else if (x && typeof x === "object" && !seen.has(x)) {
      seen.add(x);
      for (const [k, v] of Object.entries(React.isValidElement(x) ? x.props : x)) walk(v, `${at}.${x.key ?? k}`);
      seen.delete(x);
    }
  };
  for (const s of sheet.sides) walk(s, s.side);
  for (const p of sheet.panels) walk({ rows: p.rows, breakdown: p.breakdown, caption: p.caption }, p.panel);
  return out;
}
/** Each event of the block as its card prints it. */
function cards(events, state) {
  const stated = llamalendPreviousStatedMap(events);
  const places = llamalendBlockPlaces(events);
  return events
    .filter((e) => e.blockNumber === state.after.block)
    .map((e) => {
      const ctx = e.context.data;
      const coords = { txHash: e.txHash, blockNumber: e.blockNumber, controller: ctx.controller, user: e.wallet };
      const f = llamalendEventFigures(ctx, state);
      const place = places.get(e.id);
      const sheet = llamalendSheet({ ctx, state, f, coords, previousStated: stated.get(e.id), place });
      const items = composeBullets(eventClauses(llamalendEventSlots(ctx, coords, f, null, null, place)));
      return {
        kind: ctx.eventType,
        note: sheet.note ?? null,
        said: sentences(sheet),
        prose: renderToStaticMarkup(React.createElement(ProseExplainer, { items }))
          .replace(/<\/li>/g, " ")
          .replace(/<[^>]+>/g, ""),
        ...Object.fromEntries(
          sheet.sides.map((s) => [
            s.side,
            {
              carry: s.carry.map((r) => figure(r.label, r.amount)),
              before: s.before ? figure(s.before.label, s.before.amount) : null,
              rows: s.rows.map((r) => figure(r.label, r.amount)),
              after: figure(
                s.rows.length > 0 ? (s.after ?? "After this event") : (s.untouched ?? "Not changed by this event"),
                s.totalAmount,
              ),
            },
          ]),
        ),
      };
    });
}

/** A saved block's events, from its rows as the page's timeline builds them. */
function savedCards({ block, inferred, rows, state }, borrowedIsCrvusd) {
  const { controller, user } = state;
  const borrowedSymbol = borrowedIsCrvusd ? "crvUSD" : "WETH";
  const market = { ...inferred, borrowedSymbol, borrowedDecimals: 18, borrowedIsCrvusd };
  const wire = rows.map((r) => ({
    ...{ ...r, block_number: String(block), block_timestamp: "1770000000", user, position_user: user },
    event_key: `${r.action}:${r.tx_hash}:${r.log_index}:${r.leg}`,
  }));
  const roster = new Map([[controller, { ...market, collateralToken: user, borrowedToken: user }]]);
  const { events } = buildLlamalendTimeline(wire, controller, user, roster);
  return cards(events, state).map((c, i) => ({ ...c, log: rows[i] }));
}

const wei = (x) => (BigInt(Math.round(x * 1e6)) * 10n ** 12n).toString();
const BLOCK = 24_000_000;
const row = (id, block, eventType, [coll, collAfter], [debt, debtAfter], more) => ({
  ...{ id, txHash: `0x${id}`, wallet: `0x${"a".repeat(40)}`, blockNumber: block },
  timestamp: 1_760_000_000 + (block - BLOCK) * 12,
  context: {
    data: {
      ...{ eventType, role: "borrower", controller: `0x${"c".repeat(40)}`, borrowedIsCrvusd: true },
      ...{ collateralSymbol: "WETH", collateralDecimals: 18, borrowedSymbol: "crvUSD", borrowedDecimals: 18 },
      ...{ collateralDelta: String(coll), debtDelta: String(debt) },
      ...(collAfter == null ? {} : { collateralAfter: String(collAfter) }),
      ...(debtAfter == null ? {} : { debtAfter: String(debtAfter) }),
      ...more,
    },
  },
});
const at = (block, coll, debt) => ({
  ...{ block, hasLoan: debt > 0, collateralRaw: wei(coll), convertedRaw: "0", debtRaw: wei(debt) },
  ...{ n1: "1", n2: "10", healthRaw: wei(block < BLOCK ? 1 : 0.5), pUpRaw: wei(1500), pDownRaw: wei(1400) },
  ...{ liquidationDiscountRaw: wei(0.06), priceOracleRaw: wei(2000), basePriceRaw: wei(2000) },
});
const between = (before, after) => ({ before: at(BLOCK - 1, ...before), after: at(BLOCK, ...after) });
const opened = row("opened", BLOCK - 7200, "borrow", [100, 100], [990, 990]);
const saved = JSON.parse(readFileSync("scripts/fixtures/llamalend-one-block/cases.json", "utf8"));

process.stdout.write(
  JSON.stringify({
    saved: Object.fromEntries(
      saved.cases.flatMap((c) =>
        [true, false].map((crvUsd) => [
          `${c.name}, ${crvUsd ? "crvUSD" : "another token"} borrowed`,
          { decimals: c.inferred.collateralDecimals, cards: savedCards(c, crvUsd) },
        ]),
      ),
    ),
    // Collateral added, then a repay: the order that read as a sale by the AMM.
    addsFirst: cards(
      [
        opened,
        row("adds", BLOCK, "add_collateral", [10, 110], [0, 1000]),
        row("repays", BLOCK, "repay", [0, 110], [-200, 800]),
      ],
      between([100, 1000], [110, 800]),
    ),
    // Two liquidations of part of the loan, whose logs state no balance.
    parts: cards(
      [opened, row("one", BLOCK, "liquidation", [-20], [-300]), row("other", BLOCK, "liquidation", [-10], [-100])],
      between([100, 1000], [70, 600]),
    ),
    // One takes collateral alone, the other clears debt alone.
    apart: cards(
      [opened, row("one", BLOCK, "liquidation", [-20], [0]), row("other", BLOCK, "liquidation", [0], [-400])],
      between([100, 1000], [80, 600]),
    ),
    // An event alone in its block, 2 WETH sold by the AMM before it.
    alone: cards(
      [opened, row("adds", BLOCK, "add_collateral", [10, 108], [0, 1000])],
      between([98, 1000], [108, 1000]),
    ),
  }),
);
