// Times a Maple row states about its neighbours: when the previous row in the
// same pool happened (the period the row's "interest since" covers) and, for a
// queue fill, when its request was made (how long the fill waited). Read from
// the rows loaded on the page and the folders the index served: a folder's
// last member dates the row after it, even before the folder is opened.

import { inChainOrder } from "@/lib/shared/event-order";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isMapleEvent, type MapleContext } from "@/lib/shared/types/event-shape";
import type { ClaimParts } from "@/lib/maple/event-provenance";
import type { MaplePoolState } from "@/lib/sources/chain/maple-pool-state";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { printCount } from "@/lib/shared/plural";

export interface MapleRowTimes {
  /** Unix seconds of the previous row in this pool. */
  prevAt?: number;
  /** Queue fills: unix seconds of the request they filled. */
  requestAt?: number;
}

/** The pools a served folder's members sit in: its legs' pool keys, or the
 *  pools its boundary state names. */
export function folderPools(f: ServedFolder): Set<string> {
  const pools = new Set(f.legs.map((l) => l.asset.toLowerCase()));
  for (const key of Object.keys(f.stateAfter ?? {})) {
    const pool = key.split(":")[1];
    if (pool) pools.add(pool.toLowerCase());
  }
  return pools;
}

/** The most events a folder holds for the page to read it by itself. A larger
 *  one is read when the reader opens it, and a figure that needs its events
 *  waits for that: none is worked out from a part. */
export const MAPLE_READ_MOST = 500;

/** Folders whose members are not on the page, with the pools they cover. */
function unreadFolders(folders: readonly ServedFolder[] | null | undefined, read: ReadonlySet<string>) {
  return (folders ?? []).filter((f) => !read.has(f.responseId)).map((f) => ({ f, pools: folderPools(f) }));
}

export function mapleRowTimes(
  events: readonly BaseActivityEvent[],
  folders?: readonly ServedFolder[] | null,
  read: ReadonlySet<string> = new Set(),
): Map<string, MapleRowTimes> {
  // An unopened folder stands in the sequence at its last member: the row
  // after it dates its interest from that member. A folder over several pools
  // cannot say which pool its last member was in, so the rows after it in
  // those pools state no period rather than a wrong one.
  type Mark = { block: number; folder?: { at: number; pools: Set<string> }; event?: BaseActivityEvent };
  // A folder follows the rows of its last member's block: it is listed after
  // the events, and the sort keeps that.
  const marks: Mark[] = [
    ...inChainOrder(events.filter(isMapleEvent)).map((e) => ({ block: e.blockNumber ?? 0, event: e })),
    ...unreadFolders(folders, read).map(({ f, pools }) => ({
      block: f.lastBlock,
      folder: { at: f.lastAt, pools },
    })),
  ].sort((a, b) => a.block - b.block);
  const out = new Map<string, MapleRowTimes>();
  const lastInPool = new Map<string, number>();
  const requestAt = new Map<string, number>();
  for (const m of marks) {
    if (m.folder) {
      for (const pool of m.folder.pools) {
        if (m.folder.pools.size === 1) lastInPool.set(pool, m.folder.at);
        else lastInPool.delete(pool);
      }
      continue;
    }
    const e = m.event!;
    if (!isMapleEvent(e)) continue;
    const ctx = e.context.data;
    const times: MapleRowTimes = { prevAt: lastInPool.get(ctx.pool) };
    const reqKey = ctx.requestId != null ? `${ctx.pool}:${ctx.requestId}` : null;
    if (ctx.eventType === "request" && reqKey) requestAt.set(reqKey, e.timestamp);
    if (ctx.eventType === "request_fill" && reqKey) times.requestAt = requestAt.get(reqKey);
    out.set(e.id, times);
    lastInPool.set(ctx.pool, e.timestamp);
  }
  return out;
}

