// The browser entry position-reads.test.mjs bundles: `useFlowsHealth` with a
// reader that records what it is asked, the opened MakerDAO card's own
// transaction, and the BOLD price's refresh.
import { createElement as h, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useFlowsHealth, type HealthReader } from "@/hooks/useFlowsHealth";
import { useBoldPrice } from "@/lib/liquity-v2/use-bold-price";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { HolderFactsProvider } from "@/components/shared/holder-facts";
import { useHolderLabel } from "@/lib/shared/use-holder-label";
import type { HolderFacts } from "@/lib/shared/holder-facts";
import { loadLlamalendEventState, useLlamalendEventState } from "@/lib/llamalend/use-event-state";
import { useMakerMatChanges } from "@/lib/makerdao/use-chain-history";
import { ownContextTx } from "@/lib/makerdao/vault-history";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";

const DAY = 86_400;
const asked: number[] = [];
const reader: HealthReader = { key: "test", load: async (e) => (asked.push(e.blockNumber), null) };
const events = [10, 20, 30].map((b, i) => ({ blockNumber: b, timestamp: 1_700_000_000 + i * DAY }));
const timeline = { dailyPrices: { "0xweth": [[19_675, 2000]] } } as unknown as FlowTimeline;
const source = {} as Parameters<typeof useFlowsHealth>[1]["source"];

const priceless = { dailyPrices: {} } as unknown as FlowTimeline;

function Health({
  chartsShown,
  bare,
  chartsByPanel,
}: {
  chartsShown?: boolean;
  bare?: boolean;
  chartsByPanel?: boolean;
}) {
  useFlowsHealth(bare ? priceless : timeline, { reader, source, events, liveHf: null, chartsShown, chartsByPanel });
  return null;
}
function Bold() {
  return h("i", { id: "bold" }, useBoldPrice().state);
}

function Name({ address }: { address: string }) {
  return h("i", { id: "name" }, useEnsName(address) ?? "none");
}
/** The heading's name and label for an address on Ethereum. */
function Holder({ address }: { address: string }) {
  const label = useHolderLabel(address, 1);
  return h("i", { id: "holder" }, `${useEnsName(address) ?? "none"} ${label?.name ?? "none"}`);
}
const LL = { controller: "0xAA", eventType: "borrow", role: "self" } as unknown as Parameters<
  typeof useLlamalendEventState
>[0];
function LlamaCard() {
  return h("i", { id: "llama" }, useLlamalendEventState(LL, 7, "0xBB") ? "read" : "none");
}
const WHOLE = [{ from: 100, to: 900 }];
const INNER = [
  { from: 100, to: 200 },
  { from: 300, to: 900 },
];
const NONE: { from: number; to: number }[] = [];
function Mat({ inner }: { inner: boolean }) {
  const whole = useMakerMatChanges("ETH-A", WHOLE).get("100-900");
  const spans = useMakerMatChanges("ETH-A", inner ? INNER : NONE);
  const blocks = INNER.map((s) => spans.get(`${s.from}-${s.to}`)?.changes.map((c) => c.block) ?? null);
  return h("i", { id: "mat" }, JSON.stringify({ whole: whole != null, blocks }));
}

/** The page's own spans, asked for before the flows' life span. */
function MatParts({ flows }: { flows: boolean }) {
  const spans = useMakerMatChanges("ETH-A", INNER, "100-900");
  useMakerMatChanges("ETH-A", flows ? WHOLE : NONE);
  const blocks = INNER.map((s) => spans.get(`${s.from}-${s.to}`)?.changes.map((c) => c.block) ?? null);
  return h("i", { id: "mat" }, JSON.stringify(blocks));
}

/** The page's spans and the flows' one, before and after the live block is known. */
function MatLive({ to }: { to: number }) {
  const spans = useMakerMatChanges("ETH-A", INNER, `100-${to}`);
  const life = useMakerMatChanges(
    "ETH-A",
    useMemo(() => [{ from: 100, to }], [to]),
  ).get(`100-${to}`);
  const blocks = INNER.map((s) => spans.get(`${s.from}-${s.to}`)?.changes.map((c) => c.block) ?? null);
  return h("i", { id: "mat" }, JSON.stringify({ life: life?.changes.map((c) => c.block) ?? null, blocks }));
}

let root: ReturnType<typeof createRoot> | null = null;
(window as unknown as { t: unknown }).t = {
  health(chartsShown?: boolean, more: { bare?: boolean; chartsByPanel?: boolean } = {}) {
    root ??= createRoot(document.getElementById("root")!);
    flushSync(() => root!.render(h(Health, { chartsShown, ...more })));
    return [...asked];
  },
  bold() {
    createRoot(document.getElementById("root")!).render(h(Bold));
  },
  name(address: string) {
    root ??= createRoot(document.getElementById("root")!);
    root.render(h(Name, { address }));
  },
  holder(address: string, facts: HolderFacts | null) {
    root ??= createRoot(document.getElementById("root")!);
    root.render(h(HolderFactsProvider, { value: facts, children: h(Holder, { address }) }));
  },
  llamaFlowThenCard() {
    void loadLlamalendEventState("/api/chain/llamalend/event-state?controller=0xaa&user=0xbb&block=7");
    root ??= createRoot(document.getElementById("root")!);
    root.render(h(LlamaCard));
  },
  mat(inner: boolean) {
    root ??= createRoot(document.getElementById("root")!);
    root.render(h(Mat, { inner }));
  },
  matParts(flows: boolean) {
    root ??= createRoot(document.getElementById("root")!);
    root.render(h(MatParts, { flows }));
  },
  matLive(to: number) {
    root ??= createRoot(document.getElementById("root")!);
    root.render(h(MatLive, { to }));
  },
  makerTx(types: string[] | null) {
    const rows = types?.map((eventType) => ({ context: { data: { eventType } } }));
    return ownContextTx("0xtx", rows as unknown as Parameters<typeof ownContextTx>[1]);
  },
};
