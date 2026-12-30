// What a figure of PWN's explorer is, in words that hold no values. A loan is
// agreed between two people: a principal, its interest and a deadline, and no
// price enters it. What is said of every protocol is in
// lib/shared/event-notes.ts. scripts/test/lending-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import { eventSentences } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

// The shared sentences but for the two about a price: a loan has none.
const { heldLast, owedLast, heldAfter, owedAfter, change } = eventSentences({
  position: "loan",
  held: "collateral",
  owed: "debt",
  pricedBy: "",
});

const FIXED = "It was agreed when the loan was made and does not change.";

export const PWN_EVENT_NOTES = {
  heldLast,
  owedLast,
  heldAfter,
  owedAfter,
  change,
  ...note({
    heldBefore: { says: "The collateral in the loan just before this event." },
    owedBefore: { says: "The debt on the loan just before this event, with the interest charged up to then." },
    chargedSince: { says: "The interest the debt was charged between the event before this one and this one." },
    claimed: { says: "The collateral the lender took, because the deadline passed with the loan unpaid." },
    returned: { says: "The collateral the borrower got back by repaying the loan." },
    state: { says: "Whether the loan was running, repaid or claimed by the lender once this event was done." },
    stateBefore: { says: "Whether the loan was running just before this event." },
  }),
};

/** A loan's terms and where it stands. */
export const PWN_LOAN_NOTES = note({
  principal: { says: `What the lender advanced to the borrower. ${FIXED}` },
  collateral: { says: "What the borrower locked for this loan. The protocol holds it until the loan ends." },
  total: { says: `What the borrower owes by the deadline: the principal and the interest. ${FIXED}` },
  repaid: { says: "What the borrower paid: the principal, and the interest from the loan's start to the repayment." },
  owedAtDeadline: {
    says: "What the loan owes at its deadline: the principal, and the interest from its start. PWN refuses a repayment after that.",
  },
  interest: { says: `What the loan costs on top of the principal. ${FIXED}` },
  rate: { says: "What the interest comes to as a share of the principal, over the loan's time and over a year." },
  yearlyRate: {
    says: "The rate the principal is charged over a year, counted by the minute. It does not change over the loan's life.",
  },
  deadline: { says: "The last moment the borrower can repay. After it, the lender can claim the collateral." },
  deadlineMoved: {
    says: "The last moment the borrower can repay, as an extension moved it. After it, the lender can claim the collateral.",
  },
  extensions: { says: "How many times the deadline was moved later." },
  extensionLimit: { says: "How far ahead one extension can set the deadline." },
  pastDue: { says: "The deadline passed with the loan unpaid. The lender can claim the collateral at any time." },
  bundle: { says: "What the borrower wrapped into the bundle locked for this loan, as it was when the loan was made." },
  ran: { says: "The time from the loan's start to its repayment, beside the time it was given." },
  ranAlone: { says: "The time from the loan's start to its repayment." },
  openFor: { says: "The time from the loan's start up to today." },
  claimedAfter: { says: "The time from the deadline to the lender's claim on the collateral." },
});

const EACH_TOKEN = "Loans in other tokens are not in it.";

/** The loan book: every loan together. */
export const PWN_BOOK_NOTES = note({
  loans: { says: "The loans ever made on PWN." },
  running: { says: "The loans neither repaid nor claimed, with their deadline still ahead." },
  unclaimed: { says: "The loans whose deadline passed unpaid, and whose lender has not yet claimed the collateral." },
  repaid: { says: "The loans the borrower repaid." },
  defaulted: { says: "The loans whose deadline passed unpaid, claimed by the lender or not." },
  backedBy: { says: "The loans with this asset as their collateral." },
  backedByRunning: { says: "The loans with this asset as their collateral that are still running." },
  backedByRepaid: { says: "The loans with this asset as their collateral that the borrower repaid." },
  backedByDefaulted: { says: "The loans with this asset as their collateral whose deadline passed unpaid." },
  inToken: { says: "The loans whose principal was advanced in this token." },
  advanced: { says: `Every principal ever advanced in this token, added up. ${EACH_TOKEN}` },
  outstanding: { says: `The principal of the loans in this token not yet settled, added up. ${EACH_TOKEN}` },
  owedAtDeadline: {
    says: `What the loans in this token not yet settled owe at their deadlines, added up. ${EACH_TOKEN}`,
  },
  termLength: { says: "The time loans were given to repay: the shortest, the middle one and the longest." },
  interestShare: {
    says: "The fixed interest as a share of the principal: the lowest, the middle one and the highest of these loans.",
  },
  yearlyRate: {
    says: "The rate loans are charged over a year: the lowest, the middle one and the highest of these loans.",
  },
});
