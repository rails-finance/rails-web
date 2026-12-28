// The browser entry lido-history.test.mjs bundles: the wallet's history from
// the sample fixture (scripts/fixtures/lido-history/sample.json) inside the
// app router's contexts, its cards collapsed as the list draws them.
// `probe.arm()` arms the page inspector; after a pick, `probe.receipts()`
// answers the picked card registry's entries (label, value, symbol), so the
// test can count the receipts one figure registers.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { useLidoTimeline } from "@/components/protocol/lido/lido-history";
import { provInspector, receiptLabel } from "@/components/shared/provenance";
import type { LidoHistoryRead } from "@/lib/lido/history";
import sample from "../fixtures/lido-history/sample.json";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

const wallet = sample.address;
const read = sample.history as unknown as LidoHistoryRead;

const Rows = () => h(ChainTruthTimeline, useLidoTimeline({ wallet, read }));

const root = createRoot(document.getElementById("root")!);
flushSync(() =>
  root.render(
    h(
      AppRouterContext.Provider,
      { value: router as never },
      h(
        PathnameContext.Provider,
        { value: `/ethereum/lido/${wallet}` },
        h(
          SearchParamsContext.Provider,
          { value: new URLSearchParams() as never },
          h(PathParamsContext.Provider, { value: { wallet } }, h(Rows)),
        ),
      ),
    ),
  ),
);

(window as unknown as { probe: unknown }).probe = {
  arm() {
    provInspector.setArmed(true);
  },
  receipts() {
    const pin = provInspector.getPin();
    if (!pin) return null;
    return pin.registry.getEntries().map((e) => ({ label: receiptLabel(e.info), value: e.value, symbol: e.symbol }));
  },
};
