// One address's pETH account: /sepolia/polaris/peth/<address> (ui-jobs 865).
// The server reads the address's figures, the places its pETH sits and its
// newest ledger rows from rails-server (GET /api/polaris/peth/:address);
// where that read does not answer, the client view reads them. An ENS name or
// a mixed-case address redirects to the lower-cased address, as the wallet
// page does.

import type { Metadata } from "next";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { PETH_ACCOUNT_DESCRIPTION, pethAddressForMetadata, pethAddressOf } from "@/lib/polaris/peth-address";
import { FPETH, PETH, POLARIS_CHAIN_ID, POLARIS_WETH } from "@/lib/polaris/asset-catalog";
import { polarisPethAccountHref } from "@/lib/polaris/routes";
import { isPethRefusal, loadPolarisPeth } from "@/lib/polaris/peth-page-data";
import { buildRailModel } from "@/lib/polaris/rail-map";
import { pethRailContext } from "@/lib/polaris/peth-map-context";
import { decodeEventId } from "@/lib/shared/page-metadata";
import { PolarisEventMap } from "@/components/protocol/polaris/polaris-event-map";
import PethView from "./peth-view";

interface Props {
  params: Promise<{ address: string }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = pethAddressForMetadata(raw);
  return positionMetadata({
    session: "polaris",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "pETH account",
    canonicalPath: polarisPethAccountHref(address ?? decodeURIComponent(raw)),
    description: () => PETH_ACCOUNT_DESCRIPTION,
  });
}

const KEYS = [
  assetKey(POLARIS_CHAIN_ID, PETH.address),
  assetKey(POLARIS_CHAIN_ID, FPETH.address),
  assetKey(POLARIS_CHAIN_ID, POLARIS_WETH.address),
];

export default async function PolarisPethPage({ params }: Props) {
  // The event route (`event/[eventId]`) passes its params through.
  const { address: raw, eventId } = (await params) as { address: string; eventId?: string };
  const address = await pethAddressOf(raw);
  const initial = await loadPolarisPeth(address);
  // On the event page, its transaction (the row's id) on the Polaris map,
  // built from this read as the map page's `?tx=` view builds it (ui-jobs
  // 947). A refused address has no map.
  const tx = eventId ? decodeEventId(eventId).toLowerCase() : null;
  const eventMap =
    tx && /^0x[0-9a-f]{64}$/.test(tx) && !isPethRefusal(initial) ? (
      <PolarisEventMap
        state={
          initial
            ? { kind: "ok", model: buildRailModel(initial, pethRailContext(address), { tx }) }
            : { kind: "unread" }
        }
        tx={tx}
        address={address}
      />
    ) : null;
  return (
    <AimGate keys={KEYS} chain={POLARIS_CHAIN_ID} what="This pETH account">
      <PethView key={address} address={address} initial={initial} eventMap={eventMap} />
    </AimGate>
  );
}
