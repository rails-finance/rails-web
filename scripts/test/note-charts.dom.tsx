// The browser entry note-charts.test.mjs bundles: the bars and charts of a
// position beside or under a list of its events and one market note, as a
// position page draws them.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { EventPaneRoot, PaneSplit, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { CombinedFlows } from "@/components/shared/lifetime-flows-combined";
import { NoteSeatContext } from "@/components/shared/note-pane";
import { NoteRowShell } from "@/components/shared/note-row-shell";
import type { RowAnchor } from "@/components/shared/pane-scroll";
import { usePaneSelect } from "@/components/shared/pane-select";
import { createFlowFocusStore, type FocusEvent } from "@/lib/shared/flow-focus";
import { binInputFromTimeline, binSeries } from "@/lib/shared/flows-series";
import { buildFlowModel, type FlowTimeline } from "@/lib/shared/flows-timeline";

const DAY = 86_400;
const D = 20_000;
/** The WETH held after each event, at $2,000 and $10 more each day. */
const HELD: [day: number, weth: number][] = [
  [0, 10],
  [10, 10],
  [20, 40],
];
const usd = (d: number) => 2000 + d * 10;
const LAST = 30;
const row = ([d, weth]: [number, number], i: number) => ({
  day: D + d,
  events: i + 1,
  tick: "collateral",
  cum: { in: weth * 2000, borrowed: 5000 },
  balances: [
    { asset: "weth", symbol: "WETH", side: "collateral", amount: weth },
    { asset: "usdc", symbol: "USDC", side: "debt", amount: 5000 },
  ],
  prices: [
    { asset: "weth", usd: usd(d), ts: (D + d) * DAY },
    { asset: "usdc", usd: 1, ts: (D + d) * DAY },
  ],
});
const days = Array.from({ length: LAST + 1 }, (_, i) => i);
const timeline = {
  buckets: [
    { key: "in", label: "Supplied", side: "collateral", dir: "in" },
    { key: "borrowed", label: "Borrowed", side: "debt", dir: "in" },
  ],
  days: HELD.map(row),
  today: D + LAST,
  live: { collateralUsd: 40 * usd(LAST), debtUsd: 5000 },
  dailyPrices: { weth: days.map((d) => [D + d, usd(d)]), usdc: days.map((d) => [D + d, 1]) },
} as unknown as FlowTimeline;
const model = buildFlowModel(timeline)!;
const series = binSeries(binInputFromTimeline(timeline)!, "day");

