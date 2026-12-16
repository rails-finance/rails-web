// Aave V3 on Ethereum as a map, drawn for no address (ui-jobs 1027):
// /ethereum/aave-v3/map, the protocol's every market and line, for learning
// how it works; a position page's map links here. The reserves are the
// markets page's roster (`loadAaveRailRoster`), the answer empty, so every
// line is drawn unused. `?fixture=<name>` reads a fixture's roster on a
// preview or in local dev (lib/aave-v3/rail-map-fixture.ts).

import type { Metadata } from "next";
import { listingMetadata } from "@/lib/shared/page-metadata";
import { AAVE_V3_MAP_PATH } from "@/lib/aave-v3/map-routes";
import { loadAaveRailRoster } from "@/lib/aave-v3/rail-map-markets";
import { aaveProtocolMapState, type AaveOneMapPageState } from "@/lib/aave-v3/rail-map-page";
import { aaveV3FixturePath, readAaveV3Fixture } from "@/lib/aave-v3/rail-map-fixture";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import ProtocolMapView from "./protocol-map-view";
import { PageFixtureProvider } from "@/components/shared/page-fixture";

interface Props {
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

export const dynamic = "force-dynamic";

export const metadata: Metadata = listingMetadata({
  title: "Aave V3 protocol map on Ethereum",
  canonicalPath: AAVE_V3_MAP_PATH,
  description:
    "A Rails map of Aave V3 on Ethereum: each market’s supply and debt, the interest between borrowers and suppliers, liquidations, the Treasury and rewards.",
});

export default async function AaveProtocolMapPage({ searchParams }: Props) {
  const sp = (await searchParams) ?? {};
  const fixtureName = Array.isArray(sp.fixture) ? sp.fixture[0] : sp.fixture;
  const fixtureFile = aaveV3FixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readAaveV3Fixture(fixtureFile) : null;
  const roster = fixture ? fixture.roster : await loadAaveRailRoster();
  // No roster read: no market to draw.
  const state: AaveOneMapPageState = roster == null ? { kind: "unread" } : aaveProtocolMapState(roster);
  // The map draws the reserves it lists.
  const keys = state.kind === "ok" ? state.reserves.map((r) => assetKey(MAINNET_CHAIN_ID, r.address)) : [];
  return (
    <PageFixtureProvider value={fixture && fixtureName ? { name: fixtureName } : null}>
      <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="This Aave V3 map">
        <ProtocolMapView state={state} fixture={fixture ? (fixtureName ?? null) : null} />
      </AimGate>
    </PageFixtureProvider>
  );
}
