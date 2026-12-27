"use client";

// Client-side reverse ENS resolution for the owner pills, batched.
// ---------------------------------------------------------------------------
// Each pill that lacks a backend-supplied name calls useEnsName(address); a
// module-level queue coalesces every address requested within a tick into ONE
// `/api/ens/reverse` call (so a listing page of ~20 owner pills is a single
// round trip, not 20). Results are cached in-module for the session, so
// paging back and forth never re-resolves. A failed call is asked again twice
// while a pill still waits on it; until a name lands the pill shows the short
// address.

import { useEffect, useState } from "react";
import { useHolderFacts } from "@/components/shared/holder-facts";
import { usePageFixture } from "@/components/shared/page-fixture";

const ADDR_RE = /^0x[0-9a-f]{40}$/;

// Resolved names, keyed by lower-cased address. A present key (even → null)
// means "already resolved, don't re-request".
const cache = new Map<string, string | null>();
// Addresses queued for the next flush.
const queue = new Set<string>();
// Addresses in a call that has not answered: a pill mounting meanwhile waits
// on that call.
const sent = new Set<string>();
// address → listeners waiting on it.
const subscribers = new Map<string, Set<(name: string | null) => void>>();
// Failed calls in a row per address.
const misses = new Map<string, number>();
let flushScheduled = false;

const MAX_PER_CALL = 100;
const ATTEMPTS = 3;
const RETRY_MS = 3_000;

function scheduleFlush() {
  if (flushScheduled) return;
  flushScheduled = true;
  // A macrotask tick lets a full render pass of pills enqueue before we fire.
  setTimeout(flush, 16);
}

/** After a failed call: ask again for the addresses a pill still waits on,
 *  and after the last attempt let them go, so a later mount asks afresh. */
function retry(chunk: readonly string[]) {
  const again: string[] = [];
  for (const addr of chunk) {
    const n = (misses.get(addr) ?? 0) + 1;
    if (n < ATTEMPTS && subscribers.get(addr)?.size) {
      misses.set(addr, n);
      again.push(addr);
    } else {
      misses.delete(addr);
      subscribers.delete(addr);
    }
  }
  if (again.length === 0) return;
  setTimeout(() => {
    for (const addr of again) {
      if (cache.has(addr) || sent.has(addr)) continue;
      if (subscribers.get(addr)?.size) queue.add(addr);
      else misses.delete(addr);
    }
    if (queue.size > 0) scheduleFlush();
  }, RETRY_MS);
}

async function flush() {
  flushScheduled = false;
  const batch = Array.from(queue);
  queue.clear();
  if (batch.length === 0) return;

  // Chunk defensively — the queue is normally a single page, but never let one
  // call exceed the route's cap.
  for (const addr of batch) sent.add(addr);
  for (let i = 0; i < batch.length; i += MAX_PER_CALL) {
    const chunk = batch.slice(i, i + MAX_PER_CALL);
    try {
      const res = await fetch(`/api/ens/reverse?addresses=${chunk.join(",")}`);
      if (!res.ok) throw new Error(`names: ${res.status}`);
      const names: Record<string, string | null> = (await res.json()).names ?? {};
      // An address the answer leaves out was not read: asked again as a
      // failed call is.
      const unread = chunk.filter((addr) => !(addr in names));
      if (unread.length > 0) retry(unread);
      for (const addr of chunk) {
        if (!(addr in names)) continue;
        const name = names[addr];
        cache.set(addr, name);
        misses.delete(addr);
        subscribers.get(addr)?.forEach((cb) => cb(name));
        subscribers.delete(addr);
      }
    } catch {
      retry(chunk);
    } finally {
      for (const addr of chunk) sent.delete(addr);
    }
  }
}

/**
 * Reverse-resolve one address to its primary ENS name, or null. Returns null
 * until resolution lands (or if there is no name). Pass null to skip (e.g. a
 * closed position with no owner). Safe to call in a listing — lookups batch.
 * The page's holder takes the name the page came with and is never asked.
 */
export function useEnsName(address: string | null | undefined): string | null {
  const key = address?.toLowerCase() ?? "";
  // A fixture page's addresses are made up: no name, and no request.
  const fixture = usePageFixture() != null;
  const given = useHolderFacts(address);
  const valid = !fixture && !given && ADDR_RE.test(key);
  const [name, setName] = useState<string | null>(() => (valid ? (cache.get(key) ?? null) : null));

  useEffect(() => {
    if (!valid) {
      setName(null);
      return;
    }
    if (cache.has(key)) {
      setName(cache.get(key) ?? null);
      return;
    }

    let live = true;
    const cb = (resolved: string | null) => {
      if (live) setName(resolved);
    };
    let set = subscribers.get(key);
    if (!set) {
      set = new Set();
      subscribers.set(key, set);
    }
    set.add(cb);
    if (!sent.has(key)) {
      queue.add(key);
      scheduleFlush();
    }

    return () => {
      live = false;
      subscribers.get(key)?.delete(cb);
    };
  }, [key, valid]);

  return given && !fixture ? (given.name ?? null) : name;
}
