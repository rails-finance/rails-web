// The words of Liquity V1's Stability Pool deposit and LQTY stake pages: the
// overview's headings, the tip each one opens, its summary, and the Chart's words
// (components/protocol/liquity/v1-pool-first-view.tsx, v1-pool-position-page.tsx).

const SHARED = {
  outcome: "Outcome",
  statusOpen: "Open",
  statusClosed: "Closed",
  /** Where the chain has an event the index has not read yet. */
  asOf: "as of {date}",
  indexBehind: "It has an event after {date} that is not in the totals yet.",
};

export const DEPOSIT_WORDS = {
  ...SHARED,
  market: "Stability Pool",
  marketTip:
    "The pool holds deposited LUSD and repays the debt of liquidated Troves with it. Its depositors are paid the Troves' ETH.",
  glance: "Share of the pool",
  glanceTip: (part: string, total: string) =>
    `All the LUSD in the Stability Pool in blue, ${total}, and this deposit's part of it in green: ${part}. The deposit takes the same share of each liquidation.`,
  glanceTipUnread: "All the LUSD in the Stability Pool in blue and this deposit's part of it in green.",
  now: "Deposit now",
  nowTip: "The LUSD in the pool now, after every liquidation so far.",
  ethToClaim: "ETH to claim",
  ethToClaimTip: "The ETH liquidations have paid the deposit since its last event. The next one pays it out.",
  lqtyToClaim: "LQTY to claim",
  lqtyToClaimTip:
    "The LQTY issued to the deposit since its last event, with the front end's share taken out. The next one pays it out.",
  deposited: "Deposited",
  depositedTip: "All the LUSD put in over the deposit's life.",
  withdrawn: "Withdrawn",
  withdrawnTip: "All the LUSD taken out over the deposit's life.",
  ethEarned: "ETH from liquidations",
  ethEarnedTip: "The ETH liquidations have paid the deposit for the LUSD they used.",
  lqtyEarned: "LQTY earned",
  lqtyEarnedTip: "The LQTY the protocol has issued to the deposit, with the front end's share taken out.",
  used: "Used by liquidations",
  usedTip: "The LUSD liquidations have taken from the deposit to repay debt.",
  openForTip: "From the first deposit to the day it was withdrawn in full.",
  openForAgainTip: "From the last time it was opened to the day it was withdrawn in full.",
  opened: "This deposit has been in the Stability Pool since {opened}.",
  openedUnread: "This deposit is closed. Its opening was not read.",
  openedClosed: "This deposit went into the Stability Pool on {opened} and was withdrawn in full on {closed}.",
  liquidated: "Liquidations used {used} LUSD of it and paid {eth} ETH in its place.",
  notLiquidated: "No liquidation has used any of it.",
  notLiquidatedClosed: "No liquidation used any of it.",
  liquidationsUnread: "What liquidations have done to it since its last event was not read.",
  earned: "It has earned {lqty} LQTY.",
  earnedClosed: "It earned {lqty} LQTY.",
  frontEnd: "It was opened through the front end {front_end}, which may take a share of its LQTY.",
  empty: "No operations recorded for this deposit",
  unanswered: "The index did not answer for this deposit just now. Reload the page to try again.",
  chart: [
    "When a Trove is liquidated, the pool repays its debt with the LUSD deposited in it. Each deposit gives its share and is paid ETH for it.",
    "The LUSD bar is the deposit: what was put in, less what was withdrawn and used by liquidations.",
    "What liquidations used is added at the deposit's next event, when the pool records it. The chart marks the deposit after each event with a dot and leaves the days between empty, because the day of each liquidation is not known.",
    "Every event pays out the ETH and LQTY earned so far, so the chart does not draw them.",
  ],
};

export const STAKE_WORDS = {
  ...SHARED,
  market: "Staking",
  marketTip:
    "LQTY staked in Liquity V1 earns the protocol's fees: the LUSD charged on borrowing and the ETH charged on redemptions.",
  glance: "Share of the staked LQTY",
  glanceTip: (part: string, total: string) =>
    `All the staked LQTY in blue, ${total}, and this stake's part of it in green: ${part}. The stake takes the same share of each fee.`,
  glanceTipUnread: "All the staked LQTY in blue and this stake's part of it in green.",
  now: "Staked now",
  nowTip: "The LQTY staked now.",
  lusdToClaim: "LUSD to claim",
  lusdToClaimTip: "The stake's share of the borrowing fees since its last event. The next one pays it out.",
  ethToClaim: "ETH to claim",
  ethToClaimTip: "The stake's share of the redemption fees since its last event. The next one pays it out.",
  putIn: "Put in",
  putInTip: "All the LQTY put in over the stake's life.",
  unstaked: "Unstaked",
  unstakedTip: "All the LQTY taken out over the stake's life.",
  lusdEarned: "LUSD fees earned",
  lusdEarnedTip: "The stake's share of the fees charged on borrowing.",
  ethEarned: "ETH fees earned",
  ethEarnedTip: "The stake's share of the fees charged on redemptions.",
  openForTip: "From the first stake to the day it was unstaked in full.",
  openForAgainTip: "From the last time it was opened to the day it was unstaked in full.",
  opened: "This stake has been open since {opened}.",
  openedUnread: "This stake is closed. Its opening was not read.",
  openedClosed: "This stake was opened on {opened} and unstaked in full on {closed}.",
  earned: "It has earned {lusd} LUSD of borrowing fees and {eth} ETH of redemption fees.",
  earnedClosed: "It earned {lusd} LUSD of borrowing fees and {eth} ETH of redemption fees.",
  earnedUnread: "The fees it has earned since its last event were not read.",
  empty: "No operations recorded for this stake",
  unanswered: "The index did not answer for this stake just now. Reload the page to try again.",
  chart: [
    "The LQTY bar is the stake: what was staked, less what was unstaked.",
    "Every event pays out the LUSD and ETH fees earned so far, so the chart does not draw them.",
  ],
};
