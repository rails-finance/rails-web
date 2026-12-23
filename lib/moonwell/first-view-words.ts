// The words of a Moonwell account's position overview (the first view), in
// Moonwell's docs' terms ("Credit and Liquidations"): the supplies an account
// enters as collateral set its credit limit, each up to its collateral factor.

import type { AaveFamilyFirstViewWords } from "@/lib/aave-family/first-view-words";

const GLANCE =
  "The supplies entered as collateral in blue and the debt in green, on one scale, at Moonwell's oracle prices.";

export const MOONWELL_FIRST_VIEW = {
  protocolTip:
    "Moonwell lends from one market per asset, on the Compound V2 design. An account supplies to any of them and earns each market's rate; the markets it enters as collateral set the credit limit it borrows against.",
  market: null,
  glance: "At a glance",
  glanceTip: (cf: string | null) =>
    cf
      ? `${GLANCE} The orange mark is the credit limit, the collateral factors weighted by value, ${cf}: at it the account can be liquidated.`
      : GLANCE,
  /** The figure under the tip where one entered market backs the account. */
  glanceLimit: "Collateral factor",
  suppliedOnly: "This account on Moonwell supplies {supplied}, none of it entered as collateral.",
  outcome: "Outcome",
  ended: {
    closed: "This account on Moonwell was closed on {ended}. At its peak it supplied {supplied} and owed {debt}.",
    closedNoDebt: "This account on Moonwell was closed on {ended}. At its peak it supplied {supplied}.",
    liquidated:
      "This account on Moonwell was liquidated on {ended}. At its peak it supplied {supplied} and owed {debt}.",
    closedLast: "This account on Moonwell was closed on {ended}, after it last started again from nothing.",
    liquidatedLast: "This account on Moonwell was liquidated on {ended}, after it last started again from nothing.",
    closedUnread: "This account on Moonwell was closed on {ended}.",
    liquidatedUnread: "This account on Moonwell was liquidated on {ended}.",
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
    "The interest the account's debts built between its events since it last started from nothing, in dollars at Moonwell's oracle price at each event, added up over every market.",
  earned: "Interest earned",
  earnedTip:
    "The interest the account's supplies earned between its events since it last started from nothing, in dollars at Moonwell's oracle price at each event, added up over every market.",
  seized: "Collateral seized",
  seizedTip:
    "The supplies the account's liquidations took since it last started from nothing, in dollars at Moonwell's oracle price at each liquidation, added up over every market.",
  endedBorrowing: (date: string) => `Its borrowing ended in a liquidation on ${date}.`,
  liquidatedOn: (date: string) => `It was last liquidated on ${date}.`,
  liquidatedTimes: (n: number) => (n === 1 ? "It has been liquidated once." : `It has been liquidated ${n} times.`),
  liquidatedBefore: (date: string) => `It was liquidated on ${date}, before it last started from nothing.`,
  unpriced: "An event behind this figure has no oracle price, so it is not shown.",
} as const satisfies AaveFamilyFirstViewWords & Record<string, unknown>;
