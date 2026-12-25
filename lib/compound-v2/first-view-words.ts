// The words of a Compound V2 account's position overview (the first view):
// one account across Compound's markets, each supply earning its market's
// rate, the entered ones backing the debt up to one collateral factor each.

import type { AaveFamilyFirstViewWords } from "@/lib/aave-family/first-view-words";

const GLANCE =
  "The supplies entered as collateral in blue and the debt in green, on one scale, at Compound's oracle prices.";

export const COMPOUND_V2_FIRST_VIEW = {
  protocolTip:
    "Compound V2 lends from one pool per asset. An account supplies to any of them and earns each market's rate; the markets it enters as collateral back what it borrows.",
  market: null,
  glance: "At a glance",
  glanceTip: (cf: string | null) =>
    cf
      ? `${GLANCE} The orange mark is the collateral factors weighted by value, ${cf}: the liquidation line, where the account can be liquidated.`
      : GLANCE,
  /** The figure under the tip where one entered market backs the account. */
  glanceLimit: "Collateral factor",
  suppliedOnly: "This account on Compound V2 supplies {supplied}, none of it entered as collateral.",
  outcome: "Outcome",
  ended: {
    closed: "This account on Compound V2 was closed on {ended}. At its peak it supplied {supplied} and owed {debt}.",
    closedNoDebt: "This account on Compound V2 was closed on {ended}. At its peak it supplied {supplied}.",
    liquidated:
      "This account on Compound V2 was liquidated on {ended}. At its peak it supplied {supplied} and owed {debt}.",
    /** An account that emptied and filled again: its peaks are the whole
     *  history's, so the sentence names none. */
    closedLast: "This account on Compound V2 was closed on {ended}, after it last started again from nothing.",
    liquidatedLast: "This account on Compound V2 was liquidated on {ended}, after it last started again from nothing.",
    /** The history not read: whether the peaks are the last life's is not
     *  known, so the sentence names none. */
    closedUnread: "This account on Compound V2 was closed on {ended}.",
    liquidatedUnread: "This account on Compound V2 was liquidated on {ended}.",
  },
  openFor: "Open for",
  openForTip: "From the event that last left the account holding something to the event that emptied it.",
  firstToLast: "First to last event",
  firstToLastTip: "From the account's first event to its last. Any time it stood empty in between is included.",
  lives: "Times opened",
  livesTip: "How many times the account was emptied and started again.",
  dustLeft: "The account's events leave a cent or more in a market, so no event emptied it.",
  unread: "The page has not read the account's whole history, so this figure is not shown.",
  /** The supplied side as the summary names it. */
  suppliedTerm: "supplied assets",
  paid: "Interest paid",
  paidTip:
    "The interest the account's debts built between its events since it last started from nothing, in dollars at Compound's oracle price at each event, added up over every market.",
  earned: "Interest earned",
  earnedTip:
    "The interest the account's supplies earned between its events since it last started from nothing, in dollars at Compound's oracle price at each event, added up over every market.",
  seized: "Collateral seized",
  seizedTip:
    "The supplies the account's liquidations took since it last started from nothing, in dollars at Compound's oracle price at each liquidation, added up over every market.",
  endedBorrowing: (date: string) => `Its borrowing ended in a liquidation on ${date}.`,
  liquidatedOn: (date: string) => `It was last liquidated on ${date}.`,
  liquidatedTimes: (n: number) => (n === 1 ? "It has been liquidated once." : `It has been liquidated ${n} times.`),
  liquidatedBefore: (date: string) => `It was liquidated on ${date}, before it last started from nothing.`,
  unpriced: "An event behind this figure has no oracle price, so it is not shown.",
} as const satisfies AaveFamilyFirstViewWords & Record<string, unknown>;

/** What follows the way an account ended where its peaks are since it was last
 *  opened. */
export const COMPOUND_V2_LAST_PEAKS = {
  borrowed: "Since it was last opened, on {opened}, it supplied at most {supplied} and owed at most {debt}.",
  noDebt: "Since it was last opened, on {opened}, it supplied at most {supplied}.",
};
