"use client";

// The Morpho market around one event — its oracle price and borrow rate at the
// end of block N − 1 and of block N (/api/chain/morpho/at-block). The opened
// card's grid and its explanation both read it, so one request serves both, and
// a past block's answer never changes. Its figures are
// lib/morpho/use-market-at-block.ts's.

import { useMemo } from "react";
import { usePageRead } from "@/hooks/usePageRead";
import type { ReadWords } from "@/lib/shared/card-reads";
import { usePageFixture } from "@/components/shared/page-fixture";
import type { MorphoAtBlock } from "@/lib/morpho/use-market-at-block";
import { fetchParsed, pageRead } from "@/lib/shared/page-read";
import { ARBITRUM_CHAIN_ID } from "@/lib/shared/chains";
import type { MorphoMarketAtBlockResponse } from "@/lib/sources/chain/morpho-position";

const parsed = fetchParsed((d) => {
  const r = d as Partial<MorphoMarketAtBlockResponse>;
  return r.prev && r.at ? (r as MorphoMarketAtBlockResponse) : null;
});

/** The market reads, kept for the page's life. The keyless Arbitrum gateway
 *  refuses a burst now and then: one more ask after a short back-off. */
const reads = pageRead<MorphoMarketAtBlockResponse>(async (url) => {
  const first = await parsed(url);
  if (first != null || !url.includes(`&chain=${ARBITRUM_CHAIN_ID}&`)) return first;
  await new Promise((r) => setTimeout(r, 800));
  return parsed(url);
});

// `v=3`: the answer gained each block's time (v2 the market totals); a new
// key keeps a cached older answer (max-age a day) from standing in for it.
const urlOf = (marketId: string, block: number, chainId: number): string =>
  `/api/chain/morpho/at-block?market=${marketId}&block=${block}&chain=${chainId}&v=3`;

/** The read of the market around `block` is in hand. */
export const isMorphoAtBlockHeld = (marketId: string, block: number, chainId: number): boolean =>
  reads.get(urlOf(marketId, block, chainId)) !== undefined;

/** The read around `block` as a card draws it, where one on the page has made it. */
export function heldMorphoAtBlock(marketId: string, block: number, chainId: number): MorphoAtBlock | undefined {
  const held = reads.get(urlOf(marketId, block, chainId));
  return held && { status: "ok", ...held };
}

/** Read once the reader has rested on the event (hooks/usePageRead.ts), or at
 *  once without `rest`. */
export function useMorphoAtBlock(
  marketId: string | undefined,
  block: number | undefined,
  chainId: number,
  rest = true,
  words?: ReadWords,
): MorphoAtBlock {
  // A fixture page reads nothing live (components/shared/page-fixture.tsx).
  const fixture = usePageFixture();
  const url = !marketId || block == null || fixture ? null : urlOf(marketId, block, chainId);
  const state = usePageRead(reads, url, rest, words);
  const saved = block == null ? undefined : fixture?.morphoBlocks?.[block];
  return useMemo(
    () => (saved ? { status: "ok", ...saved } : state.status === "ok" ? { status: "ok", ...state.value } : state),
    [state, saved],
  );
}
