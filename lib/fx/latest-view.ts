// An f(x) position's view brought up to its newest listed event. The settled
// figures are the server's sweep of getPosition, and the page can list an event
// from a later block. That event's row carries getPosition at its own block,
// so its figures stand in for the older sweep's: a position funded again since
// the sweep does not read Closed, and one emptied since does not read open.
//
// Client-safe.

import { fxLiquidationMoved } from "@/lib/fx/row-figures";
import type { FxPositionStatus, FxPositionSummary } from "@/lib/sources/api/fx-positions";
import type { BaseActivityEvent, FxContext } from "@/lib/shared/types/event-shape";

type FxEvent = BaseActivityEvent & { context: { data: FxContext } };

/** A decimal string as its 1e18 integer string. */
function wadString(s: string): string {
  const [whole, frac = ""] = s.split(".");
  return (whole + frac.slice(0, 18).padEnd(18, "0")).replace(/^0+(?=\d)/, "");
}

export function fxLatestView<V extends FxPositionSummary>(v: V, events: readonly FxEvent[]): V {
  const row = events.findLast(({ context: { data: d } }) =>
    d.eventType === "liquidation"
      ? fxLiquidationMoved(d) && (!d.poolWide || d.emptiesPosition === true)
      : d.eventType === "operate",
  );
  if (!row || row.blockNumber <= (v.settled.block ?? 0)) return v;
  const d = row.context.data;
  // The block's read sits on its last row, which can be a liquidation that
  // found nothing to take.
  const read =
    d.collAfter != null
      ? d
      : events.findLast(
          ({ blockNumber, context: { data: x } }) => blockNumber === row.blockNumber && x.collAfter != null,
        )?.context.data;
  const at = (status: FxPositionStatus, coll: string | null, debt: string | null): V => ({
    ...v,
    status,
    // The served status is the sweep's; a new one is told by the rows and the
    // liquidation record.
    ...(status === v.status ? {} : { lastLoanLiquidated: undefined }),
    settled: {
      basis: "event",
      colls: coll == null ? null : Number(coll),
      collsRaw: coll == null ? null : wadString(coll),
      debts: debt == null ? null : Number(debt),
      debtsRaw: debt == null ? null : wadString(debt),
      debtRatio: null,
      block: row.blockNumber,
      collUsd: null,
    },
    socializedDebt: debt == null ? null : v.impliedDebt.amount - Number(debt),
  });
  if (d.emptiesPosition) return at("closed", read?.collAfter ?? "0", read?.debtAfter ?? "0");
  if (read?.collAfter != null && read.debtAfter != null) return at("open", read.collAfter, read.debtAfter);
  return at("unknown", null, null);
}

/** The view with the LTV an event's figures come without: debt over the
 *  collateral at the oracle's anchor price at that block, the pool's own sum. */
export function fxAtAnchor<V extends FxPositionSummary>(v: V, anchor: number | null | undefined): V {
  const { basis, colls, debts, debtRatio } = v.settled;
  if (basis !== "event" || debtRatio != null || !anchor || colls == null || debts == null || colls <= 0) return v;
  return { ...v, settled: { ...v.settled, debtRatio: debts / (colls * anchor) } };
}
