// The browser entry not-today.test.mjs bundles: the Lifetime flows chart in a
// position page's pane, drawn each way it can be, over balances of today that
// were read, estimated or replaced by the last event's.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { EventPaneRoot, useEventPaneState } from "@/components/shared/event-pane";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import { TodayRow } from "@/components/shared/today-row";
import { BUSY_EVENTS } from "@/lib/shared/flows-busy";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";

const DAY = 20_000;
type Drawn = "line" | "bars" | "busy" | "days" | "one day";
function timeline(as: Drawn, lastFrom?: "event" | "estimated"): FlowTimeline {
  const each = as === "busy" ? BUSY_EVENTS : 1;
  const days = (as === "one day" ? [0] : [0, 4, 8]).map((d, i) => ({
    day: DAY + d,
    events: each * (i + 1),
    tick: "collateral",
    cum: { supply: 10 * (i + 1) },
    balances: [{ side: "collateral", asset: "0xweth", symbol: "WETH", amount: i + 1 }],
    prices: [{ asset: "0xweth", usd: 10 }],
  }));
  return {
    buckets: [{ key: "supply", side: "collateral", dir: "in", label: "Supplied" }],
    days,
    live: {
      collateralUsd: 10 * days.length,
      debtUsd: 0,
      assets: [{ side: "collateral", symbol: "WETH", amount: days.length, usd: 10 * days.length }],
    },
    today: DAY + 12,
    totalEvents: each * days.length,
    ...(as === "line" || as === "one day" ? { dailyPrices: { "0xweth": days.map((d) => [d.day, 10]) } } : {}),
    ...(as === "days" ? { daysOnly: { open: true } } : {}),
    ...(lastFrom ? { lastFrom } : {}),
  } as unknown as FlowTimeline;
}

function Said() {
  const said = useEventPaneState((s) => s.notToday);
  return h("i", { id: "said" }, said ? `${said.word} | ${said.reading}` : "");
}

const root = createRoot(document.getElementById("root")!);
(window as unknown as { t: unknown }).t = {
  draw(as: Drawn, lastFrom?: "event" | "estimated") {
    flushSync(() =>
      root.render(
        h(
          EventPaneRoot,
          null,
          h("div", { id: "chart" }, h(LifetimeFlowsScrubber, { key: as, timeline: timeline(as, lastFrom) })),
          h(TodayRow, { alone: false }),
          h(Said),
        ),
      ),
    );
  },
};
