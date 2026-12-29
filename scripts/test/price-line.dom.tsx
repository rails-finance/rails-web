// The browser entry price-line.test.mjs bundles: the overview
// (`FirstView`) with the info bar's prices in each state they can take, over
// a block that moves if the bar's height does.
import { createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { renderToString } from "react-dom/server";
import { FirstView } from "@/components/shared/first-view/first-view";
import type { FirstViewFoot, FirstViewSlots } from "@/components/shared/first-view/slots";

const priced = (n: number) =>
  ["WETH", "WBTC", "USDC", "DAI", "LINK"].slice(0, n).map((symbol, i) => ({ symbol, price: 3000 - i * 700 }));
const subject = "position";
const STATES: Record<string, FirstViewFoot["prices"]> = {
  pending: { assets: [], pending: true, subject },
  one: { assets: priced(1), subject },
  two: { assets: priced(2), subject },
  three: { assets: priced(3), subject },
  five: { assets: priced(5), subject },
  // A read that ended without prices, and a family that reads none.
  none: { assets: [], pending: false, subject },
  named: { assets: [{ symbol: "WETH" }, { symbol: "BOLD" }], subject },
  reason: { assets: [{ symbol: "WETH" }], pending: true, reason: "The protocol states no price.", subject },
  closed: { assets: priced(1), at: { block: 20_000_000, timestamp: 1_700_000_000 }, subject },
};

// `now`: the block's time and the counters too, as a position read a minute ago draws them.
const overview = (state: string, readBlock: number | null, now = false) => {
  const slots = {
    hook: "test-first-view",
    noun: "Position",
    heading: {
      protocol: { icon: "aave-v3", text: "Aave V3", label: "Aave V3", tip: "" },
      market: null,
      id: null,
      menu: null,
    },
    glance: null,
    headlines: [],
    figures: [],
    foot: {
      readBlock,
      prices: STATES[state],
      ...(now
        ? {
            readAt: Math.floor(Date.now() / 1000) - 90,
            counters: { eventCount: 50, lastActivityAt: Math.floor(Date.now() / 1000) - 90_000, order: "age-last" },
          }
        : { counters: null }),
    },
    map: null,
  } as unknown as FirstViewSlots;
  return h("div", null, h(FirstView, { slots }), h("div", { id: "below" }, "below"));
};

const el = document.getElementById("root")!;
let root: Root | null = null;
(window as unknown as { probe: unknown }).probe = {
  states: Object.keys(STATES),
  render: (state: string, readBlock: number | null, now = false) => {
    root ??= createRoot(el);
    flushSync(() => root!.render(overview(state, readBlock, now)));
  },
  // The server's markup, with none of the page's script run on it.
  serve: (state: string, readBlock: number | null) => {
    root?.unmount();
    root = null;
    el.innerHTML = renderToString(overview(state, readBlock, true));
  },
  clear: () => {
    el.innerHTML = "";
  },
};
