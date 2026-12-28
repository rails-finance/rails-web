// The browser entry whole-history-peaks.test.mjs bundles: a closed position's
// two peaks, one side held and one never, as an account that emptied and was
// opened again shows them. `probe.receipts()` answers what each registered
// receipt says.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AssetAmount } from "@/components/shared/asset-amount";
import { lifePending, roomForAllTime, wholeHistoryPeaks } from "@/components/shared/first-view/card-extras";
import { FirstView } from "@/components/shared/first-view/first-view";
import type { FirstViewSlots } from "@/components/shared/first-view/slots";
import {
  Prov,
  ProvReceiptsScope,
  provInspector,
  useReceiptRegistry,
  type Provenance,
} from "@/components/shared/provenance";

const info = (summary: string): Provenance => ({ kind: "derived", summary });
const figure = h(Prov, { info: info("Peak supply. The most it supplied."), value: "5", children: "5" });
const heads = wholeHistoryPeaks([
  {
    hook: "peak-collateral",
    label: "Peak supplied",
    value: figure,
    assetsPart: {
      label: "Peak supplied",
      side: "collateral",
      count: 2,
      list: h(Prov, { info: info("Peak supply, USDC. The most it supplied."), value: "7", children: "7" }),
      peak: { total: { usd: 9, info: info("Peak value, supplied."), at: "1 Jan 2025" } },
      besides: [],
    },
  },
  { hook: "peak-debt", label: "Peak debt", value: "—" },
]);
// A figure registers its receipt only while the inspector is armed.
provInspector.getArmed = () => true;
let registry: ReturnType<typeof useReceiptRegistry>;
function Page() {
  registry = useReceiptRegistry();
  return h(ProvReceiptsScope, {
    registry,
    bounds: false,
    children: heads.map((x) => h("p", { key: x.hook }, x.label, x.value, x.assetsPart?.list)),
  });
}

/** An overview's headline row: its peaks read, still being read, and those of
 *  an account that was never opened again. */
const amount = (value: number, symbol: string) => h(AssetAmount, { value, symbol });
const slots: FirstViewSlots = {
  hook: "test-first-view",
  noun: "Account",
  heading: { protocol: { text: "Test", label: "Test" }, market: null, id: null, status: undefined, menu: null },
  glance: null,
  outcome: { label: "Outcome", word: "Closed", date: "1 Jan 2025", tone: "muted" },
  headlines: [
    {
      hook: "peak-collateral",
      label: "Peak collateral",
      tip: "The most.",
      value: amount(34127.45, "ETH"),
      muted: true,
    },
    { hook: "peak-debt", label: "Peak debt", tip: "The most.", value: amount(62262355.9, "USDC"), muted: true },
  ],
  figures: [],
  summaryRoom: true,
  summary:
    "This account on Compound V2 was closed on 29 Aug 2025. At its peak it supplied 34.1K ETH and owed 62.3M USDC.",
  foot: { readBlock: null, prices: { assets: [], subject: "account" }, counters: null },
  map: null,
} as unknown as FirstViewSlots;
const room = (headlines: FirstViewSlots["headlines"]) => roomForAllTime(slots.headlines, headlines);
const states = {
  reading: { ...slots, ...lifePending(slots), headlines: room(lifePending(slots).headlines) },
  reopened: {
    ...slots,
    summary: "This account on Compound V2 was closed on 29 Aug 2025, after it last started again from nothing.",
    headlines: room(wholeHistoryPeaks(slots.headlines)),
  },
  once: { ...slots, headlines: room(slots.headlines) },
};
function Overview({ of }: { of: FirstViewSlots }) {
  const scope = useReceiptRegistry();
  return h(ProvReceiptsScope, {
    registry: scope,
    bounds: false,
    children: h(FirstView, { slots: of }),
  });
}
const overviews = Object.entries(states).map(([key, of]) => h("section", { key, id: key }, h(Overview, { of })));
flushSync(() => createRoot(document.getElementById("root")!).render(h("main", null, h(Page), ...overviews)));
(window as unknown as { probe: unknown }).probe = {
  labels: heads.map((x) => [x.label, x.assetsPart?.label ?? null]),
  total: heads[0].assetsPart?.peak?.total?.info.summary,
  receipts: () => registry.getEntries().map((e) => e.info.summary),
};
