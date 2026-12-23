// A Fluid position's timeline rows from its recorded events: one row per act.
// The position's NFT moves inside the transactions that act on it, and those
// moves are told by the operation they serve (lib/fluid/explainer-clauses.tsx):
//   • an opening: the mint and any handover beside it stand in the position's
//     first operation;
//   • a round trip, the NFT leaving its holder and coming back in one
//     transaction: its hops stand in the operation they let run.
// A transfer that changes the holder, and a move with no operation beside it,
// keep their rows. A merged event keeps its own page.
//
// Client-safe.

import { operatesIn, roundTripHops, valueOutLegs, type FluidEvent } from "@/lib/fluid/explainer-clauses";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";

export interface FluidRows {
  rows: FluidEvent[];
  /** The mint each opening's row carries, by the row's id. */
  mintOf: ReadonlyMap<string, FluidEvent>;
  /** The row each merged event stands in, by the merged event's id. */
  rowOf: ReadonlyMap<string, string>;
}

const isMove = (e: FluidEvent) => e.context.data.eventType === "transfer";

export function fluidRows(events: FluidEvent[]): FluidRows {
  const mintOf = new Map<string, FluidEvent>();
  const rowOf = new Map<string, string>();
  for (const tx of groupEventsByTx(events).values()) {
    if (tx.length < 2) continue;
    const nft = tx[0].context.data.nftId;
    const operates = operatesIn(tx, nft);
    if (operates.length === 0) continue;
    const mint = tx.find((e) => e.context.data.eventType === "mint");
    if (mint) {
      mintOf.set(operates[0].id, mint);
      for (const e of [mint, ...tx.filter(isMove)]) rowOf.set(e.id, operates[0].id);
      continue;
    }
    const row = operates.find((o) => valueOutLegs(o.context.data) != null) ?? operates[0];
    for (const hop of roundTripHops(tx, nft) ?? []) rowOf.set(hop.id, row.id);
  }
  return { rows: rowOf.size === 0 ? events : events.filter((e) => !rowOf.has(e.id)), mintOf, rowOf };
}
