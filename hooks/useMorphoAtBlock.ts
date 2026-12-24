"use client";

// The Morpho market around one event — its oracle price and borrow rate at the
// end of block N − 1 and of block N (/api/chain/morpho/at-block). The opened
// card's grid and its explanation both read it, so one request serves both, and
// a past block's answer never changes. Its figures are
// lib/morpho/use-market-at-block.ts's.

import { useMemo } from "react";
import { usePageRead } from "@/hooks/usePageRead";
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

/** Read once the reader has rested on the event (hooks/usePageRead.ts). */
export function useMorphoAtBlock(
  marketId: string | undefined,
  block: number | undefined,
  chainId: number,
): MorphoAtBlock {
  // A fixture page reads nothing live (components/shared/page-fixture.tsx).
  const fixture = usePageFixture() != null;
  // `v=3`: the answer gained each block's time (v2 the market totals); a new
  // key keeps a cached older answer (max-age a day) from standing in for it.
  const url =
    !marketId || block == null || fixture
      ? null
      : `/api/chain/morpho/at-block?market=${marketId}&block=${block}&chain=${chainId}&v=3`;
  const state = usePageRead(reads, url, true);
  return useMemo(() => (state.status === "ok" ? { status: "ok", ...state.value } : state), [state]);
}
