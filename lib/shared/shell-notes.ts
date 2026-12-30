// What the figures every family draws say (rails-ops ui-jobs 1242).

import type { ReceiptNote } from "@/components/shared/provenance";

export const SHELL_NOTES = {
  // A row or card that stands for several events.
  groupSum: { says: "This figure for each of these events, added up." },
  groupMovedUsd: { says: "What each of these events moved, at the price in its row, added up." },
  groupBeforeUsd: {
    says: "What the assets these events moved were worth before the first of them, each at the price in its row.",
  },
  groupAfterUsd: {
    says: "What the assets these events moved were worth after the last of them, each at the price in its row.",
  },
  groupInterestUsd: {
    says: "What the interest between the first of these events and the last was worth, each asset at the price in its row.",
  },
  groupInterest: { says: "The interest between the first of these events and the last." },
  groupProfit: { says: "The profit or loss at each of these events, added up." },
} satisfies Record<string, ReceiptNote>;

/** The network fee of an event's transaction, or of a run of them (`run`), on a page about a `position`. */
export const gasNote = (position: string, run = false): ReceiptNote =>
  run
    ? {
        says: `What these transactions cost in network fees, paid by whoever sent them. It is not part of the ${position}.`,
        working: "the fee of each transaction, added up",
      }
    : {
        says: `What the transaction cost in network fees, paid by whoever sent it. It is not part of the ${position}.`,
      };

/** A group's price, from the names of its two totals: "Debt cleared" and "Collateral seized". */
export const groupPriceNote = (debt: string, coll: string): ReceiptNote => ({
  says: `The ${debt.toLowerCase()} over all of these events, for each unit of ${coll.toLowerCase()}.`,
});

/** The time in a family's tip, "From the account's first event to its last. …", which names what it counts. */
export const tipNote = (tip: string): ReceiptNote => ({ says: `The time f${tip.slice(1)}` });

/** How long a position was open. `between` is the family's tip, "From the event
 *  that … to the event that …", which names the life it counts; a sentence after it is left out. */
export const spanNote = (between: string): ReceiptNote => ({
  says: `The time f${between.slice(1).replace(/\. .*$/, ".")}`,
});
