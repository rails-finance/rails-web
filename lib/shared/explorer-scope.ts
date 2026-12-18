"use client";

// The asset preference over the explorers (ui-jobs 557): which explorers list
// any of the reader's assets, from the server's index
// (/api/prices/assets/explorers, lib/api/explorer-asset-index.ts), read once
// per page load.
//
// An explorer is "lists" (it lists a key the preference reaches), "none" (its
// list holds none of them) or "unknown" (Rails has no list for it, or the
// preference reaches a token outside the chooser's universe, which the index
// does not ship). Only "lists" shows (Miles, 9 Nov 2026); "unknown" is kept
// apart so each such explorer can be named as wanting an asset list.

import { useEffect, useMemo, useState } from "react";
import { useAssetScope } from "@/lib/shared/asset-scope";
import { SCOPE_KEYS } from "@/lib/shared/asset-scope-tokens";
import type { ScopedRows } from "@/components/shared/asset-scope-note";
import { LAUNCHED_PROTOCOLS, type ProtocolEntry } from "@/lib/shared/protocols";
import type { ChainId } from "@/lib/shared/chains";
import { chainShownUnder, shownUnderTestnets } from "@/lib/shared/chains";
import { useIncludeTestnets } from "@/lib/shared/testnet-preference";

export type ExplorerStatus = "lists" | "none" | "unknown";

interface Index {
  lists: Map<string, Set<string>>;
  unknown: Set<string>;
}

let pending: Promise<Index | null> | null = null;
let loaded: Index | null | undefined;

function load(): Promise<Index | null> {
  pending ??= fetch("/api/prices/assets/explorers")
    .then((r) => (r.ok ? r.json() : null))
    .then((b: { tokens: string[]; lists: Record<string, number[]>; unknown: string[] } | null) => {
      loaded = b
        ? {
            lists: new Map(Object.entries(b.lists).map(([id, ix]) => [id, new Set(ix.map((i) => b.tokens[i]))])),
            unknown: new Set(b.unknown),
          }
        : null;
      return loaded;
    })
    .catch(() => {
      pending = null;
      loaded = null;
      return null;
    });
  return pending;
}

export interface ExplorerScope {
  /** The preference is on and the index has arrived: the explorers are judged. */
  on: boolean;
  /** Settled: off, or judged, or the index failed (everything shows). */
  ready: boolean;
  /** The index could not be read: nothing is judged, and every explorer shows. */
  failed: boolean;
  statusOf: (id: string) => ExplorerStatus;
}

export function useExplorerScope(): ExplorerScope {
  const scope = useAssetScope();
  const [index, setIndex] = useState<Index | null | undefined>(loaded);
  const wanted = scope.keys != null;
  useEffect(() => {
    if (!wanted || index !== undefined) return;
    let live = true;
    load().then((i) => live && setIndex(i));
    return () => {
      live = false;
    };
  }, [wanted, index]);

  return useMemo(() => {
    const keys = scope.keys;
    const on = keys != null && index != null;
    // A key the index cannot speak for leaves every unmatched explorer unknown.
    const outside = keys != null && [...keys].some((k) => !SCOPE_KEYS.has(k));
    const statusOf = (id: string): ExplorerStatus => {
      if (!on || index.unknown.has(id)) return "unknown";
      const list = index.lists.get(id);
      if (!list) return "unknown";
      for (const k of keys) if (list.has(k)) return "lists";
      return outside ? "unknown" : "none";
    };
    return {
      on,
      ready: scope.ready && (keys == null || index !== undefined),
      failed: keys != null && index === null,
      statusOf,
    };
  }, [scope.keys, scope.ready, index]);
}

export interface ScopedRoster extends ScopedRows<ProtocolEntry> {
  /** Filtering now: the preference is on, judged, and this list is not lifted. */
  filtering: boolean;
  /** An explorer shows: it lists one of the reader's assets, or nothing is filtered. */
  shows: (id: string) => boolean;
  /** A chain shows: some explorer on it lists one of the reader's assets. */
  chainShows: (chainId: ChainId) => boolean;
  /** A chain shows in the nav chooser and the home tabs: `chainShows`, and not a
   *  testnet while "Include testnets" is off. */
  chainListed: (chainId: ChainId) => boolean;
  /** The launched explorers Rails cannot judge (hidden while filtering). */
  unknown: ProtocolEntry[];
}

