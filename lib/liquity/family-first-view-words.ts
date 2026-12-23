// The words of the Liquity family's position overview (the first view) on
// Liquity V1 and the Liquity V2 forks: Ebisu, Asymmetry and Base Dollar.
// Each deployment names its parts its docs' way (decision 0065), so the
// words take the deployment's terms (`liquityFamilyTerms`) and its names;
// Liquity V2's overview keeps its own words in content/liquity-v2.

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
  outcome: string;
  /** A closed Trove's summary: its peaks and the day it ended. */
  endedSummary: (s: {
    status: "closed" | "liquidated" | "redeemed";
    coll: string;
    collPeak: string;
    debtPeak: string;
    ended: string | null;
  }) => string;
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
    glanceTip: (limit) => {
      if (limit == null) return GLANCE;
      const whose = n.branch ? `the ${n.branch}'s` : `${n.protocol}'s`;
      return n.ratio.ltv
        ? `${GLANCE} The orange mark is ${whose} Max LTV, ${limit}: when the debt reaches it, the Trove can be liquidated.`
        : `${GLANCE} The orange mark is where the ${n.ratio.ratioText} falls to ${whose} ${n.ratio.limitText}, ${limit}: there the Trove can be liquidated.`;
    },
    outcome: "Outcome",
    endedSummary: ({ status, coll, collPeak, debtPeak, ended }) => {
      const peak = `At its peak it held ${collPeak} ${coll} against ${debtPeak} ${n.debtSymbol} of debt.`;
      const on = ended ? ` on ${ended}` : "";
      const end =
        status === "liquidated"
          ? `was liquidated${on}`
          : status === "redeemed"
            ? `closed${on} when redemptions cleared the last of its debt`
            : `was closed${on}`;
      return `This Trove on ${n.protocol}${where(coll)} ${end}. ${peak}`;
    },
  };
}
