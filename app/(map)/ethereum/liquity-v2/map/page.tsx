// Liquity V2 on Ethereum as a map, drawn for no address (ui-jobs 1028):
// /ethereum/liquity-v2/map, every branch and line, for learning how the
// protocol works; the info page links here. The branches are the rail
// config's, so the page reads nothing: the model is built from an answer
// with no rows (`liquityProtocolMapModel`), every line drawn unused. A
// position's maps are cut from this same layout.

import type { Metadata } from "next";
import { listingMetadata } from "@/lib/shared/page-metadata";
import { LIQUITY_V2_MAP_PATH } from "@/lib/liquity-v2/map-routes";
import { liquityProtocolMapModel } from "@/lib/liquity-v2/rail-map-page";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { TOKEN_ADDRESSES } from "@/lib/shared/token-addresses";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import ProtocolMapView from "./protocol-map-view";

/** The map draws BOLD and every branch's collateral. */
const KEYS = [
  assetKey(MAINNET_CHAIN_ID, TOKEN_ADDRESSES.BOLD),
  ...Object.values(LIQUITY_V2_BRANCHES).map((b) => assetKey(MAINNET_CHAIN_ID, b.collateralAddr)),
];

export const metadata: Metadata = listingMetadata({
  title: "Liquity V2 protocol map on Ethereum",
  canonicalPath: LIQUITY_V2_MAP_PATH,
  description:
    "A Rails map of Liquity V2 on Ethereum: each branch’s Troves and Stability Pool, redemptions, liquidations, BOLD staking and votes.",
});

export default function LiquityProtocolMapPage() {
  return (
    <AimGate keys={KEYS} chain={MAINNET_CHAIN_ID} what="This Liquity V2 map">
      <ProtocolMapView model={liquityProtocolMapModel()} />
    </AimGate>
  );
}
