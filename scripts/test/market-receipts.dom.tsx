// The browser entry market-receipts.test.mjs bundles: a market page drawn from
// the answers the test serves or hands it, and every receipt it registers.
import { createElement as h, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { provInspector, ReceiptRegistry } from "@/components/shared/provenance";
import { AaveMarketPage } from "@/lib/aave-family/product";
import { AaveReservePage } from "@/lib/aave-family/reserve";
import { aaveMarketConfig } from "@/lib/shared/aave-market-configs";
import { AaveV4SpokePage } from "@/lib/aave-v4/product";
import { AaveV4ReservePage } from "@/lib/aave-v4/reserve";
import { V4_ETHEREUM } from "@/lib/aave-v4/markets";
import { AaveV4HubsPage } from "@/components/protocol/aave-v4/aave-v4-hubs-page";
import { MaplePoolsView } from "@/components/protocol/maple/maple-pools-view";
import { MaplePoolStatsBand } from "@/components/protocol/maple/maple-pool-stats-band";
import { LidoLendMarketView } from "@/components/protocol/lido-lend/lido-lend-market-view";
import { protocolForSession } from "@/lib/shared/protocols";
import { DIFFERENCE_NOTE } from "@/lib/utils/format";
import type { MaplePoolState } from "@/lib/sources/chain/maple-pool-state";
import type { LidoLendMarketPage } from "@/lib/lido-lend/page-data";

// A figure registers its receipt only while the inspector is armed.
provInspector.getArmed = () => true;
/** Every registry a page's sections have put a receipt in. */
const registries = new Set<ReceiptRegistry>();
const shared = ReceiptRegistry.prototype as unknown as { emit(): void };
const emit = shared.emit;
shared.emit = function (this: ReceiptRegistry) {
  registries.add(this);
  emit.call(this);
};

const PAGES: Record<string, (data: unknown) => ReactNode> = {
  "aave market": () => h(AaveMarketPage, { market: aaveMarketConfig("aave-v3") }),
  "aave reserve": (asset) => h(AaveReservePage, { marketKey: "aave-v3", asset: asset as string }),
  "aave-v4 spoke": () => h(AaveV4SpokePage, { d: V4_ETHEREUM, slug: "main" }),
  "aave-v4 reserve": (asset) => h(AaveV4ReservePage, { chain: "ethereum", slug: "main", asset: asset as string }),
  "aave-v4 hubs": () => h(AaveV4HubsPage, { d: V4_ETHEREUM }),
  "maple pools": (pools) => h(MaplePoolsView, { pools: pools as MaplePoolState[] }),
  "maple band": (pools) =>
    h(MaplePoolStatsBand, {
      poolState: Object.fromEntries((pools as MaplePoolState[]).map((p) => [p.pool, p])),
    }),
  "lido-lend market": (data) =>
    h(LidoLendMarketView, {
      data: data as LidoLendMarketPage,
      protocol: protocolForSession("lido-lend")!,
    }),
};

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

(window as unknown as { t: unknown }).t = {
  mount(page: string, data: unknown) {
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(
          AppRouterContext.Provider,
          { value: router as never },
          h(
            PathnameContext.Provider,
            { value: "/" },
            h(
              SearchParamsContext.Provider,
              { value: new URLSearchParams() as never },
              h(
                PathParamsContext.Provider,
                { value: {} },
                h(PageFixtureProvider, { value: { name: "market-receipts" }, children: PAGES[page](data) }),
              ),
            ),
          ),
        ),
      ),
    );
  },
  receipts: () =>
    [...registries]
      .flatMap((r) => r.getEntries())
      .filter((e) => e.el?.isConnected)
      .map((e) => ({
        shown: e.display,
        states: e.value,
        echo: !!e.echo,
        approximate: e.info.summary.includes(DIFFERENCE_NOTE),
      })),
};
