// Where an account's events run past the index row its balances come from
// (ui-jobs 806, 1270): shared by the Aave V3 and SparkLend position pages. The
// row stands at the account's newest event when it was refreshed; the page's
// events are at the head. A later event is one the row's balances leave out, a
// fresh borrow among them, so the page never states those balances alone.

import { asOfWords, type AsOf } from "@/lib/shared/as-of";

/** The events' lead over the index row. */
export interface IndexLag {
  /** The row's block: the newest event the index's balances count. */
  indexBlock: number;
  /** The account's newest event, folders included, and its time (unix seconds). */
  tailBlock: number;
  tailAt: number;
  /** A liquidation after `indexBlock`. */
  liquidatedSince: boolean;
}

/** What a view says of the lag. */
export interface LagStated {
  /** The balances are held back: a later event, and the Pool read still out. */
  figuresHeld?: boolean;
  /** The Pool read failed, so the balances are the index's, and leave out the
   *  account's events after `indexBlock`. */
  indexTrails?: Omit<IndexLag, "liquidatedSince">;
  /** The Pool read failed, so the balances are the index's: read at this block,
   *  or counting the account's events to its last one. */
  balancesAsOf?: AsOf;
}

interface TailEvent {
  blockNumber: number;
  timestamp: number;
  context?: { data: object } | null;
}

/** The lead of the account's events over the row; null where it has no later one. */
export function indexLag(
  indexBlock: number | null | undefined,
  events: readonly TailEvent[],
  folders: readonly { lastBlock: number; lastAt: number; kind: string }[] | null | undefined,
): IndexLag | null {
  if (indexBlock == null) return null;
  const tail = [
    ...events.map((e) => ({
      block: e.blockNumber,
      at: e.timestamp,
      kind: (e.context?.data as { eventType?: string } | undefined)?.eventType,
    })),
    ...(folders ?? []).map((f) => ({ block: f.lastBlock, at: f.lastAt, kind: f.kind })),
  ].filter((t) => t.block > indexBlock);
  if (tail.length === 0) return null;
  const newest = tail.reduce((a, b) => (b.block > a.block ? b : a));
  return {
    indexBlock,
    tailBlock: newest.block,
    tailAt: newest.at,
    liquidatedSince: tail.some((t) => t.kind === "liquidation"),
  };
}

/** The page's view while no Pool read stands behind it: the index's, held back
 *  while the read is out and a later event is known, and saying which events
 *  its balances count once the read has failed. */
export function viewWithoutRead<
  V extends LagStated & {
    status: string;
    supplies: readonly unknown[];
    borrows: readonly unknown[];
    atBlock?: number | null;
    indexBlock?: number;
    lastActivityAt?: number;
  },
>(view: V, settled: boolean, lag: IndexLag | null): V {
  const asOf: AsOf | null = view.atBlock
    ? { block: view.atBlock }
    : view.indexBlock
      ? { ...(view.lastActivityAt ? { at: view.lastActivityAt } : {}), block: view.indexBlock, events: true }
      : null;
  const dated: V = settled && view.status === "open" && asOf ? { ...view, balancesAsOf: asOf } : view;
  if (!lag) return dated;
  if (!settled) return { ...view, status: "open", supplies: [], borrows: [], figuresHeld: true };
  const { indexBlock, tailBlock, tailAt } = lag;
  // The line on the later event names the block the balances count events to.
  return { ...(asOf?.events ? view : dated), indexTrails: { indexBlock, tailBlock, tailAt } };
}

/** The words for a later event the balances leave out, after the `subject`
 *  that names them: one sentence for the page and the copy. */
export function laterEventWords(subject: string, trails: NonNullable<LagStated["indexTrails"]>): string {
  const [index, later] = [trails.indexBlock, trails.tailBlock].map((b) => b.toLocaleString("en-US"));
  return `${subject} count the account's events up to block ${index}. It has a later one, at block ${later}, and the Pool was not read, so what it holds and owes may differ.`;
}

/** The copy's line on a later event the balances leave out; none otherwise. */
export function laterEventLine({ figuresHeld, indexTrails, balancesAsOf }: LagStated): string[] {
  if (figuresHeld) return ["- **Balances:** not read yet when this was copied"];
  if (!indexTrails)
    return balancesAsOf
      ? [
          `- **Balances:** ${asOfWords(balancesAsOf)}; ${balancesAsOf.events ? "the latest interest may be" : "the Pool was not read, so interest since then is"} left out`,
        ]
      : [];
  return [`- **Balances:** ${laterEventWords("they", indexTrails)}`];
}
