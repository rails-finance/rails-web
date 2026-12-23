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
}

/** Block number → the stated reading at the previous reading block on the
 *  timeline. Blocks with no earlier reading are absent. */
export type AlchemixReadingsBefore = Map<number, AlchemixReading>;

export function readingsBefore(events: AlchemistEvent[]): AlchemixReadingsBefore {
  const byBlock = new Map<number, AlchemixReading>();
  for (const e of events) {
    const s = e.context.data.stateAtBlockFromReading;
    if (s?.status !== "stated" || s.blockNumber == null) continue;
    if (!byBlock.has(s.blockNumber)) {
      byBlock.set(s.blockNumber, {
        blockNumber: s.blockNumber,
        debtRaw: s.debtRaw,
        collateralRaw: s.collateralRaw,
        earmarkedRaw: s.earmarkedRaw,
        sharePriceRaw: s.sharePriceRaw ?? null,
        timestamp: e.timestamp,
      });
    }
  }
  const blocks = [...byBlock.keys()].sort((a, b) => a - b);
  const out: AlchemixReadingsBefore = new Map();
  for (let i = 1; i < blocks.length; i++) out.set(blocks[i], byBlock.get(blocks[i - 1])!);
  return out;
}
