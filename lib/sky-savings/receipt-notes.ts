// What a Sky Savings figure is and how it is worked out, in words (rails-ops
// ui-jobs 1242): the note its receipt opens with (`Provenance.words`). A note
// holds no value; the receipt under it lists them. The share price is what one
// sUSDS redeems for in USDS.

import type { ReceiptNote } from "@/components/shared/provenance";

const note = <K extends string>(notes: Record<K, ReceiptNote>): Record<K, ReceiptNote> => notes;

/** An address's savings, the rate and the vault. */
export const SKY_POSITION_NOTES = note({
  held: { says: "Every sUSDS that came to this address, less every sUSDS that left it." },
  worth: { says: "The sUSDS held, at the share price now.", working: "sUSDS × share price" },
  earned: {
    says: "Worth now and everything taken out, less everything put in. sUSDS that came or went by transfer counts at the share price then.",
    working: "worth now + USDS out − USDS in",
  },
  yearly: {
    says: "What a year would add if the Savings Rate stayed as it is now.",
    working: "worth now × the yearly Savings Rate",
  },
  rate: {
    says: "Sky sets the rate for each second. This is what it comes to over a year, compounded.",
  },
  rateSet: { says: "The rate this change set for each second, compounded over a year." },
  rateBefore: { says: "The yearly rate that stood until this change." },
  sharePrice: {
    says: "What one sUSDS redeems for. It is the price when the contract last updated it, grown at the Savings Rate since.",
    working: "price at the last update × growth since",
  },
  vaultTotal: { says: "Every sUSDS there is, at the share price.", working: "all sUSDS × share price" },
  vaultTotalApart: {
    says: "Every sUSDS there is, at the share price. The count is from Rails' last check, from a different block than the price.",
    working: "all sUSDS × share price",
  },
  vaultShare: { says: "How much of all sUSDS this address holds.", working: "sUSDS held ÷ all sUSDS" },
  vaultShareApart: {
    says: "How much of all sUSDS this address holds. The count of all sUSDS is from Rails' last check, at another block.",
    working: "sUSDS held ÷ all sUSDS",
  },
  checked: { says: "The block where Rails last compared every holder's sUSDS with the contract's count." },
  psmPrice: {
    says: "What one USDS buys in USDC from Sky's exchange module, the PSM, after its fee.",
    working: "one ÷ (one + the exit fee)",
  },
  psmFee: { says: "What the PSM, Sky's exchange module, takes when USDS is turned into USDC." },
  psmHalted: { says: "The PSM, Sky's exchange module, was not turning USDS into USDC from this change." },
  dollars: { says: "Each USDS is counted as one dollar.", working: "USDS × one dollar" },
});

/** One event. */
export const SKY_EVENT_NOTES = note({
  minted: { says: "The sUSDS the deposit made for this address, as the contract recorded it." },
  burned: { says: "The sUSDS the withdrawal took back from this address, as the contract recorded it." },
  received: { says: "The sUSDS the transfer brought to this address, as the contract recorded it." },
  sent: { says: "The sUSDS the transfer took from this address, as the contract recorded it." },
  self: { says: "This address sent the sUSDS to itself, so what it holds did not change." },
  usdsIn: { says: "The USDS paid in, as the contract recorded the deposit." },
  usdsOut: { says: "The USDS paid out, as the contract recorded the withdrawal." },
  usdsMoved: {
    says: "What the sUSDS moved was worth at the share price in this block.",
    working: "sUSDS moved × share price",
  },
  heldAfter: { says: "The sUSDS this address held once this event was done, counted from every event up to it." },
  heldBefore: {
    says: "The sUSDS this address held just before this event.",
    working: "held after − what this event moved",
  },
  worthAfter: {
    says: "The sUSDS held once this event was done, at the share price in this block.",
    working: "sUSDS held after × share price",
  },
  worthBefore: {
    says: "The sUSDS held just before this event, at the share price in the same block.",
    working: "sUSDS held before × share price",
  },
  worthLast: {
    says: "The sUSDS held after the event before this one, at the share price then.",
    working: "sUSDS held then × share price then",
  },
  interestSince: {
    says: "What the share price added since the event before this one. The sUSDS held did not change in between.",
    working: "worth just before this event − worth after the one before",
  },
  earnedAfter: {
    says: "Worth after this event and everything taken out by then, less everything put in.",
    working: "worth after + USDS out − USDS in",
  },
  sharePriceUpdated: {
    says: "What one sUSDS redeemed for in this block. The contract updated it in this transaction.",
  },
  sharePriceGrown: {
    says: "What one sUSDS redeemed for in this block. It is the contract's last update, grown at the Savings Rate to this block.",
  },
  rate: { says: "The Savings Rate that applied at this event, set for each second and compounded over a year." },
  referral: { says: "A number the depositor's app added to the deposit. It changes no amount here." },
  payer: { says: "The address that paid the USDS in, as the contract recorded it." },
  payee: { says: "The address the USDS was paid to, as the contract recorded it." },
  otherSide: { says: "The address on the other side of the transfer, as the contract recorded it." },
});
