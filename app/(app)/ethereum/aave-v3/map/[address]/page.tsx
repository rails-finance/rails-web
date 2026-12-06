// How one address used Aave V3 on Ethereum: /ethereum/aave-v3/map/<address>
// (ui-jobs 963), under the wallet heading with "Aave V3 map" its protocol
// menu's first row, drawn as a rail map read from the rail answer
// (GET /api/aave-v3/rail/:address, `loadAaveRail`), its model built here on
// the server (lib/aave-v3/rail-map.ts). `?reserve=<key>` opens one reserve's
// map; `?tx=<hash>` draws one transaction's, so the model is built per
// request with it. A mixed-case address redirects to the lower-cased
// address, keeping both.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { aaveV3MapHref } from "@/lib/aave-v3/map-routes";
import { loadAaveRail } from "@/lib/aave-v3/rail-map-load";
import { aaveMapState } from "@/lib/aave-v3/rail-map-page";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import MapView from "./map-view";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{ tx?: string | string[]; reserve?: string | string[] }>;
}

export const dynamic = "force-dynamic";

const AAVE_MAP_DESCRIPTION =
  "A Rails map of how this address used Aave V3 on Ethereum: its routes to each reserve’s supply and debt in Core, Prime and EtherFi, and to addresses outside Aave, each with its transactions.";

const addressOf = (raw: string): string | null => {
  const a = decodeURIComponent(raw).trim();
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = addressOf(raw)?.toLowerCase() ?? null;
  return positionMetadata({
    session: "aave-v3",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "Aave V3 map",
    canonicalPath: aaveV3MapHref(address ?? decodeURIComponent(raw)),
    description: () => AAVE_MAP_DESCRIPTION,
  });
}

export default async function AaveMapPage({ params, searchParams }: Props) {
  const { address: raw } = await params;
  const { tx, reserve } = (await searchParams) ?? {};
  const found = addressOf(raw);
  if (!found) notFound();
  const address = found.toLowerCase();
  if (address !== decodeURIComponent(raw)) {
    // A redirect keeps the reserve and the transaction.
    const keep = new URLSearchParams();
    for (const [k, v] of [
      ["reserve", reserve],
      ["tx", tx],
    ] as const) {
      const one = Array.isArray(v) ? v[0] : v;
      if (one) keep.set(k, one);
    }
    redirect(`${aaveV3MapHref(address)}${keep.size ? `?${keep}` : ""}`);
  }
  const read = await loadAaveRail(address);
  const state = aaveMapState(address, read, tx);
  // The map draws the reserves it lists.
  const keys = state.kind === "ok" ? state.reserves.map((r) => assetKey(MAINNET_CHAIN_ID, r.address)) : [];
  return (
    <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="This Aave V3 map">
      <MapView address={address} state={state} />
    </AimGate>
  );
}
