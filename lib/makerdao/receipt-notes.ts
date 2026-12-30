// What a MakerDAO figure is, in words that hold no values
// (scripts/test/receipt-notes.test.mjs; lib/liquity/receipt-notes.ts says where a
// note shows). A vault owes DAI, or USDS where it is a LockStake vault, so a note
// says "the debt" and names neither. Where a figure is of more than one kind,
// its receipt picks the note by the condition the figure is read under.

import type { ReceiptNote } from "@/components/shared/provenance";
import { eventNotes } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

const FACE = "with each token owed counted at one dollar, as MakerDAO counts it";

/** The figures on a vault's page and card, now and over its life. */
export const MAKER_VAULT_NOTES = note({
  collateral: { says: "The collateral in the vault now." },
  collateralLogged: { says: "The collateral in the vault after its last event." },
  collateralUsd: { says: "What the collateral is worth at the price MakerDAO uses for it now." },
  collateralUsdStored: { says: "What the collateral is worth at MakerDAO's price for it, as Rails last read it." },
  collateralUsdCapped: {
    says: "What the collateral is worth at the most MakerDAO's governance lets it count for. The price MakerDAO reads for it is higher.",
  },
  debt: { says: "What the vault owes now, with the stability fee up to this block in it." },
  debtLogged: {
    says: "What the vault owes, with the stability fee up to the last time its collateral type's rate was updated. The fee since then is not in it.",
  },
  debtUnits: {
    says: "The debt in the unit MakerDAO stores it in. What one unit comes to was not read, so the debt is not shown.",
  },
  debtUsd: { says: `What the vault owes in dollars, ${FACE}.` },
  ratio: {
    says: "What the collateral is worth, as a share of the debt. Below the minimum ratio, the vault can be liquidated.",
    working: "collateral × price ÷ debt",
  },
  liquidationPrice: {
    says: "The collateral price at which the vault's collateral ratio reaches the minimum. Below it, the vault can be liquidated.",
    working: "debt × minimum ratio ÷ collateral",
  },
  room: {
    says: "How much more the vault could borrow now. It is the least that three limits allow: the minimum ratio, the ceiling on its collateral type and the ceiling on all of MakerDAO.",
  },
  roomInPart: {
    says: "How much more the vault could borrow now, by its minimum ratio and any ceiling listed here. A ceiling that was not read could allow less.",
  },
  roomByRatio: {
    says: "How much more the vault could borrow before its collateral ratio falls to the minimum. A debt ceiling could allow less.",
    working: "collateral × price ÷ minimum ratio − debt",
  },
  peakCollateral: { says: "The most collateral the vault held after any of its events." },
  peakDebt: { says: "The most the vault owed at any of its events, with the stability fee up to that event in it." },
  feePaid: {
    says: "The stability fee the debt built up while the vault was open.",
    working: "what the debt grew by between events, added up",
  },
  seized: {
    says: "The collateral the vault's liquidations took from it.",
    working: "the amount at each liquidation, added up",
  },
  cleared: {
    says: "The debt the vault's liquidations took off it.",
    working: "the amount at each liquidation, added up",
  },
  returned: {
    says: "The collateral left once the auctions had raised the debt and the penalty. It was credited to the vault as unlocked collateral, for the owner to withdraw.",
  },
  returnedRelocked: {
    says: "The collateral left once the auctions had raised the debt and the penalty. Sky's LockStake Engine takes its exit fee from it and locks the rest in the vault.",
  },
  shortfall: { says: "The part of the debt and the penalty that the auctions did not raise." },
});

/** A figure that counts from when the vault was last opened. */
export const sinceReopened = (n: ReceiptNote, lastLife: boolean): ReceiptNote =>
  lastLife ? { ...n, says: `${n.says} Only the time since the vault was last opened counts.` } : n;

