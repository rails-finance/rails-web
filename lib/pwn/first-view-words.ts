// The PWN loan page's overview: its headings, the tip each one opens and its
// sentences.

export const PWN_FIRST_VIEW = {
  protocolTip:
    "PWN lends between two people: a lender and a borrower agree a loan's collateral, credit, interest and deadline.",
  idTip: "The loan's number. The lender's claim on it is an NFT with the same number.",
  outcome: "Outcome",
  defaultedTip: "The deadline passed unpaid. The contract refuses a repayment after it.",
  collateral: { held: "Collateral", returned: "Collateral returned", claimed: "Collateral claimed" },
  collateralTip: {
    held: "What the borrower locked for this loan. The protocol holds it until the loan ends.",
    returned: "What the borrower locked for this loan. The repayment sent it back to the borrower.",
    claimed: "What the borrower locked for this loan. The lender took it once the deadline had passed.",
  },
  debt: { owed: "To repay", atDeadline: "Owed at deadline", repaid: "Repaid" },
  debtTip: {
    owed: "The fixed total, principal plus interest, that the borrower owes by the deadline.",
    atDeadline: "The principal plus the interest to the deadline. The contract refuses a repayment after it.",
    repaid: "What the borrower paid: the principal plus the interest.",
  },
  principal: "Principal",
  principalTip: "What the lender advanced. It is fixed for the life of the loan.",
  ran: "Ran for",
  ranTip: "From the loan's creation to its repayment, against the time to its deadline.",
  openFor: "Open for",
  openForTip:
    "From the loan's creation to now. Past the deadline, the collateral stays with the protocol until the lender claims it.",
  claimedAfter: "Claimed after",
  claimedAfterTip: "From the deadline to the lender's claim on the collateral.",
  extendedFrom: "Extended from",
  extendedFromTip:
    "The deadline the loan's terms struck. An extension moved it later; the principal and the interest terms did not change.",
  status: { running: "Running", unclaimed: "Defaulted, not claimed", repaid: "Repaid", defaulted: "Defaulted" },
  lent: "This wallet lent {principal} against {collateral} on {opened}.",
  borrowed: "This wallet borrowed {principal} against {collateral} on {opened}.",
  neither: "The borrower took {principal} against {collateral} on {opened}.",
  /** After the first sentence, by where the loan stands. */
  runningFixed: " The borrower owes {cost} by {due}.",
  runningAccruing: " Interest builds by the minute, to {cost} if the loan runs to its deadline, {due}.",
  unclaimed:
    " The deadline, {due}, passed unpaid. The lender can claim the collateral at any time, and has not yet done so.",
  repaid: " The borrower repaid {cost} on {closed}.",
  repaidBySelf: " It repaid {cost} on {closed}.",
  repaymentWaits: " The lender has not yet collected it.",
  defaulted: " The deadline, {due}, passed unpaid, and the lender claimed the collateral on {closed}.",
} as const;
