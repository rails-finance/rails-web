"use client";

// The Chart tab's read after a Liquity V2 event. The event's row holds the
// Trove's balances after it and the collateral's price at its block, so there
// is no request. The dollars and their receipts are the ones its figures state
// (liquity-cells.tsx). A Trove owes BOLD alone, and each row holds its whole
// debt.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { Provenance } from "@/components/shared/provenance";
import { exactCollAfter, exactDebtAfter } from "@/lib/liquity/utils/interest-calculator";
import { boldEventLine } from "@/lib/liquity-v2/bold-event-price";
import { V2_EVENT_NOTES } from "@/lib/liquity-v2/event-notes";
import { liquityV2PriceNote } from "@/lib/liquity-v2/price-notes";
import { TROVE_NOTES } from "@/lib/liquity/receipt-notes";
import type { AfterRead } from "@/lib/shared/after-event";
import { faceUsdProv } from "@/lib/shared/flows-timeline-provenance";
import { amountText, priceText, shownUsd } from "@/lib/shared/holder-usd-receipt";
import { faceParts, sheetUsd } from "@/lib/shared/sheet-usd-rows";
import { isLiquityEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { formatUsdValue } from "@/lib/utils/format";

/** The price's source and the event's block (ui-jobs 743). An event with no
 *  block names none and is not complete. */
export const priceNoteAt = (sym: string, block?: number): string =>
  block != null
    ? `${liquityV2PriceNote(sym)}, at block ${block.toLocaleString("en-US")}`
    : `Not complete: ${liquityV2PriceNote(sym)}, at a block this read does not name`;

/** An amount × price row: the product of the two as shown, to the cent, and
 *  the face the sheet prints it as (ui-jobs 743). */
export function productRow(amount: number, price: number) {
  const cents = shownUsd(Math.abs(amount), price);
  return {
    label: "amount × price",
    value: formatUsdValue(cents),
    kind: "derived" as const,
    step: true as const,
    note: `to the cent, shown as ${sheetUsd(cents, false, Math.abs(amount) * price)}`,
  };
}

/** The collateral's dollars after an event: at its block's price, or none. */
export const collUsdAfterProv = (sym: string, coll: number, price: number, block?: number): Provenance =>
  price > 0
    ? {
        kind: "chain-derived",
        words: V2_EVENT_NOTES.heldUsd,
        summary: `Collateral value (after) in USD. The collateral after this event times Liquity's price for ${sym} at this block, as the rows show them.`,
        formula: "collateral × price",
        inputs: [
          { label: "collateral", value: `${amountText(coll)} ${sym}`, kind: "chain", note: "after" },
          {
            label: "price",
            value: priceText(price),
            kind: "chain-derived",
            pclass: "oracle",
            note: priceNoteAt(sym, block),
          },
          { ...productRow(coll, price), label: "collateral × price" },
        ],
      }
    : {
        // No price and no collateral: the zero under a dollar receipt.
        kind: "derived",
        summary: `Collateral value (after) in USD. The Trove holds no ${sym} after this event.`,
        inputs: [{ label: "collateral", value: `0 ${sym}`, kind: "chain", note: "after" }],
      };

/** The debt in dollars at its $1 face, before or after an event. */
export const debtFaceProv = (...a: Parameters<typeof faceUsdProv>): Provenance => ({
  ...faceUsdProv(...a),
  words: TROVE_NOTES.debtUsd,
});

/** The Trove right after `event`, as its figures total it. */
export function troveAfter(event: BaseActivityEvent): AfterRead {
  if (!isLiquityEvent(event) || !event.context.data.stateAfter)
    return { status: "none", why: "this event does not state the position after it" };
  const ctx = event.context.data;
  const block = event.blockNumber;
  const [sym, debtSym] = [ctx.collateralType, ctx.assetType ?? "BOLD"];
  const [coll, debt] = [exactCollAfter(ctx), exactDebtAfter(ctx)];
  const price = ctx.collateralPrice ?? 0;
  if (coll > 0 && !(price > 0)) return { status: "none", unpriced: [sym] };
  const collUsd = coll > 0 ? shownUsd(coll, price) : 0;
  const owed = faceParts(debt).cents;
  return {
    status: "ready",
    sides: {
      collateral: {
        usd: collUsd,
        prov: collUsdAfterProv(sym, coll, price, block),
        assets: coll > 0 ? [{ symbol: sym, amount: coll, usd: collUsd }] : [],
      },
      debt: {
        usd: owed,
        prov: debtFaceProv(debtSym, debt, "after", boldEventLine(ctx.boldPrice, block)?.text),
        assets: debt > 0 ? [{ symbol: debtSym, amount: debt, usd: owed }] : [],
      },
    },
  };
}

export const TROVE_READ_AFTER: ReadAfter = {
  held: () => true,
  useRead: (event) => useMemo(() => event && troveAfter(event), [event]),
};
