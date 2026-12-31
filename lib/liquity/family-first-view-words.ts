// The words of the Liquity family's position overview (the first view) on
// Liquity V1 and the Liquity V2 forks: Ebisu, Asymmetry and Base Dollar.
// Each deployment names its parts its docs' way (decision 0065), so the
// words take the deployment's terms (`liquityFamilyTerms`) and its names;
// Liquity V2's overview keeps its own words in content/liquity-v2.

import { printCount } from "../shared/plural.ts";

/** What a deployment's overview words are built from. */
export interface FamilyFirstViewNames {
  /** "Ebisu", "Liquity V1". */
  protocol: string;
  /** The deployment's stablecoin ("ebUSD", "LUSD"). */
  debtSymbol: string;
  /** What the deployment calls a collateral's market ("branch", "borrow
   *  market"); null where it has one collateral (Liquity V1). */
  branch: string | null;
  /** The ratio the deployment states: an LTV against a Max LTV, or a
   *  collateral ratio against a minimum. */
  ratio: { ltv: true } | { ltv: false; ratioText: string; limitText: string };
  /** Liquity V1 charges no interest and keeps one Trove a wallet. */
  interestFree?: boolean;
}

export interface FamilyFirstViewWords {
  protocolTip: string;
  marketLabel: (coll: string) => string;
  marketTip: (coll: string) => string;
  idLabel: string;
  idTip: (id: string) => string;
  glance: string;
  /** `limit` is the Max LTV or the minimum ratio as printed; null unread. */
  glanceTip: (limit: string | null) => string;
  /** The limit's label, listed under the glance's tip with its receipt. */
  glanceLimit: string;
  outcome: string;
  /** A closed Trove's summary: its peaks and the day it ended. */
  endedSummary: (s: {
    status: "closed" | "liquidated" | "redeemed";
    coll: string;
    collPeak: string;
    debtPeak: string;
    ended: string | null;
    /** The page has read its opening. */
    openingRead: boolean;
  }) => string;
  /** A closed Trove's four lifetime figures. */
  life: {
    lastRate: string;
    lastRateTip: string;
    redemptions: string;
    redemptionsNone: string;
    redemptionsTip: string;
    seized: string;
    seizedTip: string;
    seizedSurplusTip: (surplus: string, coll: string) => string;
    /** Where what was left for the owner was not read (Liquity V1). */
    seizedUnread: string;
    /** Interest and fees on the forks; Liquity V1's borrowing fees. */
    charged: string;
    /** `fees`: the upfront fees as printed, null where there were none. */
    chargedTip: (fees: string | null) => string;
    /** The interest where an event's debt moved with no operation row. */
    unsplit: string;
    /** Liquity V1's fees where a draw's fee receipt is not read. */
    feesUnread: string;
    /** The same where the page did not ask for a draw's transaction. */
    feesNotAsked: string;
    /** A figure the whole history is needed for, while it is not read. */
    unread: string;
  };
  /** The history's sentences, `{name}` standing for a value
   *  (`fillNodes`); "Its…" opens a sentence, the joined form follows a
   *  comma. */
  history: {
    opened: string;
    peak: string;
    redeemed: string;
    /** Where a redemption's cleared debt is not recorded. */
    redeemedCount: string;
    chargedOpen: string;
    chargedClosed: string;
    rateChanges: string;
    rateChangesJoined: string;
    delegateJoins: string;
    delegateJoinsJoined: string;
    times: (n: number) => string;
    closed: string;
    redeemedOut: string;
    liquidated: string;
    liquidatedSurplus: string;
    /** Where what was left for the owner was not read (Liquity V1). */
    liquidatedUnread: string;
    /** Where the liquidation's cleared debt is not recorded. */
    liquidatedSeized: string;
    liquidatedSeizedSurplus: string;
    /** How much of the history the summary tells. */
    /** `events`: the last life's; `total`: the whole history's;
     *  `reopened`: an earlier life came before it. */
    whole: (events: number, total: number, reopened: boolean) => string;
    notRead: string;
    notReadClosed: string;
  };
}

const GLANCE = "The collateral's value in blue and the debt in green, on one scale.";

