// How one address used Compound V3 on Ethereum: /ethereum/compound-v3/map/<address>
// (ui-jobs 963), under the wallet heading with "Compound V3 map" its protocol
// menu's first row, drawn as a rail map read from the rail answer
// (GET /api/compound/rail/:address, `loadCompoundV3Rail`), its model built
// here on the server (lib/compound-v3/rail-map.ts), as the Aave V4 map page
// does. The static segment `map` is matched before the position page's
// `[market]`. `?market=<key>` opens one market's map; `?tx=<hash>` draws one
// transaction's, so the model is built per request with it. A mixed-case
// address redirects to the lower-cased address, keeping both.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { compoundV3MapHref } from "@/lib/compound-v3/map-routes";
import { loadCompoundV3Rail } from "@/lib/compound-v3/rail-map-load";
import { compoundV3MapState } from "@/lib/compound-v3/rail-map-page";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import MapView from "@/components/protocol/compound/compound-v3-map-view";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{ tx?: string | string[]; market?: string | string[] }>;
}

export const dynamic = "force-dynamic";

const COMPOUND_V3_MAP_DESCRIPTION =
  "A Rails map of how this address used Compound V3 on Ethereum: a zone per market, and the address’s routes to each market’s supply, debt and collateral, each with its transactions.";

const addressOf = (raw: string): string | null => {
  const a = decodeURIComponent(raw).trim();
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = addressOf(raw)?.toLowerCase() ?? null;
  return positionMetadata({
    session: "compound",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "Compound V3 map",
    canonicalPath: compoundV3MapHref(address ?? decodeURIComponent(raw)),
    description: () => COMPOUND_V3_MAP_DESCRIPTION,
  });
}

export default async function CompoundV3MapPage({ params, searchParams }: Props) {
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
    redirect(`${compoundV3MapHref(address)}${keep.size ? `?${keep}` : ""}`);
  }
  const { read, fromFixture } = await loadCompoundV3Rail(address);
  const state = compoundV3MapState(address, read, tx);
  // The map draws each market's base asset and the collateral it lists.
  const keys =
    state.kind === "ok"
      ? [...new Set(state.groups.flatMap((g) => [g.baseToken, ...g.collateral.map((c) => c.address)]))].map((a) =>
          assetKey(MAINNET_CHAIN_ID, a),
        )
      : [];
  return (
    <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="This Compound V3 map">
      <MapView address={address} state={state} fixture={fromFixture} />
    </AimGate>
  );
}
