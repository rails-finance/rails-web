// The amounts an Alchemix event moved, V2's and V3's, for the exports.

import { SYNTHETIC_DECIMALS, credit, movedAmount as v2Moved } from "@/lib/alchemix/v2-lines";
import { movedAmount, movedByFlows, movedPart, type MovedAmount } from "@/lib/shared/moved-amount";
import {
  isAlchemistEvent,
  isAlchemixV2Event,
  type AlchemixV2Context,
  type BaseActivityEvent,
} from "@/lib/shared/types/event-shape";

function v2(d: AlchemixV2Context): MovedAmount[] {
  const a = v2Moved(d);
  const c = credit(d);
  const cleared = d.eventType === "repay" || d.eventType === "liquidate";
  return [
    a
      ? movedAmount(a.symbol, a.raw, a.decimals, a.shares ? { as: "vault shares" } : {})
      : movedAmount(d.yieldToken?.symbol ?? d.underlyingToken?.symbol ?? d.syntheticSymbol, null, null),
    // The log from before 11 May 2022 does not state the debt it cleared.
    ...(cleared
      ? c
        ? [movedAmount(d.syntheticSymbol, c.raw, SYNTHETIC_DECIMALS, { as: "of debt cleared" })]
        : [{ symbol: d.syntheticSymbol, exact: null, unrecorded: true as const, as: "of debt cleared" }]
      : []),
  ];
}

/** `e`'s amounts. A redemption is the line's: what it cleared of this
 *  position's debt, from the readings either side of it. */
export function alchemixMoved(e: BaseActivityEvent): MovedAmount[] {
  if (isAlchemixV2Event(e)) return v2(e.context.data);
  if (isAlchemistEvent(e) && e.context.data.eventType === "redemption") {
    const cleared = e.context.data.debtClearedFromReadings;
    const raw = cleared?.status === "stated" ? cleared.amountRaw : null;
    return raw != null && /^0+$/.test(raw)
      ? [movedAmount(e.context.data.syntheticSymbol, raw, SYNTHETIC_DECIMALS, { as: "of debt cleared" })]
      : movedPart(e.context.data.syntheticSymbol, raw, SYNTHETIC_DECIMALS, "of debt cleared");
  }
  const moved = movedByFlows(e.flows, false);
  // A forced repayment's two flows are the vault shares sold for the debt and the fee on them.
  const fee = isAlchemistEvent(e) ? e.context.data.raw?.protocol_fee_total : undefined;
  return fee == null || moved.length < 2
    ? moved
    : moved.map((a, i) => (e.flows[i].amount === fee ? { ...a, as: "protocol fee" } : a));
}
