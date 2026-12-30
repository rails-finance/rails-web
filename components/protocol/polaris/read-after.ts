"use client";

// The Chart tab's read after a Polaris event. The row holds the CDP's
// collateral and debt and the market's pETH price at its block, so there is no
// request. The chart is in the market's stablecoin: the collateral is its pETH
// at that price, the debt as recorded. A CDP owes its market's stablecoin
// alone, and each row holds its whole debt.

import { POLARIS_TOUCH_NOTES } from "@/lib/polaris/receipt-notes";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import type { ReadAfter } from "@/components/shared/chart-after";
import { useMemo } from "react";
import { atBlockPriceProv, ledgerFieldProv } from "@/lib/polaris/event-provenance";
import { PETH } from "@/lib/polaris/asset-catalog";
import type { AfterRead } from "@/lib/shared/after-event";
import { isPolarisEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { formatExact } from "@/lib/utils/format";
import { polarisEchoCoords } from "./polaris-event-explainer";

/** The CDP right after `event`, `scale` being the chart's unit. */
export function polarisAfter(d: PolarisDeployment, event: BaseActivityEvent, scale: number): AfterRead {
  if (!isPolarisEvent(event)) return { status: "none", why: "this event does not state the position after it" };
  const ctx = event.context.data;
  if (ctx.newColl == null || ctx.newDebt == null)
    return { status: "none", why: "this event does not state the position after it" };
  const coll = Number(ctx.newColl);
  const debt = Number(ctx.newDebt);
  const price = ctx.priceAtBlock;
  if (coll > 0 && !price) return { status: "none", unpriced: [PETH.symbol] };
  const coords = polarisEchoCoords(ctx, event.txHash, event.blockNumber);
  const grains = 10 ** scale;
  const worth = coll * (price?.pethInDebt ?? 0);
  return {
    status: "ready",
    sides: {
      collateral: {
        usd: worth * grains,
        prov: price
          ? {
              kind: "derived",
              words: POLARIS_TOUCH_NOTES.collateralWorth,
              summary: `Collateral after this event, in ${ctx.stableSymbol}. The pETH the event left, at the market's price at its block.`,
              formula: "pETH × price",
              inputs: [
                { label: "pETH", value: formatExact(coll), kind: "chain", pclass: "emitted", note: "_newColl" },
                {
                  label: "price",
                  value: `${formatExact(price.pethInDebt)} ${ctx.stableSymbol}`,
                  kind: "chain",
                  pclass: "oracle",
                  note: atBlockPriceProv(d, coords, price, ctx.market).via,
                },
              ],
            }
          : ledgerFieldProv(d, "newColl", coords, ctx.raw?.newColl),
        assets: coll > 0 ? [{ symbol: PETH.symbol, amount: coll, usd: worth * grains }] : [],
      },
      debt: {
        usd: debt * grains,
        prov: ledgerFieldProv(d, "newDebt", coords, ctx.raw?.newDebt),
        assets: debt > 0 ? [{ symbol: ctx.stableSymbol, amount: debt, usd: debt * grains }] : [],
      },
    },
  };
}

/** `scale` unset while the page has no chart. */
export const usePolarisReadAfter = (scale: number | undefined): ReadAfter => {
  const deployment = usePolarisDeployment();
  return useMemo(
    () => ({
      held: () => true,
      useRead: (event) =>
        useMemo(() => (event && scale != null ? polarisAfter(deployment, event, scale) : null), [event, scale]),
    }),
    [scale],
  );
};
