// How one wallet traded through CoW Protocol on Ethereum:
// /ethereum/cow/map/<address> (ui-jobs 988), reached from the account card's
// ⋮ on the wallet's CoW page, drawn as a rail map read from the rail answer
// (GET /api/cow/rail/:address, `readCowRail`), its model built here on the
// server (lib/cow/rail-map.ts). The static segment `map` is matched before the
// wallet page's `[wallet]`. `?group=<id>` opens one token group's map. A
// mixed-case address redirects to the lower-cased address, keeping the group.

import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { readCowRail } from "@/lib/sources/api/cow";
import { cowMapHref } from "@/lib/cow/map-routes";
import { cowMapState } from "@/lib/cow/rail-map-page";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { COW_NATIVE_ETH } from "@/lib/cow/types";
import { COW_WETH } from "@/lib/cow/trade";
import MapView from "./map-view";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{ group?: string | string[] }>;
}

export const dynamic = "force-dynamic";

const COW_MAP_DESCRIPTION =
  "A Rails map of how this wallet traded through CoW Protocol on Ethereum: a zone per token group, and the wallet’s routes to each, its own orders, those Aave’s adapter placed for it and its ETH sells, each with its trades.";

const addressOf = (raw: string): string | null => {
  const a = decodeURIComponent(raw).trim();
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = addressOf(raw)?.toLowerCase() ?? null;
  return positionMetadata({
    session: "cow",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "CoW Protocol map",
    canonicalPath: cowMapHref(address ?? decodeURIComponent(raw)),
    description: () => COW_MAP_DESCRIPTION,
  });
}

export default async function CowMapPage({ params, searchParams }: Props) {
  const { address: raw } = await params;
  const { group } = (await searchParams) ?? {};
  const found = addressOf(raw);
  if (!found) notFound();
  const address = found.toLowerCase();
  if (address !== decodeURIComponent(raw)) {
    const one = Array.isArray(group) ? group[0] : group;
    redirect(`${cowMapHref(address)}${one ? `?group=${encodeURIComponent(one)}` : ""}`);
  }
  const ip = readerIpFromRequest({ headers: await headers() });
  const answer = await readCowRail(address, {}, ip).catch((err) => {
    console.error("cow map read failed:", err);
    return null;
  });
  // The map draws every token the wallet traded; an ETH sell's is WETH on chain.
  const keys = [
    ...new Set((answer?.groups ?? []).flatMap((g) => g.tokens).map((t) => (t === COW_NATIVE_ETH ? COW_WETH : t))),
  ].map((t) => assetKey(MAINNET_CHAIN_ID, t));
  return (
    <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="This CoW Protocol map">
      <MapView address={address} state={cowMapState(address, answer)} />
    </AimGate>
  );
}
