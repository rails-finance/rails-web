// What the figures every Liquity deployment shares are, in words that hold no
// values (Liquity V1 and V2, and V2's forks): what a liquidation leaves to
// claim, the reserve a Trove sets aside, the wait between rate changes, a
// shutdown. Each has to hold in all of them, so none names a branch.

import type { ReceiptNote } from "@/components/shared/provenance";
import { TROVE_NOTES } from "./receipt-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

export const FAMILY_NOTES = note({
  claimable: TROVE_NOTES.collateralClaimable,
  claimableUsd: { says: "What the collateral left to claim is worth at the price the protocol uses for it." },
  claimableUsdLast: {
    says: "What the collateral left to claim is worth at the last price the protocol stored for it. The price now could not be read.",
  },
  claimed: { says: "The collateral left over after the liquidation covered the debt. The owner has since claimed it." },
  claimedHere: { says: "The collateral left over from this Trove, paid out by this claim." },
  claimPaid: {
    says: "All the collateral the owner had left to claim. One claim pays it out whole, whichever Troves it came from.",
  },
  claimOthers: { says: "Collateral left over from the owner's other Troves, paid out by the same claim." },
  claimPrice: { says: "The price the protocol's price feed put on the collateral at this claim's block." },
  claimPaidUsd: { says: "What the collateral paid to the owner was worth, at the price at this claim's block." },
  reserveSent: {
    says: "A fixed amount the owner sets aside to pay for a liquidation. It comes back when the Trove is closed.",
  },
  reserveReturned: { says: "The amount set aside when the Trove opened, sent back at the close." },
  reservePaid: {
    says: "The amount set aside when the Trove opened, paid to whoever carried out the liquidation.",
  },
  reserveHeld: {
    says: "The amount set aside when the Trove opened. It comes back when the Trove is closed, or pays for its liquidation.",
  },
  reserveUsd: {
    says: "What the amount set aside when the Trove opened was worth, at the price at this event's block.",
  },
  rateFree: {
    says: "When the rate can next change without a fee: a set time after the Trove opened or its rate last changed.",
    working: "the last change + the wait",
  },
  rateFreeInBatch: {
    says: "When the Trove can leave its batch at another rate without a fee: a set time after the later of the Trove's and the batch's last rate change.",
    working: "the later of the two changes + the wait",
  },
  batchRateFree: {
    says: "When the delegate can next change the batch's rate without a fee: a set time after its last change.",
    working: "the last change + the wait",
  },
  lastRate: { says: "The yearly interest on the Trove's debt after the last event that set a rate." },
  shutdown: { says: "The day the shutdown happened. It is permanent." },
  shutdownRecorded: {
    says: "The day of the shutdown, from its recorded transaction. The contract could not be asked just now.",
  },
  shutdownDisputed: {
    says: "The day of the shutdown, from its recorded transaction. The contract now answers that there has been none.",
  },
  withdrawal: { says: "The day the protocol's admin moved all the collateral out of the contracts." },
  redemptionsNet: {
    says: "The debt redemptions cleared, less what the collateral that left with it was worth at the time of each.",
  },
  redemptionsNetNow: {
    says: "The debt redemptions cleared, less what the collateral that left with it is worth at the latest price.",
  },
});
