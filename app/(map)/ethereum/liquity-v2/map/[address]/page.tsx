// How one address used Liquity V2: /ethereum/liquity-v2/map/<address>
// (ui-jobs 875), taking the whole page (app/(map), ui-jobs 1000), drawn as
// the one map (ui-jobs 997) from the
// rail answer (GET /api/liquity-v2/rail/:address, `loadLiquityRail`), its
// model built here on the server (lib/liquity-v2/rail-map.ts). `?tx=<hash>`
// lights the routes the transaction travelled under its strip and centres
// their branch; `?focus=<key>` centres a branch. A branch map's old URL
// (`?branch=<key>`) redirects for good to the map with `?focus=<key>`,
// keeping `?tx=` and `?fixture=`; the one map's old flag (`?one=1`) does
// too. `?trove=<id>` lights the Trove's parts, as a Trove page's map strip
// opens it (ui-jobs 987). A mixed-case address redirects to the
// lower-cased address. `?fixture=<name>` reads a fixture in place of the
// route on a preview or in local dev (lib/liquity-v2/rail-one-map-fixture.ts).

import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { liquityV2MapHref } from "@/lib/liquity-v2/map-routes";
import { loadLiquityRail, loadLiquityRailTx } from "@/lib/liquity-v2/rail-map-load";
import { liquityOneFixturePath, readLiquityOneFixture } from "@/lib/liquity-v2/rail-one-map-fixture";
import { liquityMapMark, liquityMapState } from "@/lib/liquity-v2/rail-map-page";
import { liquityTroveMarked } from "@/lib/liquity-v2/trove-map-strip";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { TOKEN_ADDRESSES } from "@/lib/shared/token-addresses";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import MapView from "./map-view";
import { PageFixtureProvider } from "@/components/shared/page-fixture";

/** The map draws BOLD and every branch's collateral. */
const KEYS = [
  assetKey(MAINNET_CHAIN_ID, TOKEN_ADDRESSES.BOLD),
  ...Object.values(LIQUITY_V2_BRANCHES).map((b) => assetKey(MAINNET_CHAIN_ID, b.collateralAddr)),
];

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{
    tx?: string | string[];
    branch?: string | string[];
    one?: string | string[];
    focus?: string | string[];
    fixture?: string | string[];
    trove?: string | string[];
  }>;
}

export const dynamic = "force-dynamic";

const LIQUITY_MAP_DESCRIPTION =
  "A Rails map of how this address used Liquity V2: its routes through BOLD, the branches, governance and outside Liquity, each with its transactions.";

const addressOf = (raw: string): string | null => {
  const a = decodeURIComponent(raw).trim();
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = addressOf(raw)?.toLowerCase() ?? null;
  return positionMetadata({
    session: "liquity-v2",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "Liquity V2 map",
    canonicalPath: liquityV2MapHref(address ?? decodeURIComponent(raw)),
    description: () => LIQUITY_MAP_DESCRIPTION,
  });
}

export default async function LiquityMapPage({ params, searchParams }: Props) {
  const { address: raw } = await params;
  const sp = (await searchParams) ?? {};
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const tx = first(sp.tx);
  const fixtureName = first(sp.fixture);
  const trove = first(sp.trove);
  const found = addressOf(raw);
  if (!found) notFound();
  const address = found.toLowerCase();
  // The address lower-cased, and the branch maps' and the flag's old URLs:
  // each to the map, the branch its focus, keeping the transaction and the
  // fixture.
  const branch = first(sp.branch)?.toLowerCase();
  const focus = branch ?? first(sp.focus)?.toLowerCase() ?? null;
  const old = branch != null || first(sp.one) != null;
  if (address !== decodeURIComponent(raw) || old) {
    const keep = new URLSearchParams();
    if (focus) keep.set("focus", focus);
    if (tx) keep.set("tx", tx);
    if (fixtureName) keep.set("fixture", fixtureName);
    if (trove) keep.set("trove", trove);
    const to = `${liquityV2MapHref(address)}${keep.size ? `?${keep}` : ""}`;
    if (old) permanentRedirect(to);
    redirect(to);
  }
  const fixtureFile = liquityOneFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readLiquityOneFixture(fixtureFile) : null;
  const answer = fixture ? fixture.answer : await loadLiquityRail(address);
  const mark = await liquityMapMark(address, answer, tx, focus, fixture ? async () => null : loadLiquityRailTx);
  // A Trove lit where no transaction is (lib/liquity-v2/trove-map-strip.ts).
  const lit = trove && !mark.tx && !mark.notice ? liquityTroveMarked(answer, trove, focus) : null;
  return (
    <PageFixtureProvider value={fixture && fixtureName ? { name: fixtureName } : null}>
      <AimGate keys={KEYS} chain={MAINNET_CHAIN_ID} what="This Liquity V2 map">
        <MapView
          address={address}
          state={liquityMapState(address, answer)}
          mark={
            lit
              ? {
                  ...mark,
                  focus: lit.branch ?? mark.focus,
                  marked: lit.marked,
                  ...(lit.branch ? { bright: [lit.branch] } : {}),
                }
              : mark
          }
          unserved={fixture?.unserved ?? []}
          fixture={fixture ? (fixtureName ?? null) : null}
        />
      </AimGate>
    </PageFixtureProvider>
  );
}
