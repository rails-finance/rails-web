// One Liquity V2 stability-pool deposit:
// /ethereum/liquity-v2/stability-pool/<branch>/<depositor> (rails-ops
// TO-DO-stability-pool-deposits.md §3). The server reads the deposit's
// position row and its newest timeline rows from the index; the pool's
// getters at head stay a client read
// (components/protocol/liquity/sp-deposit-page.tsx). A pair the index has
// no row for is a 404.

import { Suspense } from "react";
import { LiquityEventMapLoad } from "@/components/protocol/liquity/liquity-event-map-load";
import { EVENT_MAPS_ON, fullMapShown } from "@/lib/shared/position-maps";
import { loadLiquityRouteTxs } from "@/lib/liquity-v2/rail-map-load";
import { liquityBoxFromParam, liquityRouteName } from "@/lib/liquity-v2/rail-map";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeEventId, positionMetadata } from "@/lib/shared/page-metadata";
import {
  liquityV2DepositHref,
  LIQUITY_V2_SP_PATH,
  normalizeDepositor,
  normalizeSpBranch,
} from "@/lib/liquity-v2/sp-routes";
import { loadLiquityV2Deposit } from "@/lib/liquity-v2/sp-page-data";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { TOKEN_ADDRESSES } from "@/lib/shared/token-addresses";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import { SpDepositPage } from "@/components/protocol/liquity/sp-deposit-page";
import { LIQUITY_V2_SP } from "@/lib/liquity-v2/sp-deployment";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

/** An event page's rail map (ui-jobs 947): the event's transaction, from
 *  its row, or from its key (`sp_op:<hash>_<log>`) where the rows read stop
 *  short of it, for the depositor; read after the page, under Suspense, and
 *  none while event maps are off (EVENT_MAPS_ON). */
function eventMapOf(
  initial: Awaited<ReturnType<typeof loadLiquityV2Deposit>>,
  rawEventId: string | undefined,
  branch: string,
  depositor: string,
) {
  if (!EVENT_MAPS_ON || !rawEventId) return null;
  const id = decodeEventId(rawEventId);
  const row = initial && initial !== "missing" ? initial.rows.find((r) => r.event_key === id) : undefined;
  const tx = row?.tx_hash ?? id.match(/0x[0-9a-fA-F]{64}/)?.[0];
  if (!tx) return null;
  return (
    <Suspense fallback={null}>
      <LiquityEventMapLoad address={depositor} tx={tx} branch={branch.toLowerCase()} />
    </Suspense>
  );
}

interface Props {
  params: Promise<{ collateralType: string; wallet: string }>;
  /** `?box=route:<id>`: a Liquity V2 map route's filter (ui-jobs 947). */
  searchParams?: Promise<{ box?: string | string[]; by?: string | string[] }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { collateralType: rawBranch, wallet: rawWallet } = await params;
  const branch = normalizeSpBranch(rawBranch);
  const depositor = normalizeDepositor(rawWallet);
  return positionMetadata({
    session: "liquity-v2",
    subject: depositor ?? rawWallet,
    market: `${branch ?? rawBranch} Stability Pool`,
    noun: "Deposit",
    canonicalPath:
      branch && depositor ? liquityV2DepositHref(branch, depositor) : `${LIQUITY_V2_SP_PATH}/${rawBranch}/${rawWallet}`,
    description: () =>
      "A Rails replay of this Liquity V2 stability-pool deposit: every operation from the pool's events, with a receipt on every number.",
  });
}

export default async function LiquityV2DepositPage({ params, searchParams }: Props) {
  // The event route (`event/[eventId]`) passes its params through.
  const {
    collateralType: rawBranch,
    wallet: rawWallet,
    eventId,
  } = (await params) as { collateralType: string; wallet: string; eventId?: string };
  const branch = normalizeSpBranch(rawBranch);
  const depositor = normalizeDepositor(rawWallet);
  if (!branch || !depositor) notFound();
  const query = await searchParams;
  // The holder's name and kind, read beside the page's reads.
  const holder = startHolderFacts(depositor, MAINNET_CHAIN_ID, { explorer: "liquity-v2", sample: null });
  const [initial, routeTxs] = await Promise.all([
    loadLiquityV2Deposit(branch, depositor),
    loadLiquityRouteTxs(query, depositor, null),
  ]);
  if (initial === "missing") notFound();
  // Under Focus the deposit is BOLD and its branch's collateral.
  const keys = [
    assetKey(MAINNET_CHAIN_ID, TOKEN_ADDRESSES.BOLD),
    assetKey(MAINNET_CHAIN_ID, LIQUITY_V2_BRANCHES[branch.toLowerCase()].collateralAddr),
  ];
  return (
    <HolderFactsGate read={holder} found={initial != null}>
      <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="This Liquity V2 deposit">
        <SpDepositPage
          key={`${branch}:${depositor}`}
          dep={LIQUITY_V2_SP}
          branch={branch}
          depositor={depositor}
          initial={initial}
          routeTxs={routeTxs}
          routeName={routeNameOf(query?.box)}
          eventMap={eventMapOf(initial, eventId, branch, depositor)}
        />
      </AimGate>
    </HolderFactsGate>
  );
}

/** The filtering route's display name, from `?box=`. */
const routeNameOf = (box: string | string[] | undefined): string | null =>
  fullMapShown("liquity-v2") ? liquityRouteName(liquityBoxFromParam(Array.isArray(box) ? box[0] : box)) : null;
