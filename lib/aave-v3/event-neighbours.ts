// Each Aave V3 event's neighbours on the loaded timeline: the rows of its own
// transaction (a liquidation and its fee transfer share one), and the latest
// earlier transaction, whose after-state is where this event's before-state
// started (the health factor can move between the two with no event: a price,
// or interest).

import { inChainOrder, type PlacedEvent } from "@/lib/shared/event-order";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { AaveV3Context } from "@/lib/shared/types/protocols/aave-v3";
import { printCount } from "@/lib/shared/plural";

export type AaveV3TimelineEvent = BaseActivityEvent & { context: { protocol: "aave-v3"; data: AaveV3Context } };

export interface AaveV3Neighbours<E extends NeighbourEvent = AaveV3TimelineEvent> {
  siblings: E[];
  /** The previous transaction, and its last row on the timeline. */
  previous?: { blockNumber: number; txHash: string; event?: E };
  /** The number of the event before this one's transaction, where the page does
   *  not hold it (`placedNeighbours`). */
  before?: number;
}

/** What the neighbour walk reads of a row; SparkLend's rows walk the same way. */
type NeighbourEvent = PlacedEvent;

export function aaveV3Neighbours<E extends NeighbourEvent = AaveV3TimelineEvent>(
  events: readonly E[],
): Map<string, AaveV3Neighbours<E>> {
  const asc = inChainOrder(events);
  const byTx = new Map<string, E[]>();
  for (const e of asc) {
    const tx = e.txHash?.toLowerCase();
    if (!tx) continue;
    const list = byTx.get(tx) ?? [];
    list.push(e);
    byTx.set(tx, list);
  }
  const out = new Map<string, AaveV3Neighbours<E>>();
  let prevTx: AaveV3Neighbours<E>["previous"];
  let lastTx: AaveV3Neighbours<E>["previous"];
  for (const e of asc) {
    const tx = e.txHash?.toLowerCase();
    if (tx && tx !== lastTx?.txHash) {
      prevTx = lastTx;
      lastTx = { blockNumber: e.blockNumber, txHash: tx, event: e };
    } else if (tx && lastTx) {
      lastTx.event = e;
    }
    out.set(e.id, { siblings: tx ? (byTx.get(tx) ?? [e]) : [e], previous: prevTx });
  }
  return out;
}

/** The same on a list with rows left out between the ones it holds: `numbers`
 *  is each row's place in the history, and a row whose number does not follow
 *  the one before it has no `previous`, and says so in `before`. A row with no number (an e-mode change)
 *  stands where its block puts it. */
export function placedNeighbours<E extends NeighbourEvent>(
  events: readonly E[],
  numbers: ReadonlyMap<string, number>,
): Map<string, AaveV3Neighbours<E>> {
  const all = aaveV3Neighbours(events);
  const of = (rows: readonly E[]) => rows.flatMap((e) => numbers.get(e.id) ?? []);
  // Each transaction's answer is kept: a long run with no numbers is walked once.
  const found = new Map<string, AaveV3Neighbours<E>["previous"]>();
  const numbered = (from: AaveV3Neighbours<E>["previous"]) => {
    const walked: string[] = [];
    let at = from;
    while (at?.event && !numbers.has(at.event.id) && !found.has(at.event.id)) {
      walked.push(at.event.id);
      at = all.get(at.event.id)?.previous;
    }
    if (at?.event && found.has(at.event.id)) at = found.get(at.event.id);
    for (const id of walked) found.set(id, at);
    return at;
  };
  const out = new Map<string, AaveV3Neighbours<E>>();
  for (const [id, n] of all) {
    // Past the rows with no number, the one this row's has to follow.
    const before = numbered(n.previous);
    const last = before?.event ? Math.max(...of(all.get(before.event.id)!.siblings)) : 0;
    const first = numbers.has(id) ? Math.min(...of(n.siblings)) : last + 1;
    out.set(id, first === last + 1 ? n : { siblings: n.siblings, before: first - 1 });
  }
  return out;
}

/** The count badge's and the card's statement of the rows: the total, and
 *  one line per kind after the owner's transactions (which the card words,
 *  knowing who sent them). `parts` is empty where the kinds do not add
 *  up to the total; `text` then carries the older sentence. */
export interface AaveV3CountNote {
  text: string;
  total: number;
  txCount: number;
  parts: string[];
}

const plural = (n: number, one: string, many: string) => `${printCount(n)} ${n === 1 ? one : many}`;
/** Why a replayed history's rows and transactions differ (Base, Seamless), whose
 *  transaction count is every transaction of the owner's rows that holds no
 *  liquidation (lib/sources/chain/aave-v3-events.ts `txCount`). Each row past
 *  that count is a liquidation, an aToken transfer the liquidation emitted
 *  (the seized collateral to the liquidator, the fee to the treasury), or a
 *  further row in a transaction already counted. Null where the two counts
 *  agree, or where `events` is not the whole history the count was taken
 *  over (the parts would not add up). */
export function aaveV3ReplayCountNote(events: readonly AaveV3TimelineEvent[], txCount: number): AaveV3CountNote | null {
  if (events.length === txCount) return null;
  const txOf = (e: AaveV3TimelineEvent) => (e.txHash ?? e.id.slice(0, e.id.lastIndexOf("-"))).toLowerCase();
  const byTx = new Map<string, AaveV3TimelineEvent[]>();
  for (const e of events) byTx.set(txOf(e), [...(byTx.get(txOf(e)) ?? []), e]);
  let liquidations = 0;
  let liquidationRows = 0;
  let liquidationTransfersOnly = true;
  let ownTxs = 0;
  let ownRows = 0;
  for (const rows of byTx.values()) {
    const liq = rows.filter((r) => r.context.data.eventType === "liquidation").length;
    if (liq > 0) {
      liquidations += liq;
      liquidationRows += rows.length - liq;
      for (const r of rows) {
        const t = r.context.data.eventType;
        if (t !== "liquidation" && t !== "transfer_in" && t !== "transfer_out") liquidationTransfersOnly = false;
      }
    } else {
      ownTxs++;
      ownRows += rows.length;
    }
  }
  if (ownTxs !== txCount) return null;
  const parts: string[] = [];
  if (liquidations > 0) parts.push(plural(liquidations, "liquidation by a liquidator", "liquidations by liquidators"));
  if (liquidationRows > 0) {
    const what = liquidationTransfersOnly ? "aToken transfer" : "row";
    const where = liquidations === 1 ? "in that liquidation's transaction" : "in the liquidations' transactions";
    parts.push(plural(liquidationRows, `${what} ${where}`, `${what}s ${where}`));
  }
  if (ownRows > ownTxs)
    parts.push(
      plural(
        ownRows - ownTxs,
        "more row in a transaction already counted",
        "more rows in transactions already counted",
      ),
    );
  return {
    text: `${printCount(events.length)} rows: ${[`${plural(txCount, "transaction", "transactions")} by or for the owner`, ...parts].join(", ")}.`,
    total: events.length,
    txCount,
    parts,
  };
}
