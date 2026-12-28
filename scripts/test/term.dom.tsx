// The browser entry term.test.mjs bundles: a marked term in a line of text
// with the copy button under it.
import { createElement as h, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { CopyProse } from "@/components/shared/copy-prose";
import { InfoTabsDisclosure } from "@/components/shared/info-disclosure";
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

/** The text under a summary, `n` words long. */
function Standing() {
  const [at, setAt] = useState<HTMLElement | null>(null);
  const [n, setN] = useState(60);
  const [reading, setReading] = useState(true);
  const [openTab, setOpenTab] = useState<string | null>(null);
  useEffect(() => void Object.assign(window, { words: setN, reading: setReading }), []);
  const content = h("p", null, Array(n).fill("word").join(" "));
  return h(
    "div",
    { id: "standing" },
    h("p", null, "A summary. ", h("span", { ref: setAt })),
    h(InfoTabsDisclosure, {
      tabs: [{ key: "e", label: "about this position", content }],
      openTab,
      onOpenTabChange: setOpenTab,
      keepMounted: true,
      moreAt: at,
      standsShort: reading ? "wait" : true,
    }),
  );
}

function Text() {
  const prose = useRef<HTMLDivElement>(null);
  return h(
    "div",
    { style: { width: 300, margin: 20 } },
    h(
      "div",
      { ref: prose, className: "text-sm leading-relaxed" },
      h("p", null, "Supplied $10K and earned $300 of interest."),
      h("p", null, h(Term, { note: "price-moves", children: "Price moves" }), " added $500, leaving $10.8K supplied."),
    ),
    h(CopyProse, { prose }),
    h("div", { id: "aave" }, aaveV3EconomicsExplanation(tower as never)),
    h(Standing),
  );
}

createRoot(document.getElementById("root")!).render(h(Text));