export function familyFirstViewWords(n: FamilyFirstViewNames): FamilyFirstViewWords {
  const where = (coll: string) => (n.branch ? ` (${coll} ${n.branch})` : "");
  return {
    protocolTip: n.interestFree
      ? `${n.protocol} lends ${n.debtSymbol}, its stablecoin, against ETH with no interest. Each wallet holds one Trove.`
      : `${n.protocol} lends ${n.debtSymbol}, its stablecoin, against collateral. Each loan is a Trove with an interest rate its owner sets.`,
    marketLabel: (coll) => (n.branch ? `${coll} ${n.branch}` : coll),
    marketTip: (coll) =>
      n.branch
        ? `${n.protocol} keeps each collateral in a separate ${n.branch}; this Trove is on the ${coll} ${n.branch}.`
        : `${n.protocol} takes one collateral, ${coll}.`,
    idLabel: "Trove ID",
    idTip: (id) =>
      `The Trove's ID, ${id}. The Trove is an NFT: whoever holds it owns the Trove. The menu beside it copies the whole ID.`,
    glance: "At a glance",
    glanceLimit: n.ratio.ltv ? "Max LTV" : n.ratio.limitText,
    glanceTip: (limit) => {
      if (limit == null) return GLANCE;
      const whose = n.branch ? `the ${n.branch}'s` : `${n.protocol}'s`;
      return n.ratio.ltv
        ? `${GLANCE} The orange mark is ${whose} Max LTV, ${limit}: when the debt reaches it, the Trove can be liquidated.`
        : `${GLANCE} The orange mark is where the ${n.ratio.ratioText} falls to ${whose} ${n.ratio.limitText}, ${limit}: there the Trove can be liquidated.`;
    },
    outcome: "Outcome",
    endedSummary: ({ status, coll, collPeak, debtPeak, ended, openingRead }) => {
      const peak = `At its peak it held ${collPeak} ${coll} against ${debtPeak} ${n.debtSymbol} of debt.`;
      const on = ended ? ` on ${ended}${openingRead ? "" : " (opening not read)"}` : "";
      const end =
        status === "liquidated"
          ? `was liquidated${on}`
          : status === "redeemed"
            ? `closed${on} when redemptions cleared the last of its debt`
            : `was closed${on}`;
      return `This Trove on ${n.protocol}${where(coll)} ${end}. ${peak}`;
    },
    life: {
      lastRate: "Last rate",
      lastRateTip: "The yearly interest rate the Trove paid before it closed.",
      redemptions: "Redemptions",
      redemptionsNone: "None",
      redemptionsTip: `How many times ${n.debtSymbol} was redeemed against this Trove, and the debt those redemptions cleared. A redemption swaps the Trove's debt for collateral of the same value.`,
      seized: "Collateral seized",
      seizedTip: "The collateral taken by the liquidation.",
      seizedSurplusTip: (surplus, coll) =>
        `The collateral taken by the liquidation. ${surplus} ${coll} over the debt's value was left for the owner to claim.`,
      seizedUnread: "Not shown: how much the liquidation set aside for the owner was not read.",
      charged: n.interestFree ? "Fees paid" : "Interest paid",
      chargedTip: (fees) =>
        n.interestFree
          ? `The borrowing fees added to the debt when the Trove borrowed. ${n.protocol} charges no interest.`
          : "The interest and management fees the debt built between the Trove's events, as its Lifetime flows replay them." +
            (fees ? ` It also paid ${fees} ${n.debtSymbol} of upfront fees when it borrowed.` : ""),
      unsplit: "Not shown: an event's debt moved with no operation row to separate the interest from it.",
      feesUnread: "Not shown: the borrowing fee of one of the Trove's draws was not read.",
      feesNotAsked:
        "Not shown: the page did not ask for every draw's transaction, which states its borrowing fee. The Explanation under Lifetime flows counts them.",
      unread: "The page has not read the Trove's whole history, so this figure is not shown.",
    },
    history: {
      opened: `This Trove on ${n.protocol}{where} opened on {opened} with {coll_open} of collateral and {debt_open} of debt`,
      peak: "Its collateral peaked at {coll_peak} and its debt at {debt_peak}",
      redeemed: "It was redeemed {times}, clearing {debt_cleared} of its debt",
      redeemedCount: "It was redeemed {times}",
      chargedOpen: n.interestFree
        ? "By its last event it had paid {charged} of borrowing fees"
        : "By its last event it had been charged {charged} of interest",
      chargedClosed: n.interestFree ? "It paid {charged} of borrowing fees" : "It paid {charged} of interest",
      rateChanges: "It changed its interest rate {times}",
      rateChangesJoined: "changed its interest rate {times}",
      delegateJoins: "It joined a delegate's batch {times}",
      delegateJoinsJoined: "joined a delegate's batch {times}",
      times: (k) => (k === 1 ? "once" : k === 2 ? "twice" : `${printCount(k)} times`),
      closed: "It closed on {closed}.",
      redeemedOut: "It closed on {closed}, when redemptions cleared the last of its debt.",
      liquidated:
        "It was liquidated on {closed}, which cleared {debt_cleared} of debt and seized {coll_seized} of collateral.",
      liquidatedSurplus:
        "It was liquidated on {closed}, which cleared {debt_cleared} of debt and seized {coll_seized} of collateral, leaving {surplus} for the owner to claim.",
      liquidatedUnread:
        "It was liquidated on {closed}, which cleared {debt_cleared} of debt. {coll_left} of collateral left it, and how much was set aside for the owner was not read.",
      liquidatedSeized: "It was liquidated on {closed}, which seized {coll_seized} of collateral.",
      liquidatedSeizedSurplus:
        "It was liquidated on {closed}, which seized {coll_seized} of collateral, leaving {surplus} for the owner to claim.",
      whole: (k, total, reopened) =>
        k < total
          ? reopened
            ? `Told from the ${k === 1 ? "one event" : `${printCount(k)} events`} of its last opening, of ${printCount(total)} in its history.`
            : `Told from its ${k === 1 ? "one event" : `${printCount(k)} events`} up to its end, of ${printCount(total)} in its history.`
          : k === 1
            ? "Told from its one event."
            : `Told from all ${printCount(k)} of its events.`,
      notRead: "Its history is not read yet, so this tells today's figures alone.",
      notReadClosed: "Its history is not read yet, so the figures that need it wait for it.",
    },
  };
}
