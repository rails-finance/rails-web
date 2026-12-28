// The browser entry term.test.mjs bundles: a marked term in a line of text
// with the copy button under it.
import { createElement as h, useRef } from "react";
import { createRoot } from "react-dom/client";
import { CopyProse } from "@/components/shared/copy-prose";
import { Term } from "@/components/shared/term";
import { aaveV3EconomicsExplanation } from "@/lib/aave-v3/economics-explanation";

const line = (symbol: string, usd: number, more = {}) => ({ key: symbol, symbol, amount: usd, usd, ...more });
/** An Aave V3 position whose prices moved on both sides. */
const tower = {
  valued: true,
  flowsPricedAtEvents: true,
  collateral: {
    current: [line("WETH", 12_800)],
    interest: null,
    earned: [line("WETH", 300)],
    exited: [line("WETH", 2_000)],
    liquidated: [],
    lifetimeInflow: 10_000,
    priceChange: line("", 4_500),
  },
  debt: {
    current: [line("WBTC", 4_200)],
    interest: null,
    exited: [line("WBTC", 500)],
    liquidated: [],
    lifetimeInflow: 5_000,
    priceChange: line("", -300),
  },
};

function Text() {
  const prose = useRef<HTMLDivElement>(null);
  const note = { title: "Price moves", text: "What the tokens gained or lost." };
  return h(
    "div",
    { style: { width: 300, margin: 20 } },
    h(
      "div",
      { ref: prose, className: "text-sm leading-relaxed" },
      h("p", null, "Supplied $10K and earned $300 of interest."),
      h("p", null, h(Term, { note, children: "Price moves" }), " added $500, leaving $10.8K supplied."),
    ),
    h(CopyProse, { prose }),
    h("div", { id: "aave" }, aaveV3EconomicsExplanation(tower as never)),
  );
}

createRoot(document.getElementById("root")!).render(h(Text));
