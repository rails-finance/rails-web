// What a figure of one event is on Liquity V1 and V2: the shared sentences with
// a Trove's nouns (lib/shared/event-notes.ts), and those about a redemption or a
// liquidation, which are Liquity's. Each has to hold for every event of either
// protocol.

import { EVENT_NOUNS, eventNotes } from "../shared/event-notes.ts";

export const EVENT_NOTES = {
  ...eventNotes(EVENT_NOUNS.liquity),
  redemptionTaken: {
    says: "The collateral given up for the debt redeemed. The redemption fee is taken out of it before the redeemer is paid.",
  },
  redemptionNet: { says: "The debt the redemption cleared, less what the collateral taken was worth at the time." },
  redemptionNetNow: {
    says: "The debt the redemption cleared, less what the collateral taken is worth at Liquity's latest price.",
  },
  liquidationNet: {
    says: "How much more the collateral taken was worth than the debt it cleared, as a share of that debt.",
  },
};
