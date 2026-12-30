// What a figure of Alchemix's explorer is, in words that hold no values. A
// position's collateral is shares in a yield vault and its debt is the token it
// minted, which bears no interest: redemptions pay it down out of the
// collateral. What is said of every protocol is in lib/shared/event-notes.ts.
// scripts/test/lending-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import { eventSentences } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

// The shared sentences but for the two about a price: the share price has its own.
const { heldLast, owedLast, heldAfter, owedAfter, change } = eventSentences({
  position: "position",
  held: "collateral",
  owed: "debt",
  pricedBy: "",
});

const COUNTED = "One unit of debt counts as one of the token under the vault.";

/** A figure read at an event, or worked out from two such readings. */
export const ALCHEMIX_EVENT_NOTES = {
  heldLast,
  owedLast,
  heldAfter,
  owedAfter,
  change,
  ...note({
    read: { says: "The figure as the market's contract gave it, at the block it was read." },
    sinceLast: { says: "The figure after this event, less the figure after the event before this one." },
    heldUnchanged: { says: "The collateral in the position at its last reading. Nothing has changed it since." },
    owedUnchanged: { says: "The debt on the position at its last reading. Nothing has changed it since." },
    earmarked: {
      says: "The part of the debt set aside for redemptions to clear, once this event was done.",
      ofBlock: "The part of the debt set aside for redemptions to clear, at the end of this block.",
    },
    earmarkedLast: {
      says: "The part of the debt set aside for redemptions to clear, after the event before this one.",
    },
    worth: {
      says: "What the vault shares were worth once this event was done, at the share price then.",
      ofBlock: "What the vault shares were worth at the end of this block, at the share price then.",
    },
    worthLast: { says: "What the vault shares were worth after the event before this one, at the share price then." },
    ltv: {
      says: `The debt as a share of the collateral's worth, once this event was done. ${COUNTED}`,
      ofBlock: `The debt as a share of the collateral's worth, at the end of this block. ${COUNTED}`,
    },
    ltvLast: { says: `The debt as a share of the collateral's worth, after the event before this one. ${COUNTED}` },
    canFall: {
      says: "How far the collateral's worth could fall, with the debt unchanged, before anyone may liquidate the position.",
    },
    canBorrow: {
      says: "How much more the position could borrow after this event before it reached the market's highest LTV.",
    },
    atFace: { says: "What the amount comes to in dollars, with each token counted as one dollar." },
    vaultYield: {
      says: "What the vault earned on the position's shares between the event before this one and this one.",
    },
    vaultYieldNone: {
      says: "There is no figure here: the page has no share price at the event before this one, so the vault's yield can't be worked out.",
    },
    notRead: { says: "There is no figure here: the page has no reading of the position at the event before this one." },

    // A redemption, whose event names no position.
    redemptionCleared: { says: "The debt this redemption cleared from the position." },
    redemptionTook: {
      says: "The vault shares this redemption took from the position, to pay for the debt it cleared.",
    },
    redemptionsCleared: { says: "The debt these redemptions cleared from the position, added up." },
    redemptionsTook: { says: "The vault shares these redemptions took from the position, added up." },
    redemptionNet: {
      says: `What the redemption gained or cost the owner: the debt it cleared, less the worth of the shares it took. ${COUNTED}`,
    },
    redemptionNetNone: {
      says: "There is no figure here: the page has no share price at this redemption, so the shares it took can't be valued.",
    },
    redemptionsNet: {
      says: "What every redemption gained or cost the owner, added up: the debt cleared, less the worth of the shares taken.",
    },
    redemptionFee: {
      says: "The part of the shares taken that went to Alchemix as its fee, at the share price at this redemption.",
    },

    // A repayment in vault shares, and a close with the collateral.
    repayCleared: { says: "The debt this repayment cleared." },
    repayFee: { says: "The fee taken in vault shares on top of this repayment." },
    repayNotRead: {
      says: "There is no figure here: the event does not record it, and the page has not read it from the transaction.",
    },
    closePaidRest: {
      says: "The vault shares that paid the rest of the debt at the close, after the part set aside for redemptions.",
    },
    closeReturned: { says: "The vault shares the owner got back at the close, once the debt and the fee were paid." },
    closePaid: { says: "The vault shares that paid the debt at the close, with the fee." },
    closeCleared: { says: "The debt the close paid off." },
  }),
};