/** The explorer roster under Focus (Miles, 9 Nov 2026: strict). An explorer
 *  shows only on a focused chain (every chain when none is focused) and, with
 *  assets picked, only where it lists a key the focus reaches; a chain only
 *  where one of its explorers shows. Chain focus alone needs no asset list, so
 *  the explorers Rails has none for show on their chain. `rows`, `total` and
 *  `unknown` count explorers across every chain the surface lists, for
 *  ScopeNote: by default the chains "Include testnets" lets through (the home
 *  directory, the chooser); `allChains` counts every chain (/protocols and
 *  /start, which list testnets whatever the switch says; decision 0070). */
export function useScopedRoster({ allChains = false }: { allChains?: boolean } = {}): ScopedRoster {
  const scope = useAssetScope();
  const ex = useExplorerScope();
  const [peek, setPeek] = useState(false);
  // "Include testnets" (ui-jobs 952) reaches the nav chooser and the home tabs
  // through `chainListed`; `/protocols` and `/start` keep `chainShows`.
  const testnets = useIncludeTestnets();
  const assets = scope.keys != null;
  // Judged: chains alone are known at once; assets wait for the index.
  const judged = scope.on && (!assets || ex.on);
  const filtering = judged && !peek;
  return useMemo(() => {
    const pool = allChains ? LAUNCHED_PROTOCOLS : shownUnderTestnets(testnets, LAUNCHED_PROTOCOLS);
    const listing = new Set(
      LAUNCHED_PROTOCOLS.filter((p) => scope.chainOk(p.chainId) && (!assets || ex.statusOf(p.id) === "lists")).map(
        (p) => p.id,
      ),
    );
    const chains = new Set(LAUNCHED_PROTOCOLS.filter((p) => listing.has(p.id)).map((p) => p.chainId));
    return {
      filtering,
      shows: (id) => !filtering || listing.has(id),
      chainShows: (c) => !filtering || chains.has(c),
      chainListed: (c) => chainShownUnder(testnets, c) && (!filtering || chains.has(c)),
      unknown: assets && ex.on ? pool.filter((p) => scope.chainOk(p.chainId) && ex.statusOf(p.id) === "unknown") : [],
      rows: filtering ? pool.filter((p) => listing.has(p.id)) : pool,
      total: pool.length,
      on: judged || (assets && ex.failed),
      failed: assets && ex.failed,
      peek,
      setPeek,
      listProps: { "data-scope-list": "", ...(ex.ready ? { "data-scope-ready": "" as const } : {}) },
    };
  }, [ex, scope, assets, judged, filtering, peek, testnets, allChains]);
}

/** How a chain's explorers stand to `keys`: "lists" where one lists a key,
 *  "unknown" where none does but one has no asset list (or a key is outside
 *  the index), "none" where every explorer on it has a list and none holds
 *  a key; null until the index has arrived. */
export function useChainListing(): ((keys: Set<string>, chain: number) => ExplorerStatus) | null {
  const [index, setIndex] = useState<Index | null | undefined>(loaded);
  useEffect(() => {
    if (index !== undefined) return;
    let live = true;
    load().then((i) => live && setIndex(i));
    return () => {
      live = false;
    };
  }, [index]);
  return useMemo(() => {
    if (!index) return null;
    return (keys, chain) => {
      const here = LAUNCHED_PROTOCOLS.filter((p) => p.chainId === chain);
      let unknown = here.length === 0 || [...keys].some((k) => !SCOPE_KEYS.has(k));
      for (const p of here) {
        const list = index.lists.get(p.id);
        if (!list || index.unknown.has(p.id)) {
          unknown = true;
          continue;
        }
        if ([...keys].some((k) => list.has(k))) return "lists";
      }
      return unknown ? "unknown" : "none";
    };
  }, [index]);
}
