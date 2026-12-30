"use client";

// Client reads for one Liquity V1 event: its receipt figures
// (/api/chain/liquity-v1/event — fee, reserve, where a liquidation's debt and
// ETH went, the PriceFeed price at the block) and, on a full redemption or a
// liquidation, the ETH it left in the CollSurplusPool with its claim status
// (/api/chain/liquity-family/coll-surplus). A mined transaction never changes,
// so each answer is kept per page load and shared by the card's grid, its
// explanation and its header. A read the timeline served on its row is kept the
// same way (`keepServedReads`), and only the others are asked for: the page's
// several a request, a card's one by one. A fixture page is handed its answers
// (`seedLiquityV1Reads`) and asks the routes for none.

import { CARD_READS } from "@/lib/shared/card-reads";
import { useCardRead } from "@/lib/shared/told-reads";
import { useEffect, useMemo, useState } from "react";
import { liquidationSplit, type LiquityV1LiquidationSplit } from "@/lib/liquity-v1/event-figures";
import type { LiquityV1EventRead } from "@/lib/sources/chain/liquity-v1-event";
import { useLeaveSignal } from "@/hooks/useLeaveSignal";
import { blockName } from "@/lib/shared/grouped-blocks";
import { cutGroups, readGroups, type GroupedReads } from "@/lib/shared/level-reads";
import { isLiquityV1Event, type BaseActivityEvent, type LiquityV1Context } from "@/lib/shared/types/event-shape";
import type { CollSurplusRead, CollSurplusClaim } from "@/lib/sources/chain/liquity-coll-surplus";

export type { LiquityV1EventRead };

const cache = new Map<string, Promise<unknown>>();
/** The event reads that are in, by the same URL. */
const held = new Map<string, LiquityV1EventRead>();
/** The fixtures' made-up wallets, lower-cased: nothing is fetched for one. */
const seeded = new Set<string>();

function load<T>(url: string, ok: (d: unknown) => d is T): Promise<T | null> {
  let p = cache.get(url) as Promise<T | null> | undefined;
  if (!p && [...seeded].some((wallet) => url.includes(wallet))) return Promise.resolve(null);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (ok(d) ? d : null))
      .catch(() => null);
    p.then((v) => {
      if (v == null) cache.delete(url);
      else if (isEventRead(v)) held.set(url, v);
    });
    cache.set(url, p);
  }
  return p;
}

/** The answer for `url` and whether it is still on its way; a failed read
 *  settles as null. */
