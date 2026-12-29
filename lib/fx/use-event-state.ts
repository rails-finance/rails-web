"use client";

// Client read for f(x) rows' before/after state (/api/chain/fx/event-state):
// the position at block − 1 and at the row's block. A mined block never
// changes, so each answer is kept for the page's life in this module and
// shared by a card's grid and its explanation; a row's read starts when the
// card is opened. The position card asks once for every rebalance block, to
// split its unexplained debt change into what rebalances cleared and the rest.

import { CARD_READS } from "@/lib/shared/card-reads";
import { useCardRead } from "@/components/shared/event-copy-context";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useFxFixtureReads } from "@/lib/fx/fixture-reads";
import type { FxEventState, FxStateAt } from "@/lib/sources/chain/fx-event-state";
import type { FxContext } from "@/lib/shared/types/event-shape";
import type { FxPoolTerms } from "@/lib/sources/chain/fx-terms";
import { formatUnitsExact } from "@/lib/utils/format";
import { isFxPoolKey } from "@/lib/fx/asset-catalog";

export type { FxEventState, FxStateAt };

const cache = new Map<string, Promise<FxEventState | null>>();
/** The answers that are in, by URL. */
const answered = new Map<string, FxEventState>();
/** The URLs whose last read failed. */
const missed = new Set<string>();

const isState = (d: unknown): d is FxEventState => d != null && typeof d === "object" && "reads" in d;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchState(url: string): Promise<FxEventState | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url);
      if (r.ok) {
        const d = await r.json();
        if (isState(d)) return d;
      }
    } catch {
      // Network failure: try again.
    }
    if (attempt < 2) await wait(1500 * (attempt + 1));
  }
  return null;
}

function load(url: string): Promise<FxEventState | null> {
  let p = cache.get(url);
  if (!p) {
    p = fetchState(url);
    p.then((v) => {
      if (v == null) {
        cache.delete(url);
        missed.add(url);
      } else {
        answered.set(url, v);
        missed.delete(url);
      }
    });
    cache.set(url, p);
  }
  return p;
}

/** Whether a row's read has answered. */
export const isFxEventStateHeld = (ctx: FxContext, blockNumber: number, txHash: string): boolean =>
  answered.has(fxEventStateUrl(ctx, blockNumber, txHash) ?? "");

/** The read and whether it has answered (a miss answers null). */
function useStateAtRead(url: string | null): { value: FxEventState | null; settled: boolean } {
  const fixture = useFxFixtureReads();
  const answer = useMemo(() => {
    if (!fixture || !url) return null;
    const q = new URLSearchParams(url.slice(url.indexOf("?")));
    const pool = q.get("pool") ?? "";
    return isFxPoolKey(pool) ? { pool, id: q.get("id") ?? "", reads: fixture.reads } : null;
  }, [fixture, url]);
  const [state, setState] = useState<{ url: string; value: FxEventState | null } | null>(null);
  useEffect(() => {
    if (!url || fixture) return;
    let live = true;
    load(url).then((d) => {
      if (live) setState({ url, value: d });
    });
    return () => {
      live = false;
    };
  }, [url, fixture]);
  if (!url) return { value: null, settled: true };
  if (fixture) return { value: answer, settled: true };
  if (state?.url !== url) return { value: null, settled: false };
  return { value: state.value, settled: true };
}

/** A row's read as a card holds it: `settled` once it has answered, a miss as null. */
export interface FxHeldRead {
  value: Pick<FxEventState, "reads" | "fees" | "expenseRatio"> | null;
  settled: boolean;
  /** The balances came with another read, without the row's own fees. */
  partial?: boolean;
}

/** The position's balances at a block and the one before, from any read of it that is in. */
function heldElsewhere(ctx: FxContext, blockNumber: number): Record<string, FxStateAt> | null {
  const of = `/api/chain/fx/event-state?${new URLSearchParams({ pool: ctx.pool, id: ctx.positionId })}&`;
  for (const [url, { reads }] of answered)
    if (url.startsWith(of) && reads[blockNumber] && reads[blockNumber - 1]) return reads;
  return null;
}

