// What the vault index does when part of it did not answer
// (lib/vaults/index-read.ts): the last good read of a roster stands in for a
// failed one, and the index is read again after a fixed wait.
// ----------------------------------------------------------------------------
// A roster's loader answers a failed read with no rows, or with its catalogue
// and no totals, and throws nothing. `withHeld` puts the last good read of that
// roster in its place, under its own block and time, and names it in
// `gaps.held`; with no good read under HELD_MAX_HOURS old it is named in
// `gaps.rosters`.
//
// The good reads are kept per process (`IndexKeeper.held`), and the merged
// index is what goes into the data cache, so a held roster reaches the other
// instances through the cached index. An instance holds every roster it has
// read or been served from that cache.
//
// Next's data cache serves a partial index for its whole window like any
// other, so `load` looks at when it was taken: under INDEX_RETRY_MS it stands,
// past that it is read again, once per process however many requests ask. A
// read that throws counts as a try.

import type { VaultIndexRead } from "@/lib/vaults/index-read";
import { rethrowAtBuild } from "@/lib/sources/api/route-gate";
import {
  VAULT_INDEX_LISTED,
  vaultIndexKey,
  vaultIndexRosterKey,
  vaultIndexRosterKeyOf,
  type VaultIndexRoster,
} from "@/lib/vaults/index-rosters";
import type { VaultSummary } from "@/lib/vaults/summary";
import type { VaultYield } from "@/lib/vaults/yield";

/** How long a partial index stands before it is read again. */
export const INDEX_RETRY_SECONDS = 60;
const INDEX_RETRY_MS = INDEX_RETRY_SECONDS * 1000;

/** How long a whole index is reused before it is read again. */
export const INDEX_WINDOW_SECONDS = 300;
const INDEX_WINDOW_MS = INDEX_WINDOW_SECONDS * 1000;

/** The oldest a roster's last good read may be and still stand in for it. */
export const HELD_MAX_HOURS = 24;
const HELD_MAX_MS = HELD_MAX_HOURS * 3_600_000;

type RosterRef = Pick<VaultIndexRoster, "protocol" | "chainId">;

/** What the index is missing. */
export interface VaultIndexGaps {
  /** Rosters with no read behind them: their vaults are absent, or have no totals. */
  rosters: RosterRef[];
  /** Rosters whose latest read failed, shown from the last good one. */
  held: (RosterRef & { readAt: string })[];
  /** A holders census did not answer. */
  holders: boolean;
  /** The daily store did not answer. */
  yields: boolean;
  /** The read is still running: `rosters` are not read yet, and `held` stand in until it ends. */
  late?: true;
}

/** rails-server's part of the index did not answer: the index notice says so. */
export const indexDown = ({ gaps: g }: Pick<VaultIndexRead, "gaps">): boolean => g.holders || g.yields;

/** The latest read did not answer whole. */
export const hasGaps = (r: Pick<VaultIndexRead, "gaps">): boolean =>
  indexDown(r) || r.gaps.rosters.length > 0 || r.gaps.held.length > 0;

/** One roster's part of an index: its entry, its vaults and their yields. */
interface HeldRoster {
  roster: VaultIndexRoster;
  vaults: VaultSummary[];
  yields: Record<string, VaultYield>;
}

/** The last good read of each roster, by its key. */
export type HeldRosters = Map<string, HeldRoster>;

/** A roster answered when it has a read behind it and one of its vaults has
 *  its total, the rule its own loader caches by. */
const answered = (roster: VaultIndexRoster | undefined, vaults: readonly VaultSummary[]): roster is VaultIndexRoster =>
  roster != null && !roster.chainStale && vaults.some((v) => v.totalAssets != null);

function byRoster(vaults: readonly VaultSummary[]): Map<string, VaultSummary[]> {
  const out = new Map<string, VaultSummary[]>();
  for (const v of vaults) {
    const k = vaultIndexRosterKeyOf(v);
    const list = out.get(k);
    if (list) list.push(v);
    else out.set(k, [v]);
  }
  return out;
}

/** Keeps every roster of `index` that answered and is newer than the one held. */
export function holdRosters(index: VaultIndexRead, held: HeldRosters): void {
  const vaults = byRoster(index.vaults);
  for (const roster of index.rosters) {
    const k = vaultIndexRosterKey(roster);
    const had = held.get(k);
    if (had && Date.parse(had.roster.readAt) >= Date.parse(roster.readAt)) continue;
    const mine = vaults.get(k) ?? [];
    if (!answered(roster, mine)) continue;
    const yields: Record<string, VaultYield> = {};
    for (const v of mine) {
      const y = index.yields[vaultIndexKey(v)];
      if (y) yields[vaultIndexKey(v)] = y;
    }
    held.set(k, { roster, vaults: mine, yields });
  }
}