/** A vault's figures before and after an event, and what a liquidation did. */
export const MAKER_EVENT_NOTES = note({
  ...eventNotes("makerdao"),
  opened: { says: "The vault held nothing and owed nothing before this event opened it." },
  units: {
    says: "How much this event added to the debt, or took off it, in the unit MakerDAO stores a debt in. What one unit came to was not read.",
  },
  owedJustBefore: {
    says: "What the vault owed just before this event: its debt after the event before this one, and the stability fee since.",
  },
  fee: { says: "The stability fee the debt built up since the event before this one." },
  heldAtTransfer: { says: "The collateral in the vault when it passed to its new owner." },
  owedAtTransfer: {
    says: "What the vault owed when it passed to its new owner, with the stability fee up to this block in it.",
  },
  heldUsdOnChart: { says: "What the collateral was worth at the price the Lifetime flows chart uses for this event." },
  owedUsd: { says: `This debt in dollars, ${FACE}.` },
  ratio: {
    says: "What the collateral was worth once this event was done, as a share of the debt, at MakerDAO's price at this event's block.",
    working: "collateral × price ÷ debt",
  },
  ratioGone: { says: "This event cleared the debt, so the vault has no collateral ratio after it." },
  ratioBefore: {
    says: "What the collateral was worth just before this event, as a share of the debt, at MakerDAO's price at this event's block.",
    working: "collateral × price ÷ debt",
  },
  minimumRatio: {
    says: "The collateral ratio below which a vault of this collateral type could be liquidated at this event's block.",
  },
  liquidationPrice: {
    says: "The collateral price at which the vault could be liquidated, with the collateral and debt this event left.",
    working: "debt × minimum ratio ÷ collateral",
  },
  room: {
    says: "How much more the vault's collateral would have let it borrow once this event was done. A ceiling on its collateral type could have allowed less, and was not read.",
    working: "collateral × price ÷ minimum ratio − debt",
  },
  minimumDebt: {
    says: "The least a vault of this collateral type could owe at this event's block, unless it owed nothing.",
  },
  ratioSeized: {
    says: "What the collateral taken was worth when the vault was liquidated, as a share of the debt it cleared.",
    working: "collateral × price ÷ debt",
  },
  toRaise: { says: "What the auction had to raise: the debt the liquidation cleared, and the penalty on top of it." },
  penalty: { says: "What the liquidation added to the debt for the auction to raise. MakerDAO keeps it." },
  penaltyShare: { says: "The penalty as a share of the debt the liquidation cleared." },
  sold: { says: "The collateral the auction's buyers took." },
  raised: { says: "What the auction's buyers paid.", working: "each purchase, added up" },
  leftOver: {
    says: "The collateral left once the auction had raised the debt and the penalty. It was credited to the vault as unlocked collateral, for the owner to withdraw.",
  },
  leftOverRelocked: {
    says: "The collateral left once the auction had raised the debt and the penalty. Sky's LockStake Engine takes its exit fee from it and locks the rest in the vault.",
  },
  unpaid: { says: "The part of the debt and the penalty that the auction did not raise." },
  passedTo: { says: "The address the vault passed to. It can be a proxy contract that acts for the owner." },
  newOwner: { says: "The account behind the address the vault passed to, as it stands now." },
  lastOwner: { says: "The account that held the vault before this transfer." },
  sender: { says: "The address that sent this transaction. It was not the vault's owner." },
});

/** What changed for the collateral type between or beside a vault's events. */
export const MAKER_STRETCH_NOTES = note({
  rates: {
    says: "The yearly stability fee on the vault's collateral type at each of the vault's two events. Governance sets it.",
  },
  ratesNow: {
    says: "The yearly stability fee on the vault's collateral type at the vault's last event, and now. Governance sets it.",
  },
  move: { says: "How far the stability fee moved between the vault's two events." },
  moveNow: { says: "How far the stability fee has moved since the vault's last event." },
  steps: {
    says: "How many times in a row the stability fee moved the same way from one of the vault's events to the next. This row states them as one.",
  },
  sets: { says: "How many times governance changed the stability fee between the vault's two events." },
  grouped: { says: "How many of the vault's events between the two are kept in groups on this page." },
  elapsed: { says: "The time between the vault's two events." },
  elapsedNow: { says: "The time since the vault's last event." },
  debt: { says: "What the vault owed after the earlier event." },
  debtNow: { says: "What the vault owes now." },
  yearBefore: { says: "What that debt would cost over a year at the stability fee at the earlier event." },
  yearAfter: { says: "What that debt would cost over a year at the stability fee at the later event." },
  yearNow: { says: "What that debt would cost over a year at the stability fee now." },
  feeSet: {
    says: "The yearly stability fee on this collateral type from this change until the next. It is the same for every vault of the type.",
  },
  ratioSet: {
    says: "The minimum ratio for this collateral type from this change until the next. A vault below it can be liquidated.",
  },
  feedSet: { says: "Where MakerDAO takes this collateral type's price from, from this change until the next." },
  sourceSet: {
    says: "Where the feed behind this collateral type's price reads it, from this change until the next. The feed passes each price on with a delay.",
  },
  capSet: {
    says: "The most MakerDAO will count this collateral for, from this change until the next. Governance sets it.",
  },
  targetSet: {
    says: "The dollar price MakerDAO aims to hold DAI at, from this change until the next. It enters the price of every collateral type.",
  },
});

