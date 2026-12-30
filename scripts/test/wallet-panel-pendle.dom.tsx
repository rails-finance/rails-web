// The browser entry wallet-panel-pendle.test.mjs bundles: the panel's rows for one
// wallet, with no protocol above them. `probe.render(address, kept)` draws them;
// `kept` is a Pendle answer the page has read already.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { ElsewhereRows, keepPendle } from "@/components/shared/elsewhere-rows";
import type { PendleHeld } from "@/lib/wallet/elsewhere";

const none = () => {};
const router = {
  back: none,
  forward: none,
  refresh: none,
  hmrRefresh: none,
  push: none,
  replace: none,
  prefetch: none,
};
const root = createRoot(document.getElementById("root")!);
(window as unknown as { probe: unknown }).probe = {
  render(address: string, kept?: PendleHeld) {
    if (kept) keepPendle(address, Promise.resolve(kept));
    flushSync(() =>
      root.render(
        h(
          AppRouterContext.Provider,
          { value: router as never },
          h(ElsewhereRows, { key: address, address, close: none, missing: [], askMissing: none, alone: true }),
        ),
      ),
    );
  },
};