/** `index` with each listed roster that did not answer taken from `held`, and
 *  its gaps named. A roster `index` already holds takes the newer good read of
 *  the two, and is unread once that is past HELD_MAX_HOURS at `at`. */
export function withHeld(
  index: VaultIndexRead,
  held: HeldRosters,
  at: number,
  listed: readonly RosterRef[] = VAULT_INDEX_LISTED(),
): VaultIndexRead {
  const vaults = byRoster(index.vaults);
  const entries = new Map(index.rosters.map((r) => [vaultIndexRosterKey(r), r]));
  const gaps: VaultIndexGaps = { ...index.gaps, rosters: [], held: [] };
  let yields = index.yields;
  for (const { protocol, chainId } of listed) {
    const k = vaultIndexRosterKey({ protocol, chainId });
    const entry = entries.get(k);
    const mine = vaults.get(k) ?? [];
    const stands = answered(entry, mine);
    const heldBefore = index.gaps.held.some((h) => vaultIndexRosterKey(h) === k);
    if (stands && !heldBefore) continue;
    const kept = held.get(k);
    const good =
      stands && !(kept && Date.parse(kept.roster.readAt) > Date.parse(entry.readAt))
        ? { roster: entry, vaults: mine, yields: {} }
        : kept;
    if (!good || at - Date.parse(good.roster.readAt) > HELD_MAX_MS) {
      gaps.rosters.push({ protocol, chainId });
      if (stands) {
        entries.set(k, { ...entry, chainStale: true, blockNumber: 0, readBy: undefined, count: 0 });
        vaults.set(k, []);
      }
      continue;
    }
    entries.set(k, good.roster);
    vaults.set(k, good.vaults);
    yields = { ...good.yields, ...yields };
    gaps.held.push({ protocol, chainId, readAt: good.roster.readAt });
  }
  if (gaps.rosters.length === 0 && gaps.held.length === 0) return { ...index, gaps };
  // The index's order is its rosters'.
  const order = [...new Set([...listed.map(vaultIndexRosterKey), ...entries.keys()])];
  return {
    ...index,
    gaps,
    yields,
    rosters: order.flatMap((k) => entries.get(k) ?? []),
    vaults: order.flatMap((k) => vaults.get(k) ?? []),
  };
}

export interface IndexKeeper {
  held: HeldRosters;
  /** The newest index this process read. */
  last: VaultIndexRead | null;
  /** When this process last started a read, ms. */
  triedAt: number;
}

export const newIndexKeeper = (): IndexKeeper => ({ held: new Map(), last: null, triedAt: 0 });

/** The index's reads over one keeper: `refresh` for the data cache to
 *  store, `load` for a page, `unanswered` for one whose read took too long. `read` is the plain read, shared among callers. */
export function keptIndex(
  keeper: IndexKeeper,
  read: () => Promise<VaultIndexRead>,
  opts: { now?: () => number; listed?: () => readonly RosterRef[] } = {},
) {
  const now = opts.now ?? Date.now;
  const listed = opts.listed ?? VAULT_INDEX_LISTED;
  const refresh = async (): Promise<VaultIndexRead> => {
    keeper.triedAt = now();
    const index = await read();
    holdRosters(index, keeper.held);
    const merged = withHeld(index, keeper.held, now(), listed());
    keeper.last = merged;
    return merged;
  };
  const load = async (fromCache: () => Promise<VaultIndexRead>): Promise<VaultIndexRead> => {
    const cached = await fromCache();
    holdRosters(cached, keeper.held);
    if (!hasGaps(cached)) return cached;
    const taken = (r: VaultIndexRead) => Date.parse(r.takenAt);
    const newest = keeper.last && taken(keeper.last) > taken(cached) ? keeper.last : cached;
    // A retry's whole index is not written to the data cache, which goes on
    // answering with the partial one until its window ends.
    if (!hasGaps(newest) && now() - taken(newest) < INDEX_WINDOW_MS) return newest;
    if (now() - Math.max(taken(newest), keeper.triedAt) < INDEX_RETRY_MS)
      return withHeld(newest, keeper.held, now(), listed());
    try {
      return await refresh();
    } catch (error) {
      rethrowAtBuild(error);
      console.error("The vault index did not answer its retry:", error);
      return withHeld(newest, keeper.held, now(), listed());
    }
  };
  /** Each listed roster from its last good read, or named as not read yet. */
  const unanswered = (): VaultIndexRead =>
    withHeld(
      {
        vaults: [],
        yields: {},
        takenAt: new Date(now()).toISOString(),
        gaps: { rosters: [], held: [], holders: false, yields: false, late: true },
        rosters: [],
      },
      keeper.held,
      now(),
      listed(),
    );
  return { refresh, load, unanswered };
}
