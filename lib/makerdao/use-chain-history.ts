"use client";

// Client reads for the MakerDAO vault page's two historic chain reads
// (/api/chain/makerdao/ilk-at and /api/chain/makerdao/auction). A mined block
// never changes, so each answer is kept for the page's life in this module and
// shared by every surface that asks: the page asks once for its rows' blocks
// and its liquidations, and a card opened later reads the same answer. A
// fixture page's reads are its file's (lib/makerdao/fixture-reads.tsx).

import { useEffect, useMemo, useState } from "react";
import type {
  MakerAuctionRead,
  MakerIlkAt,
  MakerIlkAtResponse,
  MakerMatChangesResponse,
  MakerTxContext,
} from "@/lib/makerdao/chain-history-types";
import { useMakerFixtureReads } from "@/lib/makerdao/fixture-reads";
import {
  encodeTxContextItems,
  readTxBatchWithRetry,
  txContextBatches,
  txContextKey,
  type TxContextItem,
} from "@/lib/makerdao/tx-context-batch";

const MAX_BLOCKS = 60;

const ilkAtCache = new Map<string, Promise<MakerIlkAt | null>>();
/** The reads that are in, by ilk and block. */
const ilkAtHeld = new Map<string, MakerIlkAt>();

export const isMakerIlkAtHeld = (ilk: string, block: number): boolean => ilkAtHeld.has(`${ilk}:${block}`);
/** The ilk's state at a block, where a card on the page has read it. */
export const heldMakerIlkAt = (ilk: string, block: number): MakerIlkAt | undefined => ilkAtHeld.get(`${ilk}:${block}`);
const auctionCache = new Map<string, Promise<MakerAuctionRead | null>>();

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchJson<T>(url: string, ok: (d: unknown) => d is T): Promise<T | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url);
      if (r.ok) {
        const d = await r.json();
        if (ok(d)) return d;
      }
    } catch {
      // Network failure: try again.
    }
    if (attempt < 2) await wait(1500 * (attempt + 1));
  }
  return null;
}

const isIlkAt = (d: unknown): d is MakerIlkAtResponse => d != null && typeof d === "object" && "reads" in d;
const isAuction = (d: unknown): d is MakerAuctionRead => d != null && typeof d === "object" && "kind" in d;

/** Start (or join) the reads for `blocks` of one ilk. Blocks already asked for
 *  share their first request. */
function loadIlkAt(ilk: string, blocks: number[]): Map<number, Promise<MakerIlkAt | null>> {
  const out = new Map<number, Promise<MakerIlkAt | null>>();
  const missing = [...new Set(blocks)].filter((b) => !ilkAtCache.has(`${ilk}:${b}`));
  for (let i = 0; i < missing.length; i += MAX_BLOCKS) {
    const chunk = missing.slice(i, i + MAX_BLOCKS);
    const q = new URLSearchParams({ ilk, blocks: chunk.join(",") });
    const req = fetchJson(`/api/chain/makerdao/ilk-at?${q.toString()}`, isIlkAt);
    for (const b of chunk) {
      const key = `${ilk}:${b}`;
      const p = req.then((d) => d?.reads[String(b)] ?? null);
      p.then((v) => {
        if (v == null) ilkAtCache.delete(key);
        else ilkAtHeld.set(key, v);
      });
      ilkAtCache.set(key, p);
    }
  }
  for (const b of blocks) out.set(b, ilkAtCache.get(`${ilk}:${b}`)!);
  return out;
}

/** The ilk's state at each of `blocks`, keyed by block. Blocks still loading or
 *  unread are absent. `limit` caps how many blocks one page asks for; past it
 *  the answer is `null`, and a caller states what it could not value. */
