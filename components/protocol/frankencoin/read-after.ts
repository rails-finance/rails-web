"use client";

// The Chart tab's read after a Frankencoin event. The row holds the position's
// collateral and debt, or the ones it held where its log states none
// (lib/frankencoin/held.ts), so there is no request; they are what the event's
// Figures state. Each side is in its own token, as the chart draws it: nothing
// prices the collateral in ZCHF. A position owes ZCHF alone, and each row holds
// its whole debt.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { Provenance } from "@/components/shared/provenance";
import type { FrankencoinHeld } from "@/lib/frankencoin/held";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import type { FlowSide, FlowUnit } from "@/lib/shared/flows-timeline";
import { isFrankencoinEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { frankencoinStated } from "./frankencoin-sheet";

type Units = Record<FlowSide, FlowUnit>;

/** The position right after `event`, each side in its token. */
export function frankencoinAfter(event: BaseActivityEvent, units: Units, held?: FrankencoinHeld): AfterRead {
  const ctx = isFrankencoinEvent(event) ? event.context.data : null;
  const { txHash, blockNumber } = event;
  const stated = ctx && frankencoinStated(ctx, { txHash, blockNumber, position: ctx.position, hub: ctx.hub }, held);
  if (!stated) return { status: "none", why: "not stated by this event" };
  const side = (k: FlowSide, symbol: string, amount: number, prov: Provenance): AfterSide => {
    const usd = amount * 10 ** units[k].scale;
    return { usd, prov, assets: amount > 0 ? [{ symbol, amount, usd }] : [] };
  };
  return {
    status: "ready",
    sides: {
      collateral: side("collateral", stated.ctx.collateralSymbol, stated.collateral, stated.collateralInfo()),
      debt: side("debt", "ZCHF", stated.debt, stated.debtInfo()),
    },
  };
}

/** `units` unset while the page has no chart. */
export const useFrankencoinReadAfter = (
  units: Units | undefined,
  held: Record<string, FrankencoinHeld> | undefined,
): ReadAfter =>
  useMemo(
    () => ({
      held: () => true,
      useRead: (event) =>
        useMemo(() => (event && units ? frankencoinAfter(event, units, held?.[event.id]) : null), [event, units, held]),
    }),
    [units, held],
  );
