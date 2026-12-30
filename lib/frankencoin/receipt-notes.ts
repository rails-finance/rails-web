// What a Frankencoin figure is, in words that hold no values
// (scripts/test/receipt-notes.test.mjs; lib/liquity/receipt-notes.ts says where a
// note shows). No oracle prices the collateral: the owner declares a price, and
// a challenge tests it. So no note speaks of dollars, and a loss of collateral
// is a challenge sale or a forced sale.

import type { ReceiptNote } from "@/components/shared/provenance";
import { eventNotes } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

const DECLARED = "No oracle checks it: anyone who thinks it too high can challenge it";

/** The figures on a position's page and card, now and over its life. */
export const FRANKENCOIN_POSITION_NOTES = note({
  collateral: { says: "The collateral in the position now." },
  collateralLogged: { says: "The collateral in the position after its last event." },
  debt: {
    says: "The ZCHF minted against the collateral and not yet repaid. Interest is paid when ZCHF is minted, so the debt does not grow.",
  },
  debtLogged: { says: "The ZCHF minted against the collateral and not yet repaid, after the position's last event." },
  liquidationPrice: { says: `The price the owner declares for the collateral, in ZCHF. ${DECLARED}.` },
  headroom: {
    says: "How much more ZCHF the collateral would back at the price the owner declared.",
    working: "collateral × declared price − debt",
  },
  toRepay: {
    says: "The ZCHF it takes to repay the whole debt. The rest is the reserve share kept back at each mint, which goes towards the debt when it is repaid.",
    working: "debt − reserve share",
  },
  interest: {
    says: "The yearly interest a mint would pay today. It is paid at once, for all the time left until the position expires.",
  },
  mintFee: {
    says: "The share of a mint made today that would go in interest, for the time left until the position expires.",
    working: "yearly rate × days left ÷ days in a year",
  },
  reserveShare: {
    says: "The share of each mint that Frankencoin keeps back in its reserve against this position. It goes towards the debt when that is repaid.",
  },
  challengePhase: {
    says: "How long each of a challenge's two phases lasts. In the first anyone can buy the challenger's collateral at the declared price. In the second the position's collateral is offered at a falling price.",
  },
  challenged: { says: "The collateral in challenges that are running now." },
  expiry: { says: "When the position expires. After that, anyone can buy its collateral in a forced sale." },
  peakCollateral: { says: "The most collateral the position held after any of its events." },
  peakDebt: { says: "The most the position owed after any of its events." },
  minted: {
    says: "All the ZCHF ever minted against the position, with the reserve share and the interest of each mint in it.",
    working: "each mint, added up",
  },
  repaid: {
    says: "All the debt the owner has repaid, with the reserve share that went towards it.",
    working: "each repayment, added up",
  },
  cleared: {
    says: "The debt that challenge sales and forced sales took off the position.",
    working: "the debt cleared at each sale, added up",
  },
});

/** A position's figures before and after an event. */
export const FRANKENCOIN_EVENT_NOTES = note({
  ...eventNotes("frankencoin"),
  price: { says: `The price the owner had declared for the collateral once this event was done. ${DECLARED}.` },
  priceLast: { says: "The price the owner had declared for the collateral after the event before this one." },
  heldJustBefore: { says: "The collateral in the position just before this event." },
  priceJustBefore: { says: "The price the owner had declared for the collateral just before this event." },
  opened: {
    says: "The log that created the position. It names the position this one was cloned from, or the position's own address where it is an original.",
  },
  denied: {
    says: "Who stopped the position. Holders of enough of Frankencoin's votes can deny a new position before it can mint.",
  },
  owner: { says: "Who held the position before this event, or after it. The collateral and the debt did not change." },
  ownerKind: { says: "Whether the new owner is a wallet or a contract, as its address stands now." },
});

/** Where the ZCHF of a mint or a repayment went. */
export const FRANKENCOIN_MINT_NOTES = note({
  received: {
    says: "The ZCHF the borrower received from this mint, once the reserve share and the interest had been taken out.",
  },
  reserveShare: {
    says: "The part of this mint kept back in Frankencoin's reserve. It goes towards the debt when that is repaid.",
  },
  interest: {
    says: "The interest on this mint, paid at once for all the time left until the position expires. It is not returned.",
  },
  rate: { says: "The yearly interest rate this mint paid." },
  paid: {
    says: "The ZCHF this repayment took from the payer. The reserve share covered the rest of the debt it cleared.",
  },
  reserveReturned: {
    says: "The reserve share that went towards the debt in this repayment. It is smaller where losses have drawn the reserve down.",
  },
});

