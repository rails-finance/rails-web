"use client";

import { useEffect, useState } from "react";
import { useChainId } from "@/lib/shared/chain-context";
import { usePageFixture } from "@/components/shared/page-fixture";

export interface ChainHead {
  blockNumber: number;
  blockTimestamp: number;
  /** "index": the newest block the index holds (Ethereum, Base); "rpc": the
   *  chain's latest (Arbitrum, Sepolia, or the api not answering). */
  source?: "index" | "rpc";
}

// Fetches the page's head (block + timestamp; on Ethereum and Base the newest
// block the index holds, see app/api/head/route.ts) from /api/head once on
// mount and again when the tab regains focus. The chain comes from context, so
// a Base route group stamps a Base block — a page that read Base state must not
// date itself by an Ethereum block, which is the same figure rendered against
// a chain it says nothing about. The recency stamp derives "~X ago"
// from blockTimestamp client-side, so the displayed age advances without any
// further RPC — only a focus (or reload) pulls a fresh head. Fail-soft: `head` stays
// null when the head is unavailable, so callers render nothing.
//
// Every reader on the page shares one request per chain (`readChainHead`): an
// answer is kept HEAD_KEEP_MS, the floor of app/api/head/route.ts's own cache,
// and callers that ask while it is in flight wait on the same request.
const HEAD_KEEP_MS = 5_000;
const heads = new Map<number, { at: number; read: Promise<ChainHead | null> }>();

/** The chain's head from /api/head, shared by every caller on the page; null
 *  where the read failed or answered no block. */
export function readChainHead(chainId: number): Promise<ChainHead | null> {
  const kept = heads.get(chainId);
  if (kept && Date.now() - kept.at < HEAD_KEEP_MS) return kept.read;
  const read = fetch(`/api/head?chain=${chainId}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (d && typeof d.blockNumber === "number" ? (d as ChainHead) : null))
    .catch(() => null);
  read.then((h) => {
    if (h == null && heads.get(chainId)?.read === read) heads.delete(chainId);
  });
  heads.set(chainId, { at: Date.now(), read });
  return read;
}

/** The head and whether its read has ended without one, so a caller can hold
 *  the stamp's place while the read is out and let it go once it has failed. */
export function useChainHeadRead(): { head: ChainHead | null; failed: boolean } {
  const chainId = useChainId();
  const [head, setHead] = useState<ChainHead | null>(null);
  const [failed, setFailed] = useState(false);
  // A fixture page reads no head: the stamp draws its missing state.
  const fixture = usePageFixture() != null;

  useEffect(() => {
    if (fixture) {
      setFailed(true);
      return;
    }
    let cancelled = false;
    const load = () =>
      readChainHead(chainId).then((h) => {
        if (cancelled) return;
        if (h) setHead(h);
        else setFailed(true);
      });
    load();
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [chainId, fixture]);

  return { head, failed: failed && head == null };
}
