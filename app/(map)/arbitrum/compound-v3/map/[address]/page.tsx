// How one address used Compound V3 on Arbitrum: /arbitrum/compound-v3/map/<address>
// (ui-jobs 963), taking the whole page (app/(map), ui-jobs 1000), drawn as
// the one map (ui-jobs 998) from the rail answer
// (GET /api/compound-v3-arbitrum/rail/:address, `loadCompoundV3Rail(address, "arbitrum")`), its models built
// here on the server (lib/compound-v3/rail-map-page.ts `compoundOneState`).
// The static segment `map` is matched before the position page's
// `[market]`. `?tx=<hash>` lights the routes and the absorb the transaction
// travelled under its strip and centres their Comet; `?focus=<market>`
// centres a Comet. A market map's old URL (`?market=<key>`) redirects for
// good to the map with `?focus=<key>`, keeping `?tx=`. A mixed-case address
// redirects to the lower-cased address. An address whose history Rails has
// not read gets the answer's line and a link to its positions.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { compoundV3MapHref } from "@/lib/compound-v3/map-routes";
import { loadCompoundV3Rail } from "@/lib/compound-v3/rail-map-load";
import { compoundOneState } from "@/lib/compound-v3/rail-map-page";
import { compoundMapAddress, compoundMapRedirect, type CompoundMapQuery } from "@/lib/compound-v3/map-page-params";
import { COMPOUND_V3_ARBITRUM_RAIL } from "@/lib/compound-v3/rail-map-family";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { ARBITRUM_CHAIN_ID } from "@/lib/shared/chains";
import { CompoundOneMapPage } from "@/components/protocol/compound/compound-one-map-page";
import { PageFixtureProvider } from "@/components/shared/page-fixture";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<CompoundMapQuery>;
}

export const dynamic = "force-dynamic";

const COMPOUND_V3_MAP_DESCRIPTION =
  "A Rails map of how this address used Compound V3 on Arbitrum: a band per market, and the address’s routes to each market’s supply, debt and collateral, each with its transactions.";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = compoundMapAddress(raw)?.toLowerCase() ?? null;
  return positionMetadata({
    session: "compound-v3-arbitrum",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "Compound V3 map",
    canonicalPath: compoundV3MapHref(address ?? decodeURIComponent(raw), "arbitrum"),
    description: () => COMPOUND_V3_MAP_DESCRIPTION,
  });
}

export default async function CompoundV3ArbitrumMapPage({ params, searchParams }: Props) {
  const { address: raw } = await params;
  const sp = (await searchParams) ?? {};
  const found = compoundMapAddress(raw);
  if (!found) notFound();
  const { address, tx, focus } = compoundMapRedirect(raw, found, sp, "arbitrum");
  const { read, fromFixture } = await loadCompoundV3Rail(address, "arbitrum");
  const state = compoundOneState(address, read, tx, COMPOUND_V3_ARBITRUM_RAIL);
  // The map draws each market's base asset and the collateral it lists.
  const keys =
    state.kind === "ok"
      ? [...new Set(state.groups.flatMap((g) => [g.baseToken, ...g.collateral.map((c) => c.address)]))].map((a) =>
          assetKey(ARBITRUM_CHAIN_ID, a),
        )
      : [];
  return (
    <PageFixtureProvider value={fromFixture ? { name: address } : null}>
      <AimGate keys={keys} chain={ARBITRUM_CHAIN_ID} what="This Compound V3 map">
        <CompoundOneMapPage address={address} state={state} chain="arbitrum" focus={focus} fixture={fromFixture} />
      </AimGate>
    </PageFixtureProvider>
  );
}
