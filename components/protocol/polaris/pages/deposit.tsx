// One Polaris Earn Pool deposit: /sepolia/polaris/stability-pool/<market>/<token id>
// (rails-ops TO-DO-stability-pool-deposits.md §2). The server reads the
// deposit's position row and its newest timeline rows from the index; the
// pool's getters at head stay a client read (deposit-view.tsx). A token id
// the index has no row for is a 404.

import type { Metadata } from "next";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { notFound } from "next/navigation";
import { AimGate } from "@/components/shared/aim-gate";
import { normalizeCdpId, normalizeMarket, POLARIS_CHAIN_ID, POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { polarisMarketKeys } from "@/lib/polaris/focus-keys";
import { polarisDepositHref } from "@/lib/polaris/routes";
import { loadPolarisDeposit } from "@/lib/polaris/sp-loan-page-data";
import DepositView from "@/app/(app)/sepolia/polaris/stability-pool/[market]/[id]/deposit-view";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";
import { openPage } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

interface Props {
  params: Promise<{ market: string; id: string }>;
}

export const depositPage = (record: PolarisDeployment | null) =>
  openPage<Props>(record, (d) => {
    async function generateMetadata({ params }: Props): Promise<Metadata> {
      const { market: rawMarket, id: rawId } = await params;
      const market = normalizeMarket(rawMarket);
      const id = normalizeCdpId(rawId);
      const stable = market ? POLARIS_MARKET_CONFIG[market].stable.symbol : rawMarket;
      return positionMetadata({
        session: d.session,
        subject: `#${id ?? rawId}`,
        market: `${stable} Earn Pool`,
        noun: "Deposit",
        canonicalPath:
          market && id ? polarisDepositHref(d, market, id) : `${d.basePath}/stability-pool/${rawMarket}/${rawId}`,
        description: () =>
          `A Rails replay of this Polaris Earn Pool deposit on Sepolia: every operation from the pool's events, with a receipt on every number. Test tokens only.`,
      });
    }

    async function Page({ params }: Props) {
      const { market: rawMarket, id: rawId } = await params;
      const market = normalizeMarket(rawMarket);
      const id = normalizeCdpId(rawId);
      if (!market || !id) notFound();
      const read = loadPolarisDeposit(d, market, id);
      const holder = startHolderFacts(
        () => read.then((r) => (r === "missing" ? null : r?.position?.holder)),
        POLARIS_CHAIN_ID,
        { explorer: d.session, sample: null },
      );
      const initial = await read;
      if (initial === "missing") notFound();
      return (
        <AimGate keys={polarisMarketKeys(d, market)} chain={POLARIS_CHAIN_ID} what="This Polaris deposit">
          <HolderFactsGate read={holder} found={initial?.position != null}>
            <DepositView key={`${market}:${id}`} market={market} tokenId={id} initial={initial} />
          </HolderFactsGate>
        </AimGate>
      );
    }

    return {
      generateMetadata,
      Page,
    };
  });