export function useMakerIlkAt(
  ilk: string | null | undefined,
  blocks: readonly number[],
  limit = Infinity,
): { reads: Map<number, MakerIlkAt>; complete: boolean } | null {
  const key = useMemo(() => [...new Set(blocks)].sort((a, b) => a - b).join(","), [blocks]);
  const [state, setState] = useState<{ key: string; reads: Map<number, MakerIlkAt>; complete: boolean } | null>(null);
  const tooMany = key ? key.split(",").length > limit : false;
  const fixture = useMakerFixtureReads();
  const fixed = useMemo(() => {
    if (!fixture || !ilk || !key || tooMany) return null;
    const list = key.split(",");
    const reads = new Map(list.flatMap((b) => (fixture.ilkAt?.[b] ? [[Number(b), fixture.ilkAt[b]] as const] : [])));
    return { reads, complete: reads.size === list.length };
  }, [fixture, ilk, key, tooMany]);
  useEffect(() => {
    if (fixture || !ilk || !key || tooMany) return;
    let live = true;
    const list = key.split(",").map(Number);
    const promises = loadIlkAt(ilk, list);
    Promise.all([...promises.values()]).then((got) => {
      if (!live) return;
      const reads = new Map<number, MakerIlkAt>();
      got.forEach((g) => {
        if (g) reads.set(g.block, g);
      });
      setState({ key: `${ilk}|${key}`, reads, complete: reads.size === list.length });
    });
    return () => {
      live = false;
    };
  }, [fixture, ilk, key, tooMany]);
  if (fixture) return fixed;
  if (!ilk || !key || tooMany || state?.key !== `${ilk}|${key}`) return null;
  return { reads: state.reads, complete: state.complete };
}

function loadAuction(txHash: string, urn: string): Promise<MakerAuctionRead | null> {
  const k = `${txHash.toLowerCase()}:${urn.toLowerCase()}`;
  let p = auctionCache.get(k);
  if (!p) {
    const q = new URLSearchParams({ tx: txHash, urn });
    p = fetchJson(`/api/chain/makerdao/auction?${q.toString()}`, isAuction);
    p.then((v) => {
      if (v == null || (v.kind === "clipper" && !v.settled)) auctionCache.delete(k);
    });
    auctionCache.set(k, p);
  }
  return p;
}

/** Every liquidation's auction, keyed by the grab row's transaction hash.
 *  Absent while loading or after a failed read. */
export function useMakerAuctions(grabs: readonly { txHash: string; urn: string }[]): Map<string, MakerAuctionRead> {
  const key = useMemo(
    () =>
      [...new Set(grabs.map((g) => `${g.txHash.toLowerCase()}:${g.urn.toLowerCase()}`))]
        .filter((k) => /^0x[0-9a-f]{64}:0x[0-9a-f]{40}$/.test(k))
        .sort()
        .join(","),
    [grabs],
  );
  const [state, setState] = useState<{ key: string; map: Map<string, MakerAuctionRead> } | null>(null);
  const fixture = useMakerFixtureReads();
  const fixed = useMemo(
    () =>
      fixture
        ? new Map(
            (fixture.auctions ?? [])
              .filter((a) => key.split(",").includes(`${a.txHash.toLowerCase()}:${a.urn.toLowerCase()}`))
              .map((a) => [a.txHash.toLowerCase(), a]),
          )
        : null,
    [fixture, key],
  );
  useEffect(() => {
    if (fixture || !key) return;
    let live = true;
    const pairs = key.split(",").map((k) => k.split(":") as [string, string]);
    Promise.all(pairs.map(([tx, urn]) => loadAuction(tx, urn))).then((got) => {
      if (!live) return;
      const map = new Map<string, MakerAuctionRead>();
      got.forEach((g, i) => {
        if (g) map.set(pairs[i][0], g);
      });
      setState({ key, map });
    });
    return () => {
      live = false;
    };
  }, [fixture, key]);
  if (fixed) return fixed;
  return state?.key === key ? state.map : EMPTY;
}

const EMPTY = new Map<string, MakerAuctionRead>();

const txContextCache = new Map<string, Promise<MakerTxContext | null>>();
const txContextHeld = new Map<string, MakerTxContext>();
/** A transaction's context, where a card on the page has read it for itself. */
export const heldMakerTxContext = (tx: string): MakerTxContext | undefined => txContextHeld.get(`${tx}|`);
const matCache = new Map<string, Promise<MakerMatChangesResponse | null>>();
const isTxContext = (d: unknown): d is MakerTxContext => d != null && typeof d === "object" && "parties" in d;
const isTxContexts = (d: unknown): d is { contexts: Record<string, unknown> } =>
  d != null && typeof d === "object" && "contexts" in d && typeof d.contexts === "object" && d.contexts != null;
