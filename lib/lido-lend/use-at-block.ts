"use client";

// The oracle price one Lido Lend event met (/api/chain/lido-lend/at-block):
// one read per event, kept for the page's life, since a past block's answer
// never changes. The opened card reads it. A page drawn from a page fixture
// (lib/lido-lend/position-page-fixture.ts) hands the fixture's prices down in
// `LidoLendPricesContext`, and its cards read those alone.

import { CARD_READS } from "@/lib/shared/card-reads";
import { createContext, useContext, useMemo } from "react";
import { usePageRead } from "@/hooks/usePageRead";
import { fetchParsed, pageRead } from "@/lib/shared/page-read";
import type { LidoLendAtBlockResponse } from "./head";

export type LidoLendAtBlock = { status: "loading" } | { status: "miss" } | ({ status: "ok" } & LidoLendAtBlockResponse);

/** A page fixture's reads, by the event's block. */
export type LidoLendFixturePrices = Readonly<Record<string, LidoLendAtBlockResponse>>;
export const LidoLendPricesContext = createContext<LidoLendFixturePrices | null>(null);

const reads = pageRead<LidoLendAtBlockResponse>(
  fetchParsed((d) =>
    typeof (d as Partial<LidoLendAtBlockResponse>).priceRaw === "string" ? (d as LidoLendAtBlockResponse) : null,
  ),
);

const urlOf = (marketId: string, block: number) => `/api/chain/lido-lend/at-block?market=${marketId}&block=${block}`;

/** The read for one event's block, kept for the page's life; null where it failed. */
export const loadLidoLendAtBlock = (marketId: string, block: number): Promise<LidoLendAtBlockResponse | null> =>
  reads.load(urlOf(marketId, block));

/** Whether the answer is in hand. */
export const isLidoLendAtBlockHeld = (marketId: string, block: number): boolean =>
  reads.get(urlOf(marketId, block)) !== undefined;

/** Read once the reader has rested on the event (hooks/usePageRead.ts), or at
 *  once with `rest` false. `block` null asks for nothing. */
export function useLidoLendAtBlock(marketId: string, block: number | null, rest = true): LidoLendAtBlock {
  const fixture = useContext(LidoLendPricesContext);
  const state = usePageRead(
    reads,
    fixture || block == null ? null : urlOf(marketId, block),
    rest,
    CARD_READS.lidoLendPrice,
  );
  return useMemo(() => {
    if (!fixture) return state.status === "ok" ? { status: "ok", ...state.value } : state;
    const held = block == null ? undefined : fixture[block];
    return held ? { status: "ok", ...held } : { status: "miss" };
  }, [fixture, block, state]);
}
