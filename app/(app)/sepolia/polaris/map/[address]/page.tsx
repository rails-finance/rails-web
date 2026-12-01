// How one address used Polaris: /sepolia/polaris/map/<address> (ui-jobs 931),
// under the wallet heading with "Polaris map" its trail's last crumb (ui-jobs 944),
// drawn as a rail map (ui-jobs 938) read from the same answer as the pETH
// account page (GET /api/polaris/peth/:address, `loadPolarisPeth`), its model
// built here on the server (lib/polaris/rail-map.ts). `?market=<key>` opens
// one market's map; `?tx=<hash>` draws one transaction's (ui-jobs 940), so
// the model is built per request with it. An ENS name or a mixed-case
// address redirects to the lower-cased address, keeping both.

import type { Metadata } from "next";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { pethAddressForMetadata, pethAddressOf } from "@/lib/polaris/peth-address";
import { polarisMapHref } from "@/lib/polaris/routes";
import { isPethRefusal, loadPolarisPeth } from "@/lib/polaris/peth-page-data";
import { railMapState } from "@/lib/polaris/rail-map-page";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { FPETH, PETH, POLARIS_CHAIN_ID, POLARIS_WETH } from "@/lib/polaris/asset-catalog";
import MapView from "./map-view";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{ tx?: string | string[]; market?: string | string[] }>;
}

export const dynamic = "force-dynamic";

const POLARIS_MAP_DESCRIPTION =
  "A Rails map of how this address used Polaris on Sepolia: its routes through pETH, the markets, POLAR and outside Polaris, each with its transactions. Test tokens only.";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = pethAddressForMetadata(raw);
  return positionMetadata({
    session: "polaris",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "Polaris map",
    canonicalPath: polarisMapHref(address ?? decodeURIComponent(raw)),
    description: () => POLARIS_MAP_DESCRIPTION,
  });
}

/** The assets the focus gate reads, as the pETH account page's. */
const KEYS = [
  assetKey(POLARIS_CHAIN_ID, PETH.address),
  assetKey(POLARIS_CHAIN_ID, FPETH.address),
  assetKey(POLARIS_CHAIN_ID, POLARIS_WETH.address),
];

export default async function PolarisMapPage({ params, searchParams }: Props) {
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
  const address = await pethAddressOf(raw, keep.size ? `?${keep}` : "", polarisMapHref);
  const answer = await loadPolarisPeth(address);
  return (
    <AimGate keys={KEYS} chain={POLARIS_CHAIN_ID} what="This Polaris map">
      <MapView
        address={address}
        state={railMapState(address, answer, tx)}
        spot={
          answer && !isPethRefusal(answer) && answer.prices?.spot_raw
            ? { raw: answer.prices.spot_raw, block: answer.head?.block ?? null }
            : null
        }
      />
    </AimGate>
  );
}
