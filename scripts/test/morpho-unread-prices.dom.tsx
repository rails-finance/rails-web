// The browser entry morpho-unread-prices.test.mjs bundles: useMorphoFlows over
// the sample position, its daily store read answered by hand, and an event's
// cells under what the hook hands the cards.
import { useMemo } from "react";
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
  return new Response(JSON.stringify({ prices: blocks.map((b) => [b, 2_000]) }));
};

function Cells() {
  cells = useMorphoCells(dataOf(owing), { blockNumber: owing.blockNumber }, owing.flows);
  return null;
}

function Page() {
  // A new object on each render, as the page hands it.
  flows = useMorphoFlows({
    wholeEvents: events,
    fetchAll: null,
    marketId: "0x1",
    chainId: 1,
    loanSymbol: "USDC",
    collSymbol: "wstETH",
    lltv: sample.position.lltv,
    open: false,
    live: null,
    series: { oracle: "0xa", collateral: "0xb", loan: "0xc" },
  });
  const { focus } = flows;
  const card = useMemo(() => <Cells />, []);
  return <FlowFocusContext.Provider value={focus}>{card}</FlowFocusContext.Provider>;
}

(window as unknown as { t: unknown }).t = {
  mount: () => flushSync(() => createRoot(document.getElementById("root")!).render(<Page />)),
  answers: (s: number) => void (status = s),
  again: () => flushSync(() => flows.again!()),
  state: () => ({
    ...asked,
    read: flows.read,
    unread: flows.unread ?? null,
    again: flows.again != null,
    drawn: flows.timeline != null,
    debt: cells.find((c) => c.key === "debt")?.value?.after?.value ?? null,
    owed: Number(dataOf(owing).debtAfter),
  }),
};
