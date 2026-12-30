// The browser entry cursor-day.test.mjs bundles: the charts of a made-up
// position `days` long, whose price is another each day, beside a list of its
// events or alone on a page, with a market-wide chart on the same axis; and the
// date each chart last wrote at the foot of its crosshair.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { EventPaneRoot, PaneSplit, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { CombinedFlows } from "@/components/shared/lifetime-flows-combined";
import * as axis from "@/components/shared/lifetime-flows-lw-axis";
import type { RowAnchor } from "@/components/shared/pane-scroll";
import { usePaneSelect } from "@/components/shared/pane-select";
import { createFlowFocusStore, type FocusEvent } from "@/lib/shared/flow-focus";
import type { ProtocolActivity } from "@/lib/shared/flows-pace";
import { flowPriceSeries } from "@/lib/shared/flows-price";
import { binInputFromTimeline, binSeries } from "@/lib/shared/flows-series";
import { buildFlowModel, type FlowTimeline } from "@/lib/shared/flows-timeline";

const DAY = 86_400;
const FIRST = 20_001;

/** By chart: the flows chart's, and the market-wide one's. */
const dates: Record<string, string> = {};
const fill = CanvasRenderingContext2D.prototype.fillText;
CanvasRenderingContext2D.prototype.fillText = function (this: CanvasRenderingContext2D, ...args) {
  if (/^\d{1,2} [A-Z][a-z]{2} '\d\d( \d\d:\d\d)?$/.test(args[0]))
    dates[this.canvas.closest("[data-flow-chart-engine]") ? "flows" : "market"] = args[0];
  return fill.apply(this, args);
};

let pane: EventPane;
function List({ events }: { events: number[] }) {
  pane = useEventPane()!;
  const rows = events.map((_, i) => i);
  const find = (id: string) => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`);
  const rowAnchor = (i: number): RowAnchor => {
    const ts = events[i] * DAY + 43_200;
    const n = events.length - i;
    const place = { lo: n, hi: n, from: ts, to: ts, ts, tx: `0x${i}`, block: null, href: null };
    return { top: ts, bottom: ts, ids: [`e${i}`], place, find: () => find(`e${i}`) };
  };
  usePaneSelect({ rows, rowAnchor, drawn: rows.length, draw: () => {} });
  return h(
    "div",
    null,
    rows.map((i) =>
      h("div", { key: i, "data-event-id": `e${i}` }, h("div", { "data-pane-card": `e${i}` }, `event ${i}`)),
    ),
  );
}

(window as unknown as { t: unknown }).t = {
  dates,
  /** `market`: a chart of every day's total, or with the rates it `reached`. */
  mount({ days, pane: beside, market }: { days: number; pane: boolean; market?: "total" | "reached" }) {
    const today = FIRST + days - 1;
    const every = Array.from({ length: days }, (_, i) => FIRST + i);
    const held = [...new Set([FIRST, FIRST + Math.floor(days / 2), Math.max(FIRST, today - 3)])].sort((a, b) => a - b);
    const activity: ProtocolActivity = {
      days: every.map((day) => ({ day, amount: 100 + (day % 7), count: 1 })),
      from: FIRST,
      to: today,
      unit: "BOLD",
      scope: "Whole WETH branch",
      measure: "BOLD redeemed a day",
      noun: ["redemption", "redemptions"],
      help: "",
      prov: () => ({ label: "", source: "" }) as unknown as ReturnType<ProtocolActivity["prov"]>,
      ...(market === "reached" && {
        reach: {
          days: new Map(every.map((day) => [day, { rate: 3 + (day % 5), why: null, zombies: 0 }])),
          from: FIRST,
          to: today,
          own: [[FIRST * DAY, 5]],
          taken: new Map(),
          price: every.map((day) => [day, 1] as const),
        },
      }),
    };
    const timeline = {
      buckets: [
        { key: "in", label: "Supplied", side: "collateral", dir: "in" },
        { key: "borrowed", label: "Borrowed", side: "debt", dir: "in" },
      ],
      days: held.map((day, i) => ({
        day,
        events: i + 1,
        tick: "collateral",
        cum: { in: 20_000 * (i + 1), borrowed: 5000 },
        balances: [
          { asset: "weth", symbol: "WETH", side: "collateral", amount: 10 * (i + 1) },
          { asset: "usdc", symbol: "USDC", side: "debt", amount: 5000 },
        ],
        prices: [
          { asset: "weth", usd: 2000 + day - FIRST, ts: day * DAY },
          { asset: "usdc", usd: 1, ts: day * DAY },
        ],
      })),
      today,
      live: { collateralUsd: 30 * (2000 + days), debtUsd: 5000 },
      dailyPrices: { weth: every.map((d) => [d, 2000 + d - FIRST]), usdc: every.map((d) => [d, 1]) },
      ...(market && { activity }),
    } as unknown as FlowTimeline;
    const model = buildFlowModel(timeline)!;
    const events = [...held].reverse();
    const focus = {
      store: createFlowFocusStore(),
      model,
      events: events.map((d, i) => ({ id: `e${i}`, ts: d * DAY + 43_200, legs: [] })) as unknown as FocusEvent[],
    };
    const flows = h(CombinedFlows, {
      model,
      bars: model,
      from: 0,
      busy: false,
      series: binSeries(binInputFromTimeline(timeline)!, "day"),
      prices: flowPriceSeries(timeline),
      failed: false,
      renderBars: () => null,
    } as unknown as Parameters<typeof CombinedFlows>[0]);
    const page = beside
      ? h(
          EventPaneRoot,
          null,
          flows,
          h(PaneSplit, {
            flows: { chart: "drawn", flows: "drawn" },
            ...(market && { activity: { label: "Redemptions", read: "done" as const, onOpen: () => {} } }),
            children: h(List, { events }),
          }),
        )
      : flows;
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(h(FlowFocusContext.Provider, { value: focus }, page)),
    );
    return { first: FIRST, today };
  },
  /** Each px the pointer is moved to on a chart of four-day points 8 px wide:
   *  the date then drawn, and whether a series was asked to draw again. The
   *  chart keeps a point's date, as the library does, until it is asked. */
  moves(places: number[]) {
    const [start, step] = [FIRST * DAY, 4 * DAY];
    const g = { start, step, count: 100, t1: start + 400 * DAY };
    const tag: axis.HoverTag = { at: null, from: FIRST, to: FIRST + 399 };
    let [cell, words, asked] = [-1, "", 0];
    const again = () => {
      asked++;
      cell = -1;
    };
    const chart = {
      timeScale: () => ({ logicalToCoordinate: (l: number) => (l + 1) * 8 }),
      panes: () => [{ getSeries: () => [{ applyOptions: again }] }],
    } as unknown as Parameters<typeof axis.moveTag>[0];
    return places.map((x) => {
      const near = Math.round(x / 8) - 1;
      const time = start + near * step;
      const before = asked;
      axis.moveTag(chart, g, time, tag, x);
      if (near !== cell) words = axis.hoverDate(g, time, tag);
      cell = near;
      return [words, asked - before];
    });
  },
  tab: (tab: "chart" | "activity") => pane.set({ tab }),
};
