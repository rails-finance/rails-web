"use client";

// The liquidation price's reads, up to 60 past blocks a press, asked a group
// of blocks at a time (rails-ops reference/lifetime-price-chart.md, "The
// liquidation price's reads").
//
// RULES.
// - What the tab holds is answered first and left out of the requests.
// - One group at a time in a tab: a group runs as many blocks together as the family's
//   reads did one by one, so rails-server meets no more at once than before.
// - A block missed is asked once more after RETRY_AFTER_MS, then stays missed
//   until the reader presses "Try again", which asks for the missed ones alone.
// - "Try again" is offered only where asking can help: not for a block the route
//   refuses for good, nor for one whose answer was as unusable after a press.

import { blockName, GROUP_BLOCKS, type GroupedAnswer } from "@/lib/shared/grouped-blocks";
import { heldRead, keepRead } from "@/lib/shared/health-reads";

const READ_TIMEOUT_MS = 25_000;
const RETRY_AFTER_MS = 2_000;
const DAY_S = 86_400;

/** How a family's reads are asked in groups. `held` and `keep` share what the
 *  tab holds with the family's one-block reads. */
export interface GroupedReads<P, R> {
  /** The request for several blocks. */
  url: (picks: readonly P[]) => string;
  /** A pick's name in the answer. */
  name: (pick: P) => string;
  /** The route that answers a pick, where the family has two: a request names
   *  picks of one. */
  route?: (pick: P) => string;
  /** The tab's answer for a pick, null where it holds none. */
  held: (pick: P) => R | null;
  /** Runs a request when the family's own queue lets it start; unset, at once. */
  slot?: <T>(job: () => Promise<T>) => Promise<T | null>;
  /** Take a pick's part of an answer and hold it; null where it is refused. */
  keep: (pick: P, body: unknown) => R | null;
}

/** The groups of a family whose route takes `block=` for one block and
 *  `blocks=` for several, on the same query. */
export function groupsByBlock<P extends { blockNumber: number }, A, R>(f: {
  path: string;
  query: string;
  accept: (body: unknown) => A | null;
  read: (answer: A, pick: P) => R | null;
}): GroupedReads<P, R> {
  const one = (p: P) => `${f.path}?${f.query}&block=${p.blockNumber}`;
  const as = (p: P, a: A | null) => (a == null ? null : f.read(a, p));
  return {
    url: (picks) => `${f.path}?${f.query}&blocks=${picks.map((p) => blockName(p.blockNumber)).join(",")}`,
    name: (p) => blockName(p.blockNumber),
    held: (p) => as(p, heldRead<A>(one(p))),
    keep: (p, body) => as(p, keepRead(one(p), body, f.accept)),
  };
}

/** `items` in runs of GROUP_BLOCKS, cut where `from`, the first one's place in
 *  the whole list, says: a later event moves the last group and leaves the
 *  others as they were, so their cached answers still serve. */
export function cutGroups<P>(items: readonly P[], from = 0): P[][] {
  const out = new Map<number, P[]>();
  items.forEach((p, i) => {
    const g = Math.floor((from + i) / GROUP_BLOCKS);
    const had = out.get(g);
    if (had) had.push(p);
    else out.set(g, [p]);
  });
  return [...out.values()];
}

/** The fewest groups that ask for `items` alone, each of one route's. */
export function fewestGroups<P>(items: readonly P[], f: Pick<GroupedReads<P, unknown>, "route">): P[][] {
  const byRoute = new Map<string, P[]>();
  for (const p of items) {
    const r = f.route?.(p) ?? "";
    byRoute.set(r, [...(byRoute.get(r) ?? []), p]);
  }
  return [...byRoute.values()].flatMap((ps) => cutGroups(ps));
}

/** The picks that were answered and are missing all the same. */
export interface Unread<P> {
  /** Refused for good. */
  refused: Set<P>;
  /** Answered with something the family does not take. */
  unusable: Set<P>;
}
export const noneUnread = <P>(): Unread<P> => ({ refused: new Set(), unusable: new Set() });

async function ask(url: string, stop?: AbortSignal): Promise<GroupedAnswer | null> {
  if (stop?.aborted) return null;
  const ac = new AbortController();
  const end = () => ac.abort();
  stop?.addEventListener("abort", end);
  const timer = setTimeout(() => ac.abort(), READ_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ac.signal });
    return res.ok ? ((await res.json()) as GroupedAnswer | null) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    stop?.removeEventListener("abort", end);
  }
}

/** `p`, or null as soon as `stop` is aborted: a request still waiting in a
 *  family's queue then holds no turn. */
