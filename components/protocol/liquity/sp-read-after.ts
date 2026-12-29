"use client";

// The Chart tab's read after a Stability Pool deposit's event. The row holds the
// deposit and the unclaimed collateral after it, which the event's Figures state,
// so there is no request. Each side is in its own token, as the chart draws it.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import { spDepositSheet } from "@/components/protocol/liquity/sp-sheet";
import type { SpDeployment } from "@/lib/liquity-v2/sp-deployment";
import { big, units } from "@/lib/liquity-v2/sp-math";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import type { FlowSide, FlowUnit } from "@/lib/shared/flows-timeline";
import type { LiquityV2DepositEventRow } from "@/lib/sources/api/liquity-v2-sp";

/** The chart's units: a side's own, the second left out where the chart has one. */
export type AfterUnits = Partial<Record<FlowSide, FlowUnit>>;

export function spDepositAfter(
  row: LiquityV2DepositEventRow<string> | undefined,
  scales: AfterUnits,
  dep: SpDeployment,
): AfterRead {
  const [deposit, coll] = row ? spDepositSheet(row, dep).sides : [];
  const side = (u: FlowUnit, raw: string, info: AfterSide["prov"]): AfterSide => {
    const amount = units(big(raw));
    const usd = amount * 10 ** u.scale;
    return { usd, prov: info, assets: amount > 0 ? [{ symbol: u.symbol, amount, usd }] : [] };
  };
  if (!row || !scales.collateral || !deposit?.totalAmount?.info || !coll?.totalAmount?.info)
    return { status: "none", why: "this event does not state the position after it" };
  return {
    status: "ready",
    sides: {
      collateral: side(scales.collateral, row.deposit_after, deposit.totalAmount.info),
      ...(scales.debt ? { debt: side(scales.debt, row.stash_after, coll.totalAmount.info) } : {}),
    },
  };
}

/** `scales` unset while the page has no chart. */
export const useSpReadAfter = (
  scales: AfterUnits | undefined,
  rowById: ReadonlyMap<string, LiquityV2DepositEventRow<string>>,
  dep: SpDeployment,
): ReadAfter =>
  useMemo(
    () => ({
      held: () => true,
      useRead: (event) =>
        useMemo(
          () => (event && scales ? spDepositAfter(rowById.get(event.id), scales, dep) : null),
          [event, scales, rowById, dep],
        ),
    }),
    [scales, rowById, dep],
  );
