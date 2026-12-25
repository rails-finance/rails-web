// Events in the order they happened.
// ----------------------------------------------------------------------------
// An event id ends in its log's index WITHIN ITS TRANSACTION (`0x…_27`,
// `supply:0x…:0x…:4`), not within the block: Liquity V2's `0x2a38…_27` (the
// block's transaction 44) came before `0xaec8…_20` (transaction 143) in block
// 26014764. So the index orders the events of one transaction and nothing
// else. Two transactions in one block take the block's own position where the
// event states it (Liquity V2's `blockGrouping.sameBlockIndex`, which the
// running balances agree with) or the transaction's index (`txIndex`,
// `inChainOrder`); without either they keep the order they came in.

import type { BaseActivityEvent } from "@/lib/shared/types/activity";

/** The log's index within its transaction, from the id's tail. */
function txLogIndex(id: string): number | null {
  const m = /[_:](\d+)$/.exec(id);
  return m ? Number(m[1]) : null;
}

/** The event's 1-based position in its block, where the event states one. */
function blockPosition(e: BaseActivityEvent): number | null {
  const data = (e.context as { data?: { blockGrouping?: { sameBlockIndex?: unknown } } } | undefined)?.data;
  const n = data?.blockGrouping?.sameBlockIndex;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

/** Two events of one block (or one timestamp): the block's position where
 *  both state one, else the log index inside one transaction, else 0. */
export function compareWithinBlock(a: BaseActivityEvent, b: BaseActivityEvent): number {
  if (a.blockNumber === b.blockNumber) {
    const pa = blockPosition(a);
    const pb = blockPosition(b);
    if (pa != null && pb != null && pa !== pb) return pa - pb;
  }
  if (a.txHash && a.txHash === b.txHash) {
    const la = txLogIndex(a.id);
    const lb = txLogIndex(b.id);
    if (la != null && lb != null) return la - lb;
  }
  return 0;
}

/** Oldest first: block, then time, then `compareWithinBlock`. */
export function compareEventsInOrder(a: BaseActivityEvent, b: BaseActivityEvent): number {
  return a.blockNumber - b.blockNumber || a.timestamp - b.timestamp || compareWithinBlock(a, b);
}

/** Where a row sits on the chain: its block, its transaction and the
 *  transaction's index there (null where the answer did not state it), and its
 *  log's number. */
export interface ChainPlace {
  block: number;
  tx: string;
  txIndex?: number | null;
  log: number;
}

/** The log number an event id carries: the number after the transaction hash
 *  ("<tx>-12", "<tx>_12", "supply:<pool>:<tx>:4", "deposit:<tx>:4:<nft>",
 *  "<tx>:4:borrow"), else the number the id ends with, else 0. */
export function logOfId(id: string): number {
  const m = /[0-9a-f]{64}[:_-](\d+)/i.exec(id) ?? /[:_-](\d+)$/.exec(id);
  return m ? Number(m[1]) : 0;
}

/** Oldest first, in the chain's order: block, transaction, log. A log number
 *  is the log's place within its transaction, so it orders one transaction's
 *  rows and says nothing of two transactions in a block. Those go by
 *  `txIndex` where every row of the block states one (the routes that serve it
 *  differ in age, and an answer may be cached from before the field), else in
 *  the order they arrived in, which the timeline routes give as the chain's.
 *  A list that runs newest first is read from its older end. */
export function byChainPlace<T>(rows: readonly T[], placeOf: (row: T) => ChainPlace): T[] {
  const at = rows.map((row) => {
    const p = placeOf(row);
    return { ...p, row, tx: p.tx.toLowerCase() };
  });
  // Rows a folder opened to may follow the rest, so the direction is the one
  // most steps take. A short page newest first with a longer folder oldest
  // first after it reads as oldest first: two of the page's transactions in one
  // block then stay newest first where a row of that block states no `txIndex`.
  // The pages that join the two (Aave V3, SparkLend, Maple) are served it.
  const steps = at.slice(1).map((p, i) => Math.sign(p.block - at[i].block));
  if (steps.reduce((sum, s) => sum + s, 0) < 0) at.reverse();
  const arrived = new Map<string, number>();
  const unplaced = new Set<number>();
  for (const p of at) {
    if (!arrived.has(p.tx)) arrived.set(p.tx, arrived.size);
    if (p.txIndex == null) unplaced.add(p.block);
  }
  const txOf = (p: (typeof at)[number]) => (unplaced.has(p.block) ? arrived.get(p.tx)! : p.txIndex!);
  return at.sort((a, b) => a.block - b.block || txOf(a) - txOf(b) || a.log - b.log).map((p) => p.row);
}

/** What `inChainOrder` reads of an event. */
export type PlacedEvent = Pick<BaseActivityEvent, "id" | "blockNumber" | "txHash" | "txIndex" | "logIndex">;

/** A timeline event's place on the chain. */
export const placeOfEvent = (e: PlacedEvent): ChainPlace => ({
  block: e.blockNumber,
  tx: e.txHash ?? "",
  txIndex: e.txIndex,
  log: e.logIndex ?? logOfId(e.id),
});

/** Events oldest first, in the chain's order (`byChainPlace`). */
export const inChainOrder = <E extends PlacedEvent>(events: readonly E[]): E[] => byChainPlace(events, placeOfEvent);

/** Each event's previous one on the timeline, keyed by id: the latest earlier
 *  event that `counts` keeps (default, every event). What a card reads its
 *  carry-forward figures and its changes since the previous event from. */
export function previousEventById<E extends BaseActivityEvent>(
  events: readonly E[],
  counts: (e: E) => boolean = () => true,
): Map<string, E> {
  const out = new Map<string, E>();
  let last: E | undefined;
  for (const e of [...events].sort(compareEventsInOrder)) {
    if (last) out.set(e.id, last);
    if (counts(e)) last = e;
  }
  return out;
}

/** The nearest event before one, among those `match` keeps. Null where the page
 *  does not hold every event between the two, so a receipt that names the
 *  previous event reads that event's row or says it has none. */
export type PreviousEventOf = (id: string, match: (e: BaseActivityEvent) => boolean) => BaseActivityEvent | null;

/** `PreviousEventOf` over `events`, oldest first, by their numbers in the history. */
export function previousEventOf(
  events: readonly BaseActivityEvent[],
  numberOf: (e: BaseActivityEvent) => number,
): PreviousEventOf {
  const at = new Map(events.map((e, i) => [e.id, i]));
  return (id, match) => {
    for (let i = at.get(id) ?? 0; i > 0; i--) {
      if (numberOf(events[i - 1]) !== numberOf(events[i]) - 1) return null;
      if (match(events[i - 1])) return events[i - 1];
    }
    return null;
  };
}