const isMatChanges = (d: unknown): d is MakerMatChangesResponse => d != null && typeof d === "object" && "changes" in d;

function cached<T>(cache: Map<string, Promise<T | null>>, key: string, load: () => Promise<T | null>) {
  let p = cache.get(key);
  if (!p) {
    p = load();
    p.then((v) => {
      if (v == null) cache.delete(key);
    });
    cache.set(key, p);
  }
  return p;
}

let txBatchQueue: Promise<unknown> = Promise.resolve();

/** One batch's contexts by key, the entries left null asked again
 *  (readTxBatchWithRetry). */
const readTxBatch = (batch: readonly TxContextItem[]) =>
  readTxBatchWithRetry(
    batch,
    async (left) => {
      const url = `/api/chain/makerdao/tx-contexts?${new URLSearchParams({ items: encodeTxContextItems(left) }).toString()}`;
      const d = await fetchJson(url, isTxContexts);
      if (d == null) return null;
      return Object.fromEntries<MakerTxContext | null>(
        left.map((i) => {
          const c = d.contexts[txContextKey(i)];
          return [txContextKey(i), c && isTxContext(c) ? c : null] as const;
        }),
      );
    },
    wait,
  );

/** Start the reads for the transactions not yet asked for, in batches
 *  (lib/makerdao/tx-context-batch.ts). A transaction whose read failed reads
 *  as null, and its cache entry goes so a later render asks again. */
function loadTxContexts(items: readonly [string, string][]) {
  const missing = items
    .filter(([tx, addrs]) => !txContextCache.has(`${tx}|${addrs}`))
    .map(([tx, addrs]) => ({ tx, addresses: addrs ? addrs.split(",") : [] }));
  for (const batch of txContextBatches(missing)) {
    // One batch at a time: the route reads a batch six at once, so the server
    // sees no more at once than the browser sent before the batches.
    const req = txBatchQueue.then(() => readTxBatch(batch));
    txBatchQueue = req;
    for (const item of batch) {
      const k = txContextKey(item);
      const p = req.then((m) => m.get(k) ?? null);
      p.then((v) => {
        if (v == null) txContextCache.delete(k);
        else txContextHeld.set(k, v);
      });
      txContextCache.set(k, p);
    }
  }
}

/** Each transaction's context (lib/sources/chain/makerdao-tx-context.ts),
 *  keyed by transaction hash. `requests` pairs a hash with the addresses its
 *  rows name. Absent while loading or after a failed read. */
export function useMakerTxContexts(
  requests: readonly { txHash: string; addresses: string[] }[],
): Map<string, MakerTxContext> {
  const key = useMemo(
    () =>
      requests
        .filter((r) => /^0x[0-9a-f]{64}$/i.test(r.txHash))
        .map(
          (r) => `${r.txHash.toLowerCase()}|${[...new Set(r.addresses.map((a) => a.toLowerCase()))].sort().join(",")}`,
        )
        .sort()
        .join(";"),
    [requests],
  );
  const [state, setState] = useState<{ key: string; map: Map<string, MakerTxContext> } | null>(null);
  // A fixture holds none: each reads as a failed read.
  const fixture = useMakerFixtureReads() != null;
  useEffect(() => {
    if (fixture || !key) return;
    let live = true;
    const items = key.split(";").map((k) => k.split("|") as [string, string]);
    loadTxContexts(items);
    Promise.all(items.map(([tx, addrs]) => txContextCache.get(`${tx}|${addrs}`)!)).then((got) => {
      if (!live) return;
      const map = new Map<string, MakerTxContext>();
      got.forEach((g, i) => {
        if (g) map.set(items[i][0], g);
      });
      setState({ key, map });
    });
    return () => {
      live = false;
    };
  }, [fixture, key]);
  return state?.key === key ? state.map : EMPTY_TX;
}

/** Whether transactions asked for are still on their way. */
export const txContextsOut = (map: ReadonlyMap<string, MakerTxContext>): boolean => map === EMPTY_TX;

