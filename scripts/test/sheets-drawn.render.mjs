// Run by scripts/test/sheets-drawn.test.mjs through tsx: the sheets of a Fluid
// position's and of PWN loans' events, drawn from the fixtures' rows. Prints JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { EventSheetView } = await import("@/components/shared/event-sheet");
const { fluidSheet } = await import("@/components/protocol/fluid/fluid-sheet");
const { pwnSheet } = await import("@/components/protocol/pwn/pwn-sheet");

const drawn = (sheet) => {
  if (!sheet) return null;
  const html = renderToStaticMarkup(React.createElement(EventSheetView, { sheet, breakdown: true }));
  return {
    sides: sheet.sides.map((s) => s.side),
    totals: (html.match(/data-sheet-row="total"/g) ?? []).length,
    rows: sheet.sides.reduce((n, s) => n + s.rows.length, 0),
  };
};

const fluid = JSON.parse(readFileSync("scripts/fixtures/fluid-position-page/sample.json", "utf8"));
const fluidOf = (e, over = {}) =>
  drawn(
    fluidSheet({
      ctx: { ...e.context.data, ...over },
      coords: { txHash: e.txHash, blockNumber: e.blockNumber },
      opening: false,
      facts: null,
      eventId: e.id,
      addresses: {},
    }),
  );
const borrow = fluid.events.find((e) => e.context.data.eventType === "borrow");

const event = { txHash: "0x1", blockNumber: 20_000_000 };
const side = (symbol, before, after) => ({
  symbol,
  before,
  after,
  last: before,
  exact: { before: String(before), after: String(after), last: String(before) },
});
const loan = (eventType, sides, over = {}) =>
  drawn(
    pwnSheet({
      ctx: { eventType, collateralSymbol: "WETH", creditSymbol: "USDC", collateralCategory: "ERC20", ...over },
      coords: event,
      sides,
      timestamp: 1_700_000_000,
    }),
  );
const made = { collateral: side("WETH", 0, 2), debt: side("USDC", 0, 3000) };
const repaid = { collateral: side("WETH", 2, 0), debt: side("USDC", 3100, 0) };

process.stdout.write(
  JSON.stringify({
    fluid: fluid.events.map((e) => ({ kind: e.context.data.eventType, sheet: fluidOf(e) })),
    noCollateral: fluidOf(borrow, { colAfter: undefined }),
    noDebt: fluidOf(borrow, { debtAfter: undefined }),
    zeroDebt: fluidOf(borrow, { debtAfter: "0" }),
    pwn: {
      created: loan("created", made),
      paidBack: loan("paid_back", repaid),
      defaulted: loan("claimed", repaid, { defaulted: true }),
      claimed: loan("claimed", repaid),
      minted: loan("minted", made),
      noReplay: loan("created", null),
    },
  }),
);