/** An amount or an address as one of the Alchemist's events recorded it, by the event and its field. */
export const ALCHEMIX_FIELD_NOTES = note({
  depositAmount: { says: "The vault shares the owner put into the position." },
  withdrawAmount: { says: "The vault shares taken out of the position." },
  mintAmount: { says: "What the position borrowed, minted new by the market." },
  burnAmount: { says: "The debt paid off by burning the market's token." },
  repayOffered: { says: "The vault shares offered to repay debt. No more is taken than the debt calls for." },
  repayTaken: { says: "The vault shares taken to repay the debt." },
  earmarkedPaid: { says: "The vault shares that paid off the part of the debt set aside for redemptions." },
  earmarkedAsked: { says: "The most debt this step was asked to pay off out of the collateral." },
  earmarkedFee: { says: "The fee taken in vault shares for paying off the debt set aside for redemptions." },
  selfPaid: { says: "The vault shares that paid the debt when the owner closed the position with its collateral." },
  seized: { says: "The vault shares the liquidation took from the position." },
  liquidatorFee: { says: "The part of the vault shares taken that went to the liquidator." },
  liquidatorFeeFromVault: { says: "The fee the market paid the liquidator out of a fund it keeps for that." },
  callerFee: { says: "The fee paid for this repayment, in vault shares." },
  callerFeeFromVault: { says: "The fee paid for this repayment, in the token under the vault." },
  redeemedAcrossMarket: {
    says: "The debt this redemption cleared across every position in the market. The event does not say how much was this one's.",
  },
  seizedAcrossBatch: {
    says: "The vault shares taken from every position in this batch of liquidations. The event does not say how much was this one's.",
  },
  shortfallAsked: { says: "The fee the liquidator was due, which the fund it is paid from could not cover." },
  shortfallPaid: { says: "What the liquidator was paid from a fund that held less than the fee due." },
  liquidator: { says: "The account that liquidated the position, as the event names it." },
  feeReceiver: { says: "The account that received the fee, as the event names it." },
  nftTo: { says: "The account that received the position's NFT. Whoever holds it owns the position." },
  nftFrom: { says: "The account that held the position's NFT before it was destroyed." },
  other: { says: "The figure as the protocol recorded it in this event." },
});

/** Where a position stands now, its market, and what its life added up to. */
export const ALCHEMIX_POSITION_NOTES = note({
  held: { says: "The vault shares in the position at its latest reading." },
  owed: { says: "What the position owes at its latest reading. No interest is added to it." },
  earmarked: {
    says: "The part of the debt set aside for redemptions to clear, at the latest reading. It grows on its own.",
  },
  earmarkedCost: { says: "The vault shares it would take to clear the debt set aside for redemptions, with the fee." },
  owedByEvents: {
    says: "The debt the position's own events add up to. Redemptions are not in it, so it can be more than the position owes.",
  },
  worth: { says: "What the position's vault shares are worth in the token under the vault." },
  ltv: { says: `The debt as a share of the collateral's worth. ${COUNTED}` },
  maxLtv: { says: "The highest LTV a position in this market may have after it borrows or takes out collateral." },
  liquidationThreshold: { says: "The LTV at which anyone may liquidate a position in this market." },
  drop: { says: "How far the vault's share price would have to fall before anyone may liquidate the position." },
  sharePrice: { says: "What one vault share is worth in the token under the vault. It rises as the vault earns." },
  countedAt: { says: "What Alchemix counts one unit of the debt as. Its price on the market can differ." },
  marketLiquidations: { says: "How many times the market has liquidated positions, this one or any other." },

  peakDeposit: { says: "The most the position's vault shares were worth at any reading." },
  peakDepositNone: {
    says: "There is no figure here: the page has no share price from the time the position held shares.",
  },
  peakDebt: { says: "The most the position owed at any reading." },
  borrowed: { says: "Everything the position borrowed while it was open, added up." },
  paid: {
    says: "The debt the owner paid off, by burning, by repaying in vault shares or by closing with the collateral.",
  },
  repaidInShares: {
    says: "The debt paid off in vault shares. Those shares came from a wallet, so the deposit does not count them.",
  },
  redeemed: { says: "The debt that redemptions cleared while the position was open, added up." },
  redeemedShares: { says: "The vault shares that redemptions took while the position was open, added up." },
  liquidated: { says: "The debt that liquidations cleared while the position was open, added up." },
});

