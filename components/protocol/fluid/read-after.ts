"use client";

// The Chart tab's read after a Fluid event. The row holds the position's
// balances and the vault oracle's price at its block, so there is no request;
// they are what the event's Figures state, and the chart's debt over its
// collateral is their ratio.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { Provenance } from "@/components/shared/provenance";
import { colAfterProv, debtAfterProv, liqSettledProv, type FluidCoords } from "@/lib/fluid/event-provenance";
import { coordsFor } from "@/lib/fluid/explainer-clauses";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import type { FlowUnit } from "@/lib/shared/flows-timeline";
import { priceOperand } from "@/lib/shared/price-operand";
import { isFluidEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { fluidAfterOf, isNftMove } from "./fluid-sheet";
import { FLUID_EVENT_NOTES } from "@/lib/fluid/receipt-notes";

/** The chart's unit: the debt token for a position that ever borrowed, else
 *  its collateral token. */
export interface FluidChartUnit {
  unit: FlowUnit;
  borrower: boolean;
}

const UNSTATED = "this event does not state the position after it";
const none = (why: string): AfterRead => ({ status: "none", why });

/** The position right after `event`, in the chart's unit. An amount whose
 *  decimals were not read leaves the page with no chart, and no unit. */
export function fluidAfter(event: BaseActivityEvent, { unit, borrower }: FluidChartUnit): AfterRead {
  // A mint or a transfer moves the NFT, and its Figures state no balance.
  if (!isFluidEvent(event) || isNftMove(event.context.data)) return none(UNSTATED);
  const ctx = event.context.data;
  const after = fluidAfterOf(ctx);
  if (after.col == null || after.debt == null) return none(UNSTATED);
  const coll = ctx.supplySymbol ?? "DEX shares";
  const debt = ctx.borrowSymbol ?? "DEX shares";
  const coords: FluidCoords = coordsFor(event);
  const chain = ctx.balanceBasis === "chain";
  const liquidation = ctx.eventType === "liquidated" || ctx.eventType === "absorbed";
  const side = (symbol: string, amount: number, price: number, prov: Provenance): AfterSide => {
    const usd = amount * price * 10 ** unit.scale;
    return { usd, prov, assets: amount > 0 ? [{ symbol, amount, usd }] : [] };
  };
  const held = Number(after.col);
  const heldProv = liquidation
    ? liqSettledProv("collateral", "after", coll, coords)
    : colAfterProv(coll, coords, ctx.raw?.colAfter, chain);
  if (!borrower) return { status: "ready", sides: { collateral: side(coll, held, 1, heldProv) } };

  const owed = side(
    debt,
    Number(after.debt),
    1,
    liquidation
      ? liqSettledProv("debt", "after", debt, coords)
      : debtAfterProv(debt, coords, ctx.raw?.debtAfter, chain),
  );
  if (!(held > 0)) return { status: "ready", sides: { collateral: side(coll, 0, 0, heldProv), debt: owed } };
  const price = ctx.oraclePriceAtBlock;
  // The line can take a price from within 7 days there (lib/fluid/flows.ts).
  if (!price || !(price.debtPerCol > 0)) return { status: "none", unpriced: [coll] };
  const block = event.blockNumber.toLocaleString("en-US");
  return {
    status: "ready",
    sides: {
      collateral: side(coll, held, price.debtPerCol, {
        kind: "chain-derived",
        pclass: "oracle",
        words: FLUID_EVENT_NOTES.collateralWorth,
        summary: `Collateral in ${debt} after this event. The ${coll} held times the vault oracle's price at block ${block}, the price the event's Figures take.`,
        formula: "collateral × oracle price",
        inputs: [
          {
            label: "collateral",
            value: `${after.col} ${coll}`,
            kind: "chain",
            pclass: "state",
            note: "row, after the event",
          },
          {
            label: "oracle price",
            kind: "chain",
            pclass: "oracle",
            ...priceOperand(price.debtPerCol, price.exact, { unit: debt, note: `vault oracle, block ${block}` }),
          },
        ],
      }),
      debt: owed,
    },
  };
}

/** Both unset while the page has no chart. */
export const useFluidReadAfter = (unit: FlowUnit | undefined, borrower: boolean | undefined): ReadAfter =>
  useMemo(
    () => ({
      held: () => true,
      useRead: (event) =>
        useMemo(
          () => (event && unit && borrower != null ? fluidAfter(event, { unit, borrower }) : null),
          [event, unit, borrower],
        ),
    }),
    [unit, borrower],
  );
