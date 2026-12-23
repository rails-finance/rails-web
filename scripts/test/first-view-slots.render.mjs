// Run by scripts/test/first-view-slots.test.mjs through tsx: the first
// view's slots built from position card slots (`firstViewFromCard`) over
// three cards, printed as JSON with each node reduced to its text, and the shell's server render of the first.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { firstViewFromCard } from "../../components/shared/first-view/slots.ts";
import { FirstView } from "../../components/shared/first-view/first-view.tsx";

const text = (n) =>
  n == null ? n : typeof n === "string" || typeof n === "number" ? String(n) : renderToStaticMarkup(n);

const rest = (glance) => ({
  hook: "test-first-view",
  noun: "Position",
  heading: {
    protocol: { icon: "aave", text: "Aave V3", label: "Aave V3", tip: "A lending market." },
    market: { text: "Prime", label: "Prime market" },
    id: null,
    menu: null,
  },
  glance,
  foot: { readBlock: 1, prices: { assets: [], subject: "position" } },
  map: null,
});

const base = {
  surface: "detail",
  status: null,
  explainer: null,
  learnMore: undefined,
  menu: null,
  readStatus: undefined,
  counters: { lastActivityAt: 1700000000, eventCount: 4, extra: h("b", null, "badge") },
};

// A borrower: two amounts, a measure head, two panel columns.
const borrower = {
  ...base,
  heads: [
    {
      id: "collateral",
      label: "Collateral",
      labelTip: "What it holds.",
      value: "10 ETH",
      assets: h("i", null, "ETH"),
      usd: "$30,000",
    },
    { id: "debt", label: "Debt", value: "12,000 USDC", assets: h("i", null, "USDC"), usd: "$12,000" },
    { id: "health", label: "Health factor", labelTip: "Under 1, liquidation.", value: "2.1" },
  ],
  panel: [
    [
      { id: "ltv", label: "LTV", value: "40%" },
      { id: "rate", label: "Borrow rate", value: "5.1%", tip: h("span", null, "a node tip") },
    ],
    [
      { id: "lt", label: "Liquidation threshold", value: "83%" },
      { id: "price", label: "ETH price", value: null, unavailable: true },
      { id: "fifth", label: "A fifth", value: "5" },
    ],
  ],
};

// A vault: one amount, tiers set, a closed status, no counters.
const vault = {
  ...base,
  status: { word: "Closed", tone: "muted" },
  counters: null,
  heads: [
    { id: "assets", label: "Assets", tier: "amount", value: "1,000 USDC" },
    { id: "apy", label: "APY", tier: "measure", value: "4.2%" },
    { id: "shares", label: "Shares", tier: "amount", value: null },
  ],
  panel: [[{ id: "share-price", label: "Share price", value: "1.04" }], []],
};

// Three amounts and no glance: the third goes to the figures.
const threeAmounts = {
  ...borrower,
  heads: [
    ...borrower.heads.slice(0, 2),
    { id: "fees", label: "Fees", value: "3 USDC", assets: h("i", null, "USDC"), usd: "$3" },
    ...borrower.heads.slice(2),
  ],
};

const glance = { label: "At a glance", share: 0.4, mark: 0.83 };
const out = (s) => ({
  status: s.heading.status,
  headlines: s.headlines.map((x) => ({ ...x, value: text(x.value), assets: text(x.assets), usd: text(x.usd) })),
  figures: s.figures.map((x) => ({
    ...x,
    value: text(x.value),
    tip: typeof x.tip === "string" ? x.tip : undefined,
    tipNode: x.tip != null && typeof x.tip !== "string" ? text(x.tip) : undefined,
  })),
  counters: s.foot.counters,
});

const borrowerSlots = firstViewFromCard(borrower, rest(glance));
console.log(
  JSON.stringify({
    borrower: out(borrowerSlots),
    borrowerNoGlance: out(firstViewFromCard(borrower, rest(null))),
    borrowerPicked: out(
      firstViewFromCard(borrower, {
        ...rest(glance),
        headlines: ["debt"],
        figures: ["health", "lt", "missing", "ltv"],
      }),
    ),
    vault: out(firstViewFromCard(vault, rest(null))),
    threeAmounts: out(firstViewFromCard(threeAmounts, rest(null))),
    html: renderToStaticMarkup(h(FirstView, { slots: borrowerSlots })),
  }),
);
