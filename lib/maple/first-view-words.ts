// The Maple position page's overview: its headings, the tip each one opens and
// its sentences.

export const MAPLE_FIRST_VIEW = {
  protocolTip:
    "Maple lends its lenders' USDC and USDT on Ethereum to institutions, against collateral that custodians hold off-chain.",
  marketTip: (pool: string, asset: string) =>
    `${pool} is the share token of Maple's ${asset} pool on Ethereum. Its rate rises as the pool's borrowers pay interest, and falls when a loan loses value.`,
  marketsLabel: "Maple pools",
  marketsTip:
    "The share tokens of Maple's USDC and USDT pools on Ethereum. Each pool's rate rises as its borrowers pay interest, and falls when a loan loses value.",
  earned: "Earned so far",
  earnedTip:
    "What each pool's claim and everything taken out come to, less everything put in. Shares received by transfer count at the pool's rate when they arrived.",
  /** Where the page holds the whole history and it does not state the figure. */
  earnedUnreadTip:
    "The value of a share transfer in this position was not read, so there is no figure for what it earned.",
  earnedUnrecorded: "not recorded",
  earnedUnrecordedTip:
    "The deposits, withdrawals and transfers recorded do not account for what this wallet's shares are worth, so there is no figure for what it earned.",
  first: "First in the pool",
  firstTip: "The day this wallet first held pool shares, and how long it has held some since.",
  /** The wallet left and came back: each stretch, in the tip. */
  firstStretches: "The stretches it held some:",
  heldFor: (t: string) => `${t} in the pool`,
  heldAcross: (t: string, n: number) => `${t} in the pool, over ${n} stretches`,
  heldUnread: "time in the pool not read",
  peakDeposited: "Peak deposited",
  peakDepositedTip:
    "The most this wallet's deposits have come to after its withdrawals. Shares it received by transfer are not deposits.",
  statusOpen: "Open",
  statusQueued: "In withdrawal queue",
  statusClosed: "Closed",
  outcome: "Outcome",
  /** `claim` and `earned` list each pool's amount in its token. */
  summaryOpen: "This wallet's {shares} would pay out {claim} at the exit rate now.{earned}{queued}",
  /** The pool was not read. */
  summaryUnread:
    "This wallet holds {shares}. What they would pay out now was not read, so it is not stated here.{earned}{queued}",
  summaryClosed: "This wallet holds no pool shares now.{earned}",
  summaryLeft: "This wallet has held no pool shares since {left}.{earned}",
  earnedSince: " It has earned {earned} since {since}.",
  earnedOnly: " It has earned {earned}.",
  earnedClosed: " It earned {earned}.",
  queued: " {queued} of those shares wait in the withdrawal queue, still earning until they are paid.",
} as const;
