// What a Uniswap or PancakeSwap position's figure is and how it is worked out,
// in words (rails-ops ui-jobs 1242): the note its receipt opens with
// (`Provenance.words`). A note holds no value; the receipt under it lists them.
// The two dates are the read's block and the one thirty days before it.

import type { ReceiptNote } from "@/components/shared/provenance";

const note = <K extends string>(notes: Record<K, ReceiptNote>): Record<K, ReceiptNote> => notes;

/** The position and its pool. */
export const UNI_POSITION_NOTES = note({
  price: { says: "The pool's price now, worked out from what its contract stores." },
  priceBoth: { says: "The pool's price at each date, worked out from what its contract stored." },
  priceMove: {
    says: "How far the pool's price has moved between the two dates.",
    working: "price now ÷ price then − one",
  },
  holds: { says: "What the position's liquidity comes to in each token, given its range and the pool's price now." },
  holdsBoth: {
    says: "What the position's liquidity comes to in each token, given its range and the pool's price at each date.",
  },
  worth: {
    says: "One token is counted in the other at the pool's price now, and the two are added.",
    working: "first token × price + second token",
  },
  uncollected: {
    says: "The tokens on the position's record and the fees its liquidity has earned since, counted in one token at the pool's price now. Tokens taken out and not yet collected are on that record too.",
    working: "tokens on record + liquidity × growth in fees since",
  },
  uncollectedV4: {
    says: "The fees the position's liquidity has earned since its last event, counted in one token at the pool's price now.",
    working: "liquidity × growth in fees since",
  },
  holdsBurned: {
    says: "What the position's liquidity came to in each token at the first date, given its range and the pool's price then. Its NFT has been burned since, so nothing is left in it.",
  },
  opened: { says: "The day the position was created, as the chain recorded it." },
  burned: { says: "The day the position's NFT was burned, as the chain recorded it." },
  cake: { says: "CAKE the farm owes this position, as the farm's contract answers." },
  notStaked: { says: "The farm does not hold this position, so the position earns no CAKE." },
  range: {
    says: "The prices the position works between, set when it was opened. It earns fees while the pool's price is inside them.",
  },
  days: { says: "The pool's price was read once a day. These are the days it was inside the position's range." },
  fees: {
    says: "What the position's liquidity earned between the two dates, counted in one token at the pool's price now.",
    working: "liquidity × growth in fees between the dates",
  },
  fullRange: {
    says: "What a position open at every price would have earned between the two dates, as a share of its value. A donation to the pool counts as a fee.",
  },
  loss: {
    says: "What the position is worth now against the tokens it held at the first date, with both at the price now.",
    working: "one − worth now ÷ worth of the tokens held then",
  },
  lossWithFees: {
    says: "What the position and the fees it earned since are worth now, against the tokens it held at the first date.",
    working: "(worth now + fees) ÷ worth of the tokens held then − one",
  },
  deposits: {
    says: "What the position is worth, with its fees and all it has paid out, against what was put in. Everything is counted at the price now.",
    working: "all of it now ÷ what was put in − one",
  },
  depositsShort: {
    says: "What the position is worth and has paid out, against what was put in, at the price now. It is short by fees that could not be told apart from the tokens paid with them.",
    working: "all of it now ÷ what was put in − one",
  },
  share: {
    says: "The position's part of all the liquidity in range at the pool's price now.",
    working: "position's liquidity ÷ liquidity in range",
  },
  shareNone: { says: "The pool's price is outside the position's range, so none of its liquidity is in range." },
  balances: { says: "What the pool's contract holds of each token." },
  hook: { says: "The pool has a hook, another contract, that runs on every withdrawal and can stop or charge it." },
  hookOpen: { says: "The pool has a hook, but it does not run on withdrawals." },
  noHook: { says: "The pool has no hook, so nothing can stop or charge a withdrawal." },
  staked: { says: "PancakeSwap's farm holds this position, so only the wallet that staked it can take it out." },
  subscriber: { says: "Another contract is told whenever this position changes." },
  poolFee: { says: "The part of each swap that goes to the pool's liquidity now. The pool's hook can change it." },
  protocolFee: { says: "What the protocol takes from swaps in this pool, as the pool's contract states it." },
});

/** What a position's events moved in all. `priced` false: an event has no
 *  price, so the figure is the two tokens. `near`: one was priced at a read
 *  from another time. `tail`: the newest blocks were not read. */
export const uniTotalNote = (c: { priced: boolean; near: boolean; short: boolean; tail: boolean }): ReceiptNote => {
  const events = c.tail ? "events moved, up to the newest blocks, which were not read" : "events moved";
  const how = !c.priced
    ? "each token is added up alone, since an event has no price"
    : `one token is counted in the other at the pool's price at each${c.near ? ", or the nearest one read" : ""}`;
  return {
    says: `What the position's ${events}: ${how}.${c.short ? " It is short by fees that could not be told apart from the tokens paid with them." : ""}`,
  };
};

/** One event of a position. */
export const UNI_EVENT_NOTES = note({
  moved: { says: "The two amounts, as the event states them." },
  movedV4: {
    says: "Worked out from the change in liquidity, the position's range and the pool's price just before the event.",
  },
  movedHook: {
    says: "Worked out from the change in liquidity and the pool's price just before the event. The pool's hook can make what was paid differ.",
  },
  paid: { says: "What the event paid out, as it states. Tokens taken out earlier and fees are paid together." },
  fees: {
    says: "What was paid out, less tokens that had been taken out and were still to be paid.",
    working: "paid out − taken out and still to be paid",
  },
  feesV4: { says: "What the position's liquidity had earned since the event before this one." },
  feesBlock: { says: "The position had several events in this block. These are the fees of all of them together." },
  priceNear: {
    says: "The pool's price was not read at this event, so this is the nearest one read, from within a week of it.",
  },
  priceBefore: { says: "The pool's price just before the event." },
  priceInBlock: { says: "The pool's price in the event's block." },
  priceWorked: {
    says: "The pool's price at the event, from the two amounts it moved. Where one token moved alone, it is a price read in the same block.",
  },
  feesUnknown: { says: "Fees were paid with this event, and one reading of its block could not tell them apart." },
  after: {
    says: "What the position's liquidity was worth once this event was done. One token is counted in the other at the price at the event.",
    working: "first token × price + second token",
  },
  afterNear: {
    says: "What the position's liquidity was worth once this event was done. One token is counted in the other at the nearest price read, from within a week of the event.",
    working: "first token × price + second token",
  },
});
