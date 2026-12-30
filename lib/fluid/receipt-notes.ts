// What a figure of Fluid's explorer is, in words that hold no values. A
// position is an NFT in one vault, one collateral against one debt; the
// vault's oracle prices the collateral in the debt's token, never in dollars.
// What is said of every protocol is in lib/shared/event-notes.ts.
// scripts/test/lending-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import { eventNotes } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

const SUMMED = "added up from its events. Interest is not in it.";
const AT_ORACLE = "at the price the vault's oracle gave at its block";
const LIMIT_NOW = "in force now";

export const FLUID_EVENT_NOTES = {
  ...eventNotes("fluid"),
  ...note({
    collateralBefore: {
      says: "The collateral in the position just before this event, with the interest earned up to then.",
    },
    collateralAfter: {
      says: "The collateral in the position once this event was done, with the interest earned up to then.",
    },
    debtBefore: { says: "The debt on the position just before this event, with the interest charged up to then." },
    debtAfter: { says: "The debt on the position once this event was done, with the interest charged up to then." },
    collateralBeforeSummed: { says: `The collateral in the position just before this event, ${SUMMED}` },
    collateralAfterSummed: { says: `The collateral in the position once this event was done, ${SUMMED}` },
    debtBeforeSummed: { says: `The debt on the position just before this event, ${SUMMED}` },
    debtAfterSummed: { says: `The debt on the position once this event was done, ${SUMMED}` },
    earnedSince: { says: "The interest the collateral earned between the event before this one and this one." },
    chargedSince: { says: "The interest the debt was charged between the event before this one and this one." },
    seized: { says: "The collateral this liquidation took from the position." },
    cleared: { says: "The debt this liquidation took off the position." },
    emptied: { says: "Whether this liquidation left the position with no collateral and no debt." },
    seizedWorth: {
      says: "What the collateral taken was worth, in the debt's token, at the price the vault's oracle gave at this event's block.",
    },
    premium: {
      says: "How much more the collateral taken was worth than the debt cleared, as a share of that debt.",
    },
    ownerCost: {
      says: "What the collateral taken was worth, less the debt cleared. This is what the liquidation cost the owner.",
    },
    penalty: {
      says: "What the vault was set to take from a liquidated position on top of the debt cleared, at this event's block.",
    },
    owner: { says: "The account that held the position's NFT once this event was done." },
    thirdParty: {
      says: "The account that made this event. The position's owner neither signed the transaction nor made the call.",
    },
    liquidator: { says: "The account that carried out this liquidation." },
    ratio: { says: `The debt as a share of the collateral's value once this event was done, ${AT_ORACLE}.` },
    since: { says: "The figure after this event, less the figure after the event before it." },
    fall: {
      says: `How far the collateral's price could fall after this event before the vault could liquidate the position. It is measured against the liquidation threshold ${LIMIT_NOW}.`,
    },
    borrowable: {
      says: `How much more the position could borrow after this event, ${AT_ORACLE}. It is measured against the collateral factor ${LIMIT_NOW}.`,
    },
    collateralWorth: {
      says: `What the collateral was worth in the debt's token once this event was done, ${AT_ORACLE}.`,
    },
  }),
};

const LIFE = "since the position last started from nothing";

