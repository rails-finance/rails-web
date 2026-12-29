// What a figure of one event is, in words that hold no values: the set Liquity
// V1 and V2 share (lib/liquity/receipt-notes.ts says where a note shows). "The
// event before" is the position's previous one. Each has to hold for every
// event of either protocol, an ending's zero included.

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
  price: { says: "The price Liquity put on the collateral at this event's block." },
  collateralUsd: { says: "What the collateral was worth at the price Liquity put on it at this event's block." },
  fee: { says: "A fee this event charged once and added to the Trove's debt." },
  change: { says: "The figure after this event, less the figure before it." },
  changeAtPrice: {
    says: "The figure after this event, less the figure before it, both at the price at this event's block.",
  },
  redemptionTaken: {
    says: "The collateral given up for the debt redeemed. The redemption fee is taken out of it before the redeemer is paid.",
  },
  redemptionNet: { says: "The debt the redemption cleared, less what the collateral it took was worth at the time." },
  redemptionNetNow: {
    says: "The debt the redemption cleared, less what the collateral it took is worth at Liquity's latest price.",
  },
  liquidationNet: {
    says: "How much more the collateral taken was worth than the debt it cleared, as a share of that debt.",
  },
});
