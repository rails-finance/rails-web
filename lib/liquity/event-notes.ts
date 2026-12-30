// What a figure of one event is on Liquity V1 and V2: the shared sentences with
// a Trove's nouns (lib/shared/event-notes.ts), and those about a borrowing fee or a
// redemption, which are Liquity's. Each has to hold for every event of either
// protocol.

import { eventNotes } from "../shared/event-notes.ts";

const SHARED = eventNotes("liquity");

export const EVENT_NOTES = {
  ...SHARED,
  owedMoved: { says: `${SHARED.owedMoved.says} The figure includes any borrowing fee the event charged.` },
  fee: { says: "A one-off fee this event charged, added to the Trove's debt." },
  redemptionNet: { says: "The debt the redemption cleared, less what the collateral taken was worth at the time." },
  redemptionNetNow: {
    says: "The debt the redemption cleared, less what the collateral taken is worth at the price Liquity uses now.",
  },
};
