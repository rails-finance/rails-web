// What a Lido figure is and how it is worked out, in words (rails-ops ui-jobs
// 1242): the note its receipt opens with (`Provenance.words`). A note holds no
// value; the receipt under it lists them. A share is a stETH share, one wstETH
// is one of them, and the share rate is what one is worth in ETH.

import type { ReceiptNote } from "@/components/shared/provenance";
import { printCount } from "../shared/plural.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>): Record<K, ReceiptNote> => notes;

/** A wallet's stake. */
export const LIDO_STAKE_NOTES = note({
  stake: {
    says: "The wallet's stETH shares and wstETH, in ETH at the share rate now.",
    working: "(stETH shares + wstETH) × share rate",
  },
  stakeShares: { says: "The wallet's stETH shares and its wstETH, added up.", working: "stETH shares + wstETH" },
  steth: { says: "The wallet's stETH balance, as Lido's contract answers." },
  stethShares: { says: "The shares behind the wallet's stETH. They change only when stETH moves in or out." },
  wsteth: { says: "The wallet's wstETH balance, as its contract answers." },
  wstethEth: { says: "The wallet's wstETH, in ETH at the share rate now.", working: "wstETH × share rate" },
  rate: { says: "What one share is worth in ETH, as Lido's contract answers." },
  rateBoth: { says: "What one share was worth in ETH at each date, as Lido's contract answered." },
  rateChange: {
    says: "How far the share rate moved between the two dates.",
    working: "share rate now ÷ share rate then − one",
  },
  shares: { says: "The wallet's stETH shares and its wstETH, added up at each of the two dates." },
  earnedMonth: {
    says: "What the change in the share rate did to the shares held at both dates.",
    working: "shares × (share rate now − share rate then)",
  },
  earnedLife: {
    says: "The stake now and everything that left, less everything that came in. Each transfer counts at the share rate when it moved.",
    working: "stake now + ETH out − ETH in",
  },
  earnedLifeThen: {
    says: "The stake after the wallet's last transfer and everything that left, less everything that came in. Each transfer counts at the share rate when it moved.",
    working: "stake then + ETH out − ETH in",
  },
  waiting: { says: "The stETH locked in each of the wallet's requests that Lido has not finalized, added up." },
  waitingShort: {
    says: "The stETH locked in the wallet's newest requests that Lido has not finalized. It has more requests than this page reads.",
  },
  claimable: { says: "The ETH each of the wallet's finalized requests pays, added up." },
  claimableUnread: {
    says: "The ETH the wallet's finalized requests pay, added up. Any whose payment was not read is left out.",
  },
  claimableNotRead: { says: "What the wallet's finalized requests pay was not read." },
  claimableShort: {
    says: "The ETH the wallet's newest finalized requests pay. It has more requests than this page reads.",
  },
});

/** One withdrawal request: what it asked for, and where it stands. */
export const LIDO_REQUEST_NOTES = note({
  asked: { says: "The stETH the request locked and the day it was made, as Lido's withdrawal queue recorded them." },
  waiting: { says: "The withdrawal queue does not list this request as finalized yet." },
  claimable: { says: "What the withdrawal queue would pay for this request now." },
  claimed: { says: "What the withdrawal queue paid when the request was claimed." },
  claimedUnstated: {
    says: "The withdrawal queue lists this request as claimed. The amount it paid is not on this page.",
  },
  sent: { says: "The withdrawal queue lists this request under another address, which it was sent to." },
  left: { says: "The withdrawal queue no longer lists this request under the wallet." },
});

/** Lido's totals. */
export const LIDO_TOTAL_NOTES = note({
  pooled: { says: "All the ether Lido counts for stETH." },
  shares: { says: "Every stETH share there is, those inside wstETH included." },
  queue: { says: "The stETH locked in every request Lido has not finalized, as its withdrawal queue answers." },
  queueCount: {
    says: "Requests are numbered in order, so the ones not finalized are those after the last finalized.",
    working: "newest request's number − last finalized request's number",
  },
});

/** One transfer. */
export const LIDO_TRANSFER_NOTES = note({
  amount: { says: "What the transfer moved, as the token's contract recorded it." },
  counterparty: { says: "The address on the other side of the transfer, as the token's contract recorded it." },
  sharesSteth: { says: "The shares behind the stETH moved, as Lido's contract recorded them." },
  sharesWsteth: { says: "One wstETH is one share, so this is the wstETH moved." },
  worth: {
    says: "The shares moved, in ETH at Lido's last oracle report by its block.",
    working: "shares × share rate",
  },
  others: { says: "What the transaction's other transfers of this kind moved, added together." },
  othersWorth: {
    says: "What the transaction's other transfers of this kind were worth in ETH, added together, each at Lido's last oracle report by its block.",
  },
  worthUnrated: { says: "No oracle report rates this transfer, so its worth in ETH is not given." },
  othersWorthUnrated: {
    says: "No oracle report rates the transaction's other transfers of this kind, so their worth in ETH is not given.",
  },
  worthLogged: { says: "Lido recorded no shares for transfers this old, so each stETH is counted as one ETH." },
  stakeBefore: {
    says: "Everything the wallet held just before this transaction, in ETH at Lido's last oracle report by its block.",
    working: "shares before × share rate",
  },
  stakeAfter: {
    says: "Everything the wallet held once this transaction was done, in ETH at Lido's last oracle report by its block.",
    working: "shares after × share rate",
  },
  stakeLast: {
    says: "Everything the wallet held after the transaction before this one, in ETH at Lido's last oracle report by its block.",
    working: "shares then × share rate then",
  },
  sharesAfter: {
    says: "The shares the wallet held once this transaction was done. They are counted from the wallet's shares when the page read them, and what moved in between.",
  },
  rate: {
    says: "What one share was worth in ETH, from Lido's last oracle report by this block.",
    working: "all ether ÷ all shares",
  },
  rewards: {
    says: "What the share rate did to the stake since the transaction before this one.",
    working: "stake just before this one − stake after the one before",
  },
});

const leftOutWords = (n: number) =>
  n === 1 ? "One that no report rates is left out." : `${printCount(n)} that no report rates are left out.`;

/** A group's transfers in ETH, where no oracle report rates `n` of them, or `all`. */
export const groupWorthNote = (n: number, all: boolean): ReceiptNote => ({
  says: all
    ? "No oracle report rates these transfers, so their worth in ETH is not given."
    : `What these transfers were worth in ETH, added together, each at Lido's last oracle report by its block. ${leftOutWords(n)}`,
});

/** `othersWorth` where no oracle report rates `n` of them. */
export const othersWorthLeavesOutNote = (n: number): ReceiptNote => ({
  says: `${LIDO_TRANSFER_NOTES.othersWorth.says} ${leftOutWords(n)}`,
});
