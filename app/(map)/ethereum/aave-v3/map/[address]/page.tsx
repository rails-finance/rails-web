// How one address used Aave V3 on Ethereum: /ethereum/aave-v3/map/<address>
// (ui-jobs 963), taking the whole page (app/(map), ui-jobs 1000), drawn as
// the one map (ui-jobs 998) from the rail answer
// (GET /api/aave-v3/rail/:address, `loadAaveRail`), its models built here on
// the server (lib/aave-v3/rail-map-page.ts `aaveOneState`). `?tx=<hash>`
// lights the routes and acts the transaction travelled under its strip and
// centres their reserve; `?focus=<reserve>` centres a reserve. A reserve
// map's old URL (`?reserve=<key>`) redirects for good to the map with
// `?focus=<key>`, keeping `?tx=` and `?fixture=`. `?lit=<key>,<key>` lights
// those reserves' bands, as a position page's map strip opens it (ui-jobs
// 987). A mixed-case address
// redirects to the lower-cased address. `?fixture=<name>` reads a fixture in
// place of the route on a preview or in local dev
// (lib/aave-v3/rail-map-fixture.ts).

import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { AAVE_MAP_LIT_PARAM, aaveV3MapHref } from "@/lib/aave-v3/map-routes";
import { loadAaveRail } from "@/lib/aave-v3/rail-map-load";
import { aaveOneState, aaveOneWithFixture } from "@/lib/aave-v3/rail-map-page";
import { aaveV3FixturePath, readAaveV3Fixture } from "@/lib/aave-v3/rail-map-fixture";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import MapView from "./map-view";
import { PageFixtureProvider } from "@/components/shared/page-fixture";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{
    tx?: string | string[];
    reserve?: string | string[];
    focus?: string | string[];
    fixture?: string | string[];
    lit?: string | string[];
  }>;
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
  const sp = (await searchParams) ?? {};
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const tx = first(sp.tx);
  const fixtureName = first(sp.fixture);
  const litRaw = first(sp[AAVE_MAP_LIT_PARAM]);
  const found = addressOf(raw);
  if (!found) notFound();
  const address = found.toLowerCase();
  // The address lower-cased, and a reserve map's old URL: each to the map,
  // the reserve its focus, keeping the transaction and the fixture.
  const reserve = first(sp.reserve)?.toLowerCase();
  const focus = reserve ?? first(sp.focus)?.toLowerCase() ?? null;
  if (address !== decodeURIComponent(raw) || reserve != null) {
    const keep = new URLSearchParams();
    if (focus) keep.set("focus", focus);
    if (tx) keep.set("tx", tx);
    if (fixtureName) keep.set("fixture", fixtureName);
    if (litRaw) keep.set(AAVE_MAP_LIT_PARAM, litRaw);
    const to = `${aaveV3MapHref(address)}${keep.size ? `?${keep}` : ""}`;
    if (reserve != null) permanentRedirect(to);
    redirect(to);
  }
  const fixtureFile = aaveV3FixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readAaveV3Fixture(fixtureFile) : null;
  const read = fixture ?? (await loadAaveRail(address));
  // A fixture's timeline links carry its name, so the position page filters
  // by the same fixture's lines.
  const state = aaveOneWithFixture(aaveOneState(address, read, tx), fixture ? (fixtureName ?? null) : null);
  // The map draws the reserves it lists.
  const keys = state.kind === "ok" ? state.reserves.map((r) => assetKey(MAINNET_CHAIN_ID, r.address)) : [];
  return (
    <PageFixtureProvider value={fixture && fixtureName ? { name: fixtureName } : null}>
      <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="This Aave V3 map">
        <MapView
          address={address}
          state={state}
          focus={focus}
          lit={litRaw ? litRaw.toLowerCase().split(",").filter(Boolean) : undefined}
          fixture={fixture ? (fixtureName ?? null) : null}
        />
      </AimGate>
    </PageFixtureProvider>
  );
}
