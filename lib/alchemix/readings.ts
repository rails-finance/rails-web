// The stated readings of an Alchemist position's timeline, and the one before
// each block (lib/alchemix/readings-before.tsx says what they are). Kept out
// of that client module so the server's loader can call it.

import type { AlchemistEvent } from "@/lib/alchemix/explainer-clauses";

export interface AlchemixReading {
  blockNumber: number;
  debtRaw: string | null;
  collateralRaw: string | null;
  earmarkedRaw: string | null;
  /** The vault's share price read with it, in the underlying's decimals. */
  sharePriceRaw: string | null;
  /** The block's time, in unix seconds. */
  timestamp?: number;
  /** The event before, where it is a transfer with no reading: it moved neither
   *  debt nor collateral, so this reading's debt and collateral hold there. The
   *  share price and earmarked debt move with time, so theirs are null. */
  transferAt?: number;
  /** The event before has no reading and may have moved the position: every
   *  figure is null, and `blockNumber` is that event's block. */
  unread?: true;
}

/** Block number → what the position held at the event before that block on the
 *  timeline. The oldest block is absent. */
export type AlchemixReadingsBefore = Map<number, AlchemixReading>;

/** What the timeline holds of the position after each block with an event,
 *  oldest first: the block's reading, the one before a transfer, or `unread`.
 *  An older reading never stands in for an event that may have moved the
 *  position. A transfer before the oldest reading has no entry. */
export function readingsInOrder(events: AlchemistEvent[]): { block: number; held: AlchemixReading }[] {
  const byBlock = new Map<number, AlchemistEvent[]>();
  for (const e of events) {
    if (e.context.data.positionKind !== "alchemist") continue;
    const at = byBlock.get(e.blockNumber);
    if (at) at.push(e);
    else byBlock.set(e.blockNumber, [e]);
  }
  const out: { block: number; held: AlchemixReading }[] = [];
  for (const [block, rows] of [...byBlock].sort(([a], [b]) => a - b)) {
    const read = rows.find((e) => e.context.data.stateAtBlockFromReading?.status === "stated");
    const s = read?.context.data.stateAtBlockFromReading;
    const last = out[out.length - 1]?.held;
    if (read && s)
      out.push({
        block,
        held: {
          blockNumber: s.blockNumber ?? block,
          debtRaw: s.debtRaw,
          collateralRaw: s.collateralRaw,
          earmarkedRaw: s.earmarkedRaw,
          sharePriceRaw: s.sharePriceRaw ?? null,
          timestamp: read.timestamp,
        },
      });
    else if (!rows.every((e) => e.context.data.eventType === "transfer"))
      out.push({
        block,
        held: {
          blockNumber: block,
          debtRaw: null,
          collateralRaw: null,
          earmarkedRaw: null,
          sharePriceRaw: null,
          unread: true,
        },
      });
    else if (last)
      out.push({
        block,
        held: last.unread ? last : { ...last, earmarkedRaw: null, sharePriceRaw: null, transferAt: block },
      });
  }
  return out;
}

export function readingsBefore(events: AlchemistEvent[]): AlchemixReadingsBefore {
  const list = readingsInOrder(events);
  return new Map(list.slice(1).map(({ block }, i) => [block, list[i].held]));
}