function useLoadState<T>(url: string | null, ok: (d: unknown) => d is T): { value: T | null; pending: boolean } {
  const [state, setState] = useState<{ url: string | null; value: T | null }>({ url: null, value: null });
  useEffect(() => {
    if (!url) return;
    let live = true;
    load(url, ok).then((d) => {
      if (live) setState({ url, value: d });
    });
    return () => {
      live = false;
    };
    // `ok` is a module-level guard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  const settled = url != null && state.url === url;
  return { value: settled ? state.value : null, pending: url != null && !settled };
}

const isEventRead = (d: unknown): d is LiquityV1EventRead =>
  d != null &&
  typeof d === "object" &&
  "blockNumber" in d &&
  "lusdMintedToOwner" in d &&
  "liquidation" in d &&
  "priceUsd" in d;

const eventReadUrl = (txHash?: string | null, wallet?: string | null): string | null =>
  txHash && wallet ? `/api/chain/liquity-v1/event?tx=${txHash.toLowerCase()}&wallet=${wallet.toLowerCase()}` : null;

/** One transaction's event read: the page's own copy, else the route's answer;
 *  null where it failed. */
export const loadLiquityV1EventRead = (txHash: string, wallet: string): Promise<LiquityV1EventRead | null> =>
  load(eventReadUrl(txHash, wallet) as string, isEventRead);

/** One transaction's event read, where it is in. */
export const heldLiquityV1EventRead = (txHash?: string | null, wallet?: string | null): LiquityV1EventRead | null =>
  held.get(eventReadUrl(txHash, wallet) ?? "") ?? null;

/** Whether one transaction's event read is in. */
export const isLiquityV1EventReadHeld = (txHash?: string | null, wallet?: string | null): boolean =>
  heldLiquityV1EventRead(txHash, wallet) != null;

const hold = (url: string, read: LiquityV1EventRead): void => {
  held.set(url, read);
  cache.set(url, Promise.resolve(read));
};

interface TxPick {
  tx: string;
  block: number;
}

/** The reads for several transactions of one Trove, GROUP_BLOCKS a request,
 *  by the hash given; one that failed is absent. A read the page holds, or a
 *  card has in flight, is not asked for again. `stop` drops the rest. */
export async function loadLiquityV1EventReads(
  picks: readonly TxPick[],
  wallet: string,
  live: () => boolean = () => true,
  stop?: AbortSignal,
): Promise<Map<string, LiquityV1EventRead>> {
  const out = new Map<string, LiquityV1EventRead>();
  const url = (p: TxPick) => eventReadUrl(p.tx, wallet) as string;
  const need: TxPick[] = [];
  await Promise.all(
    picks.map(async (p) => {
      const kept = await cache.get(url(p));
      if (isEventRead(kept)) out.set(p.tx, kept);
    }),
  );
  if (seeded.has(wallet.toLowerCase())) return out;
  for (const p of picks) if (!out.has(p.tx)) need.push(p);
  const name = (p: TxPick) => blockName(p.block, p.tx);
  const groups: GroupedReads<TxPick, LiquityV1EventRead> = {
    url: (ps) => `/api/chain/liquity-v1/event?wallet=${wallet.toLowerCase()}&blocks=${ps.map(name).join(",")}`,
    name,
    held: (p) => held.get(url(p)) ?? null,
    keep: (p, body) => {
      if (!isEventRead(body)) return null;
      hold(url(p), body);
      return body;
    },
  };
  for (const [p, read] of await readGroups(cutGroups(need), groups, live, () => {}, undefined, stop))
    out.set(p.tx, read);
  return out;
}

/** The hashes with the block each row of `rows` states for its own, as one key. */
const picksKey = (txs: readonly string[], rows: readonly BaseActivityEvent[]): string => {
  const at = new Map(rows.map((e) => [e.txHash?.toLowerCase(), e.blockNumber]));
  return txs.flatMap((tx) => (at.has(tx.toLowerCase()) ? [`${tx}:${at.get(tx.toLowerCase())}`] : [])).join(",");
};
const picksOf = (key: string): TxPick[] =>
  key === ""
    ? []
    : key.split(",").map((k) => {
        const [tx, block] = k.split(":");
        return { tx, block: Number(block) };
      });

/** Keeps the reads a timeline served on its rows, in the browser alone: the
 *  server keeps one cache for every page. A read already held stays, and one
 *  that is incomplete or another transaction's is left for the route. */
export function keepServedReads(wallet: string, events: readonly BaseActivityEvent[]): void {
  if (typeof window === "undefined") return;
  for (const e of events) {
    const read = isLiquityV1Event(e) ? e.context.data.eventRead : undefined;
    const url = eventReadUrl(e.txHash, wallet);
    if (!url || !isEventRead(read) || cache.has(url)) continue;
    if (read.txHash?.toLowerCase() === e.txHash?.toLowerCase()) hold(url, read);
  }
}

/** The receipt read for one event with its loading state: null while loading
 *  or when it failed, and `pending` tells the two apart. */
export function useLiquityV1EventReadState(
  txHash?: string,
  wallet?: string,
): { read: LiquityV1EventRead | null; pending: boolean } {
  const url = eventReadUrl(txHash, wallet);
  const { value, pending } = useLoadState(url, isEventRead);
  useCardRead(CARD_READS.liquityV1Receipt, !url ? null : value ? "held" : pending ? "out" : "failed");
  return { read: value, pending };
}

/** The receipt reads for several transactions of one Trove, keyed by
 *  transaction, their blocks taken from `rows`; null with no transactions named
 *  and until every read has settled. A failed read is absent from the map. The
 *  cards' own reads share the cache. */
export function useLiquityV1EventReads(
  txHashes: readonly string[] | null,
  wallet: string | null | undefined,
  rows: readonly BaseActivityEvent[],
): Map<string, LiquityV1EventRead> | null {
  const key = useMemo(() => (wallet && txHashes ? picksKey(txHashes, rows) : null), [wallet, txHashes, rows]);
  const [state, setState] = useState<{ key: string; reads: Map<string, LiquityV1EventRead> } | null>(null);
  const stop = useLeaveSignal(wallet ?? "");
  useEffect(() => {
    if (key == null || !wallet) return;
    let live = true;
    loadLiquityV1EventReads(picksOf(key), wallet, () => live, stop.current).then((reads) => {
      if (live) setState({ key, reads });
    });
    return () => {
      live = false;
    };
  }, [key, wallet, stop]);
  return key != null && state?.key === key ? state.reads : null;
}

export interface LiquityV1Surplus {
  /** ETH this transaction credited to the owner in the CollSurplusPool. */
  surplus: number;
  surplusRaw: string;
  /** What the owner can still claim of it. */
  claimable: number;
  claimableRaw: string;
  pool: string;
  blockNumber: number;
  claimed: CollSurplusClaim | null;
}

const isSurplusRead = (d: unknown): d is CollSurplusRead =>
  d != null && typeof d === "object" && "surplusRaw" in d && "claimableRaw" in d;

const shift = (raw: string) => Number(raw) / 1e18;

/** The CollSurplusPool read's URL for one transaction and owner, both lower-cased: every caller of
 *  `useLiquityV1Surplus` (the card, the position page) builds this one string, so the
 *  page cache answers them all from one request. Null without both. */
export function collSurplusUrl(txHash?: string | null, owner?: string | null): string | null {
  return txHash && owner
    ? `/api/chain/liquity-family/coll-surplus?protocol=liquity-v1&branch=ETH&owner=${owner.toLowerCase()}&tx=${txHash.toLowerCase()}`
    : null;
}

/** A fixture's answers to the reads above, by transaction. */
export interface LiquityV1SeededReads {
  events: Record<string, LiquityV1EventRead>;
  surplus: Record<string, CollSurplusRead>;
}

/** Hands the page its answers, in the browser alone: the server keeps one
 *  cache for every page. */
export function seedLiquityV1Reads(wallet: string, reads: LiquityV1SeededReads): void {
  if (typeof window === "undefined") return;
  seeded.add(wallet.toLowerCase());
  for (const [tx, read] of Object.entries(reads.events)) hold(eventReadUrl(tx, wallet) as string, read);
  for (const [tx, read] of Object.entries(reads.surplus))
    cache.set(collSurplusUrl(tx, wallet) as string, Promise.resolve(read));
}

/** The surplus a full redemption or a liquidation left the owner; null while
 *  loading, on a failure, or when the transaction credited none. */
export function useLiquityV1Surplus(txHash?: string | null, owner?: string | null): LiquityV1Surplus | null {
  return useLiquityV1SurplusState(txHash, owner).surplus;
}

/** The surplus, and whether its read is out or failed. `credit`: what the
 *  transaction credited the owner in wei, "0" where the read found none; null
 *  while it is not read. */
export function useLiquityV1SurplusState(
  txHash?: string | null,
  owner?: string | null,
): { surplus: LiquityV1Surplus | null; credit: string | null; pending: boolean; failed: boolean } {
  const url = collSurplusUrl(txHash, owner);
  const { value, pending } = useLoadState(url, isSurplusRead);
  return {
    surplus: surplusOf(value),
    credit: value == null ? null : value.pool ? value.surplusRaw : "0",
    pending,
    failed: url != null && !pending && value == null,
  };
}

/** How a liquidation's collateral divides (`liquidationSplit`), and whether a
 *  read that would settle it is still out. The row's own receipt or its ratio
 *  settles most; the rest ask the CollSurplusPool, then the receipt, the two
 *  reads the position page makes of a liquidated life. */
export function useLiquityV1LiquidationSplit(
  ctx: LiquityV1Context,
  txHash?: string | null,
  owner?: string | null,
): { split: LiquityV1LiquidationSplit | null; pending: boolean } {
  const ask = liquidationSplit(ctx)?.state === "unread";
  const { credit, pending, failed } = useLiquityV1SurplusState(ask ? txHash : null, ask ? owner : null);
  const receipt = useLiquityV1EventReadState(failed ? (txHash ?? undefined) : undefined, owner ?? undefined);
  return {
    split: liquidationSplit(ctx, credit, receipt.read ?? ctx.eventRead),
    pending: ask && (pending || receipt.pending),
  };
}

function surplusOf(d: CollSurplusRead | null): LiquityV1Surplus | null {
  if (!d || !d.pool || d.surplusRaw === "0") return null;
  return {
    surplus: shift(d.surplusRaw),
    surplusRaw: d.surplusRaw,
    claimable: shift(d.claimableRaw),
    claimableRaw: d.claimableRaw,
    pool: d.pool,
    blockNumber: d.blockNumber,
    claimed: d.claimed,
  };
}
