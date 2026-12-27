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
import { pethEventMapState } from "@/lib/polaris/rail-map-page";
import { decodeEventId } from "@/lib/shared/page-metadata";
import { PolarisEventMap } from "@/components/protocol/polaris/polaris-event-map";
import PethView from "@/app/(app)/sepolia/polaris/peth/[address]/peth-view";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";
import { openPage } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

interface Props {
  params: Promise<{ address: string }>;
}

export const pethPage = (record: PolarisDeployment | null) =>
  openPage<Props>(record, (d) => {
    async function generateMetadata({ params }: Props): Promise<Metadata> {
      const { address: raw } = await params;
      const address = pethAddressForMetadata(raw);
      return positionMetadata({
        session: d.session,
        subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
        noun: "pETH account",
        canonicalPath: polarisPethAccountHref(d, address ?? decodeURIComponent(raw)),
        description: () => PETH_ACCOUNT_DESCRIPTION,
      });
    }

    const KEYS = [
      assetKey(POLARIS_CHAIN_ID, d.contracts.tokens.peth),
      assetKey(POLARIS_CHAIN_ID, d.contracts.tokens.fpeth),
      assetKey(POLARIS_CHAIN_ID, d.contracts.tokens.weth),
    ];

    async function Page({ params }: Props) {
      // The event route (`event/[eventId]`) passes its params through.
      const { address: raw, eventId } = (await params) as { address: string; eventId?: string };
      const address = await pethAddressOf(d, raw);
      const holder = startHolderFacts(address, POLARIS_CHAIN_ID, { explorer: d.session, sample: null });
      const initial = await loadPolarisPeth(d, address);
      // On the event page, its transaction (the row's id) on the Polaris map,
      // built from this read as the map page's `?tx=` view builds it (ui-jobs
      // 947), its model built inside a try (`pethEventMapState`). A refused
      // address has no map.
      const tx = eventId ? decodeEventId(eventId).toLowerCase() : null;
      const eventMap =
        tx && /^0x[0-9a-f]{64}$/.test(tx) && !isPethRefusal(initial) ? (
          <PolarisEventMap state={pethEventMapState(d, address, initial, tx)} tx={tx} address={address} />
        ) : null;
      return (
        <AimGate keys={KEYS} chain={POLARIS_CHAIN_ID} what="This pETH account">
          <HolderFactsGate read={holder} found={initial != null && !isPethRefusal(initial)}>
            <PethView key={address} address={address} initial={initial} eventMap={eventMap} />
          </HolderFactsGate>
        </AimGate>
      );
    }

    return {
      generateMetadata,
      Page,
    };
  });
