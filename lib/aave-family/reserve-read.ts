// A reserve's amount that a live read gives where the index has none
// (lib/aave-family/unlisted-debt.ts), as its receipts state it.

import type { Provenance } from "@/components/shared/provenance";
import { listWords } from "@/lib/shared/flows-sum";

/** Where a reserve's amount comes from, where that is not the index. */
export interface ReserveRead {
  prov: Provenance;
  /** The same in a phrase, for a dollar receipt's row. */
  note: string;
  block: number;
}

/** A dollar receipt's sentence on the amounts that come from the Pool read; null with none. */
export function readRowsNote(rows: readonly { symbol: string; read?: ReserveRead }[]): string | null {
  const read = rows.filter((r) => r.read);
  if (read.length === 0) return null;
  const at = read[0].read!.block.toLocaleString("en-US");
  const which = read.length === rows.length ? "The amount" : `The ${listWords(read.map((r) => r.symbol))} debt`;
  return `${which} is the live read's at block ${at}: the events the index holds do not show it.`;
}
