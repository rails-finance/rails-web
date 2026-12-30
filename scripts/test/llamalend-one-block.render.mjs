// Run by scripts/test/llamalend-one-block.test.mjs through tsx: what the page
// prints for made-up events of one LlamaLend position that share a block.
// Prints JSON.
import { readFileSync } from "node:fs";
import * as React from "react";

globalThis.React = React;
const { llamalendRowSheet, llamalendSheet } = await import("@/components/protocol/llamalend/llamalend-sheet");
const { llamalendBlockPlaces, llamalendEventFigures, llamalendPreviousStatedMap } = await import(
  "@/lib/llamalend/event-figures"
);
const { buildLlamalendTimeline } = await import("@/lib/sources/api/llamalend-timeline");
const { sheetMarkdown } = await import("@/lib/shared/sheet-markdown");
const { llamalendClauses } = await import("@/lib/llamalend/explainer-clauses");
const { clauseWords } = await import("@/lib/shared/sentence-words");
const { mergeGroupSheet } = await import("@/components/shared/group-sheet");

const wei = (x) => (BigInt(Math.round(x * 1e6)) * 10n ** 12n).toString();
const BLOCK = 24_000_000;
const row = (id, block, over) => ({
  id,
  blockNumber: block,
  timestamp: 1_760_000_000 + (block - BLOCK) * 12,
  context: {
    data: {
      ...{ eventType: "borrow", role: "borrower", controller: `0x${"c".repeat(40)}` },
      ...{ collateralSymbol: "WETH", collateralDecimals: 18, borrowedSymbol: "crvUSD", borrowedDecimals: 18 },
      ...{ borrowedIsCrvusd: true, ...over },
    },
  },
});
const at = (block, coll, debt, conv = 0, health = 1, n1 = 1) => ({
  ...{ block, hasLoan: debt > 0, collateralRaw: wei(coll), convertedRaw: wei(conv), debtRaw: wei(debt) },
  ...{ n1: String(n1), n2: String(n1 + 9), healthRaw: wei(health), pUpRaw: wei(1500), pDownRaw: wei(1400) },
  ...{ liquidationDiscountRaw: "60000000000000000", priceOracleRaw: wei(2000), basePriceRaw: wei(2000) },
});
const amounts = (coll, collAfter, debt, debtAfter) => ({
  collateralDelta: String(coll),
  debtDelta: String(debt),
  ...(collAfter == null ? {} : { collateralAfter: String(collAfter) }),
  ...(debtAfter == null ? {} : { debtAfter: String(debtAfter) }),
});
const opened = row("opened", BLOCK - 7200, amounts(100, 100, 990, 990));
const adds = row("adds", BLOCK, amounts(10, 110, 500, 1500));
const repays = row("repays", BLOCK, { eventType: "repay", ...amounts(-5, 105, -200, 1300) });

const text = (f) => (f == null ? null : "text" in f ? f.text : f.none);
const lines = (s) => ({
  rows: [...s.carry, ...(s.before ? [s.before] : []), ...s.rows].map((r) => [
    r.label,
    text(r.amount),
    r.usd ? text(r.usd) : null,
  ]),
  end: [s.after ?? "After this event", text(s.totalAmount), text(s.total)],
  receipts: [...s.carry, s.before, ...s.rows, { amount: s.totalAmount }].map((r) => r?.amount?.value ?? null),
  formulas: [...s.carry, s.before].map((r) => r?.amount?.info.formula ?? null),
});
/** Every sentence a sheet holds, with where it stands: labels, tips, receipts. */
function said(sheet) {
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
  walk({ panels: sheet.panels, topline: sheet.topline }, "block");
  return out;
}
/** Every event of the block as its card prints it, and the block's group. */
function printed(events, before, after) {
  const state = { controller: "", user: "", before, after };
  const stated = llamalendPreviousStatedMap(events);
  const places = llamalendBlockPlaces(events);
  const cards = events
    .filter((e) => e.blockNumber === BLOCK)
    .map((e, i) => {
      const ctx = e.context.data;
      const coords = {
        txHash: `0x${e.id}`,
        blockNumber: BLOCK,
        controller: ctx.controller,
        user: `0x${"a".repeat(40)}`,
      };
      return {
        id: e.id,
        number: i + 2,
        sentences: clauseWords(
          llamalendClauses({ ctx, coords, state, next: null, nextState: null, place: places.get(e.id) ?? null }),
          new Set(),
        ),
        sheet: llamalendSheet({
          ...{ ctx, state, coords, f: llamalendEventFigures(ctx, state), loanDiscount: null },
          ...{ previousStated: stated.get(e.id), place: places.get(e.id) },
        }),
      };
    });
  const group = mergeGroupSheet(cards, "Events");
  return {
    places: Object.fromEntries(places),
    group: group && Object.fromEntries(group.sides.map((s) => [s.side, lines(s)])),
    events: Object.fromEntries(
      cards.map(({ id, sheet, sentences }) => [
        id,
        {
          ...Object.fromEntries(sheet.sides.map((s) => [s.side, lines(s)])),
          panels: sheet.panels.map((p) => p.name ?? p.panel),
          leads: (sheet.topline?.figures ?? []).map((r) => r.label),
          holds: sheet.panels
            .at(-1)
            .rows[0].value.text?.props.children.map?.((x) => x?.props?.children ?? x)
            .join(""),
          sentences,
          said: said(sheet),
          copy: sheetMarkdown(sheet),
        },
      ]),
    ),
  };
}
/** A saved block's cards, from its rows and its read: each side's balance before,
 *  the lines between and the balance after, as printed and in full. */
