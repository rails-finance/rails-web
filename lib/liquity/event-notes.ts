// What a figure of one event is on Liquity V1 and V2: the shared sentences with
// a Trove's nouns (lib/shared/event-notes.ts), and those about a redemption or a
// liquidation, which are Liquity's. Each has to hold for every event of either
// protocol.

import { EVENT_NOUNS, eventNotes } from "../shared/event-notes.ts";

export const EVENT_NOTES = {
  ...eventNotes(EVENT_NOUNS.liquity),
  redemptionNet: { says: "The debt the redemption cleared, less what the collateral taken was worth at the time." },
  redemptionNetNow: {
    says: "The debt the redemption cleared, less what the collateral taken is worth at the price Liquity uses now.",
  },
};
