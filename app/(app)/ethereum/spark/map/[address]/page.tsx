// How one address used SparkLend on Ethereum: /ethereum/spark/map/<address>
// (ui-jobs 963), under the wallet heading with "SparkLend map" its protocol
// menu's first row, drawn as a rail map read from the rail answer
// (GET /api/spark/rail/:address, `loadSparkRail`), its model built here on
// the server (lib/spark/rail-map.ts), as Aave V3's map page does. The static
// segment `map` is matched before the position page's `[wallet]`.
// `?reserve=<key>` opens one reserve's map; `?tx=<hash>` draws one
// transaction's, so the model is built per request with it. A mixed-case
// address redirects to the lower-cased address, keeping both.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { sparkMapHref } from "@/lib/spark/map-routes";
import { loadSparkRail } from "@/lib/spark/rail-map-load";
import { sparkRailFixturePath } from "@/lib/spark/rail-map-fixture";
import { sparkMapState } from "@/lib/spark/rail-map-page";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import MapView from "./map-view";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{ tx?: string | string[]; reserve?: string | string[] }>;
}

export const dynamic = "force-dynamic";

const SPARK_MAP_DESCRIPTION =
  "A Rails map of how this address used SparkLend on Ethereum: its routes to each reserve’s supply and debt, and outside SparkLend, each with its transactions.";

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
    redirect(`${sparkMapHref(address)}${keep.size ? `?${keep}` : ""}`);
  }
  const read = await loadSparkRail(address);
  const state = sparkMapState(address, read, tx);
  // The map draws the reserves it lists.
  const keys = state.kind === "ok" ? state.reserves.map((r) => assetKey(MAINNET_CHAIN_ID, r.address)) : [];
  return (
    <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="This SparkLend map">
      <MapView
        address={address}
        state={state}
        fixture={sparkRailFixturePath(address, process.env, process.cwd()) != null}
      />
    </AimGate>
  );
}
