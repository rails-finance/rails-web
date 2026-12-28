// The browser entry unread-pages.test.mjs bundles: a saved position page of
// Morpho, Compound V2 or SparkLend, its live read as the test gives it.
import { createElement as h, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MorphoPositionView from "@/app/(app)/ethereum/morpho/[positionId]/position-view";
import CompoundV2PositionView from "@/app/(app)/ethereum/compound-v2/[wallet]/position-view";
import SparkPositionDetail from "@/app/(app)/ethereum/spark/[wallet]/position-view";
import { lastFigure, ScrubberMark } from "@/components/shared/lifetime-flows-lw";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { PositionCardStripProvider, useProtocolRowWords } from "@/components/shared/position-card-strip";
import { provInspector, ReceiptRegistry } from "@/components/shared/provenance";
import morpho from "../fixtures/morpho-position-page/sample.json";
import compound from "../fixtures/compound-v2-position-page/sample.json";
import spark from "../fixtures/spark-position-page/sample.json";
import AaveV3PositionDetail from "@/app/(app)/ethereum/aave-v3/[wallet]/position-view";
import aave from "../fixtures/aave-v3-position-page/sample.json";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

// A figure registers its receipt only while the inspector is armed.
provInspector.getArmed = () => true;
/** Every registry of receipts the page has filled. */
const registries = new Set<ReceiptRegistry>();
const proto = ReceiptRegistry.prototype as Any;
const emit = proto.emit;
proto.emit = function () {
  registries.add(this);
  return emit.call(this);
};
/** As JSON, a figure that is not a number reading NaN where JSON writes null. */
const text = (x: unknown) =>
  JSON.stringify(x, (_, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v));
/** Each cursor dot drawn, its pane and colour: the one shape filled at that radius. */
const dots: { canvas: HTMLCanvasElement; color: string }[] = [];
const paint = CanvasRenderingContext2D.prototype as Any;
const { arc, fill } = paint;
paint.arc = function (x: number, y: number, r: number, ...rest: Any[]) {
  this.dotAsked = r === 3.5;
  return arc.call(this, x, y, r, ...rest);
};
paint.fill = function (...a: Any[]) {
  if (this.dotAsked) dots.push({ canvas: this.canvas, color: this.fillStyle });
  this.dotAsked = false;
  return fill.apply(this, a);
};
const copied: string[] = [];
Object.defineProperty(navigator, "clipboard", {
  value: { writeText: async (s: string) => void copied.push(s) },
});

const seed = (x: Any) => ({
  initialEvents: x.timeline.events,
  initialCutoffBlock: x.timeline.cutoffBlock ?? null,
  initialOpening: null,
  initialGrouped: null,
});
/** Whether the page knows the history is too long to load, and the event whose
 *  page it is. */
interface Long {
  tooLong?: boolean;
  eventId?: string;
  /** SparkLend's row stands at the event before its last, a borrow of 12,000
   *  USDS, which its balances then leave out. */
  behind?: boolean;
}
const beforeLastBorrow = (row: Any, events: Any[]) => {
  const [before, last] = events.slice(-2);
  const owed = last.context.data.debtBefore;
  return {
    ...row,
    lastBlockNumber: before.blockNumber,
    borrows: row.borrows.map((r: Any) => ({ ...r, amount: Number(owed), amountRaw: last.context.data.raw.debtBefore })),
  };
};
const lendingSeed = (events: Any[], { tooLong }: Long) => ({
  events,
  cutoffBlock: null,
  opening: null,
  grouped: null,
  positionsFailed: false,
  place: null,
  whole: null,
  earlier: null,
  sinceZero: null,
  lastLife: null,
  tooLong: tooLong ?? false,
});
const FAMILIES: Record<string, { sample: Any; key: string; page: (chain: Any, long: Long) => ReactNode }> = {
  morpho: {
    sample: morpho,
    key: "positionId",
    page: (chain) =>
      h(MorphoPositionView, {
        ...seed(morpho),
        positionId: morpho.positionId,
        initialPosition: morpho.position,
        marketOracle: null,
        fixture: { chain, prices: morpho.prices },
      } as Any),
  },
  "compound-v2": {
    sample: compound,
    key: "wallet",
    page: (chain, { tooLong }) =>
      h(CompoundV2PositionView, {
        tooLong,
        ...seed(compound),
        wallet: compound.wallet,
        initialPosition: compound.position,
        fixtureChain: chain,
        fixturePrices: compound.prices,
      } as Any),
  },
  spark: {
    sample: spark,
    key: "wallet",
    page: (chain, long) =>
      h(SparkPositionDetail, {
        seed: lendingSeed(spark.timeline.events, long),
        wallet: spark.wallet,
        initialPosition: long.behind
          ? beforeLastBorrow(spark.positions.data[0], spark.timeline.events)
          : spark.positions.data[0],
        fixtureChain: chain,
        fixtureFlows: spark.flows,
      } as Any),
  },
  "aave-v3": {
    sample: aave,
    key: "wallet",
    page: (chain, long) =>
      h(AaveV3PositionDetail, {
        seed: lendingSeed(aave.timeline.events, long),
        wallet: aave.wallet,
        market: aave.market as Any,
        initialPosition: (aave as Any).positions.rows[0],
        fixtureChain: chain,
        fixtureFlows: aave.flows,
      } as Any),
  },
};

/** The heading's menu, which the app's top bar draws; it holds the exports. */
const Menu = () => h("div", { id: "menu", className: "relative z-50" }, useProtocolRowWords()?.menu);

(window as unknown as { t: unknown }).t = {
  /** The family's saved page; `chain`: "read", "refused", or Compound V2's
   *  answer with one supplied market's balance not read. */
  mount(family: string, read: "read" | "refused" | "balance", long: Long = {}) {
    const { sample, key, page } = FAMILIES[family];
    const id = sample[key];
    const chain =
      read === "refused"
        ? null
        : read === "read"
          ? sample.chain
          : {
              ...sample.chain,
              collateralValueUsd: null,
              collateralCapacityUsd: null,
              healthReplica: null,
              markets: sample.chain.markets.map((m: Any, i: number, all: Any[]) =>
                i === all.findIndex((x) => x.supplyUnderlying > 0)
                  ? { ...m, ctokenBalanceRaw: null, supplyUnderlying: null }
                  : m,
              ),
            };
    const wrap = [
      [AppRouterContext, router],
      [PathnameContext, `/ethereum/${family}/${id}${long.eventId ? `/event/${long.eventId}` : ""}`],
      [SearchParamsContext, new URLSearchParams("fixture=sample")],
      [PathParamsContext, { [key]: id, ...(long.eventId ? { eventId: long.eventId } : {}) }],
    ] as const;
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        wrap.reduceRight<ReactNode>(
          (child, [C, value]) => h((C as Any).Provider, { value }, child),
          h(PageFixtureProvider, {
            value: { name: "sample" },
            children: h(PositionCardStripProvider, {
              children: [h(Menu, { key: 0 }), h("div", { key: 1 }, page(chain, long))],
            }),
          }),
        ),
      ),
    );
  },
  receipts: () =>
    [...registries].flatMap((r) => r.getEntries().map(({ info, value, display }) => text({ info, value, display }))),
  copied: () => copied,
  /** A mark over a side with no figure at all, one placed at its last figure
   *  and one with a figure: their heights, and the dots drawn. */
  mark() {
    const drawn: string[] = [];
    let heights: (number | null)[] = [];
    const context = {
      fillRect() {},
      beginPath() {},
      arc() {},
      stroke() {},
      fill() {
        drawn.push((this as Any).fillStyle);
      },
    };
    const mark = new ScrubberMark({
      grid: { start: 0, step: 86_400, count: 3, t1: 3 * 86_400 },
      ts: 86_400,
      colors: { fg: "", bg: "", after: "", ground: "", shade: "" },
    } as Any);
    mark.attached({
      requestUpdate() {},
      chart: { timeScale: () => ({ logicalToCoordinate: (l: number) => l * 10 }) },
    } as Any);
    const series = { priceToCoordinate: () => 40 } as Any;
    mark.dots = [
      { series, value: null, color: "none", bare: true },
      { series, value: 5, color: "last", bare: true },
      { series, value: 5, color: "shown" },
    ];
    mark.onDots = (ys) => void (heights = ys);
    const target = { useMediaCoordinateSpace: (f: Any) => f({ context, mediaSize: { width: 100, height: 96 } }) };
    mark
      .paneViews()[1]
      .renderer()!
      .draw(target as Any);
    return { heights, drawn };
  },
  /** A side's last figure by the last day of the values given, one a day. */
  last: (debt: (number | null)[]) =>
    lastFigure({ points: debt.map((d, i) => ({ to: i, debt: d })) } as Any, "debt", debt.length - 1),
  /** The colours of the dots drawn in the value pane, the first of the chart. */
  dots: () => {
    const top = document.querySelector('[data-flow-scale-labels="value"]')!.getBoundingClientRect().top;
    const here = dots.filter((d) => Math.abs(d.canvas.getBoundingClientRect().top - top) < 4);
    return [...new Set(here.map((d) => d.color))];
  },
  /** The page's text, seen and hidden, with what a screen reader hears. */
  text: () =>
    [
      document.getElementById("root")!.textContent,
      ...[...document.querySelectorAll("[aria-label],[title],[aria-valuetext]")].flatMap((e) =>
        ["aria-label", "title", "aria-valuetext"].map((a) => e.getAttribute(a) ?? ""),
      ),
    ].join("\n"),
};
