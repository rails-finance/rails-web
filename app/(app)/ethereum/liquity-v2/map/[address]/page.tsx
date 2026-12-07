// How one address used Liquity V2: /ethereum/liquity-v2/map/<address>
// (ui-jobs 875), under the wallet heading with "Liquity V2 map" its
// protocol menu's first row, drawn as a rail map read from the rail answer
// (GET /api/liquity-v2/rail/:address, `loadLiquityRail`), its model built
// here on the server (lib/liquity-v2/rail-map.ts). `?branch=<key>` opens one
// branch's map in a panel over the overview (ui-jobs 965); `?tx=<hash>`
// draws one transaction's, so the model is built per request with it. A
// mixed-case address redirects to the lower-cased address, keeping both.
// `?one=1` draws the one map mock in place of the overview (ui-jobs 997),
// with `&fixture=<name>` its fixture on a preview or in local dev
// (lib/liquity-v2/rail-one-map-fixture.ts).

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { liquityV2MapHref } from "@/lib/liquity-v2/map-routes";
import { loadLiquityRail } from "@/lib/liquity-v2/rail-map-load";
import { liquityOneFixturePath, readLiquityOneFixture } from "@/lib/liquity-v2/rail-one-map-fixture";
import { liquityMapState } from "@/lib/liquity-v2/rail-map-page";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { TOKEN_ADDRESSES } from "@/lib/shared/token-addresses";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import MapView from "./map-view";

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
    fixture?: string | string[];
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
  const { tx, branch, one: oneRaw, fixture: fixtureRaw } = (await searchParams) ?? {};
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const one = first(oneRaw) === "1";
  const found = addressOf(raw);
  if (!found) notFound();
  const address = found.toLowerCase();
  if (address !== decodeURIComponent(raw)) {
    // A redirect keeps the branch and the transaction.
    const keep = new URLSearchParams();
    for (const [k, v] of [
      ["branch", branch],
      ["tx", tx],
    ] as const) {
      const one = Array.isArray(v) ? v[0] : v;
      if (one) keep.set(k, one);
    }
    redirect(`${liquityV2MapHref(address)}${keep.size ? `?${keep}` : ""}`);
  }
  const fixtureFile = one ? liquityOneFixturePath(first(fixtureRaw), process.env, process.cwd()) : null;
  const fixture = fixtureFile ? await readLiquityOneFixture(fixtureFile) : null;
  const answer = fixture ? fixture.answer : await loadLiquityRail(address);
  return (
    <AimGate keys={KEYS} chain={MAINNET_CHAIN_ID} what="This Liquity V2 map">
      <MapView
        address={address}
        state={liquityMapState(address, answer, one ? null : tx)}
        {...(one ? { one: { mock: fixture?.mock ?? [], fixture: fixture ? (first(fixtureRaw) ?? null) : null } } : {})}
      />
    </AimGate>
  );
}
