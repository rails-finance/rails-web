// The browser entry wallet-header-asks.test.mjs bundles: the heading of a
// wallet's page in one protocol, inside the app router's contexts.
// `probe.render(name)` draws one case, and `probe.page(name, pendle)` first the
// page of that wallet with no protocol to draw, which has read Pendle;
// `probe.waits` holds the limits asked for.
import { createElement as h, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { WalletProtocolHeader } from "@/components/wallet/wallet-header";
import { WalletView } from "@/components/wallet/wallet-view";
import type { PendleHeld } from "@/lib/wallet/elsewhere";
import type { WalletCountsPosition } from "@/lib/wallet/summary-counts";

const router = {
  back() {},
  forward() {},
  refresh() {},
  hmrRefresh() {},
  push() {},
  replace() {},
  prefetch() {},
};
const wallet = (digit: string) => `0x${digit.repeat(40)}`;
const held: WalletCountsPosition[] = [
  { chain: "ethereum", family: "aave-v3", positionId: "1", status: "open", href: `/ethereum/aave-v3/${wallet("1")}` },
];

// A wallet each, since a page asks once per wallet.
const CASES: Record<string, { address: string; positions: WalletCountsPosition[]; asks?: boolean; failed?: boolean }> =
  {
    held: { address: wallet("1"), positions: held },
    none: { address: wallet("2"), positions: [] },
    named: { address: wallet("3"), positions: held, asks: true },
    failed: { address: wallet("4"), positions: [], failed: true },
    slow: { address: wallet("5"), positions: held },
    read: { address: wallet("6"), positions: held },
  };

const waits: number[] = [];
const timeout = AbortSignal.timeout.bind(AbortSignal);
AbortSignal.timeout = (ms) => {
  waits.push(ms);
  return timeout(ms);
};

const bare = (address: string, pendle: PendleHeld) =>
  h(WalletView, {
    address,
    ensName: null,
    read: { address, positions: [], families: [], total: 0, readAt: 1, serverMs: 1, ms: 1, held: [], trail: [] },
    cow: Promise.resolve({ entry: null, failed: false }),
    pendle: Promise.resolve(pendle),
    liquidity: Promise.resolve({ ms: 1, positions: [], sources: [] }),
    notRead: [],
    back: null,
    kinds: [],
  });

const root = createRoot(document.getElementById("root")!);
const draw = (address: string, child: ReactNode) =>
  flushSync(() =>
    root.render(
      h(
        AppRouterContext.Provider,
        { value: router as never },
        h(
          PathnameContext.Provider,
          { value: `/wallet/${address}` },
          h(SearchParamsContext.Provider, { value: new URLSearchParams("protocol=aave-v3") as never }, child),
        ),
      ),
    ),
  );
(window as unknown as { probe: unknown }).probe = {
  waits,
  render(name: string) {
    const { address, positions, asks, failed } = CASES[name];
    draw(
      address,
      h(WalletProtocolHeader, {
        key: name,
        address,
        ensName: null,
        searchedName: null,
        searchedTag: null,
        positions,
        protocol: { name: "Aave V3", icon: "aave-v3" },
        counted: failed ? null : positions,
        path: `/wallet/${address}?protocol=aave-v3`,
        asks,
      }),
    );
  },
  page(name: string, pendle: PendleHeld) {
    draw(CASES[name].address, bare(CASES[name].address, pendle));
  },
};
