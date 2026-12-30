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
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ")
    .trim();
const { pwnCardSlots } = await import("../../components/protocol/pwn/pwn-position-card.tsx");
const { PwnFirstView } = await import("../../components/protocol/pwn/pwn-first-view.tsx");
const { PositionCard } = await import("../../components/shared/position-card.tsx");
const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime.js");
const { OwedAtDeadline } = await import("../../components/protocol/pwn/pwn-loan-clock.tsx");
const { pwnShareCardModel } = await import("../../lib/pwn/share-card.ts");
const routed = (node) => React.createElement(AppRouterContext.Provider, { value: {} }, node);
const { pwnPositionToMarkdown } = await import("../../lib/pwn/position-to-markdown.ts");
/** The copied text without the overview, for a loan as saved, with its repay
 *  total left out, or with its credit token's decimals not loaded. */
const copied = (name, without, unscaled) => {
  const f = structuredClone(saved.fixtures.find((x) => x.name === name));
  if (without) {
    f.summary.repayAmount = f.summary.repayAmountRaw = null;
    for (const e of f.events) delete e.context.data.loanRepayAmount;
  }
  if (unscaled) f.summary.credit.decimalsUnread = true;
  return pwnPositionToMarkdown({
    view: { ...viewFromSummary(f.summary), ...unscaled },
    events: f.events,
    wallet: null,
    now: NOW,
    generatedAt: new Date(NOW * 1000),
  });
};
/** The loan's overview, its row in the listing and its share card, as they read. */
const said = (over, closedAt = null) => {
  const v = { ...loan, ...over };
  const props = { v, viewer: v.lender, closedAt, collected: null, now: NOW, priceAssets: [], menu: null };
  return {
    overview: text(routed(React.createElement(PwnFirstView, props))),
    row: text(routed(React.createElement(PositionCard, { slots: pwnCardSlots(v) }))),
    share: pwnShareCardModel([v], v.lender).stats,
  };
};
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
          : { text: text(r.value), info: r.value?.props?.info },
    ]),
  );
};
const open = { status: "open", repaidAt: null };

// A made-up answer: a saved v1.1 loan whose terms came back with no repay
// total, beside the same loan as saved. What the panel reads, the loan's
// creation in cells, and its replay.
const { FlowFocusContext } = await import("../../components/shared/flow-focus-context.tsx");
const { usePwnCells } = await import("../../components/protocol/pwn/pwn-cells.tsx");
const { usePwnFlows, pwnFlowLoan } = await import("../../hooks/usePwnFlows.ts");
const { viewFromSummary } = await import("../../lib/pwn/economics.ts");
const { pwnFlowEvents, pwnFlowReplay, pwnOwedRaw } = await import("../../lib/pwn/flows.ts");
const saved = JSON.parse(readFileSync(new URL("../verify/fixtures/pwn-flows.json", import.meta.url), "utf8"));
const debtOf = (without) => {
  const f = structuredClone(saved.fixtures.find((x) => x.name === "repaid-fixed-erc20"));
  if (without) {
    f.summary.repayAmountRaw = null;
    for (const e of f.events) delete e.context.data.loanRepayAmount;
  }
  const view = viewFromSummary(f.summary);
  const flowLoan = pwnFlowLoan(view);
  const rows = pwnFlowEvents(f.events, f.loanId);
  const out = {
    owed: String(pwnOwedRaw(flowLoan, flowLoan.createdAt)),
    fixedPart: String(pwnOwedRaw({ ...flowLoan, repayRaw: null, fixedRaw: "0" }, flowLoan.createdAt)),
    principal: flowLoan.principalRaw,
    replayed: pwnFlowReplay(flowLoan, rows, { now: NOW }) != null,
    cells: [],
  };
  const Panel = () => {
    const { read, unread } = usePwnFlows({ wholeEvents: f.events, fetchAll: null, view, now: NOW });
    out.read = read;
    out.unread = unread ?? null;
    return null;
  };
  renderToString(React.createElement(Panel));
  const Cells = ({ e }) => {
    const { cells, sheet } = usePwnCells({
      ctx: e.context.data,
      txHash: e.txHash,
      blockNumber: e.blockNumber,
      timestamp: e.timestamp,
      eventId: e.id,
    });
    out.cells.push({
      event: e.context.data.eventType,
      sheet: sheet !== undefined,
      cells: cells.map((c) => [c.label, c.value.none ?? null]),
    });
    return null;
  };
  for (const e of f.events.filter((x) => ["created", "paid_back"].includes(x.context.data.eventType)))
    renderToString(
      React.createElement(
        FlowFocusContext.Provider,
        { value: { model: null, events: [], read: "failed" } },
        React.createElement(Cells, { e }),
      ),
    );
  return out;
};
const fixed = { accruingInterestApr: null, repayAmount: 1100, repayAmountRaw: "1100000000", fixedInterest: 100 };

console.log(
  JSON.stringify({
    stillOpen: figures(open, null),
    debt: debtOf(false),
    noRepayTotal: debtOf(true),
    copied: {
      repaid: copied("repaid-fixed-erc20", true),
      repaidRead: copied("repaid-fixed-erc20", false),
      defaulted: copied("defaulted-fixed-erc20", true),
      accruing: copied("repaid-accruing", false),
      unscaledFixed: copied("repaid-fixed-erc20", true, { fixedInterestRaw: "5" }),
      unscaledTotal: copied("repaid-fixed-erc20", false, {}),
      unscaledUnread: copied("repaid-fixed-erc20", true, {}),
    },
    said: {
      open: said({ ...open, accruingInterestApr: null, fixedInterestRaw: null, dueValue: String(4e9) }),
      openRead: said({ ...open, ...fixed, dueValue: String(4e9) }),
      repaid: said({ accruingInterestApr: null, fixedInterestRaw: null }, loan.repaidAt),
      repaidNoDay: said({ repaidAt: null }),
      // The decimals and the time of the repayment both missing.
      unscaledNoDay: said({ repaidAt: null, credit: { ...loan.credit, decimalsUnread: true } }),
      deadline: Object.fromEntries(
        ["read", "scale", { amount: 1100, symbol: "USDC", prov: { title: "Owed" } }].map((owed) => [
          typeof owed === "string" ? owed : "known",
          text(React.createElement(OwedAtDeadline, { owed })),
        ]),
      ),
      // The terms read, and the credit token's decimals not loaded.
      unscaled: Object.fromEntries(
        [
          ["fixedPart", { accruingInterestApr: null, fixedInterestRaw: "5" }],
          ["total", { ...fixed, fixedInterest: null }],
          ["accruing", {}],
        ].map(([k, terms]) => {
          const v = { ...terms, credit: { ...loan.credit, decimalsUnread: true } };
          return [k, { open: said({ ...open, ...v, dueValue: String(4e9) }), repaid: said(v, loan.repaidAt) }];
        }),
      ),
    },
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
