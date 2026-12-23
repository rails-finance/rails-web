// The browser entry position-reads.test.mjs bundles: `useFlowsHealth` with a
// reader that records what it is asked, the opened MakerDAO card's own
// transaction, and the BOLD price's refresh.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useFlowsHealth, type HealthReader } from "@/hooks/useFlowsHealth";
import { useBoldPrice } from "@/lib/liquity-v2/use-bold-price";
import { ownContextTx } from "@/lib/makerdao/vault-history";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";

const DAY = 86_400;
const asked: number[] = [];
const reader: HealthReader = { key: "test", load: async (e) => (asked.push(e.blockNumber), null) };
const events = [10, 20, 30].map((b, i) => ({ blockNumber: b, timestamp: 1_700_000_000 + i * DAY }));
const timeline = { dailyPrices: { "0xweth": [[19_675, 2000]] } } as unknown as FlowTimeline;
const source = {} as Parameters<typeof useFlowsHealth>[1]["source"];

function Health({ chartsShown }: { chartsShown?: boolean }) {
  useFlowsHealth(timeline, { reader, source, events, liveHf: null, chartsShown });
  return null;
}
function Bold() {
  return h("i", { id: "bold" }, useBoldPrice().state);
}

let root: ReturnType<typeof createRoot> | null = null;
(window as unknown as { t: unknown }).t = {
  health(chartsShown?: boolean) {
    root ??= createRoot(document.getElementById("root")!);
    flushSync(() => root!.render(h(Health, { chartsShown })));
    return [...asked];
  },
  bold() {
    createRoot(document.getElementById("root")!).render(h(Bold));
  },
  makerTx(types: string[] | null) {
    const rows = types?.map((eventType) => ({ context: { data: { eventType } } }));
    return ownContextTx("0xtx", rows as unknown as Parameters<typeof ownContextTx>[1]);
  },
};