/** "4 h 36 min", "5 min", "2 d 3 h", from whole seconds. */
export function formatWait(seconds: number): string {
  const min = Math.round(seconds / 60);
  if (min < 1) return "under a minute";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ${min % 60} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

/** One stretch the wallet held shares in a pool, queued shares included:
 *  from the row that took the holding above zero to the row that left it
 *  empty (`toAt` null while held), with the pool's rate at each end. */
export interface MapleHeldStretch {
  fromAt: number;
  fromRate: number;
  toAt: number | null;
  toRate: number | null;
}

/** A pool's holding over the wallet's history: every stretch it held shares. */
export interface MaplePoolHolding {
  pool: string;
  firstAt: number;
  stretches: MapleHeldStretch[];
}

/** Event kinds that can leave a pool holding empty. */
const EMPTYING = new Set(["request_fill", "withdraw", "transfer_out"]);
/** Event kinds that never raise it. A request moves shares into the queue,
 *  which the holding counts. */
const NEVER_RAISING = new Set([...EMPTYING, "request", "request_decrease", "request_cancel"]);

/** Whether a folder could hold a row that left a pool empty. One pool's folder
 *  that never raises the holding and leaves some of it, by its header, does not. */
function couldEmpty(f: ServedFolder): boolean {
  if (f.other > 0) return true;
  const kinds = f.counts.filter((c) => c.count > 0).map((c) => c.key);
  if (!kinds.some((k) => EMPTYING.has(k))) return false;
  const pools = [...folderPools(f)];
  if (pools.length !== 1 || !kinds.every((k) => NEVER_RAISING.has(k))) return true;
  const left = (lane: string) => Number(f.stateAfter?.[`${lane}:${pools[0]}`] ?? 0);
  return !(left("shares") + left("escrow") > 0);
}

/** Per pool, the unread folders its held stretches need: any that could hold
 *  an emptying row, or the pool's first. `firstAt` is each pool's first row on
 *  the page. */
function holdingNeeds(
  firstAt: ReadonlyMap<string, number>,
  folders: readonly ServedFolder[] | null | undefined,
  read: ReadonlySet<string>,
): Map<string, ServedFolder[]> {
  const out = new Map<string, ServedFolder[]>();
  for (const { f, pools } of unreadFolders(folders, read)) {
    const emptying = couldEmpty(f);
    for (const pool of pools) {
      if (emptying || f.firstAt < (firstAt.get(pool) ?? Infinity)) out.set(pool, [...(out.get(pool) ?? []), f]);
    }
  }
  return out;
}

/** What a pool's held stretches wait for: the folders the reader has to open,
 *  and the pool's first row, on the page or in a folder (unix seconds). */
export interface MapleHoldingWait {
  folders: ServedFolder[];
  firstAt: number;
}

/** Per pool, that wait. A pool that also needs a folder the page reads by
 *  itself is left out. */
export function mapleHoldingWaits(
  events: readonly BaseActivityEvent[],
  folders: readonly ServedFolder[] | null | undefined,
  read: ReadonlySet<string>,
): Map<string, MapleHoldingWait> {
  const firstAt = new Map<string, number>();
  for (const e of events) {
    if (!isMapleEvent(e)) continue;
    const pool = e.context.data.pool;
    firstAt.set(pool, Math.min(firstAt.get(pool) ?? Infinity, e.timestamp));
  }
  return new Map(
    [...holdingNeeds(firstAt, folders, read)]
      .filter(([, need]) => need.every((f) => f.count > MAPLE_READ_MOST))
      .map(([pool, need]) => [
        pool,
        { folders: need, firstAt: Math.min(firstAt.get(pool) ?? Infinity, ...need.map((f) => f.firstAt)) },
      ]),
  );
}

/** Per pool, the stretches the wallet held shares, from each row's shares and
 *  queued shares after it and the pool rate in the row's block (assets ÷
 *  shares). A pool that needs an unread folder (`holdingNeeds`), or has a
 *  boundary row with no rate, gets nothing: its stretches are not on the
 *  page. The holding runs through any other folder. */
export function mapleHoldings(
  events: readonly BaseActivityEvent[],
  folders?: readonly ServedFolder[] | null,
  read: ReadonlySet<string> = new Set(),
): Map<string, MaplePoolHolding> {
  const rows = inChainOrder(events.filter(isMapleEvent));
  const out = new Map<string, MaplePoolHolding>();
  const bad = new Set<string>();
  const shares = new Map<string, number>();
  const escrow = new Map<string, number>();
  for (const e of rows) {
    if (!isMapleEvent(e)) continue;
    const ctx = e.context.data;
    const pool = ctx.pool;
    const before = (shares.get(pool) ?? 0) + (escrow.get(pool) ?? 0);
    if (ctx.sharesAfter != null) shares.set(pool, Number(ctx.sharesAfter));
    if (ctx.escrowAfter != null) escrow.set(pool, Number(ctx.escrowAfter));
    const after = (shares.get(pool) ?? 0) + (escrow.get(pool) ?? 0);
    const a = Number(ctx.raw?.rateAssets);
    const sh = Number(ctx.raw?.rateShares);
    const rate = a > 0 && sh > 0 ? a / sh : null;
    let h = out.get(pool);
    if (!h) {
      h = { pool, firstAt: e.timestamp, stretches: [] };
      out.set(pool, h);
    }
    if (before <= 0 && after > 0) {
      if (rate == null) bad.add(pool);
      h.stretches.push({ fromAt: e.timestamp, fromRate: rate ?? 0, toAt: null, toRate: null });
    } else if (before > 0 && after <= 0) {
      const open = h.stretches[h.stretches.length - 1];
      if (!open || rate == null) bad.add(pool);
      else Object.assign(open, { toAt: e.timestamp, toRate: rate });
    }
  }
  const firstAt = new Map([...out].map(([pool, h]) => [pool, h.firstAt]));
  for (const pool of holdingNeeds(firstAt, folders, read).keys()) bad.add(pool);
  for (const pool of bad) out.delete(pool);
  return out;
}

/** The wallet's stretches across its pools: one runs while any pool holds shares. */
export function mapleLives(holdings: ReadonlyMap<string, MaplePoolHolding>): { from: number; to: number | null }[] {
  const all = [...holdings.values()]
    .flatMap((h) => h.stretches.map((s) => ({ from: s.fromAt, to: s.toAt })))
    .sort((a, b) => a.from - b.from);
  const out: { from: number; to: number | null }[] = [];
  for (const s of all) {
    const last = out[out.length - 1];
    if (last && (last.to == null || s.from <= last.to)) {
      if (last.to != null) last.to = s.to == null ? null : Math.max(last.to, s.to);
    } else out.push({ ...s });
  }
  return out;
}

/** Unread folders the page reads by itself for the held stretches: those that
 *  could hold an emptying row. At most `cap`; past it the stretches stay
 *  unstated. */
export function mapleStretchFolders(
  folders: readonly ServedFolder[] | null | undefined,
  read: ReadonlySet<string>,
  cap = 6,
): ServedFolder[] {
  const need = (folders ?? []).filter((f) => !read.has(f.responseId) && f.count <= MAPLE_READ_MOST && couldEmpty(f));
  return need.length <= cap ? need : [];
}

/** The folders that hold a pool's first or last row, where the page has not
 *  read them and may (`MAPLE_READ_MOST`): the reads the yield window and the since-last-event line need. */
export function mapleBoundaryFolders(
  events: readonly BaseActivityEvent[],
  folders: readonly ServedFolder[] | null | undefined,
  read: ReadonlySet<string>,
): ServedFolder[] {
  const first = new Map<string, number>();
  const last = new Map<string, number>();
  for (const e of events) {
    if (!isMapleEvent(e)) continue;
    const pool = e.context.data.pool;
    first.set(pool, Math.min(first.get(pool) ?? Infinity, e.timestamp));
    last.set(pool, Math.max(last.get(pool) ?? -Infinity, e.timestamp));
  }
  const need = new Map<string, ServedFolder>();
  const oldest = new Map<string, ServedFolder>();
  const newest = new Map<string, ServedFolder>();
  for (const f of folders ?? []) {
    for (const pool of folderPools(f)) {
      if (!oldest.has(pool) || f.firstAt < oldest.get(pool)!.firstAt) oldest.set(pool, f);
      if (!newest.has(pool) || f.lastAt > newest.get(pool)!.lastAt) newest.set(pool, f);
    }
  }
  for (const [pool, f] of oldest) if (f.firstAt < (first.get(pool) ?? Infinity)) need.set(f.responseId, f);
  for (const [pool, f] of newest) if (f.lastAt > (last.get(pool) ?? -Infinity)) need.set(f.responseId, f);
  return [...need.values()].filter((f) => !read.has(f.responseId) && f.count <= MAPLE_READ_MOST);
}

/** One pool's stretch from the wallet's newest row to now. */
export interface MapleSinceLastEvent {
  pool: string;
  poolSymbol: string;
  assetSymbol: string;
  assetDecimals?: number;
  /** Unix seconds and block of the newest row in the pool. */
  lastAt: number;
  lastBlock: number;
  /** The claim just after that row, at its block rate (the row's own figure). */
  claimThen: number;
  claimThenExact: string;
  /** The claim now: (shares + escrowed) × the exit rate at `blockNow`. */
  claimNow: number;
  blockNow: number;
  /** claimNow − claimThen: the interest no row states. */
  interest: number;
  /** The newest row, and what the claim now is worked from: its receipts' rows. */
  row: MapleContext;
  parts: ClaimParts;
}

/** Per live pool, the interest since the wallet's newest row: the claim now
 *  less the claim that row left. Nothing moved the holding in between (every
 *  share movement is a row), so the difference is the pool's rate rising on
 *  it. A pool whose newest row sits in an unread folder gets nothing. */
export function mapleSinceLastEvent(
  events: readonly BaseActivityEvent[],
  folders: readonly ServedFolder[] | null | undefined,
  read: ReadonlySet<string>,
  pools: readonly {
    pool: string;
    symbol: string;
    assetSymbol: string;
    assetDecimals?: number;
    currentValue: number | null;
    shares: number;
    sharesRaw: string | null;
    escrowedShares: number;
    escrowedSharesRaw: string | null;
  }[],
  stateOf: (pool: string) => MaplePoolState | undefined,
): MapleSinceLastEvent[] {
  const unread = unreadFolders(folders, read);
  const newestIn = new Map(
    inChainOrder(events.filter(isMapleEvent)).map((e): [string, BaseActivityEvent] => [e.context.data.pool, e]),
  );
  const out: MapleSinceLastEvent[] = [];
  for (const p of pools) {
    const state = stateOf(p.pool);
    if (p.currentValue == null || state == null || p.shares + p.escrowedShares <= 0) continue;
    const newest = newestIn.get(p.pool);
    if (!newest || !isMapleEvent(newest)) continue;
    const lastBlock = newest.blockNumber ?? 0;
    if (unread.some(({ f, pools }) => pools.has(p.pool) && f.lastBlock >= lastBlock)) continue;
    const then = newest.context.data.valueAfter;
    if (then == null || !Number.isFinite(Number(then))) continue;
    const claimThen = Number(then);
    out.push({
      pool: p.pool,
      poolSymbol: p.symbol,
      assetSymbol: p.assetSymbol,
      assetDecimals: p.assetDecimals,
      lastAt: newest.timestamp,
      lastBlock,
      claimThen,
      claimThenExact: then,
      claimNow: p.currentValue,
      blockNow: state.blockNumber,
      interest: p.currentValue - claimThen,
      row: newest.context.data,
      parts: { sharesRaw: p.sharesRaw, escrowedRaw: p.escrowedSharesRaw, state },
    });
  }
  return out;
}

/** A live pool whose interest since the last event waits for the reader to
 *  open the folders its newest rows sit in. */
export interface MapleSinceLastWait {
  pool: string;
  assetSymbol: string;
  /** Unix seconds of the newest row in the pool. */
  lastAt: number;
  folders: ServedFolder[];
}

/** Those pools. One whose newest rows also sit in a folder the page reads by
 *  itself is left out. */
export function mapleSinceLastWaits(
  events: readonly BaseActivityEvent[],
  folders: readonly ServedFolder[] | null | undefined,
  read: ReadonlySet<string>,
  pools: readonly {
    pool: string;
    assetSymbol: string;
    currentValue: number | null;
    shares: number;
    escrowedShares: number;
  }[],
): MapleSinceLastWait[] {
  const newest = new Map<string, number>();
  for (const e of events) {
    if (!isMapleEvent(e)) continue;
    const pool = e.context.data.pool;
    newest.set(pool, Math.max(newest.get(pool) ?? 0, e.blockNumber ?? 0));
  }
  const unread = unreadFolders(folders, read);
  return pools.flatMap((p) => {
    if (p.currentValue == null || p.shares + p.escrowedShares <= 0) return [];
    const need = unread
      .filter((u) => u.pools.has(p.pool) && u.f.lastBlock >= (newest.get(p.pool) ?? 0))
      .map((u) => u.f);
    if (need.length === 0 || need.some((f) => f.count <= MAPLE_READ_MOST)) return [];
    return [
      { pool: p.pool, assetSymbol: p.assetSymbol, lastAt: Math.max(...need.map((f) => f.lastAt)), folders: need },
    ];
  });
}

/** "the group of 1,561 events", "the 2 groups of over 500 events": what a
 *  waiting figure asks the reader to load. */
export function waitedGroups(folders: readonly ServedFolder[]): string {
  return folders.length === 1
    ? `the group of ${folders[0].count.toLocaleString("en-US")} events`
    : `the ${printCount(folders.length)} groups of over ${printCount(MAPLE_READ_MOST)} events`;
}
/** How a waiting figure's group is loaded, beside a pane. */
export const LOAD_GROUP_WAY =
  'To load it, turn off "Group like events" in the timeline settings and press Load under the group.';
