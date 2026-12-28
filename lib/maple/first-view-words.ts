// The Maple position page's overview: its headings, the tip each one opens and
// its sentences.

export const MAPLE_FIRST_VIEW = {
  protocolTip:
    "Maple lends its lenders' USDC and USDT to institutions, against collateral that custodians hold off-chain.",
  marketTip: (pool: string, asset: string) =>
    `${pool} is the share token of Maple's ${asset} pool. Its rate rises as the pool's borrowers pay interest, and falls when a loan loses value.`,
  marketsLabel: "Maple pools",
  marketsTip:
    "The share tokens of Maple's USDC and USDT pools. Each pool's rate rises as its borrowers pay interest, and falls when a loan loses value.",
  earned: "Earned so far",
  earnedTip:
    "What each pool's claim and everything taken out come to, less everything put in. Shares received by transfer count at the pool's rate when they arrived.",
  earnedUnread: "not worked out from what is recorded",
  statusOpen: "Open",
  statusQueued: "In withdrawal queue",
  statusClosed: "Closed",
  outcome: "Outcome",
  /** `claim` and `earned` list each pool's amount in its own token. */
  summaryOpen: "This wallet's {shares} would pay out {claim} at the exit rate now.{earned}{queued}",
  summaryClosed: "This wallet holds no pool shares now.{earned}",
  earnedSince: " It has earned {earned} since {since}.",
  earnedOnly: " It has earned {earned}.",
  earnedClosed: " It earned {earned}.",
  queued: " {queued} of those shares wait in the withdrawal queue, still earning until they are paid.",
} as const;
