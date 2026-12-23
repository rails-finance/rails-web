// The words of the Aave family's position overview (the first view) for a
// pooled lending account (components/protocol/aave-family/aave-family-first-view.tsx).

/** The ⋯ menu header's word for each status. */
export const AAVE_FAMILY_STATUS_WORD = {
  open: "Open",
  closed: "Closed",
  liquidated: "Liquidated",
  unread: "Not loaded",
} as const;

export interface AaveFamilyFirstViewWords {
  protocolTip: string;
  /** Null where the protocol has one market. */
  market: { label: string; tip: string } | null;
  glance: string;
  /** `lt`: the account's liquidation threshold as printed, null unread. */
  glanceTip: (lt: string | null) => string;
  /** The threshold's label where the glance's tip lists it with its receipt. */
  glanceLimit?: string;
  /** An account none of whose supplies back borrowing, `{supplied}` standing
   *  for its value. */
  /** An open debt with nothing behind it. */
  noCollateral?: string;
  suppliedOnly: string;
  outcome: string;
  /** A closed account's summary, `{name}` standing for a value
   *  (`fillNodes`): how and when it ended, and its peaks. */
  /** `closedLast` and `liquidatedLast`: an account that emptied and filled
   *  again, whose sentence names no whole-history peak. */
  ended: {
    closed: string;
    liquidated: string;
    closedNoDebt?: string;
    closedLast?: string;
    liquidatedLast?: string;
    closedUnread?: string;
    liquidatedUnread?: string;
  };
  openFor: string;
  openForTip: string;
  /** Where only the first and last events' dates are known. */
  firstToLast: string;
  firstToLastTip: string;
  /** The note's lines (`liquidationNote`). */
  endedBorrowing: (date: string) => string;
  liquidatedOn: (date: string) => string;
  liquidatedTimes: (n: number) => string;
  liquidatedBefore: (date: string) => string;
  /** How a closed account's figures stand until its history is read. */
  unread: string;
}

/** The words of an overview told by the account's last life (SparkLend's and
 *  Aave V3's). */
export interface AaveFamilyLastLifeWords {
  /** Liquidated on `{liquidated}`, then emptied by its owner. */
  liquidatedThenClosed: string;
  /** Liquidated on a day the page does not know. */
  liquidatedUndated: string;
  /** An ended summary where the account had been emptied before: its peaks
   *  are of the last time it was open. */
  sinceReopened: (text: string) => string;
  /** The tip where the account was opened `n` times. */
  openForLastTip: (n: number) => string;
}

/** The threshold's label under the glance's tip, and its receipt's name. */
export const AAVE_FAMILY_LIMIT = "Liquidation threshold";

/** `protocol` names the deployment ("SparkLend"); `market` its market where
 *  it has several. */
export function aaveFamilyFirstViewWords(
  protocol: string,
  market: string | null,
): AaveFamilyFirstViewWords & AaveFamilyLastLifeWords {
  const peaks = "At its peak it supplied {supplied} and owed {debt}.";
  const glance = "The collateral's value in blue and the debt in green, on one scale.";
  return {
    protocolTip: `${protocol} lends from shared pools: an account supplies assets as collateral and borrows others against them.`,
    market: market
      ? {
          label: `${market} market`,
          tip: `Each ${protocol} market is a separate Pool with a separate health factor. This account is in ${market}.`,
        }
      : null,
    glance: "At a glance",
    glanceTip: (lt) =>
      lt ? `${glance} The orange mark is the ${lt} liquidation threshold: a health factor of 1.` : glance,
    glanceLimit: AAVE_FAMILY_LIMIT,
    noCollateral: `This account on ${protocol} has no collateral left, and {debt} of debt remains.`,
    suppliedOnly: `This account on ${protocol} supplies {supplied}, which backs no borrowing.`,
    outcome: "Outcome",
    ended: {
      closed: `This account on ${protocol} was closed on {ended}. ${peaks}`,
      liquidated: `This account on ${protocol} was liquidated on {ended}. ${peaks}`,
    },
    liquidatedThenClosed: `This account on ${protocol} was liquidated on {liquidated} and closed on {ended}. ${peaks}`,
    liquidatedUndated: `This account on ${protocol} was closed on {ended} and has been liquidated. ${peaks}`,
    sinceReopened: (text) =>
      text.replace(
        peaks,
        "Since it was last opened, on {opened}, it supplied at most {supplied} and owed at most {debt}.",
      ),
    openFor: "Open for",
    openForTip: "From the account's first event to the event that left it holding nothing.",
    openForLastTip: (n) =>
      `From the event that last opened the account to the event that left it holding nothing. It has been opened ${n} times.`,
    firstToLast: "First to last event",
    firstToLastTip: "From the account's first event to its last. Any time it stood empty in between is included.",
    endedBorrowing: (date) => `Its borrowing ended in a liquidation on ${date}.`,
    liquidatedOn: (date) => `It was last liquidated on ${date}.`,
    liquidatedTimes: (n) => (n === 1 ? "It has been liquidated once." : `It has been liquidated ${n} times.`),
    liquidatedBefore: (date) => `It was liquidated on ${date}, before it last started from nothing.`,
    unread: "The page has not read the account's whole history, so this figure is not shown.",
  };
}
