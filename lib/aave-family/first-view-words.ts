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
  /** An account none of whose supplies back borrowing, `{supplied}` standing
   *  for its value. */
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
  lives: string;
  livesTip: string;
  /** How a closed account's figures stand until its history is read. */
  unread: string;
}

/** `protocol` names the deployment ("SparkLend"); `market` its market where
 *  it has several. */
export function aaveFamilyFirstViewWords(protocol: string, market: string | null): AaveFamilyFirstViewWords {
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
    suppliedOnly: `This account on ${protocol} supplies {supplied}, which backs no borrowing.`,
    outcome: "Outcome",
    ended: {
      closed: `This account on ${protocol} was closed on {ended}. At its peak it supplied {supplied} and owed {debt}.`,
      liquidated: `This account on ${protocol} was liquidated on {ended}. At its peak it supplied {supplied} and owed {debt}.`,
    },
    openFor: "Open for",
    openForTip: "From the account's first event to the event that left it holding nothing, over each time it was open.",
    firstToLast: "First to last event",
    firstToLastTip: "From the account's first event to its last. Any time it stood empty in between is included.",
    lives: "Times opened",
    livesTip: "How many times the account was emptied and started again.",
    unread: "The page has not read the account's whole history, so this figure is not shown.",
  };
}
