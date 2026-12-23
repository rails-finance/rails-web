// The words of a Dolomite account's position overview (the first view). An
// account is one owner's numbered account: every supply in it backs every
// debt, and it is liquidated on its own.

import type { AaveFamilyFirstViewWords } from "@/lib/aave-family/first-view-words";

const GLANCE =
  "The supplies in blue and the debt in green, on one scale, at Dolomite's oracle prices after its risk adjustments.";

export const DOLOMITE_FIRST_VIEW = {
  protocolTip:
    "Dolomite lends and trades from one pool. An account supplies assets, earns each market's rate, and borrows or trades against everything it holds under one margin ratio.",
  market: null,
  glance: "At a glance",
  glanceTip: (line: string | null) =>
    line
      ? `${GLANCE} The orange mark is the liquidation line, a debt worth ${line} of the supplies: past it the account can be liquidated.`
      : GLANCE,
  suppliedOnly: "This account on Dolomite supplies {supplied}.",
  outcome: "Outcome",
  ended: {
    closed: "This account on Dolomite was closed on {ended}. At its peak it supplied {supplied} and owed {debt}.",
    closedNoDebt: "This account on Dolomite was closed on {ended}. At its peak it supplied {supplied}.",
    liquidated:
      "This account on Dolomite was liquidated on {ended}. At its peak it supplied {supplied} and owed {debt}.",
    closedLast: "This account on Dolomite was closed on {ended}, after it last started again from nothing.",
    liquidatedLast: "This account on Dolomite was liquidated on {ended}, after it last started again from nothing.",
    closedUnread: "This account on Dolomite was closed on {ended}.",
    liquidatedUnread: "This account on Dolomite was liquidated on {ended}.",
  },
  openFor: "Open for",
  openForTip: "From the event that last left the account holding something to the event that emptied it.",
  firstToLast: "First to last event",
  firstToLastTip: "From the account's first event to its last. Any time it stood empty in between is included.",
  lives: "Times opened",
  livesTip: "How many times the account was emptied and started again.",
  dustLeft: "The account's events leave a balance in a market, so no event emptied it.",
  unread: "The page has not read the account's whole history, so this figure is not shown.",
  /** The supplied side as the summary names it. */
  suppliedTerm: "supplied assets",
  paid: "Interest paid",
  paidTip:
    "The interest the account's debts built between its events since it last started from nothing, in dollars at Dolomite's oracle price at each event, added up over every market.",
  earned: "Interest earned",
  earnedTip:
    "The interest the account's supplies earned between its events since it last started from nothing, in dollars at Dolomite's oracle price at each event, added up over every market.",
  seized: "Collateral seized",
  seizedTip:
    "The supplies the account's liquidations took since it last started from nothing, in dollars at Dolomite's oracle price at each liquidation, added up over every market.",
  endedBorrowing: (date: string) => `Its borrowing ended in a liquidation on ${date}.`,
  liquidatedOn: (date: string) => `It was last liquidated on ${date}.`,
  liquidatedTimes: (n: number) => (n === 1 ? "It has been liquidated once." : `It has been liquidated ${n} times.`),
  liquidatedBefore: (date: string) => `It was liquidated on ${date}, before it last started from nothing.`,
  unpriced: "An event behind this figure has no oracle price, so it is not shown.",
} as const satisfies AaveFamilyFirstViewWords & Record<string, unknown>;