/** A deposit in the Transmuter, which turns the market's token into vault shares over a set time. */
export const ALCHEMIX_TRANSMUTER_NOTES = note({
  deposited: { says: "What was deposited in the Transmuter for this position." },
  paidOut: { says: "The vault shares the claim paid out." },
  paidOutWorth: { says: "What the vault shares paid out were worth at the claim." },
  returned: {
    says: "The part of the deposit that had not vested at the claim and came back, less any fee for claiming early.",
  },
  removedFromCap: {
    says: "What this event took off the total the Transmuter counts toward its cap on deposits. No token moved.",
  },
  matures: { says: "The block at which the whole deposit has vested, set when the deposit was made." },
  maturesOn: { says: "The day the whole deposit vests, estimated from the blocks still to go." },
  vested: { says: "The part of the deposit that has vested so far. It vests evenly, block by block." },
  vestedAtClaim: { says: "The part of the deposit that had vested at the claim." },
  unvestedAtClaim: { says: "The part of the deposit that had not vested at the claim." },
  exitFee: { says: "The fee for claiming before the whole deposit had vested, taken from the part that had not." },
  claimer: { says: "The account that claimed, as the event names it." },
  nftTo: { says: "The account that received the deposit's NFT. Whoever holds it can claim." },
  nftFrom: { says: "The account that held the deposit's NFT before it was destroyed." },
  other: { says: "The figure as the Transmuter recorded it in this event." },
});

const MOVED = "when V2's positions were moved to V3";

/** An account on V2, which was moved to V3 and no longer changes. */
export const ALCHEMIX_V2_NOTES = note({
  owed: { says: `What the account owed ${MOVED}. A figure below zero is credit it never drew.` },
  shares: { says: `The shares the account held in this vault ${MOVED}.` },
  worth: { says: `What the account's shares in this vault came to in the token under it, ${MOVED}.` },
  worthInAll: { says: `What the account's shares in these vaults came to in the token under them, ${MOVED}.` },
  deposited: { says: "What this event put into the account as collateral." },
  withdrawn: { says: "What this event took out of the account's collateral." },
  minted: { says: "What the account borrowed in this event, minted new." },
  burned: { says: "The debt paid off in this event by burning the borrowed token." },
  repaid: { says: "What was paid in this event to clear debt, in the token under the vault." },
  sold: { says: "The vault shares the owner gave up in this event to pay off debt." },
  cleared: { says: "The debt this event cleared." },
  mintedInAll: { says: "Everything the account borrowed on V2, added up." },
  burnedInAll: { says: "The debt paid off on V2 by burning the borrowed token, added up." },
  repaidInAll: { says: "The debt paid off on V2 in the token under the vault, added up." },
  soldInAll: { says: "The debt the owner paid off on V2 by giving up vault shares, added up." },
});

/** What the info page sets beside Alchemix's docs. */
export const ALCHEMIX_DOCS_NOTES = note({
  termSet: { says: "The change Alchemix made to how long a deposit in the Base Transmuter takes to vest." },
  shortTerm: { says: "How long one deposit took to vest under the term in force before that change." },
  fee: { says: "What the Base market charges borrowers on each redemption." },
  feeSet: { says: "The change Alchemix made to what the Base market charges borrowers on each redemption." },
});
