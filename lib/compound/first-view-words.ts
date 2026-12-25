// The words of a Compound V3 account's position overview (the first view):
// one Comet, one base asset lent or borrowed, collateral that earns nothing.

export const COMPOUND_FIRST_VIEW = {
  protocolTip:
    "Compound V3 lends one base asset in each market (a Comet). An account either lends the base and earns interest, or borrows it against collateral, which earns nothing.",
  marketTip: (market: string) =>
    `Each Comet is separate, with its collateral, collateral factors and rates. This account is in ${market}.`,
  /** The base's headline: the live read's balance, or the last event's while
   *  the read is out or where it failed. */
  debtTip: (sym: string, live: boolean) =>
    live
      ? `The ${sym} borrowed from the market, including the interest accrued at its Borrow APR.`
      : `The ${sym} borrowed from the market at the account's last event, with the interest accrued up to it.`,
  suppliedTip: (sym: string, live: boolean) =>
    `The ${sym} supplied to the market${live ? ", including the interest earned at its Supply APR" : " at the account's last event, with the interest earned up to it"}. With nothing borrowed, the account cannot be liquidated.`,
  suppliedBesideTip: (sym: string, live: boolean, priced: boolean) =>
    `The ${sym} supplied to the market${live ? ", including the interest earned at its Supply APR" : " at the account's last event, with the interest earned up to it"}, and the collateral beside it, which earns none${priced ? ", in dollars at the market's price feeds" : ""}.`,
  /** The largest balance an event left or found. */
  peakTip:
    "The highest balance the account held just before or after any event, interest included, as the chain read it.",
  glance: "At a glance",
  glanceTip:
    "The collateral's value in blue and the borrow balance in green, on one scale, at the Comet's price feeds.",
  glanceTipOne: (symbol: string, factor: string) =>
    `The collateral's value in blue and the borrow balance in green, on one scale, at the Comet's price feeds. The orange mark is ${symbol}'s Liquidation CF, ${factor}: when the borrow balance reaches it, the account can be absorbed.`,
  /** The figure under the one-asset tip. */
  glanceLimit: "Liquidation CF",
  glanceTipMany: (factor: string) =>
    `The collateral's value in blue and the borrow balance in green, on one scale, at the Comet's price feeds. The orange mark is the collateral's Liquidation CFs weighted by value, ${factor}: when the borrow balance reaches it, the account can be absorbed.`,
  /** An open account that lends the base and posts no collateral. */
  lending:
    "This account on Compound V3 ({market}) supplies {supplied}, which earns interest at the market's Supply APR.",
  outcome: "Outcome",
  ended: {
    closed:
      "This {market} account on Compound V3 was closed on {ended}. At its peak it held {coll} against {debt} of debt.",
    closedNoDebt: "This {market} account on Compound V3 was closed on {ended}. At its peak it held {coll}.",
    liquidated:
      "This {market} account on Compound V3 was liquidated on {ended}. At its peak it held {coll} against {debt} of debt.",
    /** An account that emptied and filled again: its peaks are the whole
     *  history's, so the sentence names none. */
    closedLast: "This {market} account on Compound V3 was closed on {ended}, after it last started again from nothing.",
    liquidatedLast:
      "This {market} account on Compound V3 was liquidated on {ended}, after it last started again from nothing.",
    /** The history not read: whether the peaks are the last life's is not
     *  known, so the sentence names none. */
    closedUnread: "This {market} account on Compound V3 was closed on {ended}.",
    liquidatedUnread: "This {market} account on Compound V3 was liquidated on {ended}.",
  },
  /** The summary where the peaks are since the account was last opened. */
  lastPeaks: (text: string, borrowed: boolean) =>
    `${text} Since it was last opened, on {opened}, it held at most {coll}${borrowed ? " and owed at most {debt}" : ""}.`,
  /** A liquidated account's summary where a later event emptied it. */
  thenClosed: (text: string, sameDay: boolean) =>
    text.replace(
      "was liquidated on {ended}",
      sameDay ? "was liquidated and then closed on {ended}" : "was liquidated on {liquidated} and closed on {ended}",
    ),
  openFor: "Open for",
  openForTip: "From the event that last left the account holding something to the event that emptied it.",
  dustLeft: "The account's events leave a balance behind, so no event emptied it.",
  paid: "Interest paid",
  paidTip: (sym: string) =>
    `The interest the ${sym} borrow balance built between the account's events, from the Comet's borrow index at each event.`,
  earned: "Interest earned",
  earnedTip: (sym: string) =>
    `The interest the supplied ${sym} earned between the account's events, from the Comet's supply index at each event.`,
  interestUnstated:
    "The account's history does not state the interest between its events, so this figure is not shown.",
  seized: "Collateral seized",
  seizedTip: "The collateral the account's absorptions took.",
  cleared: "Debt cleared",
  clearedTip: "The borrow balance the account's absorptions cleared.",
  endedBorrowing: (date: string) => `Its borrowing ended in a liquidation on ${date}.`,
  liquidatedOn: (date: string) => `It was last liquidated on ${date}.`,
  liquidatedTimes: (n: number) => (n === 1 ? "It has been liquidated once." : `It has been liquidated ${n} times.`),
  liquidatedBefore: (date: string) => `It was liquidated on ${date}, before it last started from nothing.`,
  unread: "The page has not read the account's whole history, so this figure is not shown.",
} as const;
