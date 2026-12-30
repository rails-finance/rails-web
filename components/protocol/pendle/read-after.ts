"use client";

// The Chart tab's read after a Pendle router event: the balance of each drawn
// token once the wallet's router events up to it are added up
// (lib/pendle/flow-timeline.ts), so there is no request.

import type { ProvInput } from "@/components/shared/provenance";
import { PENDLE_POSITION_NOTES } from "@/lib/pendle/receipt-notes";
import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { PendleFlowsModel } from "@/lib/pendle/flow-timeline";
import { LEG_NAME, exact } from "@/lib/pendle/format";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";

const minus = (a: string | undefined, b: string) => (a == null ? undefined : (BigInt(a) - BigInt(b)).toString());
const total = (label: string, raw: string | undefined, decimals: number): ProvInput => ({
  label,
  value: exact(raw, decimals) ?? "not read",
  kind: "derived",
  pclass: "indexed",
});

export function pendleAfter(model: PendleFlowsModel, id: string): AfterRead {
  const at = model.after.get(id);
  const got = model.received.get(id);
  const sides: Partial<Record<"collateral" | "debt", AfterSide>> = {};
  for (const d of model.drawn) {
    const raw = at?.[d.leg];
    if (raw == null) return { status: "none", why: "the event is not on the chart" };
    const amount = Number(raw) / 10 ** d.decimals;
    const usd = amount * 10 ** d.scale;
    sides[d.side] = {
      usd,
      assets: amount > 0 ? [{ symbol: d.symbol, amount, usd }] : [],
      prov: {
        kind: "derived",
        words: PENDLE_POSITION_NOTES.heldAfter,
        pclass: "indexed",
        summary: `${LEG_NAME[d.leg]} held after this event. What this wallet received less what it paid through Pendle's routers up to it.`,
        formula: `${LEG_NAME[d.leg]} received − ${LEG_NAME[d.leg]} paid`,
        inputs: [
          total(`${LEG_NAME[d.leg]} received`, got?.[d.leg], d.decimals),
          total(`${LEG_NAME[d.leg]} paid`, minus(got?.[d.leg], raw), d.decimals),
        ],
        verify: { kind: "rollup", text: "The sum of the legs on the timeline's rows up to this one." },
      },
    };
  }
  const { collateral, debt } = sides;
  return collateral
    ? { status: "ready", sides: { collateral, ...(debt ? { debt } : {}) } }
    : { status: "none", why: "no token is on the chart" };
}

export const usePendleReadAfter = (model: PendleFlowsModel): ReadAfter =>
  useMemo(
    () => ({
      held: () => true,
      useRead: (event) => useMemo(() => (event ? pendleAfter(model, event.id) : null), [event]),
    }),
    [model],
  );
