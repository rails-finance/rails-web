// What a figure of one event is, in words that hold no values: the set
// written to hold for Liquity V1 and V2 (lib/liquity/receipt-notes.ts says where
// a note shows). "The event before" is the position's previous one. Each has to
// hold for every event of either protocol, an ending's zero included.

import type { ReceiptNote } from "@/components/shared/provenance";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

export const EVENT_NOTES = note({
  collateralMoved: { says: "How much collateral this event added to the Trove, or took out of it." },
  debtMoved: {
    says: "How much this event added to the Trove's debt, or took off it. A borrowing fee the event charged is in it.",
  },
  collateralLast: { says: "The collateral in the Trove after the event before this one." },
  debtLast: { says: "What the Trove owed after the event before this one." },
  collateralAfter: { says: "The collateral in the Trove once this event was done." },
  debtAfter: { says: "What the Trove owed once this event was done." },
  price: { says: "The price of the collateral that Liquity had stored at the end of this event's block." },
  collateralUsd: {
    says: "What the collateral was worth at the price Liquity had stored for it at the end of this event's block.",
  },
  collateralMovedUsd: {
    says: "What the collateral this event moved was worth at the price Liquity had stored for it at the end of this event's block.",
  },
  fee: { says: "A fee this event charged once and added to the Trove's debt." },
  change: { says: "The figure after this event, less the figure before it." },
  changeAtPrice: {
    says: "The figure after this event, less the figure before it, both at the price Liquity had stored at the end of this event's block.",
  },
  redemptionNet: { says: "The debt the redemption cleared, less what the collateral taken was worth at the time." },
  redemptionNetNow: {
    says: "The debt the redemption cleared, less what the collateral taken is worth at the price Liquity uses now.",
  },
});
