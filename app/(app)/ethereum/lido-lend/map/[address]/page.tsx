// How one address used Lido Lend on Ethereum: /ethereum/lido-lend/map/<address>,
// under the wallet heading with "Lido Lend map" its protocol menu's first
// row, drawn as Morpho's rail map (lib/morpho/rail-map.ts) over the Lido
// Lend rail answer (GET /api/lido-lend/rail/:address, `readLidoLendRail`)
// with Lido's slots: the Settle route, which ends in a station (decision
// 0075), and the activation, freeze and ban marks. The static segment `map`
// is matched before the position page's `[positionId]`. `?market=<key>`
// opens the market's or the vault's map; `?tx=<hash>` draws one
// transaction's. A mixed-case address redirects to the lower-cased one.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { lidoLendMapHref } from "@/lib/lido-lend/deployment";
import { lidoLendMapState } from "@/lib/lido-lend/rail-map";
import { lidoLendFixtures, readLidoLendRail } from "@/lib/sources/api/lido-lend";
import { readerIpFromHeaders } from "@/lib/api/reader-ip-server";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import MapView from "./map-view";

interface Props {
  params: Promise<{ address: string }>;
  searchParams?: Promise<{ tx?: string | string[]; market?: string | string[] }>;
}

export const dynamic = "force-dynamic";

const LIDO_LEND_MAP_DESCRIPTION =
  "A Rails map of how this address used Lido Lend on Ethereum: its routes to the market’s supply, debt and collateral, to its settlements and to the lender vault, each with its transactions.";

const addressOf = (raw: string): string | null => {
  const a = decodeURIComponent(raw).trim();
  return /^0x[0-9a-fA-F]{40}$/.test(a) ? a : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address: raw } = await params;
  const address = addressOf(raw)?.toLowerCase() ?? null;
  return positionMetadata({
    session: "lido-lend",
    subject: address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw),
    noun: "Lido Lend map",
    canonicalPath: lidoLendMapHref(address ?? decodeURIComponent(raw)),
    description: () => LIDO_LEND_MAP_DESCRIPTION,
  });
}

export default async function LidoLendMapPage({ params, searchParams }: Props) {
  const { address: raw } = await params;
  const { tx, market } = (await searchParams) ?? {};
  const found = addressOf(raw);
  if (!found) notFound();
  const address = found.toLowerCase();
  if (address !== decodeURIComponent(raw)) {
    const keep = new URLSearchParams();
    for (const [k, v] of [
      ["market", market],
      ["tx", tx],
    ] as const) {
      const one = Array.isArray(v) ? v[0] : v;
      if (one) keep.set(k, one);
    }
    redirect(`${lidoLendMapHref(address)}${keep.size ? `?${keep}` : ""}`);
  }
  const answer = await readLidoLendRail(address, null, await readerIpFromHeaders());
  const keys = [
    ...new Set(
      (answer?.markets ?? [])
        .flatMap((m) => [m.loanToken, m.collateralToken])
        .concat((answer?.vaults ?? []).map((v) => v.asset))
        .map((t) => assetKey(MAINNET_CHAIN_ID, t)),
    ),
  ];
  return (
    <AimGate keys={keys} chain={MAINNET_CHAIN_ID} what="This Lido Lend map">
      <MapView address={address} state={lidoLendMapState(address, answer, tx)} fixture={lidoLendFixtures()} />
    </AimGate>
  );
}
