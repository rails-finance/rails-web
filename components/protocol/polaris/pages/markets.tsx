// Polaris protocol view (/sepolia/polaris/markets) — the two markets side by
// side, read live at one Sepolia head block plus the index's replayed book.
// Server-rendered: a read-only aggregate with no interactivity to hydrate for,
// so the first paint carries real figures.
//
// The static `markets` segment sits beside the [market]/[id] route — Next
// resolves static before dynamic, and neither market is literally "markets".

import { PolarisMarketsView, PolarisMarketsStamp } from "@/components/protocol/polaris/polaris-markets-view";
import { SubPageHeader } from "@/components/shared/sub-page-header";
import { polarisModal } from "@/lib/polaris/event-templates";
import { loadPolarisMarketsFromChain } from "@/lib/sources/chain/polaris-position";
import { loadPolarisBook } from "@/lib/sources/api/polaris-book";
import { protocolForHref } from "@/lib/shared/protocols";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { openPage } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

export const marketsPage = (record: PolarisDeployment | null) =>
  openPage<object>(record, (d) => {
    const metadata = {
      title: "Polaris markets",
      description:
        "Polaris's two Sepolia markets side by side: collateral and debt, the algorithmic rate in force, mode and reserve ratio, the Earn Pools, and the price legs the protocol values pETH with.",
    };

    const PROTOCOL = protocolForHref(d.basePath)!;

    async function Page() {
      const [chain, book] = await Promise.all([loadPolarisMarketsFromChain(d), loadPolarisBook(d)]);
      return (
        <div className="min-h-screen">
          <div className="py-8">
            <SubPageHeader
              protocol={PROTOCOL}
              title="Markets"
              learnMore={polarisModal("market")}
              stamp={<PolarisMarketsStamp chain={chain} />}
            />
            {/* data-skel-section feeds the skeleton memory layer, so ./loading.tsx
            paints this region at the height it was last measured at. */}
            <div data-skel-section="page-table">
              <PolarisMarketsView deployment={d} chain={chain} book={book} />
            </div>
            <ProvInspectorLayer />
          </div>
        </div>
      );
    }

    return {
      generateMetadata: () => metadata,
      Page,
    };
  });
