// The words of an Aave V4 spoke position's overview (the first view). A
// position is one wallet's holdings on one spoke: the supplies enabled as
// collateral back every debt on it.

import type { AaveFamilyFirstViewWords } from "@/lib/aave-family/first-view-words";

const GLANCE = "The collateral's value in blue and the debt in green, on one scale, at the spoke oracle's prices.";
const LAST = "since it last started from nothing";

/** `spoke`: the spoke's display name. */
export const aaveV4FirstViewWords = (spoke: string) =>
  ({
    protocolTip:
      "Aave V4 lends from shared hubs through spokes. A position supplies assets on one spoke and borrows others against the ones enabled as collateral.",
    market: {
      label: `${spoke} spoke`,
      tip: `Each spoke is a market of its own, with its own assets and health factor. This position is on ${spoke}.`,
    },
    glance: "At a glance",
    glanceTip: (line: string | null) =>
      line
        ? `${GLANCE} The orange mark is the liquidation line, a debt worth ${line} of the collateral: a health factor of 1.`
        : GLANCE,
    suppliedOnly: `This position on Aave V4 (${spoke} spoke) supplies {supplied} and owes nothing.`,
    /** Its collateral is not known until the spoke is read. */
    owesOnly: `This position on Aave V4 (${spoke} spoke) owes {debt}.`,
    collateralUnread: "Its collateral was not read.",
    /** The spoke was not read: what the balances rest on. `interest`: they
     *  carry the interest up to that event. */
    balancesAsOf: (when: string, interest: boolean, debtOnly = false) =>
      `${debtOnly ? "That debt is" : "Its balances are"} ${when}, its last event, and ${debtOnly ? "leaves" : "leave"} out ${interest ? "interest since then" : "interest"}.`,
    /** Nothing the page has read says whether the position is open. */
    openUnread: `The page has not read whether this position on Aave V4 (${spoke} spoke) still holds anything.`,
    outcome: "Outcome",
    ended: {
      closed: `This position on Aave V4 (${spoke} spoke) was closed on {ended}. At its peak it supplied {supplied} and owed {debt}.`,
      closedNoDebt: `This position on Aave V4 (${spoke} spoke) was closed on {ended}. At its peak it supplied {supplied}.`,
      liquidated: `This position on Aave V4 (${spoke} spoke) was liquidated on {ended}. At its peak it supplied {supplied} and owed {debt}.`,
      closedLast: `This position on Aave V4 (${spoke} spoke) was closed on {ended}, after it last started again from nothing.`,
      liquidatedLast: `This position on Aave V4 (${spoke} spoke) was liquidated on {ended}, after it last started again from nothing.`,
      closedUnread: `This position on Aave V4 (${spoke} spoke) was closed on {ended}.`,
      liquidatedUnread: `This position on Aave V4 (${spoke} spoke) was liquidated on {ended}.`,
    },
    openFor: "Open for",
    openForTip: "From the event that last left the position holding something to the event that emptied it.",
    firstToLast: "First to last event",
    firstToLastTip: "From the position's first event to its last. Any time it stood empty in between is included.",
    dustLeft: "The position's events leave a balance on the spoke, so no event emptied it.",
    unread: "The page has not read the position's whole history, so this figure is not shown.",
    /** The whole history is read, and an event in it states no shares. */
    unstated:
      "The index has not read the hub at one of the position's events, so when it last started from nothing is not known and this figure is not shown.",
    suppliedTerm: "supplied assets",
    /** A side with no figure, as the summary names it. */
    unpricedAmount: "an unpriced amount",
    paid: "Interest paid",
    paidTip: `The interest the position's debts built between its events ${LAST}, in dollars at the spoke oracle's price at each event, added up over every asset.`,
    earned: "Interest earned",
    earnedTip: `The interest the position's supplies earned between its events ${LAST}, in dollars at the spoke oracle's price at each event, added up over every asset.`,
    seized: "Collateral seized",
    seizedTip: `The collateral the position's liquidations took ${LAST}, in dollars at the spoke oracle's price at each liquidation, added up over every asset.`,
    endedBorrowing: (date: string) => `Its borrowing ended in a liquidation on ${date}.`,
    liquidatedOn: (date: string) => `It was last liquidated on ${date}.`,
    liquidatedTimes: (n: number) => (n === 1 ? "It has been liquidated once." : `It has been liquidated ${n} times.`),
    liquidatedBefore: (date: string) => `It was liquidated on ${date}, before it last started from nothing.`,
    unpriced: "An event behind this figure has no on-chain price, so it is not shown.",
  }) as const satisfies AaveFamilyFirstViewWords & Record<string, unknown>;
