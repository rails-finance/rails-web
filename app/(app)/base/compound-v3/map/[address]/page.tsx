// How one address used Compound V3 on Base: /base/compound-v3/map/<address>
// (ui-jobs 963), the Ethereum map's page (app/(app)/ethereum/compound-v3/map/[address])
// on Base's setting (`COMPOUND_V3_BASE_RAIL`): the rail answer from
// GET /api/compound-base/rail/:address (`loadCompoundV3Rail(address, "base")`),
// a zone per Comet the address used, Base's explorer links and the lane's
// coverage under the map. The static segment `map` is matched before the
// position page's `[market]`. `?market=<key>` opens one market's map;
// `?tx=<hash>` draws one transaction's. A mixed-case address redirects to the
// lower-cased address, keeping both.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { compoundV3MapHref } from "@/lib/compound-v3/map-routes";
import { loadCompoundV3Rail } from "@/lib/compound-v3/rail-map-load";
import { compoundV3MapState } from "@/lib/compound-v3/rail-map-page";
import { COMPOUND_V3_BASE_RAIL } from "@/lib/compound-v3/rail-map-family";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { BASE_CHAIN_ID } from "@/lib/shared/chains";
import MapView from "@/components/protocol/compound/compound-v3-map-view";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{ tx?: string | string[]; market?: string | string[] }>;
}

export const dynamic = "force-dynamic";

const COMPOUND_V3_BASE_MAP_DESCRIPTION =
  "A Rails map of how this address used Compound V3 on Base: a zone per market, and the address’s routes to each market’s supply, debt and collateral, each with its transactions.";

const addressOf = (raw: string): string | null => {
  const a = decodeURIComponent(raw).trim();
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = addressOf(raw)?.toLowerCase() ?? null;
  return positionMetadata({
    session: "compound-base",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "Compound V3 map",
    canonicalPath: compoundV3MapHref(address ?? decodeURIComponent(raw), "base"),
    description: () => COMPOUND_V3_BASE_MAP_DESCRIPTION,
  });
}

export default async function CompoundV3BaseMapPage({ params, searchParams }: Props) {
  const { address: raw } = await params;
  const { tx, market } = (await searchParams) ?? {};
  const found = addressOf(raw);
  if (!found) notFound();
  const address = found.toLowerCase();
  if (address !== decodeURIComponent(raw)) {
    // A redirect keeps the market and the transaction.
    const keep = new URLSearchParams();
    for (const [k, v] of [
      ["market", market],
      ["tx", tx],
    ] as const) {
      const one = Array.isArray(v) ? v[0] : v;
      if (one) keep.set(k, one);
    }
    redirect(`${compoundV3MapHref(address, "base")}${keep.size ? `?${keep}` : ""}`);
  }
  const { read, fromFixture } = await loadCompoundV3Rail(address, "base");
  const state = compoundV3MapState(address, read, tx, COMPOUND_V3_BASE_RAIL);
  // The map draws each market's base asset and the collateral it lists.
  const keys =
    state.kind === "ok"
      ? [...new Set(state.groups.flatMap((g) => [g.baseToken, ...g.collateral.map((c) => c.address)]))].map((a) =>
          assetKey(BASE_CHAIN_ID, a),
        )
      : [];
  return (
    <AimGate keys={keys} chain={BASE_CHAIN_ID} what="This Compound V3 map">
      <MapView address={address} state={state} fixture={fromFixture} chain="base" />
    </AimGate>
  );
}
