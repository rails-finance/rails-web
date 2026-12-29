// The reads event cards make when opened, in the words an event's copy uses for
// one that failed (ui-jobs 1244; lib/shared/event-copy.ts `CardRead`): "The
// read of {what} failed, so {gives} are missing here."

/** What a read is of, and what the card states from it. */
export type ReadWords = readonly [what: string, gives: string];

export const CARD_READS = {
  aaveAccount: ["the account's position at this event", "its dollar totals, health factor and limits"],
  aaveSwitch: ["the account's position at this event", "its health factors"],
  aavePrevious: ["the account's position at the previous event", "the interest and price changes since then"],
  aaveV4Health: [
    "the position's health factor at this event",
    "the health factor, how far the collateral can fall and the risk premium",
  ],
  compoundSender: ["this transaction's sender", "the words on who made the move"],
  compoundRates: ["the market's rates around this event", "the yearly rates"],
  compoundFactors: ["the liquidation factors at this event", "the liquidation line and penalty figures"],
  dolomitePrices: ["the oracle's prices at this liquidation", "the liquidation's dollar figures"],
  frankencoinReceipt: ["this event's transaction receipt", "the amounts paid out, burned and set aside"],
  fxBalances: [
    "the position's balances either side of this event",
    "the balances before and after, and what was worked out from them",
  ],
  lidoLendPrice: ["the market's oracle price at this event", "the health factor, LTV and liquidation price"],
  liquityV1Receipt: [
    "this event's transaction receipt",
    "the ETH price, the dollars and ratio worked out from it, and the fees",
  ],
  liquityV2Troves: ["the Troves this transaction acted on", "the words that name them"],
  llamalendLoan: ["the loan before and after this event", "the health, the bands and what was converted"],
  llamalendNext: ["the loan at its next event", "the words on what happened by then"],
  makerTx: ["this event's transaction", "the accounts and steps it names"],
  morphoMarket: ["the market at this event", "the price, health factor, LTV and borrow rate"],
  morphoPrevious: ["the market at the previous event", "the words on how the borrow rate moved since then"],
} satisfies Record<string, ReadWords>;

export const makerIlkRead = (ilk: string): ReadWords => [
  `${ilk}'s price, minimum ratio and minimum debt at this block`,
  "the collateral's dollars, the collateral ratio, the liquidation price and the limits",
];