/** One collateral type, on its page, on the system page and beside a vault. */
export const MAKER_TYPE_NOTES = note({
  ceiling: { says: "The most that can be owed against this collateral type now." },
  ceilingAuto: {
    says: "The ceiling on this collateral type is raised a step at a time as its debt grows, up to the maximum shown.",
  },
  ceilingFixed: { says: "Governance set the ceiling on this collateral type, and only governance changes it." },
  ceilingStusds: {
    says: "The stUSDS contract sets the ceiling on this collateral type from its deposits, up to a limit governance sets.",
  },
  ceilingClosed: {
    says: "Nothing more can be borrowed against this collateral type. What is owed stays, and the stability fee goes on.",
  },
  ceilingDormant: { says: "Nothing is owed against this collateral type, and nothing can be borrowed." },
  debt: {
    says: "What is owed against this collateral type, all together. The stability fee is in it up to the last time the type's rate was updated.",
  },
  debtShare: { says: "This collateral type's share of what is owed against all of them." },
  drawable: {
    says: "How much more can be borrowed against this collateral type now: its ceiling less its debt, or the room under the ceiling on all of MakerDAO where that is less.",
  },
  stabilityFee: {
    says: "What a debt against this collateral type grows by over a year at the rate charged now. Governance can change it.",
  },
  minimumRatio: {
    says: "A vault of this collateral type can be liquidated while its collateral ratio is below this. Governance can change it.",
  },
  minimumDebt: { says: "The least a vault of this collateral type can owe, unless it owes nothing." },
  penalty: {
    says: "What a liquidation adds to the debt for the auction to raise, as a share of that debt.",
  },
  price: {
    says: "The price MakerDAO uses for this collateral now. It takes each new price up after a delay, so it runs behind the market.",
  },
  priceCap: {
    says: "The most MakerDAO will count this collateral for. While the price it reads is higher, vaults are valued at this.",
  },
  auctionsOff: {
    says: "New auctions of this collateral are switched off, so a vault below the minimum ratio is not sold for now.",
  },
  kind: { says: "What kind of collateral type this is, going by its name and its entry in MakerDAO's registry." },
  kindDelisted: { says: "MakerDAO's registry no longer lists this collateral type. Its record stays in the accounts." },
});

/** All of MakerDAO, on the system page. */
export const MAKER_SYSTEM_NOTES = note({
  live: {
    says: "Whether vaults can still be changed. An Emergency Shutdown would stop that, and fix the price of each collateral.",
  },
  dai: { says: "All the DAI there is, with USDS counted in it, as MakerDAO's accounts have it." },
  ceiling: { says: "The most that can be owed across all of MakerDAO. Only governance changes it." },
  ceilingUsed: {
    says: "How much of the ceiling on all of MakerDAO is used.",
    working: "DAI in existence ÷ ceiling",
  },
  unbacked: {
    says: "DAI with no collateral behind it. MakerDAO owes it to itself, and clears it from its surplus.",
  },
  surplus: { says: "What MakerDAO keeps in reserve, built up from stability fees and liquidation penalties." },
  owedToItself: {
    says: "What MakerDAO owes itself for the DAI with no collateral behind it. The two figures should be the same.",
  },
  allDebt: {
    says: "What is owed against every collateral type together.",
    working: "each collateral type's debt, added up",
  },
  types: {
    says: "How many collateral types this page reads: those in MakerDAO's registry, and any dropped from it that still owe something.",
  },
  addsUp: {
    says: "What is owed against every collateral type, and the DAI with no collateral behind it, add up to all the DAI there is.",
  },
  doesNotAddUp: {
    says: "What is owed against the collateral types on this page, and the DAI with no collateral behind it, do not add up to all the DAI there is. A type that owes something is missing here.",
  },
  groupDebt: {
    says: "What is owed against the collateral types in this group.",
    working: "each collateral type's debt, added up",
  },
  groupShare: { says: "This group's share of what is owed against all the collateral types." },
  vaultShare: {
    says: "The share of what is owed to MakerDAO that comes from the collateral types anyone can open a vault in. The rest is MakerDAO's own arrangements.",
  },
});

/** The stUSDS strip on its collateral type's page. */
export const MAKER_STUSDS_NOTES = note({
  assets: { says: "The USDS held for everyone who has stUSDS, with the savings earned up to this block in it." },
  redeemable: {
    says: "The most USDS that everyone with stUSDS could take out now, all together. What vaults of this collateral type owe, and what is still to be raised by auctions, cannot be taken out.",
    working: "USDS held − vaults' debt − debt in auctions",
  },
  rate: { says: "What USDS held as stUSDS earns over a year at the rate paid now. The rate can change at any time." },
});

/** The headings of the vault table. */
export const MAKER_TABLE_NOTES = note({
  collateral: {
    says: "The collateral in the vault after its last event, and what it is worth at MakerDAO's price for it, as Rails last read it. For a vault that has ended, the most it held.",
    working: "collateral × price",
  },
  debt: {
    says: "What the vault owes, with each token owed counted at one dollar. The stability fee is in it up to the last time the collateral type's rate was updated. For a vault that has ended, the most it owed.",
    working: "debt × one dollar",
  },
  share: { says: "The vault's share of what all the vaults of this collateral type owe." },
});