const EMPTY_TX = new Map<string, MakerTxContext>();

/** The changes in one block span, both ends included. A span inside one this
 *  page already asked for is cut from that answer; it is read alone only where
 *  that read failed. A span that starts where one already asked for does and
 *  ends later (the live block arriving after the rows) reads the blocks after
 *  it and joins the two. An answer that does not cover the blocks asked for is
 *  a failed read. `within`: a span the page asks for as well, read in place
 *  of one inside it. */
function loadMatChanges(ilk: string, span: string, within?: string): Promise<MakerMatChangesResponse | null> {
  const [from, to] = span.split("-").map(Number);
  const read = async (start = from) => {
    const got = await fetchJson(
      `/api/chain/makerdao/mat-changes?${new URLSearchParams({ ilk, from: String(start), to: String(to) }).toString()}`,
      isMatChanges,
    );
    return got && got.fromBlock <= start && got.toBlock >= to ? got : null;
  };
  if (within && within !== span) {
    const [f, t] = within.split("-").map(Number);
    if (f <= from && t >= to) void loadMatChanges(ilk, within);
  }
  return cached(matCache, `${ilk}:${span}`, () => {
    let shorter: { to: number; answer: Promise<MakerMatChangesResponse | null> } | null = null;
    for (const [key, wide] of matCache) {
      if (!key.startsWith(`${ilk}:`)) continue;
      const [f, t] = key
        .slice(ilk.length + 1)
        .split("-")
        .map(Number);
      if (f === from && t >= f && t < to && t > (shorter?.to ?? 0)) shorter = { to: t, answer: wide };
      if (f > from || t < to) continue;
      return wide.then((w) =>
        w
          ? { ...w, fromBlock: from, toBlock: to, changes: w.changes.filter((c) => c.block >= from && c.block <= to) }
          : read(),
      );
    }
    if (!shorter) return read();
    const { to: end, answer } = shorter;
    return Promise.all([answer, read(end + 1)]).then(([head, tail]) => {
      if (!head) return read();
      return (
        tail && { ...tail, fromBlock: from, changes: [...head.changes, ...tail.changes.filter((c) => c.block > end)] }
      );
    });
  });
}

/** Changes to an ilk's minimum ratio inside each [from, to] block span, keyed
 *  by `${from}-${to}`. `within`: the vault's life, which its flows ask for
 *  (hooks/useMakerFlows.ts); the spans are cut from that one read. */
export function useMakerMatChanges(
  ilk: string | null | undefined,
  spans: readonly { from: number; to: number }[],
  within?: string,
): Map<string, MakerMatChangesResponse> {
  const key = useMemo(
    () => (ilk ? [...new Set(spans.map((s) => `${s.from}-${s.to}`))].sort().join(",") : ""),
    [ilk, spans],
  );
  const [state, setState] = useState<{ key: string; map: Map<string, MakerMatChangesResponse> } | null>(null);
  const fixture = useMakerFixtureReads();
  const fixed = useMemo(() => {
    if (!fixture) return null;
    const map = new Map<string, MakerMatChangesResponse>();
    if (ilk && key && fixture.matChanges)
      for (const span of key.split(",")) {
        const [from, to] = span.split("-").map(Number);
        const changes = fixture.matChanges.filter((c) => c.block >= from && c.block <= to);
        map.set(span, { ilk, fromBlock: from, toBlock: to, changes });
      }
    return map;
  }, [fixture, ilk, key]);
  useEffect(() => {
    if (fixture || !ilk || !key) return;
    let live = true;
    const items = key.split(",");
    Promise.all(items.map((span) => loadMatChanges(ilk, span, within))).then((got) => {
      if (!live) return;
      const map = new Map<string, MakerMatChangesResponse>();
      got.forEach((g, i) => {
        if (g) map.set(items[i], g);
      });
      setState({ key: `${ilk}|${key}`, map });
    });
    return () => {
      live = false;
    };
  }, [fixture, ilk, key, within]);
  if (fixed) return fixed;
  return state?.key === `${ilk}|${key}` ? state.map : EMPTY_MAT;
}

const EMPTY_MAT = new Map<string, MakerMatChangesResponse>();
