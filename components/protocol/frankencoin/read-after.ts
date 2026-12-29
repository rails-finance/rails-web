"use client";

// The Chart tab's read after a Frankencoin event. The row holds the position's
// collateral and debt, or the ones it held where its log states none
// (lib/frankencoin/held.ts), so there is no request; they are what the event's
// Figures state. An original's opening mints nothing and states its deposit
// alone, from the page's read of it. Each side is in its own token, as the
// chart draws it: nothing prices the collateral in ZCHF. A position owes ZCHF
// alone, and each row holds its whole debt.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { Provenance } from "@/components/shared/provenance";
import type { FrankencoinHeld } from "@/lib/frankencoin/held";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import type { FlowSide, FlowUnit } from "@/lib/shared/flows-timeline";
import { isFrankencoinEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { FrankencoinOpeningRead } from "@/lib/sources/chain/frankencoin-event";
import { frankencoinOpeningSheet, frankencoinStated } from "./frankencoin-sheet";

type Units = Record<FlowSide, FlowUnit>;

/** The position right after `event`, each side in its token. */
export function frankencoinAfter(
  event: BaseActivityEvent,
  units: Units,
  held?: FrankencoinHeld,
  opening?: FrankencoinOpeningRead | null,
): AfterRead {
  const ctx = isFrankencoinEvent(event) ? event.context.data : null;
  const { txHash, blockNumber } = event;
  const side = (k: FlowSide, symbol: string, amount: number, prov: Provenance): AfterSide => {
    const usd = amount * 10 ** units[k].scale;
    return { usd, prov, assets: amount > 0 ? [{ symbol, amount, usd }] : [] };
  };
  const coords = ctx && { txHash, blockNumber, position: ctx.position, hub: ctx.hub };
  const deposit =
    coords && ctx.eventType === "open" && opening
      ? frankencoinOpeningSheet({ opening, ctx, coords })?.sides[0].totalAmount
      : undefined;
  if (deposit?.value && deposit.info)
    return {
      status: "ready",
      sides: {
        collateral: side("collateral", ctx!.collateralSymbol, Number(deposit.value.replaceAll(",", "")), deposit.info),
      },
    };
  const stated = coords && frankencoinStated(ctx, coords, held);
  if (!stated) return { status: "none", why: "this event does not state the position after it" };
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
  opening: FrankencoinOpeningRead | null | undefined,
): ReadAfter =>
  useMemo(
    () => ({
      held: () => true,
      useRead: (event) =>
        useMemo(
          () => (event && units ? frankencoinAfter(event, units, held?.[event.id], opening) : null),
          [event, units, held, opening],
        ),
    }),
    [units, held, opening],
  );
