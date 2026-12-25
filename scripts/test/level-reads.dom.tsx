// The browser entry level-reads.test.mjs bundles: `useFlowsHealth` with a
// reader asked in groups, under the price chart's heading, its answers and the
// blocks that miss set by the test.
import { createElement as h, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { FlowsLevelReadsContext, FlowsLevelsAskContext } from "@/components/shared/flows-charts-shown";
import { PriceLinesHeading } from "@/components/shared/lifetime-flows-combined";
import { useFlowsHealth, type HealthReader } from "@/hooks/useFlowsHealth";
import { useLevelsAsked, usePriceLevels } from "@/hooks/usePriceLevels";
import { ctokenHealthReader } from "@/lib/shared/ctoken-health";
import { levelsRead } from "@/lib/shared/health-read-gate";
import type { FlowPriceSeries } from "@/lib/shared/flows-price";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";

const FIRST = 20_000;
const DAYS = 24;
const events = Array.from({ length: DAYS }, (_, i) => ({ blockNumber: 1000 + i, timestamp: (FIRST + i) * 86_400 + 9 }));
const timeline = {
  days: events.map((_, i) => ({
    day: FIRST + i,
    balances: [
      { side: "collateral", asset: "eth", amount: 10 },
      { side: "debt", asset: "dai", amount: 5000 },
    ],
  })),
  dailyPrices: { eth: [[FIRST, 2000]], dai: [[FIRST, 1]] },
  today: FIRST + DAYS - 1,
} as unknown as FlowTimeline;
const source = { oracle: "the oracle", pool: "the pool", chain: 1 };
const series = {
  key: "eth",
  asset: { symbol: "ETH", chain: 1 },
  points: [[FIRST, 2000, 1]],
  side: "collateral",
  unitLabel: "USD",
} as unknown as FlowPriceSeries;

const failing = new Set<number>();
// Refused for good; answered with nothing the family takes.
const refused = new Set<number>();
const unusable = new Set<number>();
const urls: string[] = [];
let answers: (() => void)[] = [];
let ended = 0;
window.fetch = (async (url: string, init?: RequestInit) => {
  urls.push(url);
  await new Promise<void>((go, no) => {
    answers.push(go);
    init?.signal?.addEventListener("abort", () => {
      ended++;
      no(new Error("aborted"));
    });
  });
  const blocks = new URL(url, "http://x").searchParams.get("blocks")!.split(",").map(Number);
  const reads = Object.fromEntries(
    blocks.map((b) => [
      b,
      failing.has(b) || refused.has(b) ? null : unusable.has(b) ? {} : { block: b, factors: { eth: 0.8, dai: 0 } },
    ]),
  );
  return { ok: true, json: async () => ({ reads, refused: blocks.filter((b) => refused.has(b)).map(String) }) };
}) as unknown as typeof fetch;

let drawn: FlowTimeline | null = null;
let renders = 0;
let root: ReturnType<typeof createRoot> | null = null;
function Page({ wallet }: { wallet: string }) {
  const asking = useLevelsAsked();
  const reader = useMemo<HealthReader | null>(
    () => ctokenHealthReader("compound-v2", wallet, ["eth", "dai"]),
    [wallet],
  );
  const t = useFlowsHealth(timeline, { reader, source, events, liveHf: null, chartsShown: asking.asked });
  if (t !== drawn) renders++;
  drawn = t;
  const levels = usePriceLevels(asking, levelsRead({ timeline: t }));
  const level = t?.priceMarks?.eth?.level;
  const s = level ? { ...series, level } : series;
  return h(
    FlowsLevelsAskContext.Provider,
    { value: levels },
    h(
      FlowsLevelReadsContext.Provider,
      { value: t?.levelReads ?? null },
      h(PriceLinesHeading, {
        series: [s],
        selected: s,
        onPick: () => {},
        day: FIRST,
        gapDays: 30,
        levelOn: true,
        onLevel: () => {},
      }),
    ),
  );
}
(window as unknown as { t: unknown }).t = {
  mount(blocks: number[], never: number[] = [], odd: number[] = []) {
    for (const b of blocks) failing.add(b);
    for (const b of never) refused.add(b);
    for (const b of odd) unusable.add(b);
    root = createRoot(document.getElementById("root")!);
    flushSync(() => root!.render(h("section", null, h(Page, { key: "a", wallet: "0xA1" }))));
  },
  /** The page of another wallet in this one's place. */
  another: () => flushSync(() => root!.render(h("section", null, h(Page, { key: "b", wallet: "0xB2" })))),
  /** Requests ended before their answer. */
  ended: () => ended,
  mend: () => failing.clear(),
  /** Let the request that waits be answered. */
  answer() {
    const go = answers;
    answers = [];
    for (const f of go) f();
    return go.length;
  },
  urls: () => urls.map((u) => new URL(u, "http://x").searchParams.get("blocks")!.split(",").map(Number)),
  /** How often the chart was handed another timeline. */
  redrawn: () => renders,
  /** The days with a level, counted from the first event's. */
  days: () => drawn?.priceMarks?.eth?.level?.points.map((p) => p[0] - FIRST) ?? null,
};
