// The words of a Transmuter position's overview: what went in, how much of it
// has vested or what the claim paid out, and when. Nothing is in dollars.

export const TRANSMUTER_FIRST_VIEW = {
  protocolTip:
    "Alchemix lends a synthetic token, such as alUSD, against shares in a yield vault. The Transmuter turns the synthetic into vault shares over time.",
  marketTip: (sym: string) => `The Transmuter that takes ${sym}. Each deposit is a position of its own.`,
  depositedTip: "What the position was opened with. It cannot be added to.",
  vestedSoFar: "Vested so far",
  vestedAt: "as of",
  vestedTip: (myt: string) =>
    `A deposit vests in equal parts every block until it matures. A claim pays the vested part out in ${myt} and returns the rest, less an early exit fee.`,
  paidOutTip: (myt: string) => `The ${myt} the claim paid for the part that had vested.`,
  outcome: "Outcome",
  outcomeTip: "A claim pays a position out in full and ends it.",
  worth: "Worth at the claim",
  worthTip: (myt: string, under: string) =>
    `The ${myt} paid out, in ${under} at the vault's rate in the claim's block.`,
  vestedClaimTip: "The part of the deposit whose blocks had passed at the claim.",
  returnedTip: "The part not yet vested, less the early exit fee.",
  feeTip: "What the Transmuter kept of the part not yet vested, because the claim came before maturity.",
  matures: "Matures",
  matured: "Matured",
  maturesTip: "The date is an estimate from the blocks still to go. The Transmuter counts in blocks.",
  maturedTip: "The block the deposit finished vesting at.",
  wouldMature: "Would have matured",
  wouldMatureTip: "The block the deposit needed to reach to vest in full.",
  blocksEarly: (n: string) => `claimed ${n} blocks before`,
  indexedTo: "the market is indexed to",
  depositedOn: "Deposited on",
  depositedOnTip: "The day the position was opened.",
  term: "Open for",
  termTip: "From the deposit to the claim, and the time the deposit needed to vest in full, estimated from its blocks.",
  termEarly: (held: string, full: string) => `${held} of about ${full} days`,
  termFull: (held: string) => `${held} days`,
  noPrices: "Nothing here is stated in dollars, so no price is read.",
  /** The summary. */
  maturing: "{staked} went in on {since}, and {vested} of it has vested. The rest vests by about {matures}.",
  maturingUndated: "{staked} went in on {since}, and {vested} of it has vested.",
  maturedSaid: "All of the {staked} deposited on {since} has vested. A claim pays it out in {myt}.",
  vestedUnread: "{staked} went in on {since}. How much of it has vested was not read.",
  claimedEarly:
    "{staked} went in on {since}. The claim on {at} came before it had all vested: it paid out {paid} for the {vested} that had, and returned {returned}.",
  claimedFull: "{staked} went in on {since} and vested in full. The claim on {at} paid out {paid}.",
  claimedUnread: "{staked} went in on {since}. The claim was on {at}. What it paid out was not read.",
  claimedBare: "{staked} went in on {since}. The claim on {at} paid nothing out.",
  /** The note's lines. */
  sold: "The position is a token that can be sold until it is claimed, so its holder now need not be who deposited.",
  openedBy: "{who} opened it.",
} as const;
