// How one address used SparkLend on Ethereum: /ethereum/spark/map/<address>
// (ui-jobs 963), taking the whole page (app/(map), ui-jobs 1000), drawn as
// the one map (ui-jobs 998) from the rail answer (GET /api/spark/rail/:address,
// `loadSparkRail`), its models built here on the server as Aave V3's map page
// builds them (lib/spark/rail-map-page.ts `sparkOneState`). The static
// segment `map` is matched before the position page's `[wallet]`.
// `?tx=<hash>` lights the transaction's routes and acts; `?focus=<reserve>`
// centres a reserve. A reserve map's old URL (`?reserve=<key>`) redirects for
// good to the map with `?focus=<key>`, keeping `?tx=`. A mixed-case address
// redirects to the lower-cased address.

import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { sparkMapHref } from "@/lib/spark/map-routes";
import { loadSparkRail } from "@/lib/spark/rail-map-load";
import { sparkOneState } from "@/lib/spark/rail-map-page";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import MapView from "./map-view";
import { PageFixtureProvider } from "@/components/shared/page-fixture";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{ tx?: string | string[]; reserve?: string | string[]; focus?: string | string[] }>;
}

export const dynamic = "force-dynamic";

const SPARK_MAP_DESCRIPTION =
  "A Rails map of how this address used SparkLend on Ethereum: its routes to each reserve’s supply and debt, and to addresses outside SparkLend, each with its transactions.";

const addressOf = (raw: string): string | null => {
  const a = decodeURIComponent(raw).trim();
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = addressOf(raw)?.toLowerCase() ?? null;
  return positionMetadata({
    session: "spark",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "SparkLend map",
    canonicalPath: sparkMapHref(address ?? decodeURIComponent(raw)),
    description: () => SPARK_MAP_DESCRIPTION,
  });
}

export default async function SparkMapPage({ params, searchParams }: Props) {
  const { address: raw } = await params;
  const sp = (await searchParams) ?? {};
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const tx = first(sp.tx);
  const found = addressOf(raw);
  if (!found) notFound();
  const address = found.toLowerCase();
  // The address lower-cased, and a reserve map's old URL: each to the map,
  // the reserve its focus, keeping the transaction.
  const reserve = first(sp.reserve)?.toLowerCase();
  const focus = reserve ?? first(sp.focus)?.toLowerCase() ?? null;
  if (address !== decodeURIComponent(raw) || reserve != null) {
    const keep = new URLSearchParams();
    if (focus) keep.set("focus", focus);
    if (tx) keep.set("tx", tx);
    const to = `${sparkMapHref(address)}${keep.size ? `?${keep}` : ""}`;
    if (reserve != null) permanentRedirect(to);
    redirect(to);
  }
  const { read, fromFixture } = await loadSparkRail(address);
  const state = sparkOneState(address, read, tx);
  const keys = state.kind === "ok" ? state.reserves.map((r) => assetKey(MAINNET_CHAIN_ID, r.address)) : [];
  return (
    <PageFixtureProvider value={fromFixture ? { name: address } : null}>
      <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="This SparkLend map">
        <MapView address={address} state={state} focus={focus} fixture={fromFixture} />
      </AimGate>
    </PageFixtureProvider>
  );
}