function savedCards({ block, inferred, rows, state }, borrowedIsCrvusd) {
  const { controller, user } = state;
  const borrowedSymbol = borrowedIsCrvusd ? "crvUSD" : "WETH";
  const market = { ...inferred, borrowedSymbol, borrowedDecimals: 18, borrowedIsCrvusd };
  // The timeline comes newest first.
  const wire = rows.toReversed().map((r) => ({
    ...{ ...r, block_number: String(block), block_timestamp: "1770000000", user, position_user: user },
    event_key: `${r.action}:${r.tx_hash}:${r.log_index}:${r.leg}`,
  }));
  const roster = new Map([[controller, { ...market, collateralToken: user, borrowedToken: user }]]);
  const events = buildLlamalendTimeline(wire, controller, user, roster).events.reverse();
  const stated = llamalendPreviousStatedMap(events);
  const places = llamalendBlockPlaces(events);
  const figure = (r) => [r.label, r.amount.text, r.amount.value];
  return events.map((e, i) => {
    const ctx = e.context.data;
    const sheet = llamalendSheet({
      ...{ ctx, state, f: llamalendEventFigures(ctx, state), loanDiscount: null },
      coords: { txHash: e.txHash, blockNumber: block, controller, user },
      ...{ previousStated: stated.get(e.id), place: places.get(e.id) },
    });
    return {
      log: rows[i],
      kind: ctx.eventType,
      said: said(sheet),
      // The card where the position's read missed.
      missed: said(
        llamalendRowSheet({
          ctx,
          coords: { txHash: e.txHash, blockNumber: block, controller, user, sharedBlock: true },
        }),
      ),
      ...Object.fromEntries(
        sheet.sides.map((s) => [
          s.side,
          {
            carry: s.carry.map((r) => r.label),
            before: figure(s.before),
            rows: s.rows.map(figure),
            after: figure({
              label: s.rows.length > 0 ? (s.after ?? "After this event") : (s.untouched ?? "Not changed by this event"),
              amount: s.totalAmount,
            }),
          },
        ]),
      ),
    };
  });
}
const saved = JSON.parse(readFileSync("scripts/fixtures/llamalend-one-block/cases.json", "utf8"));
const took = (role, over) => ({ eventType: "liquidation", role, liquidator: `0x${"d".repeat(40)}`, ...over });
process.stdout.write(
  JSON.stringify({
    saved: Object.fromEntries(
      saved.cases.flatMap((c) =>
        [true, false].map((usd) => [
          usd ? c.name : `${c.name}, another token borrowed`,
          { decimals: c.inferred.collateralDecimals, cards: savedCards(c, usd) },
        ]),
      ),
    ),
    two: printed([opened, adds, repays], at(BLOCK - 1, 100, 1000), at(BLOCK, 105, 1300, 0, 0.5, 4)),
    // A loan opened and added to in one block.
    opens: printed(
      [
        row("opens", BLOCK, { ...amounts(100, 100, 990, 990), n1: "7", n2: "16" }),
        row("adds", BLOCK, { ...amounts(10, 110, 500, 1490), n1: "5", n2: "14" }),
      ],
      at(BLOCK - 1, 0, 0),
      at(BLOCK, 110, 1490, 0, 0.5, 5),
    ),
    // The owner liquidates the loan and opens another.
    again: printed(
      [
        opened,
        row("ends", BLOCK, {
          ...amounts(-100, 0, -1000, 0),
          eventType: "liquidation",
          role: "self",
          selfLiquidation: true,
        }),
        row("opens", BLOCK, { ...amounts(50, 50, 400, 400), n1: "7", n2: "16" }),
      ],
      at(BLOCK - 1, 100, 1000),
      at(BLOCK, 50, 400, 0, 0.5, 7),
    ),
    // The AMM sells 2 WETH before the first event and 3 between the two.
    swapped: printed(
      [
        opened,
        row("adds", BLOCK, amounts(10, 108, 500, 1500)),
        row("closes", BLOCK, { eventType: "repay", ...amounts(-105, 0, -1500, 0) }),
      ],
      at(BLOCK - 1, 100, 1000),
      at(BLOCK, 0, 0),
    ),
    // Two liquidations of part of the loan, whose logs state no balance.
    parts: printed(
      [
        opened,
        row("one", BLOCK, took("borrower", { ...amounts(-20, null, -300, null), convertedTaken: "50" })),
        row("other", BLOCK, took("borrower", { ...amounts(-10, null, -100, null), convertedTaken: "25" })),
      ],
      at(BLOCK - 1, 90, 1000, 175),
      at(BLOCK, 60, 600, 100),
    ),
    // One of them, then a repay that leaves some of the loan.
    mixed: printed(
      [
        opened,
        row("one", BLOCK, took("borrower", amounts(-20, null, -300, null))),
        row("repays", BLOCK, { eventType: "repay", ...amounts(0, 80, -100, 600) }),
      ],
      at(BLOCK - 1, 100, 1000),
      at(BLOCK, 80, 600),
    ),
    // A V2 market states its collateral while the AMM holds some converted.
    v2: printed(
      [
        opened,
        row("adds", BLOCK, { caller: `0x${"a".repeat(40)}`, ...amounts(0, 90, 100, 1100) }),
        row("repays", BLOCK, { eventType: "repay", caller: `0x${"a".repeat(40)}`, ...amounts(0, 88, -200, 900) }),
      ],
      at(BLOCK - 1, 90, 1000, 20_000),
      at(BLOCK, 88, 900, 24_000),
    ),
    one: printed(
      [opened, row("adds", BLOCK, amounts(10, 108, 500, 1500))],
      at(BLOCK - 1, 98, 1000),
      at(BLOCK, 108, 1500, 0, 0.5, 4),
    ),
  }),
);
