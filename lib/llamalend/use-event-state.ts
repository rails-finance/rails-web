"use client";

// Client read for one LlamaLend event's before/after state
// (/api/chain/llamalend/event-state): the position at block − 1 and at the
// event's block. A mined block never changes, so each answer is kept for the
// page's life in this module and shared by the card's grid, its explanation
// and the Lifetime flows (hooks/useLlamalendFlows.ts); the card's read starts
// when it is opened.

import { useCardRead } from "@/components/shared/event-copy-context";
import { CARD_READS, type ReadWords } from "@/lib/shared/card-reads";
import { useEffect, useState } from "react";
import { usePageFixture } from "@/components/shared/page-fixture";
import { blockName } from "@/lib/shared/grouped-blocks";
import type { GroupedReads } from "@/lib/shared/level-reads";
import type { LlamalendEventState } from "@/lib/sources/chain/llamalend-event-state";
import type { LlamalendContext } from "@/lib/shared/types/event-shape";

export type { LlamalendEventState };

const cache = new Map<string, Promise<LlamalendEventState | null>>();
/** The same answers once they are in. */
const held = new Map<string, LlamalendEventState>();

const isState = (d: unknown): d is LlamalendEventState =>
  d != null && typeof d === "object" && "before" in d && "after" in d;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One attempt at the read, joined by everyone who asks for it meanwhile; an
 *  answer is kept, a miss is not. */
export function loadLlamalendEventState(url: string): Promise<LlamalendEventState | null> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (isState(d) ? d : null))
      .catch(() => null);
    p.then((v) => {
      if (v == null) cache.delete(url);
      else held.set(url, v);
    });
    cache.set(url, p);
  }
  return p;
}

/** One position's reads several blocks a request, held where the cards hold
 *  theirs. */
export function llamalendEventStateGroups<P extends { blockNumber: number }>(
  controller: string,
  user: string,
): GroupedReads<P, LlamalendEventState> {
  const base = `/api/chain/llamalend/event-state?controller=${controller.toLowerCase()}&user=${user.toLowerCase()}`;
  const one = (p: P) => `${base}&block=${p.blockNumber}`;
  const name = (p: P) => blockName(p.blockNumber);
  return {
    url: (picks) => `${base}&blocks=${picks.map(name).join(",")}`,
    name,
    held: (p) => held.get(one(p)) ?? null,
    keep: (p, body) => {
      if (!isState(body)) return null;
      held.set(one(p), body);
      cache.set(one(p), Promise.resolve(body));
      return body;
    },
  };
}

/** The read for an open card: up to three attempts. */
async function load(url: string): Promise<LlamalendEventState | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const d = await loadLlamalendEventState(url);
    if (d) return d;
    if (attempt < 2) await wait(1500 * (attempt + 1));
  }
  return null;
}

/** The read's URL, or null where it states nothing about this page's
 *  position (a liquidator-side row narrates someone else's). */
export function llamalendEventStateUrl(ctx: LlamalendContext, blockNumber?: number, wallet?: string): string | null {
  if (blockNumber == null || !wallet || ctx.role === "liquidator") return null;
  const q = new URLSearchParams({
    controller: ctx.controller.toLowerCase(),
    user: wallet.toLowerCase(),
    block: String(blockNumber),
  });
  // A third party's liquidation also reads the start of its block: health
  // there is what let it run.
  if (ctx.eventType === "liquidation" && !ctx.selfLiquidation && ctx.role !== "self") q.set("start", "1");
  return `/api/chain/llamalend/event-state?${q.toString()}`;
}

/** Whether an event's read is in hand, or it has none to make. */
export function isLlamalendEventStateHeld(ctx: LlamalendContext, blockNumber?: number, wallet?: string): boolean {
  const url = llamalendEventStateUrl(ctx, blockNumber, wallet);
  return url == null || held.has(url);
}

/** The before/after read for one event; null while loading or after a miss,
 *  and the card then draws what the event states. */
export function useLlamalendEventState(
  ctx: LlamalendContext,
  blockNumber?: number,
  wallet?: string,
  words: ReadWords = CARD_READS.llamalendLoan,
): LlamalendEventState | null {
  return useLlamalendEventStateRead(ctx, blockNumber, wallet, words) ?? null;
}

/** The same read, telling the two apart: undefined while it is on its way,
 *  null after a miss or where there is nothing to read. */
export function useLlamalendEventStateRead(
  ctx: LlamalendContext,
  blockNumber?: number,
  wallet?: string,
  words: ReadWords = CARD_READS.llamalendLoan,
): LlamalendEventState | null | undefined {
  // A page fixture's cards read nothing: each takes the miss.
  const fixture = usePageFixture() != null;
  const url = fixture ? null : llamalendEventStateUrl(ctx, blockNumber, wallet);
  const [state, setState] = useState<{ url: string; value: LlamalendEventState | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    load(url).then((d) => {
      if (live) setState({ url, value: d });
    });
    return () => {
      live = false;
    };
  }, [url]);
  useCardRead(words, !url ? null : state?.url !== url ? "out" : state.value ? "held" : "failed");
  if (!url) return null;
  if (state?.url !== url) return undefined;
  return state.value;
}

/** The read where a card or the chart already holds it; asks for nothing. */
export function heldLlamalendEventState(
  ctx: LlamalendContext,
  blockNumber?: number,
  wallet?: string,
): LlamalendEventState | null {
  const url = llamalendEventStateUrl(ctx, blockNumber, wallet);
  return (url && held.get(url)) || null;
}
