// How one address used Polaris: /sepolia/polaris/map/<address> (ui-jobs 931),
// drawn as a rail map (ui-jobs 938) read from the same answer as the pETH
// account page (GET /api/polaris/peth/:address, `loadPolarisPeth`), its model
// built here on the server (lib/polaris/rail-map.ts). `?market=<key>` opens
// one market's map. An ENS name or a mixed-case address redirects to the
// lower-cased address.

import type { Metadata } from "next";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { pethAddressForMetadata, pethAddressOf } from "@/lib/polaris/peth-address";
import { polarisMapHref } from "@/lib/polaris/routes";
import { isPethRefusal, loadPolarisPeth } from "@/lib/polaris/peth-page-data";
import { pethRailContext } from "@/lib/polaris/peth-map-context";
import { buildRailModel } from "@/lib/polaris/rail-map";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { FPETH, PETH, POLARIS_CHAIN_ID, POLARIS_WETH } from "@/lib/polaris/asset-catalog";
import MapView, { type MapViewState } from "./map-view";

interface Props {
  params: Promise<{ address: string }>;
}

export const dynamic = "force-dynamic";

const POLARIS_MAP_DESCRIPTION =
  "A Rails rail map of how this address used Polaris on Sepolia: its routes through pETH, the markets, POLAR and outside Polaris, each with its transactions. Test tokens only.";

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

function stateOf(address: string, answer: Awaited<ReturnType<typeof loadPolarisPeth>>): MapViewState {
  if (answer == null) return { kind: "unread" };
  if (isPethRefusal(answer)) return { kind: "refused", refusal: answer };
  return { kind: "ok", model: buildRailModel(answer, pethRailContext(address)) };
}

export default async function PolarisMapPage({ params }: Props) {
  const { address: raw } = await params;
  const address = await pethAddressOf(raw, "", polarisMapHref);
  const answer = await loadPolarisPeth(address);
  return (
    <AimGate keys={KEYS} chain={POLARIS_CHAIN_ID} what="This Polaris map">
      <MapView address={address} state={stateOf(address, answer)} />
    </AimGate>
  );
}
