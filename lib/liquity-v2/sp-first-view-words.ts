// The Stability Pool deposit page's overview, in words: its headings, the tip
// each one opens, and its summary (components/protocol/liquity/sp-first-view.tsx).
// `S` is the pool's stablecoin, `c` the branch's collateral, `branch` what the
// deployment calls a branch. The tips the card
// shares are lib/liquity/sp-card-tips.ts.

export const spFirstViewWords = (S: string, c: string, branch = "branch") => ({
  /** The heading's second tag. */
  pool: "Stability Pool",
  marketLabel: `${c} ${branch}`,
  marketTip: `This ${branch} lends ${S} against ${c}. Its Stability Pool holds deposited ${S} and repays the debt of liquidated Troves with it.`,
  glance: "Share of the pool",
  glanceTip: (part: string, total: string) =>
    `All the ${S} in the ${c} Stability Pool in blue, ${total}, and this deposit's part of it in green: ${part}. The deposit takes the same share of each liquidation.`,
  glanceTipUnread: `All the ${S} in the ${c} Stability Pool in blue and this deposit's part of it in green.`,
  glanceTotal: "Pool total",
  outcome: "Outcome",
  statusOpen: "Open",
  statusClosed: "Closed",
  now: "Deposit now",
  nowTip: `The ${S} in the pool now, after every liquidation so far.`,
  toClaim: `${c} to claim`,
  /** The two parts of what is to claim, where earlier events left some. */
  stashed: `${c} stashed`,
  stashedTip: `The part of the ${c} to claim that earlier events left in the pool. A claim pays it out with the rest.`,
  sinceEvent: `${c} since the last event`,
  sinceEventTip: `The part of the ${c} to claim that liquidations have paid since the deposit's last event. An event that does not claim it adds it to the stash.`,
  yieldToClaim: `${S} yield to claim`,
  deposited: "Deposited",
  depositedTip: `All the ${S} put in over the deposit's life.`,
  withdrawn: "Withdrawn",
  withdrawnTip: `All the ${S} taken out over the deposit's life, with the yield that had joined the deposit.`,
  yieldEarned: `${S} yield earned`,
  yieldEarnedTip: `The deposit's share of the interest the ${branch}'s borrowers paid, in ${S}.`,
  yieldEarnedOpenTip: `The deposit's share of the interest the ${branch}'s borrowers paid, in ${S}, the part still to claim included.`,
  collEarned: `${c} from liquidations`,
  collEarnedTip: `The ${c} liquidations have paid for the ${S} they used.`,
  burned: "Used by liquidations",
  burnedTip: `The ${S} liquidations have taken from the deposit to repay debt.`,
  openFor: "Open for",
  openForTip: "From the first deposit to the day it was withdrawn in full.",
  openForAgainTip: "From the last time it was opened to the day it was withdrawn in full.",
  openForUnread: "The page did not read the whole history.",
  /** The unclaimed collateral of a closed deposit. */
  stash: `{stash} ${c} is still to be claimed.`,
  opened: `This deposit has been in the ${c} Stability Pool since {opened}.`,
  openedClosed: `This deposit went into the ${c} Stability Pool on {opened} and was withdrawn in full on {closed}.`,
  liquidated: `Liquidations used {burned} ${S} of it and paid {gained} ${c} in its place.`,
  notLiquidated: "No liquidation has used any of it.",
  notLiquidatedClosed: "No liquidation used any of it.",
  /** Where the chain has an event the index has not read yet. */
  asOf: "as of {date}",
  indexBehind: "It has an event after {date} that is not in the totals yet.",
  yieldKept: `${S} yield kept`,
  liquidationsUnread: "What liquidations have done to it since its last event was not read.",
  earned: `It has earned {earned} ${S} of yield.`,
  earnedClosed: `It earned {earned} ${S} of yield.`,
});

/** The Chart's words under its charts, and the "?" beside them. */
export const spChartWords = (S: string, c: string) => ({
  pool: `When a ${c} Trove is liquidated, the pool repays its debt with the ${S} deposited in it. Each deposit gives its share and is paid ${c} for it.`,
  bars: "Each token has its own scale.",
  deposit: `The ${S} bar is the deposit: what was put in and the yield that joined it, less what was withdrawn, used by liquidations and claimed.`,
  coll: `The ${c} bar is what liquidations paid in, less what was claimed.`,
  placed: `Each liquidation stands on the day it happened. The yield is added at the deposit's next event, when the pool records it.`,
  unknown: "Where the liquidations between two events are not known, the chart leaves those days empty.",
});
