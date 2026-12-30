// The short notes behind a marked term in a position's text (ui-jobs 1245),
// each written once: the page (term.tsx), the Markdown, Copy for LLM and the
// checks read this list. Plain data, so a server or a test can read it.
//
// The text says what happened to this position; the note says how the term
// works, one idea in about three short sentences; the "?" explains the whole
// mechanism. A note is true of every position that marks its term, so it holds
// no figure of one position. A note opens no other note.

export interface TermNote {
  title: string;
  /** One string to a paragraph. */
  text: readonly string[];
  link?: { label: string; url: string };
}

export const TERM_NOTES = {
  "interest-between-events": {
    title: "Interest between events",
    text: [
      "Interest builds up all the time, and no event records it. Interest between two events is the balance just before the later one less the balance just after the earlier one. Where it is shown in dollars, it takes the price at the later event.",
    ],
  },
  "prices-between-events": {
    title: "Prices between events",
    text: [
      "An event is valued at the oracle's price at its block. A day with no event takes the oracle's price at the end of that day, and today takes the latest one. Where the daily prices are not in hand, the last event's price stands until the next.",
    ],
  },
  "lifetime-flows": {
    title: "Lifetime flows",
    text: [
      "Everything that came into the position and everything that left it, since its first event. In dollars, each amount is valued at the oracle price when it moved, and what is held now at the latest price.",
    ],
  },
  "lifetime-flows-tokens": {
    title: "Lifetime flows",
    text: [
      "Everything that came into the position and everything that left it, since its first event, in the token that moved. The chart shows both sides in the token borrowed, with the collateral converted at the oracle price when it moved.",
    ],
  },
  "alchemix-redemptions": {
    title: "Redemptions",
    text: [
      "Anyone holding the token borrowed can put it in the Transmuter and be paid in vault shares. Those shares come from every open position on the market, and each one's debt is cleared in return. A redemption takes shares worth the debt it clears, plus the market's redemption fee where it charges one.",
    ],
  },
  "polaris-market-trades": {
    title: "The market's trades",
    text: [
      "Anyone can mint the market's stablecoin with pETH, or redeem it for pETH, at its peg stability module (PSM). Every open position takes a share of each trade: a mint adds pETH and debt to it, and a redemption takes pETH and clears debt. The share is written into the position at its next event.",
    ],
  },
  "soft-liquidation": {
    title: "Soft liquidation",
    text: [
      "The collateral is spread over a range of prices. While the market's price is inside that range, the collateral is sold as the price falls and bought back as it rises. Each round trip loses a little, and no event records it: the amounts are the difference between one event's balance and the next.",
    ],
  },
  settlements: {
    title: "Settlements",
    text: [
      "A lender can cancel part of what they supplied against a borrower's debt, and take the same value of the borrower's collateral at the oracle price. No bonus is paid.",
    ],
  },
  "stability-fees": {
    title: "Stability fees",
    text: [
      "Maker charges a yearly fee on a vault's debt, at a rate set for its collateral type. It builds up all the time, and no event records it. The fee between two events is the debt just before the later one less the debt just after the earlier one.",
    ],
  },
  "liquidation-reserve": {
    title: "Liquidation reserve",
    text: [
      "Opening a Trove adds 200 LUSD to its debt and sets it aside. It is cancelled when the owner closes the Trove, or when a redemption clears the rest of the debt. A liquidation pays it to the liquidator instead.",
    ],
  },
  "reserve-share": {
    title: "Reserve share",
    text: [
      "Part of every Frankencoin mint is kept in the system's reserve. It counts as debt, and it is given back as the debt is repaid. If losses have drawn the reserve down, less comes back.",
    ],
  },
  "price-moves": {
    title: "Price moves",
    text: [
      "What the tokens gained or lost in value while they were in the position. It is the gap between their value when they moved in or out and the value of what is held now. The bars show it together with interest, as Market move and interest.",
    ],
  },
  "fx-funding": {
    title: "Funding",
    text: [
      "The pool charges a position for being open, and takes the charge from its collateral. No event records it. The position's next event shows what was taken since the one before.",
    ],
  },
  "fx-bad-debt": {
    title: "Other positions' bad debt",
    text: [
      "A liquidation can leave part of a debt unpaid. The pool then spreads that part over every other open position, so each owes a little more. No event of those positions records it.",
    ],
  },
  "fx-min-price": {
    title: "Min price",
    text: [
      "The lowest of the pool oracle's prices, and the one the pool uses to decide whether to rebalance or liquidate a tick. The LTVs on this page use the anchor price, which is the same or higher. So an LTV can show below the line when the pool acts.",
    ],
  },
} as const satisfies Record<string, TermNote>;

export type TermKey = keyof typeof TERM_NOTES;
