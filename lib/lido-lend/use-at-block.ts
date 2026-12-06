"use client";

// The oracle price one Lido Lend event met (/api/chain/lido-lend/at-block):
// one read per event, kept for the page's life, since a past block's answer
// never changes. The opened card reads it.

import { useEffect, useState } from "react";
import type { LidoLendAtBlockResponse } from "./head";

export type LidoLendAtBlock = { status: "loading" } | { status: "miss" } | ({ status: "ok" } & LidoLendAtBlockResponse);

const cache = new Map<string, Promise<LidoLendAtBlockResponse | null>>();

/** The read for one event's block, kept for the page's life; null where it failed. */
export function loadLidoLendAtBlock(marketId: string, block: number): Promise<LidoLendAtBlockResponse | null> {
  const url = `/api/chain/lido-lend/at-block?market=${marketId}&block=${block}`;
  let p = cache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d && typeof d.priceRaw === "string" ? (d as LidoLendAtBlockResponse) : null))
      .catch(() => null);
    p.then((v) => {
      if (v == null) cache.delete(url);
    });
    cache.set(url, p);
  }
  return p;
}

export function useLidoLendAtBlock(marketId: string, block: number): LidoLendAtBlock {
  const [state, setState] = useState<LidoLendAtBlock>({ status: "loading" });
  useEffect(() => {
    let live = true;
    loadLidoLendAtBlock(marketId, block).then((v) => {
      if (live) setState(v ? { status: "ok", ...v } : { status: "miss" });
    });
    return () => {
      live = false;
    };
  }, [marketId, block]);
  return state;
}
