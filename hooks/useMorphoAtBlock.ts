"use client";

// The Morpho market around one event — its oracle price and borrow rate at the
// end of block N − 1 and of block N (/api/chain/morpho/at-block). The opened
// card's grid and its explanation both read it, so one request serves both, and
// a past block's answer never changes. Its figures are
// lib/morpho/use-market-at-block.ts's.

import { useEffect, useState } from "react";
import { usePageFixture } from "@/components/shared/page-fixture";
import type { MorphoAtBlock } from "@/lib/morpho/use-market-at-block";
import { ARBITRUM_CHAIN_ID } from "@/lib/shared/chains";
import type { MorphoMarketAtBlockResponse } from "@/lib/sources/chain/morpho-position";

const cache = new Map<string, Promise<MorphoMarketAtBlockResponse | null>>();

/** The market read at one block, cached for the page's life (a past
 *  block's answer never changes); null where the read failed. */
function load(marketId: string, block: number, chainId: number) {
  // `v=3`: the answer gained each block's time (v2 the market totals); a new
  // key keeps a cached older answer (max-age a day) from standing in for it.
  const url = `/api/chain/morpho/at-block?market=${marketId}&block=${block}&chain=${chainId}&v=3`;
  let p = cache.get(url);
  if (!p) {
    const once = () =>
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => (d?.prev && d?.at ? (d as MorphoMarketAtBlockResponse) : null))
        .catch(() => null);
    // The keyless Arbitrum gateway refuses a burst now and then: one more
    // ask after a short back-off.
    p = once().then((v) =>
      v != null || chainId !== ARBITRUM_CHAIN_ID
        ? v
        : new Promise<MorphoMarketAtBlockResponse | null>((r) => setTimeout(() => r(once()), 800)),
    );
    p.then((v) => {
      if (v == null) cache.delete(url);
    });
    cache.set(url, p);
  }
  return p;
}

export function useMorphoAtBlock(marketId: string | undefined, block: number | undefined, chainId: number) {
  // A fixture page reads nothing live (components/shared/page-fixture.tsx).
  const fixture = usePageFixture() != null;
  const [state, setState] = useState<MorphoAtBlock>({ status: "loading" });
  useEffect(() => {
    if (!marketId || block == null || fixture) {
      setState({ status: "miss" });
      return;
    }
    let live = true;
    setState({ status: "loading" });
    load(marketId, block, chainId).then((v) => {
      if (live) setState(v ? { status: "ok", ...v } : { status: "miss" });
    });
    return () => {
      live = false;
    };
  }, [marketId, block, chainId, fixture]);
  return state;
}