const at = (d: number, hour = 12) => (D + d) * DAY + hour * 3600;
/** Newest first. */
const EVENTS = HELD.map(([d]) => d).reverse();
const find = (id: string) => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`);
const rows = EVENTS.map((_, i) => i);
const rowAnchor = (i: number): RowAnchor => {
  const ts = at(EVENTS[i]);
  const place = { lo: 3 - i, hi: 3 - i, from: ts, to: ts, ts, tx: `0x${i}`, block: null, href: null };
  return { top: ts, bottom: ts, ids: [`e${i}`], place, find: () => find(`e${i}`) };
};
const focus = {
  store: createFlowFocusStore(),
  model,
  events: HELD.map(([d], i) => ({ id: `e${2 - i}`, ts: at(d), legs: [] })) as unknown as FocusEvent[],
};

interface Note {
  seat: number;
  ts: number;
  since?: number;
  live?: boolean;
}
let pane: EventPane;
function List({ note }: { note: Note }) {
  pane = useEventPane()!;
  usePaneSelect({ rows, rowAnchor, drawn: rows.length, draw: () => {} });
  const { seat, ...when } = note;
  const shell = h(
    NoteSeatContext.Provider,
    { value: seat },
    h(
      NoteRowShell,
      {
        icon: "market",
        label: "Rate fell",
        marker: { attr: "data-market-note", value: "n" },
        header: "Rate fell",
        meta: null,
        when,
      } as unknown as Parameters<typeof NoteRowShell>[0],
      "The rate.",
    ),
  );
  return h(
    "div",
    null,
    seat === -1 && shell,
    rows.map((i) =>
      h(
        "div",
        { key: i },
        h("div", { "data-event-id": `e${i}` }, h("div", { "data-pane-card": `e${i}` }, `event ${i}`)),
        seat === i && shell,
      ),
    ),
  );
}

/** The dates the chart's time axis was last drawn with, and their places. */
let dates: { text: string; from: number; to: number }[] = [];
let drawing = false;
const fill = CanvasRenderingContext2D.prototype.fillText;
CanvasRenderingContext2D.prototype.fillText = function (this: CanvasRenderingContext2D, ...args) {
  const [word] = args;
  if (/^(\d+ )?[A-Z][a-z]{2}$/.test(word)) {
    if (!drawing) dates = [];
    drawing = true;
    queueMicrotask(() => (drawing = false));
    const box = this.canvas.getBoundingClientRect();
    const x = box.x + this.getTransform().transformPoint(new DOMPoint(args[1], 0)).x * (box.width / this.canvas.width);
    const half = (this.measureText(word).width * this.getTransform().a * box.width) / this.canvas.width / 2;
    dates.push({ text: word, from: x - half, to: x + half });
  }
  return fill.apply(this, args);
};

const text = (s: string) =>
  [...document.querySelectorAll<HTMLElement>(s)].map((e) => e.textContent!.replace(/\s+/g, " ").trim()).filter(Boolean);
const t = {
  mount: (note: Note) =>
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(
          FlowFocusContext.Provider,
          { value: focus },
          h(
            EventPaneRoot,
            null,
            h(CombinedFlows, {
              model,
              bars: model,
              from: 0,
              busy: false,
              series,
              prices: [],
              failed: false,
              renderBars: (_m: unknown, stop: number) => h("i", { "data-bars-stop": stop }),
            } as unknown as Parameters<typeof CombinedFlows>[0]),
            h(PaneSplit, { flows: { chart: "drawn", flows: "drawn" }, children: h(List, { note }) }),
          ),
        ),
      ),
    ),
  at,
  chart: () => pane.set({ tab: "chart" }),
  card: (id: string) => {
    pane.seekCard(id);
    pane.set({ open: true });
  },
  step: (dir: -1 | 1) => pane.step(dir),
  /** The axis's dates, and those the day's label touches. */
  dates: () => {
    const label = document.querySelector("[data-chart-day]")?.getBoundingClientRect();
    const met = dates.filter((d) => label && d.from < label.right && d.to > label.left);
    return { drawn: dates.length, met: met.map((d) => d.text) };
  },
  read: () => ({
    tags: text("[data-value-readout]"),
    bars: document.querySelector<HTMLElement>("[data-bars-stop]")?.dataset.barsStop ?? null,
    heading: text("[data-note-standing] h4")[0] ?? null,
    figures: text("[data-note-standing] [data-topline-headline]"),
    none: text("[data-note-not-held]")[0] ?? null,
    note: text("[data-strip-note]")[0] ?? null,
    axis: text("[data-chart-day]")[0] ?? null,
    noClose: text("[data-flow-no-close]")[0] ?? null,
    glide: pane.glide().day == null ? null : pane.glide().day! - D,
  }),
  /** Resolves once the page and the chart's dates have stood unchanged for ten
   *  frames. The chart draws a frame or more after the page's HTML changes, so
   *  a read before that sets the new label against the old dates. */
  settled: async () => {
    let [seen, still] = ["", 0];
    for (let frame = 0; still < 10; frame++) {
      if (frame === 600) throw new Error(`the chart was still moving after 600 frames: ${seen}`);
      await new Promise(requestAnimationFrame);
      const now = JSON.stringify([
        t.read(),
        dates,
        document.querySelector("[data-chart-day]")?.getBoundingClientRect(),
      ]);
      still = now === seen ? still + 1 : 0;
      seen = now;
    }
  },
};
(window as unknown as { t: unknown }).t = t;
