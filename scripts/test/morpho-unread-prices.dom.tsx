// The browser entry morpho-unread-prices.test.mjs bundles: useMorphoFlows over
// the sample position, its daily store read answered by hand, and an event's
// cells under what the hook hands the cards.
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { useMorphoCells } from "@/components/protocol/morpho/morpho-cells";
import { useMorphoFlows } from "@/hooks/useMorphoFlows";
import type { BaseActivityEvent, MorphoContext } from "@/lib/shared/types/event-shape";
import sample from "../fixtures/morpho-position-page/sample.json";

const events = sample.timeline.events as unknown as BaseActivityEvent[];
const dataOf = (e: BaseActivityEvent) => e.context!.data as MorphoContext;
const owing = events.findLast((e) => Number(dataOf(e).debtAfter) > 0)!;
const asked = { store: 0, blocks: 0 };
let status = 502;
const SERIES = { oracle: "0xa", collateral: "0xb", loan: "0xc" };
type Given = {
  series: typeof SERIES | "reading" | "unread";
  loan: string | null;
  events: BaseActivityEvent[];
  settled?: boolean;
};
let given: (g: Partial<Given>) => void;
let first: Partial<Given> = {};
let searched = 0;
let blocksStatus = 200;
let hold: Promise<void> | null = null;
let release = () => {};
const reads: string[] = [];
let flows: ReturnType<typeof useMorphoFlows>;
let cells: ReturnType<typeof useMorphoCells>;

window.fetch = async (input) => {
  const url = new URL(String(input), "http://x");
  if (url.pathname === "/api/prices/daily") {
    asked.store++;
    return new Response(JSON.stringify({ series: {} }), { status });
  }
  const blocks = url.searchParams.get("blocks")!.split(",").map(Number);
  asked.blocks += blocks.length;
  await hold;
  if (blocksStatus !== 200) return new Response("", { status: blocksStatus });
  return new Response(JSON.stringify({ prices: blocks.map((b) => [b, 2_000]) }));
};

function Cells() {
  cells = useMorphoCells(dataOf(owing), { blockNumber: owing.blockNumber }, owing.flows);
  return null;
}

function Page() {
  const [g, setG] = useState<Given>({ series: SERIES, loan: "USDC", events, ...first });
  given = (next) => setG((was) => ({ ...was, ...next }));
  // A new object on each render, as the page hands it.
  flows = useMorphoFlows({
    wholeEvents: g.events,
    fetchAll: null,
    marketId: "0x1",
    chainId: 1,
    loanSymbol: g.loan,
    collSymbol: "wstETH",
    lltv: sample.position.lltv,
    open: g.settled != null,
    live: null,
    liveSettled: g.settled,
    series: g.series,
    seriesAgain: () => void searched++,
  });
  reads.push(flows.read);
  const { focus } = flows;
  const card = useMemo(() => <Cells />, []);
  return <FlowFocusContext.Provider value={focus}>{card}</FlowFocusContext.Provider>;
}

(window as unknown as { t: unknown }).t = {
  /** Before the mount: the position's tokens not in, or its oracle not found. */
  first: (series: "reading" | "unread") =>
    void (first = { series, loan: series === "reading" ? null : "USDC", events: events.slice(0, -1) }),
  /** An open position whose live read is out, then answered with nothing. */
  open: () => void (first = { settled: false }),
  settles: (settled = true) => flushSync(() => given({ settled })),
  /** The tokens and the oracle in. */
  known: () => flushSync(() => given({ series: SERIES, loan: "USDC" })),
  /** One more event, a day after the last. */
  arrives: () => flushSync(() => given({ events })),
  mount: () => flushSync(() => createRoot(document.getElementById("root")!).render(<Page />)),
  answers: (s: number) => void (status = s),
  again: () => flushSync(() => flows.again!()),
  /** The chain's answers: their status, and whether they wait for `release`. */
  blocks: (s: number) => void (blocksStatus = s),
  hold: () => void (hold = new Promise((r) => (release = r))),
  release: () => release(),
  reads: () => reads.splice(0),
  state: () => ({
    ...asked,
    searched,
    read: flows.read,
    unread: flows.unread ?? null,
    again: flows.again != null,
    drawn: flows.timeline != null,
    rows: flows.timeline?.days.at(-1)?.events ?? 0,
    nowUnread: flows.facts?.nowUnread ?? null,
    unreadDays: flows.facts?.unreadDays ?? null,
    debt: cells.find((c) => c.key === "debt")?.value?.after?.value ?? null,
    owed: Number(dataOf(owing).debtAfter),
  }),
};