/** What the page holds of a row's read, asked at the press of an export: its card's answer, else the
 *  page's read of the pool's events (`pageReads`) or of the position over its events, else not settled. It asks for nothing. */
export function useFxHeldReads(
  pageReads: Record<string, FxStateAt> | null,
): (ctx: FxContext, blockNumber: number, txHash: string) => FxHeldRead {
  const fixture = useFxFixtureReads();
  return useCallback(
    (ctx, blockNumber, txHash) => {
      const url = fxEventStateUrl(ctx, blockNumber, txHash);
      if (!url) return { value: null, settled: true };
      if (fixture) return { value: { reads: fixture.reads }, settled: true };
      const own = answered.get(url);
      if (own) return { value: own, settled: true };
      if (pageReads?.[blockNumber] && pageReads[blockNumber - 1]) return { value: { reads: pageReads }, settled: true };
      const reads = heldElsewhere(ctx, blockNumber);
      if (reads) return { value: { reads }, settled: true, partial: true };
      return { value: null, settled: missed.has(url) };
    },
    [fixture, pageReads],
  );
}

/** The read's URL for one row, or null where the row states nothing about the
 *  position's amounts (an ownership handover). Operates also ask for the fee
 *  the transaction's caller paid. */
export function fxEventStateUrl(ctx: FxContext, blockNumber?: number, txHash?: string): string | null {
  if (blockNumber == null || ctx.eventType === "transfer") return null;
  const q = new URLSearchParams({ pool: ctx.pool, id: ctx.positionId, blocks: String(blockNumber) });
  if (ctx.eventType === "operate" && txHash && /^0x[0-9a-fA-F]{64}$/.test(txHash)) q.set("tx", txHash.toLowerCase());
  // Rebalance and liquidation rows state which price the pool judged them at.
  if (ctx.eventType === "tickRebalance" || ctx.eventType === "liquidation") q.set("prices", "1");
  return `/api/chain/fx/event-state?${q.toString()}`;
}

/** One row's before/after read, with whether it has answered; null while
 *  loading or after a miss, and the card then draws what the event states. */
export function useFxEventStateRead(
  ctx: FxContext,
  blockNumber?: number,
  txHash?: string,
): { value: FxEventState | null; settled: boolean } {
  const url = fxEventStateUrl(ctx, blockNumber, txHash);
  const read = useStateAtRead(url);
  useCardRead(CARD_READS.fxBalances, !url ? null : !read.settled ? "out" : read.value ? "held" : "failed");
  return read;
}

/** The position at every block of its socialized rows (rebalances, pool-wide
 *  liquidations), in requests of 60 blocks, merged: the card's split, the
 *  rows' own change in their headers, and the runs' totals. Null until every
 *  request has answered; a request that fails leaves its blocks out. At most
 *  `maxBlocks` distinct blocks are asked for. */
export function useFxPositionReads(
  pool: string,
  id: string,
  blocks: number[],
  maxBlocks = 240,
  /** Also the oracle's anchor and min legs at each block and the one before
   *  (what the rows' bonus is valued at). */
  prices = false,
): Record<string, FxStateAt> | null {
  const key = [...new Set(blocks)]
    .sort((a, b) => a - b)
    .slice(0, maxBlocks)
    .join(",");
  const fixture = useFxFixtureReads();
  const [state, setState] = useState<{ key: string; value: Record<string, FxStateAt> } | null>(null);
  useEffect(() => {
    if (!key || fixture) return;
    let live = true;
    const list = key.split(",");
    const chunks: string[][] = [];
    for (let i = 0; i < list.length; i += 60) chunks.push(list.slice(i, i + 60));
    Promise.all(
      chunks.map((c) =>
        load(
          `/api/chain/fx/event-state?${new URLSearchParams({ pool, id, blocks: c.join(","), ...(prices ? { prices: "1" } : {}) })}`,
        ),
      ),
    ).then((all) => {
      if (!live) return;
      const merged: Record<string, FxStateAt> = {};
      for (const r of all) if (r) Object.assign(merged, r.reads);
      setState({ key, value: merged });
    });
    return () => {
      live = false;
    };
  }, [pool, id, key, prices, fixture]);
  if (key && fixture) return fixture.reads;
  if (!key || state?.key !== key) return null;
  return state.value;
}