export const FLUID_POSITION_NOTES = note({
  collateral: { says: "The collateral in the position, with the interest earned up to the block it was read at." },
  debt: { says: "The debt on the position, with the interest charged up to the block it was read at." },
  collateralLast: {
    says: "The collateral in the position after its last event. The interest earned since is not in it.",
  },
  debtLast: { says: "The debt on the position after its last event. The interest charged since is not in it." },
  collateralSummed: { says: "The collateral the position's events add up to. Interest is not in it." },
  debtSummed: { says: "The debt the position's events add up to. Interest is not in it." },
  earned: { says: "The interest the collateral has earned over the position's life." },
  charged: { says: "The interest the debt has been charged over the position's life." },
  peakCollateral: {
    says: "The most collateral the position held just before or just after any of its events, with the interest up to then.",
  },
  peakDebt: {
    says: "The most debt the position owed just before or just after any of its events, with the interest up to then.",
  },
  peakCollateralSummed: {
    says: "The most collateral the position held after any of its events. Interest is not in it.",
  },
  peakDebtSummed: { says: "The most debt the position owed after any of its events. Interest is not in it." },
  ratio: {
    says: "The debt as a share of the collateral's value, at the price the vault's oracle gives liquidations. Past the liquidation threshold, the position can be liquidated.",
  },
  liquidatesAt: {
    says: "The collateral's price, in the debt's token, at which the position reaches the liquidation threshold. Below it, the position can be liquidated.",
  },
  room: {
    says: "How much more the position can borrow before it reaches the collateral factor, at the price the vault's oracle gives for a borrow. It is zero where the debt is past that.",
  },
  borrowRate: {
    says: "What borrowing from this vault costs over a year at the present rate. It changes with how heavily the vault is used.",
  },
  lifePeakCollateral: {
    says: `The most collateral the position held just before or just after an event ${LIFE}, with the interest up to then.`,
  },
  lifePeakDebt: {
    says: `The most debt the position owed just before or just after an event ${LIFE}, with the interest up to then.`,
  },
  lifePaid: { says: `The interest charged between one event and the next ${LIFE}, added up.` },
  lifeSeized: { says: `The collateral liquidations took ${LIFE}.` },
  lifeCleared: { says: `The debt liquidations took off the position ${LIFE}.` },
});

/** A vault's limits, the same for every position in it. */
export const FLUID_LIMIT_NOTES = note({
  collateralFactor: { says: "The most a position in this vault can borrow, as a share of its collateral's value." },
  threshold: { says: "The share of its collateral's value past which a position in this vault can be liquidated." },
  maxLimit: { says: "The share of its collateral's value past which the vault can take all of a position." },
  penalty: { says: "What a liquidated position in this vault pays on top of the debt cleared." },
  thresholdSet: {
    says: "The vault's liquidation threshold from this change until the next. A position past it can be liquidated.",
  },
});

/** The figures of a vault, all its positions together, and of the roster. */
export const FLUID_VAULT_NOTES = note({
  vaults: { says: "The vaults Fluid has opened. A vault that could not be read is left out." },
  vault: { says: "Which vault this is: one collateral against one debt." },
  collateral: { says: "What all the positions in this vault hold together as collateral, interest included." },
  debt: { says: "What all the positions in this vault owe together, interest included." },
  collateralShares: {
    says: "What all the positions in this vault hold together as collateral, in shares of a Fluid DEX pool.",
  },
  debtShares: { says: "What all the positions in this vault owe together, in shares of a Fluid DEX pool." },
  collateralTokens: {
    says: "The tokens behind the DEX pool shares that all the positions in this vault hold together as collateral.",
  },
  debtTokens: {
    says: "The tokens behind the DEX pool shares that all the positions in this vault owe together.",
  },
  supplyRate: {
    says: "What the collateral in this vault earns over a year at the present rate. It changes with how heavily the token is used.",
  },
  borrowRate: {
    says: "What borrowing from this vault costs over a year at the present rate. It changes with how heavily the token is used.",
  },
  oraclePrice: {
    says: "What the vault's oracle says the collateral is worth, in the debt's token. Liquidations use this price.",
  },
  available: { says: "How much more can be borrowed from this vault now, by all its positions together." },
  used: {
    says: "The vault's whole debt as a share of the value of all its collateral. One position can be far above it.",
  },
  opened: { says: "The positions ever opened in this vault, closed ones included." },
  openedInAll: { says: "The positions ever opened in Fluid's vaults, closed ones included." },
  holding: { says: "The positions in this vault that held collateral or debt when they were counted." },
  openNow: { says: "The positions that hold collateral or debt now, across every vault." },
});

/** The columns of the listing, and of the wallet page's table. */
export const FLUID_TABLE_NOTES = note({
  collateral: {
    says: "The collateral the position held when the list was last refreshed. For a position that has closed, the most it held.",
  },
  debt: {
    says: "The debt the position owed when the list was last refreshed. For a position that has closed, the most it owed.",
  },
});
