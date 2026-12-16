// How one address used Morpho on Ethereum: /ethereum/morpho/map/<address>
// (ui-jobs 963), under the wallet heading with "Morpho map" its protocol
// menu's first row, drawn as a rail map read from the rail answer
// (GET /api/morpho/rail/:address, `loadMorphoRail`), its model built here on
// the server (lib/morpho/rail-map.ts). The static segment `map` is matched
// before the position page's `[positionId]`. `?market=<key>` opens one
// market's or vault's map; `?tx=<hash>` draws one transaction's, so the
// model is built per request with it. A mixed-case address redirects to the
// lower-cased address, keeping both.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { morphoMapHref } from "@/lib/morpho/map-routes";
import { loadMorphoRail } from "@/lib/morpho/rail-map-load";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { morphoMapState } from "@/lib/morpho/rail-map-page";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import MapView from "./map-view";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{ tx?: string | string[]; market?: string | string[] }>;
}

export const dynamic = "force-dynamic";

const MORPHO_MAP_DESCRIPTION =
  "A Rails map of how this address used Morpho on Ethereum: its routes to each market’s supply, debt and collateral, to each vault it holds, and outside Morpho, each with its transactions.";

const addressOf = (raw: string): string | null => {
  const a = decodeURIComponent(raw).trim();
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = addressOf(raw)?.toLowerCase() ?? null;
  return positionMetadata({
    session: "morpho",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "Morpho map",
    canonicalPath: morphoMapHref(address ?? decodeURIComponent(raw)),
    description: () => MORPHO_MAP_DESCRIPTION,
  });
}

export default async function MorphoMapPage({ params, searchParams }: Props) {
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
    redirect(`${morphoMapHref(address)}${keep.size ? `?${keep}` : ""}`);
  }
  const { answer, fromFixture } = await loadMorphoRail(address);
  // The map draws the markets' and vaults' tokens it lists.
  const keys = [
    ...new Set(
      (answer?.markets ?? [])
        .flatMap((m) => [m.loanToken, m.collateralToken])
        .concat((answer?.vaults ?? []).map((v) => v.asset))
        .map((t) => assetKey(MAINNET_CHAIN_ID, t)),
    ),
  ];
  // The banner reads the fixture context, set only once the file was read.
  return (
    <PageFixtureProvider value={fromFixture ? { name: address } : null}>
      <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="This Morpho map">
        <MapView address={address} state={morphoMapState(address, answer, tx)} />
      </AimGate>
    </PageFixtureProvider>
  );
}
