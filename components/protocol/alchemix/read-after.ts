"use client";

// The Chart tab's read after an Alchemist event. The row holds the getCDP
// reading at its block and the vault's share price read with it, so there is no
// request; they are what the event's Figures state. The chart is in the asset
// under the vault, and each unit of the synthetic owed counts as one of it, the
// Alchemist's accounting. The reading is the block's, taken after its last
// event, and holds the whole debt.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import {
  readingCollateralValueProv,
  stateAtBlockFromReadingProv,
  type AlchemixCoords,
} from "@/lib/alchemix/event-provenance";
import type { AlchemixReadingsBefore } from "@/lib/alchemix/readings";
import type { AfterRead } from "@/lib/shared/after-event";
import type { FlowUnit } from "@/lib/shared/flows-timeline";
import { isAlchemistEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { alchemixStated } from "./alchemix-event-sheet";

/** What the page's rows say around an event, and the chart's unit. */
export interface AlchemixAround {
  unit: FlowUnit;
  /** The decimals of the asset under the vault. */
  decimals: number;
  before: AlchemixReadingsBefore;
  /** Each block's transactions on the timeline. */
  txsAt: ReadonlyMap<number, ReadonlySet<string>>;
  mytSymbol: string;
  coords: AlchemixCoords;
}

const SHARE_DECIMALS = 18;
const none = (why: string): AfterRead => ({ status: "none", why });

export function blockTxs(events: readonly BaseActivityEvent[]): Map<number, Set<string>> {
  const out = new Map<number, Set<string>>();
  for (const e of events) out.set(e.blockNumber, (out.get(e.blockNumber) ?? new Set()).add(e.txHash));
  return out;
}

/** The position right after `event`, in the chart's unit. */
export function alchemixAfter(event: BaseActivityEvent, around: AlchemixAround): AfterRead {
  // A V2 position's rows can stand on a V3 page.
  if (!isAlchemistEvent(event)) return none("this event does not state the position after it");
  if ((around.txsAt.get(event.blockNumber)?.size ?? 1) > 1)
    return none("the position has several transactions in its block");
  const { stateAtBlockFromReading: state, syntheticSymbol: sym, eventType } = event.context.data;
  if (state?.status !== "stated") return none("the position after this event was not read");
  const stated = alchemixStated(state, around.before.get(event.blockNumber) ?? null, [eventType]);
  if (!stated) return none("this event does not state the position after it");
  const { atBlock, collateralRaw, debtRaw } = stated;
  const { unit, decimals, mytSymbol } = around;
  const coords = { ...around.coords, txHash: event.txHash, blockNumber: event.blockNumber };
  const held = Number(collateralRaw) / 10 ** SHARE_DECIMALS;
  const owed = Number(debtRaw) / 10 ** SHARE_DECIMALS;
  const price = state.sharePriceRaw;
  if (held > 0 && !(Number(price) > 0)) return { status: "none", unpriced: [mytSymbol] };
  const grain = 10 ** unit.scale;
  const worth = held > 0 ? (held * Number(price) * grain) / 10 ** decimals : 0;
  const reading = (label: string, symbol: string, raw: string) =>
    stateAtBlockFromReadingProv(label, symbol, raw, atBlock, state.positionEventsInBlock, coords);
  return {
    status: "ready",
    sides: {
      collateral: {
        usd: worth,
        prov:
          held > 0
            ? readingCollateralValueProv(collateralRaw, price!, atBlock, decimals, mytSymbol, unit.symbol, coords)
            : reading("Collateral", mytSymbol, collateralRaw),
        assets: held > 0 ? [{ symbol: mytSymbol, amount: held, usd: worth }] : [],
      },
      debt: {
        usd: owed * grain,
        prov: reading("Debt", sym, debtRaw),
        assets: owed > 0 ? [{ symbol: sym, amount: owed, usd: owed * grain }] : [],
      },
    },
    ...(state.positionEventsInBlock > 1 ? { of: "this transaction" } : {}),
  };
}

/** `around` null while the page has no chart. */
export const useAlchemixReadAfter = (around: AlchemixAround | null): ReadAfter =>
  useMemo(
    () => ({
      held: () => true,
      useRead: (event) => useMemo(() => event && around && alchemixAfter(event, around), [event, around]),
    }),
    [around],
  );
