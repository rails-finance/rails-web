// How one address used Polaris: /sepolia/polaris/map/<address> (ui-jobs 931),
// under the wallet heading with "Polaris map" its trail's last crumb (ui-jobs 944),
// drawn as a rail map (ui-jobs 938) read from the same answer as the pETH
// account page (GET /api/polaris/peth/:address, `loadPolarisPeth`), its model
// built here on the server (lib/polaris/rail-map.ts). `?market=<key>` opens
// one market's map in a panel over the overview (ui-jobs 965); `?tx=<hash>` draws one transaction's (ui-jobs 940), so
// the model is built per request with it. An ENS name or a mixed-case
// address redirects to the lower-cased address, keeping both.

import type { Metadata } from "next";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { pethAddressForMetadata, pethAddressOf } from "@/lib/polaris/peth-address";
import { polarisMapHref } from "@/lib/polaris/routes";
import { loadPolarisPeth } from "@/lib/polaris/peth-page-data";
import { railMapState } from "@/lib/polaris/rail-map-page";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { FPETH, PETH, POLARIS_CHAIN_ID, POLARIS_WETH } from "@/lib/polaris/asset-catalog";
import MapView from "@/app/(app)/sepolia/polaris/map/[address]/map-view";
import { openPage } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{ tx?: string | string[]; market?: string | string[] }>;
}

export const mapPage = (record: PolarisDeployment | null) =>
  openPage<Props>(record, (d) => {
    const POLARIS_MAP_DESCRIPTION =
      "A Rails map of how this address used Polaris on Sepolia: its routes through pETH, the markets, POLAR and outside Polaris, each with its transactions. Test tokens only.";

    async function generateMetadata({ params }: Props): Promise<Metadata> {
      const { address: raw } = await params;
      const address = pethAddressForMetadata(raw);
      return positionMetadata({
        session: d.session,
        subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
        noun: "Polaris map",
        canonicalPath: polarisMapHref(d, address ?? decodeURIComponent(raw)),
        description: () => POLARIS_MAP_DESCRIPTION,
      });
    }

    /** The assets the focus gate reads, as the pETH account page's. */
    const KEYS = [
      assetKey(POLARIS_CHAIN_ID, d.contracts.tokens.peth),
      assetKey(POLARIS_CHAIN_ID, d.contracts.tokens.fpeth),
      assetKey(POLARIS_CHAIN_ID, d.contracts.tokens.weth),
    ];

    async function Page({ params, searchParams }: Props) {
      const { address: raw } = await params;
      const { tx, market } = (await searchParams) ?? {};
      // A redirect keeps the market and the transaction.
      const keep = new URLSearchParams();
      for (const [k, v] of [
        ["market", market],
        ["tx", tx],
      ] as const) {
        const one = Array.isArray(v) ? v[0] : v;
        if (one) keep.set(k, one);
      }
      const address = await pethAddressOf(d, raw, keep.size ? `?${keep}` : "", polarisMapHref);
      const answer = await loadPolarisPeth(d, address);
      return (
        <AimGate keys={KEYS} chain={POLARIS_CHAIN_ID} what="This Polaris map">
          <MapView address={address} state={railMapState(d, address, answer, tx)} />
        </AimGate>
      );
    }

    return {
      generateMetadata,
      Page,
    };
  });
