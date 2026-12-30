// What a Maple figure is and how it is worked out, in words (rails-ops ui-jobs
// 1242): the note its receipt opens with (`Provenance.words`). A note holds no
// value; the receipt under it lists them. "The pool" is the one the figure's
// row names, and its rate is what one of its shares is worth in the asset lent.

import type { ReceiptNote } from "@/components/shared/provenance";

const note = <K extends string>(notes: Record<K, ReceiptNote>): Record<K, ReceiptNote> => notes;

/** One event. */
export const MAPLE_EVENT_NOTES = note({
  paidIn: { says: "What went into the pool, as the pool recorded it." },
  paidOut: { says: "What the pool paid out, as it recorded it." },
  filled: { says: "What the withdrawal queue paid out, as the queue recorded it." },
  sharesMade: { says: "The shares the pool issued for the deposit." },
  sharesTaken: { says: "The shares the pool took back for what it paid out." },
  sharesQueued: { says: "The shares that moved from the wallet into the withdrawal queue." },
  sharesBack: { says: "The shares that came back from the withdrawal queue when the request was made smaller." },
  sharesFilled: { says: "The shares the queue redeemed for this payment. They had left the wallet with the request." },
  sharesCancelled: {
    says: "The shares still in the request when it was cancelled. The cancellation records no amount, so it is worked out from the request's earlier events.",
    working: "shares requested − shares taken back − shares paid out",
  },
  transfer: { says: "The shares the transfer moved, as the pool's share token recorded it." },
  transferWorth: {
    says: "What the shares moved were worth, at the pool's rate in this block.",
    working: "shares × the pool's rate",
  },
  rate: {
    says: "What each share came to in this event, from the two amounts it recorded.",
    working: "amount paid ÷ shares",
  },
  sharesAfter: {
    says: "What the wallet held once this event was done: every share that came in, less every share that left. Shares in the withdrawal queue have left the wallet.",
  },
  sharesBefore: {
    says: "What the wallet held just before this event.",
    working: "shares after − what this event moved",
  },
  queueAfter: { says: "The wallet's shares still waiting in the withdrawal queue once this event was done." },
  queueBefore: {
    says: "The wallet's shares waiting in the withdrawal queue just before this event.",
    working: "queued shares after − what this event moved",
  },
  claimAfter: {
    says: "What the wallet's shares were worth once this event was done, those in the withdrawal queue included.",
    working: "(shares held + shares queued) × the pool's rate",
  },
  claimBefore: {
    says: "What the wallet's shares were worth just before this event, at the pool's rate in the same block.",
    working: "(shares held + shares queued) × the pool's rate",
  },
  claimMoved: {
    says: "How much the transfer changed what the wallet's shares were worth, at the pool's rate in this block.",
    working: "worth after this event − worth just before it",
  },
  claimLast: {
    says: "What the wallet's shares were worth after the event before this one in this pool.",
    working: "worth just before this event − interest since",
  },
  claimHeld: {
    says: "What the wallet's shares are worth after this event, without the interest since the event before this one in this pool.",
    working: "worth after this event − interest since",
  },
  interestSince: {
    says: "What the pool's rate added since the event before this one in this pool. A loss marked on the pool can make it negative.",
    working: "worth just before this event − worth after the one before",
  },
  wait: { says: "The time from the withdrawal request to this payment." },
  actor: {
    says: "The account that made this event for the wallet. The wallet neither signed the transaction nor called the pool.",
  },
});

/** A wallet's position. */
export const MAPLE_POSITION_NOTES = note({
  shares: { says: "Every share that came into the wallet, less every share that left it." },
  queued: { says: "The wallet's shares waiting in the withdrawal queue. They earn until they are paid." },
  queuedWorth: {
    says: "What the wallet's shares in the withdrawal queue would pay out now, at the pool's exit rate.",
    working: "shares queued × exit rate",
  },
  claim: {
    says: "What every share would pay out now, those in the withdrawal queue included. The pool counts its loans at what Maple recorded for them, less losses marked.",
    working: "(shares held + shares queued) × exit rate",
  },
  claimThen: {
    says: "What the shares were worth after the wallet's last event in this pool, those in the withdrawal queue included.",
    working: "(shares held + shares queued) × the pool's rate then",
  },
  interestNow: {
    says: "What the pool's rate has added since the wallet's last event in this pool. A loss marked on the pool can make it negative.",
    working: "worth now − worth after the last event",
  },
  earned: {
    says: "What is held now and everything taken out, less everything put in. A transfer counts at the pool's rate when it happened.",
    working: "held now + withdrawn + sent − deposited − received",
  },
  peakShares: { says: "The most shares the wallet ever held. Shares in the withdrawal queue are not counted." },
  peakDeposited: {
    says: "The highest the wallet's deposits, less what it withdrew, ever reached. Shares that arrived by transfer are not counted.",
  },
  requests: { says: "Every withdrawal request the wallet made in any pool, those it cancelled included." },
  rateRise: {
    says: "How far the pool's rate has risen since the wallet first held its shares.",
    working: "rate now ÷ rate at the start − one",
  },
  rateRiseSeveral: {
    says: "How far the pool's rate rose while the wallet held shares. It held them more than once, so each rise is multiplied by the next.",
    working: "each time's (rate at the end ÷ rate at the start), multiplied − one",
  },
});

/** A pool, and the shares a bridge holds. */
export const MAPLE_POOL_NOTES = note({
  cash: { says: "What sits in the pool now. Withdrawals can only be paid from this." },
  loans: { says: "What borrowers owe the pool, with interest, as Maple's loan contracts record it." },
  loansOfTerm: { says: "What borrowers owe on these loans, with interest, as Maple's loan contract records it." },
  losses: {
    says: "Losses the pool delegate has marked on its loans. They come off what a withdrawal pays.",
  },
  queue: { says: "Every lender's shares waiting in the pool's withdrawal queue." },
  assets: {
    says: "The pool's cash, its loans and what it has placed elsewhere, as the pool adds it up. Marked losses are not taken off.",
  },
  supply: { says: "Every share there is of this pool, those in the withdrawal queue included." },
  nav: {
    says: "What the pool counts one share as worth. Marked losses are not taken off.",
    working: "the pool's assets ÷ all its shares",
  },
  exit: {
    says: "What one share pays out on withdrawal.",
    working: "(the pool's assets − marked losses) ÷ all its shares",
  },
  strategies: { says: "What the pool has placed somewhere other than in its loans, as those contracts report it." },
  delegate: { says: "The account that makes the pool's loans and marks its losses." },
  bridgeShares: { says: "The shares this bridge holds. Each one backs a share on another network." },
  bridgeWorth: {
    says: "What the shares this bridge holds would pay out now. It belongs to the holders on other networks.",
    working: "shares × (the pool's assets − marked losses) ÷ all its shares",
  },
  bridgePart: {
    says: "How much of the pool's shares this bridge holds.",
    working: "shares held here ÷ all the pool's shares",
  },
});
