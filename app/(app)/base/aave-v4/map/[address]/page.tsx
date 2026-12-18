// How one address used Aave V4 on Base: /base/aave-v4/map/<address> (ui-jobs
// 982), the Ethereum map's page (app/(app)/ethereum/aave-v4/map/[address])
// on Base's setting (`AAVE_V4_BASE_RAIL`): the rail answer from
// GET /api/aave-v4-base/rail/:address (`loadAaveV4Rail(address, "base")`),
// the Mag7 spoke's zone, Base's explorer links and the lane's coverage under
// the map. `?reserve=<key>` opens one reserve's map; `?tx=<hash>` draws one
// transaction's. A mixed-case address redirects to the lower-cased address,
// keeping both.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { aaveV4MapHref } from "@/lib/aave-v4/map-routes";
import { loadAaveV4Rail } from "@/lib/aave-v4/rail-map-load";
import { aaveV4MapState } from "@/lib/aave-v4/rail-map-page";
import { AAVE_V4_BASE_RAIL } from "@/lib/aave-v4/rail-map-family";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { BASE_CHAIN_ID } from "@/lib/shared/chains";
import MapView from "@/components/protocol/aave-v4/aave-v4-map-view";
import { PageFixtureProvider } from "@/components/shared/page-fixture";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{ tx?: string | string[]; reserve?: string | string[] }>;
}

export const dynamic = "force-dynamic";

const AAVE_V4_BASE_MAP_DESCRIPTION =
  "A Rails map of how this address used Aave V4 on Base: the Mag7 spoke’s zone, and the address’s routes to each reserve’s supply and debt, each with its transactions.";

const addressOf = (raw: string): string | null => {
  const a = decodeURIComponent(raw).trim();
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = addressOf(raw)?.toLowerCase() ?? null;
  return positionMetadata({
    session: "aave-v4-base",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "Aave V4 map",
    canonicalPath: aaveV4MapHref(address ?? decodeURIComponent(raw), "base"),
    description: () => AAVE_V4_BASE_MAP_DESCRIPTION,
  });
}

export default async function AaveV4BaseMapPage({ params, searchParams }: Props) {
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
    redirect(`${aaveV4MapHref(address, "base")}${keep.size ? `?${keep}` : ""}`);
  }
  const { read, fromFixture } = await loadAaveV4Rail(address, "base");
  const state = aaveV4MapState(address, read, tx, AAVE_V4_BASE_RAIL);
  // The map draws the reserves it lists, by their underlying tokens.
  const keys =
    state.kind === "ok" && read
      ? [
          ...new Set(
            state.reserves.flatMap((r) => (read.tokens[r.address]?.address ? [read.tokens[r.address].address!] : [])),
          ),
        ].map((a) => assetKey(BASE_CHAIN_ID, a))
      : [];
  return (
    <PageFixtureProvider value={fromFixture ? { name: address } : null}>
      <AimGate keys={keys} chain={BASE_CHAIN_ID} what="This Aave V4 map">
        <MapView address={address} state={state} fixture={fromFixture} chain="base" />
      </AimGate>
    </PageFixtureProvider>
  );
}