/** The same read, with whether it has answered: a miss or no block answers
 *  null, settled. */
export function useFxPricesAtRead(
  pool: string,
  id: string,
  block: number | null | undefined,
  tick = false,
): { value: FxStateAt | null; settled: boolean } {
  const url =
    block != null && block > 0
      ? `/api/chain/fx/event-state?${new URLSearchParams({ pool, id, blocks: String(block), prices: "1", ...(tick ? { tick: "1" } : {}) })}`
      : null;
  const s = useStateAtRead(url);
  return { value: block != null ? (s.value?.reads[String(block)] ?? null) : null, settled: s.settled };
}

const WAD = 1e18;
const num = (s: string | null | undefined): number | null => (s == null ? null : Number(s) / WAD);

/** One side of a row, in human units. */
export interface FxSide {
  colls: number | null;
  debts: number | null;
  /** The same two in every digit the read holds. */
  collsExact: string | null;
  debtsExact: string | null;
  ratio: number | null;
  /** stETH per wstETH at the block (wstETH pool). */
  rate: number | null;
  /** The pool's rebalance and liquidation lines (debt ratio 0–1). */
  rebalanceLine: number | null;
  liquidateLine: number | null;
  /** The oracle's anchor and min legs, where the read asked for them. */
  anchorPrice: number | null;
  minPrice: number | null;
}

export function fxSide(s: FxStateAt | undefined): FxSide | null {
  if (!s) return null;
  return {
    colls: num(s.colls),
    debts: num(s.debts),
    collsExact: s.colls == null ? null : formatUnitsExact(s.colls, 18),
    debtsExact: s.debts == null ? null : formatUnitsExact(s.debts, 18),
    ratio: num(s.ratio),
    rate: num(s.rate),
    rebalanceLine: num(s.rebalanceLine),
    liquidateLine: num(s.liquidateLine),
    anchorPrice: num(s.anchorPrice),
    minPrice: num(s.minPrice),
  };
}

/** Before (block − 1) and after (block) for one row. */
export function fxBeforeAfter(
  state: Pick<FxEventState, "reads"> | null,
  blockNumber?: number,
): { before: FxSide | null; after: FxSide | null } {
  if (!state || blockNumber == null) return { before: null, after: null };
  return { before: fxSide(state.reads[String(blockNumber - 1)]), after: fxSide(state.reads[String(blockNumber)]) };
}

// ── the pool's terms at head (/api/chain/fx/terms) ───────────────────────────

export type { FxPoolTerms };

const termsCache = new Map<string, Promise<FxPoolTerms | null>>();

function loadTerms(pool: string): Promise<FxPoolTerms | null> {
  let p = termsCache.get(pool);
  if (!p) {
    p = fetch(`/api/chain/fx/terms?pool=${encodeURIComponent(pool)}`)
      .then((r) => (r.ok ? (r.json() as Promise<FxPoolTerms>) : null))
      .catch(() => null);
    p.then((v) => {
      if (v == null) termsCache.delete(pool);
    });
    termsCache.set(pool, p);
  }
  return p;
}

/** The pool's rebalance and liquidation lines, funding and default fees; null
 *  while loading or after a miss. */
export function useFxPoolTerms(pool: string | null): FxPoolTerms | null {
  return useFxPoolTermsRead(pool).value;
}

/** The same read, with whether it has answered. */
export function useFxPoolTermsRead(pool: string | null): { value: FxPoolTerms | null; settled: boolean } {
  const fixture = useFxFixtureReads();
  const [state, setState] = useState<{ pool: string; value: FxPoolTerms | null } | null>(null);
  useEffect(() => {
    if (!pool || fixture) return;
    let live = true;
    loadTerms(pool).then((d) => {
      if (live) setState({ pool, value: d });
    });
    return () => {
      live = false;
    };
  }, [pool, fixture]);
  if (!pool) return { value: null, settled: true };
  if (fixture) return { value: fixture.terms ?? null, settled: true };
  if (state?.pool !== pool) return { value: null, settled: false };
  return { value: state.value, settled: true };
}
