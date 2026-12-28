// Run by scripts/test/pwn-unread-loan.test.mjs through tsx (the parts are .tsx
// and import through `@/`): PWN's overview figures for a loan read whole, with
// parts of it not read, extended, past its deadline and with a bundle for
// collateral, printed as JSON.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
const { pwnLoanSlots } = await import("../../components/protocol/pwn/pwn-position-card.tsx");
const { pwnLoanState } = await import("../../lib/pwn/economics.ts");

const DAY = 86_400;
const MADE = 1_700_000_000;
const NOW = MADE + 60 * DAY;
const A = (n) => `0x${String(n).repeat(40)}`;
const usdc = { symbol: "USDC", address: A(3), category: "ERC20", tokenId: null, named: true, decimals: 6 };
const loan = {
  loanId: "20",
  status: "repaid",
  version: "v1.2",
  lender: A(1),
  borrower: A(2),
  collateral: { symbol: "FRENS", address: A(4), category: "ERC721", tokenId: "5984", named: true, amount: 1 },
  credit: { ...usdc, amount: 1000, amountRaw: "1000000000" },
  repayAmount: null,
  repayAmountRaw: null,
  fixedInterest: null,
  fixedInterestRaw: "0",
  accruingInterestApr: 1200,
  dueKind: "expiration",
  dueValue: String(MADE + 30 * DAY),
  createdAt: MADE,
  repaidAt: MADE + 10 * DAY,
};
const text = (node) =>
  renderToString(React.createElement(React.Fragment, null, node))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** Each figure: its words, its reason where it was not read, its receipts. */
const figures = (over, closedAt = loan.repaidAt) => {
  const v = { ...loan, ...over };
  const s = pwnLoanSlots({ v, state: pwnLoanState(v, NOW), viewer: v.lender, closedAt, now: NOW });
  return Object.fromEntries(
    [...s.heads, ...s.panel.flat()].map((r) => [
      r.id,
      r.unavailable
        ? { unread: r.unavailable, why: r.tip ?? r.labelTip }
        : r.breakdown
          ? {
              rows: (renderToString(r.breakdown.panel).match(/data-bundle-row=/g) ?? []).length,
              text: text(r.breakdown.panel),
            }
          : { text: text(r.value) },
    ]),
  );
};
const open = { status: "open", repaidAt: null };
const fixed = { accruingInterestApr: null, repayAmount: 1100, repayAmountRaw: "1100000000", fixedInterest: 100 };

console.log(
  JSON.stringify({
    read: figures({}),
    noRepaidAt: figures({ repaidAt: null }, null),
    noCredit: figures({ credit: null }),
    noTerms: figures({ accruingInterestApr: null, fixedInterestRaw: null }),
    extended: figures({ ...fixed, extendedDueAt: MADE + 40 * DAY, extensionCount: 3 }),
    unclaimed: figures(open, null),
    noDue: figures({ dueKind: null, dueValue: null }),
    noDueClaimed: figures({ status: "defaulted", repaidAt: null, dueKind: null, dueValue: null }),
    noClaimTime: figures({ status: "defaulted", repaidAt: null }, null),
    bundle: figures({
      ...open,
      collateral: { symbol: "PWNB", address: A(5), category: "ERC1155", tokenId: "9", named: true, amount: 1 },
      bundleContents: [
        { symbol: "PIRATE", address: A(6), category: "ERC721", tokenId: "1", amount: 1 },
        { symbol: "PIRATE", address: A(6), category: "ERC721", tokenId: "2", amount: 1 },
        { symbol: "USDT", address: A(7), category: "ERC20", tokenId: null, amount: 1000 },
      ],
    }),
  }),
);