/** What a challenge or a forced sale did. */
export const FRANKENCOIN_SALE_NOTES = note({
  number: { says: "The challenge's number. Its start and each part of it that settles carry the same one." },
  posted: { says: "The collateral the challenger put up. It is offered for sale first, at the declared price." },
  averted: {
    says: "How much of the challenge was averted: someone bought this much of the challenger's collateral at the declared price.",
  },
  settled: { says: "How much of the challenge this sale settled." },
  paidChallenger: { says: "What the buyer paid the challenger for that collateral, at the declared price." },
  buyer: { says: "Who bought the challenger's collateral." },
  mintingPaused: {
    says: "When the position can mint again. An averted challenge pauses minting, so that the price can be challenged once more.",
  },
  sold: { says: "The collateral this challenge sale took from the position." },
  bid: { says: "What the buyer paid for the position's collateral in this challenge sale." },
  soldAt: { says: "What the buyer paid for each unit of the collateral.", working: "amount paid ÷ collateral sold" },
  reward: { says: "What the challenger was paid for the challenge, out of the sale." },
  returned: { says: "The challenger's collateral, given back once the position's own had been sold." },
  debtCleared: { says: "The debt the sale took off the position, in proportion to the collateral sold." },
  shortfall: { says: "The debt the sale did not raise enough to cover. Frankencoin's reserve covered it." },
  toOwner: {
    says: "What the owner was paid: the part of the sale beyond the debt it cleared and the challenger's reward.",
  },
  forcedSold: {
    says: "The collateral sold after the position expired. Anyone can buy it, at a price that falls with time.",
  },
  forcedBuyer: { says: "Who bought the expired position's collateral." },
  forcedPrice: {
    says: "The price of the forced sale. It starts at several times the declared price when the position expires, and falls to nothing over time.",
  },
  forcedCost: { says: "What the buyer paid for the collateral.", working: "price × collateral sold" },
  forcedDebt: { says: "The debt the forced sale took off the position." },
  forcedReserve: { says: "The reserve share released to the buyer, who repaid the debt. It went towards the price." },
  forcedOwner: { says: "What the owner was paid: the part of the price beyond the debt." },
  forcedShortfall: {
    says: "The debt the price did not cover once the last of the collateral was sold. Frankencoin's reserve covered it.",
  },
});

/** What a new position was opened with. */
export const FRANKENCOIN_OPENING_NOTES = note({
  deposit: { says: "The collateral the owner put in when the position was opened." },
  fee: { says: "What the owner paid Frankencoin's reserve to open the position. Cloning a position costs nothing." },
  price: {
    says: `The price the owner declared for the collateral when the position was opened, in ZCHF. ${DECLARED}.`,
  },
  minimumCollateral: { says: "The least collateral the position has to hold. One with less is closed." },
  limit: { says: "The most ZCHF that can be minted by this position and all its clones, together." },
  vetoWindow: {
    says: "The time in which holders of enough of Frankencoin's votes could deny the position. It could mint only after that.",
  },
  expiry: { says: "When the position was set to expire. After that, anyone can buy its collateral in a forced sale." },
  challengePhase: { says: "How long each of a challenge's two phases was set to last." },
  reserveShare: { says: "The share of each mint that Frankencoin keeps back in its reserve against the position." },
  interest: {
    says: "The yearly interest a mint paid when the position was opened. It is paid at once, for all the time left until the position expires.",
  },
});

/** All of Frankencoin, on the system page. */
export const FRANKENCOIN_SYSTEM_NOTES = note({
  supply: {
    says: "All the ZCHF on Ethereum. ZCHF sent to another chain is destroyed here and created there, so it is not in this figure.",
  },
  equity: {
    says: "The part of the reserve that belongs to the holders of Frankencoin's pool shares. It takes the loss when a sale does not cover a debt.",
  },
  borrowers: {
    says: "The part of the reserve kept back from borrowers' mints. It goes towards their debts when they repay.",
  },
  reserve: { says: "All the ZCHF in the reserve.", working: "the shareholders' part + the borrowers' part" },
  shares: { says: "How many of Frankencoin's pool shares (FPS) there are. Each is a claim on the equity." },
  sharePrice: {
    says: "What one pool share (FPS) costs in ZCHF, by the contract's rule.",
    working: "three × equity ÷ pool shares",
  },
  baseRate: {
    says: "The yearly base rate for new mints on the second minting hub. Each position adds its own risk premium. Governance sets it, and ZCHF already minted keeps the rate it paid.",
  },
  nextRate: { says: "The yearly base rate that has been announced and is not in force yet." },
  openingFee: { says: "What it costs to open a new position with terms of its own. Cloning a position costs nothing." },
  opened: { says: "How many positions have ever been opened, those closed since included." },
  open: { says: "How many positions are open now." },
  openDebt: {
    says: "The ZCHF minted by open positions and not yet repaid.",
    working: "each open position's debt, added up",
  },
  tokens: { says: "How many different tokens positions have ever held as collateral." },
  challenges: { says: "How many challenges have ever been started." },
  challengesSold: {
    says: "How many challenges ended in a sale of the position's collateral. The others were averted, or are still running.",
  },
  denied: { says: "How many new positions were denied by a vote before they could mint." },
  forcedSales: { says: "How many positions had collateral sold in a forced sale after they expired." },
});

/** The headings of the position table. */
export const FRANKENCOIN_TABLE_NOTES = note({
  collateral: {
    says: "The collateral in the position after its last event. For a position that has ended, the most it held.",
  },
  debt: {
    says: "The ZCHF minted against the collateral and not yet repaid. For a position that has ended, the most it owed.",
  },
  challenges: { says: "How many times anyone has challenged the price the owner declared for the collateral." },
});
