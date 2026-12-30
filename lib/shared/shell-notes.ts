// What the figures every family draws say (rails-ops ui-jobs 1242).

import type { ReceiptNote } from "@/components/shared/provenance";

export const SHELL_NOTES = {
  gas: { says: "What the transaction cost in network fees, paid by whoever sent it. It is not part of the position." },
  gasOfRun: {
    says: "What these transactions cost in network fees, paid by whoever sent them. It is not part of the position.",
    working: "the fee of each transaction, added up",
  },
  firstToLast: {
    says: "The time from the position's first event to its last. Any time it stood empty in between is included.",
  },
  // A row or card that stands for several events.
  groupSum: { says: "This figure for each of these events, added up." },
  groupPrice: {
    says: "What the debt cleared came to for each unit of collateral taken, across all of these events.",
  },
  groupInterest: { says: "The interest between the first of these events and the last." },
  groupProfit: { says: "The profit or loss at each of these events, added up." },
} satisfies Record<string, ReceiptNote>;

/** How long a position was open. `between` is the family's tip, "From the event
 *  that … to the event that …", which names the life it counts; a sentence after it is left out. */
export const spanNote = (between: string): ReceiptNote => ({
  says: `The time f${between.slice(1).replace(/\. .*$/, ".")}`,
});
