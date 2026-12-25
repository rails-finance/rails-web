// The browser entry leave-reads.test.mjs bundles: a page's grouped reads on
// Liquity V1, Frankencoin and LlamaLend, every request held until the test
// answers it, with another account's page put in the first one's place.
import { createElement as h, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useFrankencoinFlows } from "@/hooks/useFrankencoinFlows";
import { useLeaveSignal } from "@/hooks/useLeaveSignal";
import { useLlamalendFlows } from "@/hooks/useLlamalendFlows";
import { useLiquityV1EventReads } from "@/lib/liquity-v1/use-event-read";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import sample from "../fixtures/llamalend-position-page/sample.json";

const EVENTS = 30;
const hash = (n: number) => `0x${String(n).padStart(64, "0")}`;
const wallets = { a: `0x${"a".repeat(40)}`, b: `0x${"b".repeat(40)}` };
type Who = keyof typeof wallets;

const rowsOf = (who: Who, context: (n: number) => unknown): BaseActivityEvent[] =>
  Array.from({ length: EVENTS }, (_, i) => {
    const n = (who === "a" ? 1000 : 2000) + i;
    return {
      id: `mint:${hash(n)}:${i}`,
      txHash: hash(n),
      blockNumber: n,
      timestamp: 1_700_000_000 + i * 86_400,
      flows: [],
      context: context(n),
    } as unknown as BaseActivityEvent;
  });

function Liquity({ who }: { who: Who }) {
  const rows = useMemo(() => rowsOf(who, () => ({ protocol: "liquity-v1", data: {} })), [who]);
  const txs = useMemo(() => rows.map((e) => e.txHash as string), [rows]);
  useLiquityV1EventReads(txs, wallets[who], rows);
  return null;
}

function Frankencoin({ who }: { who: Who }) {
  const rows = useMemo(
    () =>
      rowsOf(who, (n) => ({
        protocol: "frankencoin",
        data: { eventType: "mint", position: wallets[who], minted: String(n + 1), mintedBefore: String(n) },
      })),
    [who],
  );
  useFrankencoinFlows({
    wholeEvents: rows,
    fetchAll: null,
    prepare: (e) => e,
    preparing: false,
    collSymbol: "WETH",
    open: true,
    live: null,
    liveSettled: true,
  });
  return null;
}

function Llamalend({ who }: { who: Who }) {
  const rows = useMemo(() => {
    const { data } = sample.timeline.events[0].context;
    const raw = Object.fromEntries(Object.entries(data.raw).filter(([k]) => !/AtBlock$|Before$/.test(k)));
    return rowsOf(who, () => ({ protocol: "llamalend", data: { ...data, raw } }));
  }, [who]);
  useLlamalendFlows({
    controller: `0x${"c".repeat(40)}`,
    user: wallets[who],
    wholeEvents: rows,
    fetchAll: null,
    collSymbol: "WETH",
    debtSymbol: "crvUSD",
    open: true,
    live: null,
    liveSettled: true,
    band: null,
    chartsShown: false,
  });
  return null;
}
const PAGES = { "liquity-v1": Liquity, frankencoin: Frankencoin, llamalend: Llamalend };

const urls: string[] = [];
let ended = 0;
window.fetch = ((url: string, init?: RequestInit) => {
  if (!url.includes("blocks=")) return Promise.reject(new Error("not a grouped read"));
  urls.push(url);
  return new Promise((_, no) =>
    init?.signal?.addEventListener("abort", () => {
      ended++;
      no(new Error("aborted"));
    }),
  );
}) as unknown as typeof fetch;

/** How often the signal of a page's reads was replaced as its props changed. */
const signals = new Set<AbortSignal>();
function Signal({ reads }: { reads: string }) {
  const stop = useLeaveSignal(reads);
  // Read after the hook's effect has run.
  setTimeout(() => stop.current && signals.add(stop.current));
  return null;
}

const root = createRoot(document.getElementById("root")!);
(window as unknown as { t: unknown }).t = {
  show: (family: keyof typeof PAGES, who: Who) => flushSync(() => root.render(h(PAGES[family], { key: who, who }))),
  /** The same page handed the other account, without a remount. */
  hand: (family: keyof typeof PAGES, who: Who) => flushSync(() => root.render(h(PAGES[family], { key: "one", who }))),
  signal: (reads: string) => flushSync(() => root.render(h(Signal, { reads }))),
  signals: () => ({ made: signals.size, ended: [...signals].filter((s) => s.aborted).length }),
  leave: () => flushSync(() => root.render(null)),
  urls: () => urls,
  ended: () => ended,
};
