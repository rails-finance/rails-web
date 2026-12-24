// The browser entry levels-ask.test.mjs bundles: the Lifetime flows of an open
// account whose one event was days ago and no asset of which has a price, in a
// position page's pane, with the state its liquidation prices' reads are in.
import { createElement as h, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { EventPaneRoot, useEventPane } from "@/components/shared/event-pane";
import { FlowsLevelsAskContext } from "@/components/shared/flows-charts-shown";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";

const DAY = 20_000;
const base = {
  buckets: [{ key: "supply", side: "collateral", dir: "in", label: "Supplied" }],
  days: [
    {
      day: DAY,
      events: 1,
      tick: "collateral",
      cum: { supply: 10 },
      balances: [{ side: "collateral", asset: "0xweth", amount: 1 }],
      prices: [],
    },
  ],
  live: { collateral: [{ asset: "0xweth", symbol: "WETH", amount: 1, usd: 10 }], debt: [] },
  dailyPrices: {},
  today: DAY + 5,
  totalEvents: 1,
} as unknown as FlowTimeline;
const line = {
  key: "health",
  asset: { symbol: "Health factor", chain: 0 },
  unit: "",
  grain: "day",
  source: "the Pool",
  points: [
    [DAY, 1.5, 1],
    [DAY + 5, 1.6, 2],
  ],
  level: { points: [[DAY, 1, 1]], label: "Liquidation line" },
  noCarry: true,
};
const drawn = { ...base, health: line } as unknown as FlowTimeline;

let asks = 0;
let settle: (to: "none" | "line") => void = () => {};
function Page({ button }: { button: boolean }) {
  const pane = useEventPane();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [asked, setAsked] = useState(false);
  const [end, setEnd] = useState<"none" | "line" | null>(null);
  settle = setEnd;
  useEffect(() => {
    pane?.set({ tab: "chart", slots: { ...pane.get().slots, chart: slot } });
  }, [pane, slot]);
  const levels = { asked, ask: () => (asks++, setAsked(true)), settled: end != null };
  return h(
    "div",
    null,
    h(
      FlowsLevelsAskContext.Provider,
      { value: button ? levels : null },
      h(LifetimeFlowsPanel, {
        read: "done",
        againstHolding: undefined,
        scrubber: h(LifetimeFlowsScrubber, {
          timeline: end === "line" ? drawn : base,
          series: { path: "/series", params: {} },
        }),
      }),
    ),
    h("div", { ref: setSlot, id: "charts" }),
    h("i", { id: "why" }, JSON.stringify(pane?.get().parts?.chart ?? null)),
  );
}
(window as unknown as { t: unknown }).t = {
  mount(button: boolean) {
    const root = createRoot(document.getElementById("root")!);
    flushSync(() => root.render(h(EventPaneRoot, null, h(Page, { button }))));
  },
  settle: (to: "none" | "line") => settle(to),
  asks: () => asks,
};
