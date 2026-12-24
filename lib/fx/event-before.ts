// What an f(x) position held at the event before each of its events: the last
// block with an event of the position, a rebalance, a redemption and a pool-wide
// liquidation included. The row states it where the route served its read; on
// the pool's events it is the read the page makes at their blocks
// (lib/fx/socialized-reads.tsx). Where neither holds it, the balance is null:
// an older event's never stands in for it.
//
// Client-safe.

import { decimalSub, formatUnitsExact } from "@/lib/utils/format";
import { compareEventsInOrder } from "@/lib/shared/event-order";
import { FX_BAD_DEBT_LABEL, FXF, type FxReplayed } from "@/lib/fx/flows";
import type { FxStateAt } from "@/lib/sources/chain/fx-event-state";
import type { FxContext } from "@/lib/shared/types/event-shape";
import type { BaseActivityEvent } from "@/lib/shared/types/activity";

export interface FxBefore {
  /** The event before's block; null where a cut history may hold it. */
  block: number | null;
  /** After that block: collateral in the normalized unit, debt in fxUSD. */
  coll: number | null;
  debt: number | null;
  /** The same two in every digit held. */
  collExact: string | null;
  debtExact: string | null;
  /** The oracle's legs at that block, where they are held. */
  anchor: number | null;
  min: number | null;
  /** The Lifetime flows replay books a debt rise since then as other
   *  positions' bad debt. */
  badDebt: boolean;
  /** The debt just before this event's block, from the figures the page holds
   *  without the card's read; null where they do not state it. */
  debtNow: string | null;
}

/** A debt move between two of the position's events, with its words. */
export interface FxDebtMove {
  amount: number;
  /** The move in every digit held. */
  exact: string;
  key: "moved" | "bad-debt" | "debt-added";
  label: string;
  /** What moved it, for the receipt. */
  cause: string;
}

/** The label of a move with no cause of its own. */
export const FX_MOVED_LABEL = "Moved by the pool since last event";

/** What the pool moved on the debt from the event before to `debtNow`, the
 *  debt just before this one; null where nothing moved, or a side is not held.
 *  A rise is other positions' bad debt where the Lifetime flows replay books it
 *  so, and is named only as the pool's until then. */
export function fxDebtMove(from: Pick<FxBefore, "debtExact" | "badDebt">, debtNow: string | null): FxDebtMove | null {
  const exact = from.debtExact == null || debtNow == null ? null : decimalSub(debtNow, from.debtExact);
  if (exact == null) return null;
  const amount = Number(exact);
  if (Math.abs(amount) <= Math.max(1e-12, Math.max(Number(debtNow), Number(from.debtExact)) * 1e-9)) return null;
  if (amount < 0)
    return {
      amount,
      exact,
      key: "moved",
      label: FX_MOVED_LABEL,
      cause: "The pool cleared it with no event on this page.",
    };
  return from.badDebt
    ? {
        amount,
        exact,
        key: "bad-debt",
        label: FX_BAD_DEBT_LABEL,
        cause: "The Lifetime flows count it as other positions' bad debt, which the pool shares over its debt.",
      }
    : {
        amount,
        exact,
        key: "debt-added",
        label: "Debt added by the pool",
        cause: "This page does not hold what caused it.",
      };
}

type FxRow = BaseActivityEvent & { context: { data: FxContext } };

const wad = (s: string | null | undefined): number | null => (s == null ? null : Number(s) / 1e18);
const own = (s: string | null | undefined): number | null => (s == null || s === "" ? null : Number(s));
const wadExact = (s: string | null | undefined): string | null => (s == null ? null : formatUnitsExact(s, 18));

/** A row the pool made (a rebalance, a redemption, a pool-wide liquidation):
 *  the position page reads the position at its block. */
export const fxPoolRow = (d: FxContext): boolean =>
  d.eventType === "tickRebalance" || (d.eventType === "liquidation" && d.poolWide === true);

/** The debt just before a block with these rows of the position's: the page's
 *  read at the block before, a liquidation's, or the debt after its operates
 *  less what they moved. */
function debtJustBefore(rows: readonly FxRow[], read: FxStateAt | undefined): string | null {
  const at = rows.map((e) => e.context.data);
  const stated =
    wadExact(read?.debts) ??
    (at.find((d) => d.eventType === "liquidation" && d.collBefore != null)?.debtBefore || null);
  if (stated != null || at.some((d) => d.eventType !== "operate")) return stated;
  const after = at.findLast((d) => d.debtAfter != null)?.debtAfter || null;
  return at.reduce<string | null>((held, d) => (held == null ? null : decimalSub(held, d.debtDelta || "0")), after);
}

/** The blocks at which the replay books other positions' bad debt. */
export function fxBadDebtBlocks(replayed: readonly FxReplayed[] | null): Set<number> {
  return new Set((replayed ?? []).filter((r) => r.legs.some((l) => l.bucket === FXF.badDebt)).map((r) => r.row.block));
}

/** Each event's `FxBefore`, by id. The position's first event has none;
 *  "reading" while the page's read of the event before is out; a block it
 *  does not read is never waited for. `cutoff` is the block a
 *  windowed page's own events start at: one it does not hold may stand between
 *  an event and any row before it. */
export function fxEventsBefore(
  events: readonly FxRow[],
  reads: Record<string, FxStateAt> | null,
  badDebtAt: ReadonlySet<number>,
  cutoff: number | null = null,
): Map<string, FxBefore | "reading"> {
  const out = new Map<string, FxBefore | "reading">();
  const blocks = new Map<number, FxRow[]>();
  for (const e of [...events].sort(compareEventsInOrder)) {
    if (e.context.data.eventType === "transfer") continue;
    const at = blocks.get(e.blockNumber);
    if (at) at.push(e);
    else blocks.set(e.blockNumber, [e]);
  }
  let last: [number, FxRow[]] | null = null;
  for (const [block, rows] of blocks) {
    const badDebt = badDebtAt.has(block);
    const debtNow = debtJustBefore(rows, reads?.[String(block - 1)]);
    let before: FxBefore | "reading" | null = null;
    if (cutoff != null && (last == null || last[0] < cutoff))
      before = {
        block: null,
        coll: null,
        debt: null,
        collExact: null,
        debtExact: null,
        anchor: null,
        min: null,
        badDebt,
        debtNow,
      };
    else if (last) {
      const row = last[1].findLast((e) => e.context.data.collAfter != null && e.context.data.debtAfter != null);
      const d = row?.context.data;
      const read = reads?.[String(last[0])];
      before =
        !d && reads == null && last[1].some((e) => fxPoolRow(e.context.data))
          ? "reading"
          : {
              block: last[0],
              coll: own(d?.collAfter) ?? wad(read?.colls),
              debt: own(d?.debtAfter) ?? wad(read?.debts),
              collExact: d?.collAfter || wadExact(read?.colls),
              debtExact: d?.debtAfter || wadExact(read?.debts),
              anchor: wad(read?.anchorPrice),
              min: own(d?.oraclePrice) ?? wad(read?.minPrice),
              badDebt,
              debtNow,
            };
    }
    if (before) for (const e of rows) out.set(e.id, before);
    last = [block, rows];
  }
  return out;
}