async function until<T>(p: Promise<T>, stop?: AbortSignal): Promise<T | null> {
  if (!stop) return p;
  if (stop.aborted) return null;
  let end = () => {};
  const stopped = new Promise<null>((go) => stop.addEventListener("abort", (end = () => go(null))));
  try {
    return await Promise.race([p, stopped]);
  } finally {
    stop.removeEventListener("abort", end);
  }
}

/** Runs after the group before it, whichever run asked for that one. */
let turn: Promise<void> = Promise.resolve();
const inTurn = (job: () => Promise<void>): Promise<void> => (turn = turn.then(job, job));

/** Every pick's answer, a missed one absent; `live` false stops before the next
 *  group. `progress` is told the picks answered so far, and `unread` takes those
 *  answered to no use. `stop` ends the request under way, gives up its turn and
 *  drops the groups behind it: a page aborts it when it is left. */
export async function readGroups<P, R>(
  groups: readonly (readonly P[])[],
  f: GroupedReads<P, R>,
  live: () => boolean,
  progress: (done: ReadonlyMap<P, R>) => void,
  unread: Unread<P> = noneUnread(),
  stop?: AbortSignal,
): Promise<Map<P, R>> {
  const got = new Map<P, R>();
  const on = () => live() && !stop?.aborted;
  const all = groups.flat();
  const takeHeld = (ps: readonly P[]) => {
    for (const p of ps) {
      const h = got.has(p) ? null : f.held(p);
      if (h != null) got.set(p, h);
    }
  };
  takeHeld(all);
  progress(got);
  const pass = async (gs: readonly (readonly P[])[]) => {
    for (const g of gs)
      await inTurn(async () => {
        takeHeld(g);
        const need = g.filter((p) => !got.has(p));
        if (need.length === 0 || !on()) return;
        const job = () => ask(f.url(need), stop);
        const answer = await until(f.slot ? f.slot(job) : job(), stop);
        for (const p of need) {
          const name = f.name(p);
          const body = answer?.reads?.[name];
          const r = body == null ? null : f.keep(p, body);
          if (r != null) got.set(p, r);
          else if (answer?.refused?.includes(name)) unread.refused.add(p);
          if (body != null && r == null) unread.unusable.add(p);
          else unread.unusable.delete(p);
        }
        progress(got);
      });
  };
  await pass(groups);
  // A refused pick stays missing; it is not asked again.
  const again = all.filter((p) => !got.has(p) && !unread.refused.has(p));
  if (again.length > 0 && on()) {
    await until(new Promise((go) => setTimeout(go, RETRY_AFTER_MS)), stop);
    await pass(fewestGroups(again, f));
  }
  return got;
}

/** What the reads of `picks` came to, by block: the answers, and every pick
 *  without one, those refused included. `final` names the ones no press can
 *  fill. */
export function sortAnswers<P extends { blockNumber: number }, R>(
  picks: readonly P[],
  answer: (pick: P) => R | null,
  final: (pick: P) => boolean,
): { reads: { pick: P; read: R }[]; missed: P[]; final: ReadonlySet<P> } {
  const reads: { pick: P; read: R }[] = [];
  const missed: P[] = [];
  for (const pick of [...picks].sort((a, b) => a.blockNumber - b.blockNumber)) {
    const read = answer(pick);
    if (read != null) reads.push({ pick, read });
    else missed.push(pick);
  }
  return { reads, missed, final: new Set(missed.filter(final)) };
}

/** The days a set of picks stands on. */
export const daysOf = (picks: Iterable<{ timestamp: number }>): number =>
  new Set([...picks].map((p) => Math.floor(p.timestamp / DAY_S))).size;

export interface LevelReadsState {
  /** The reads under way: the days asked for, and those answered. */
  reading: { done: number; days: number } | null;
  /** The days the line has a gap for, after the reads ended; `final` where
   *  asking again cannot fill any of them. */
  missed: { days: number; of: number; final: boolean } | null;
}
/** The note in the button's place on the days the line has a gap for. */
export const missedWords = ({ days, of, final }: NonNullable<LevelReadsState["missed"]>): string =>
  `${days} of ${of} ${of === 1 ? "day" : "days"} ${final ? "can’t be read" : "not read"}.`;
const IDLE: LevelReadsState = { reading: null, missed: null };

/** How far a page's reads are, told to the button's place without redrawing
 *  the chart. A flows timeline carries it (`FlowTimeline.levelReads`). */
export class LevelReads {
  private state = IDLE;
  private readonly told = new Set<() => void>();
  /** Ask again for what was missed. */
  again: () => void = () => {};
  subscribe = (f: () => void): (() => void) => {
    this.told.add(f);
    return () => void this.told.delete(f);
  };
  get = (): LevelReadsState => this.state;
  set(to: Partial<LevelReadsState>): void {
    this.state = { ...this.state, ...to };
    for (const f of this.told) f();
  }
}
export const levelReadsAtRest = (): LevelReadsState => IDLE;
