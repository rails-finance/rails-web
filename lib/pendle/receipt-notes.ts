// What a Pendle figure is and how it is worked out, in words (rails-ops
// ui-jobs 1242): the note its receipt opens with (`Provenance.words`). A note
// holds no value; the receipt under it lists them. "The asset" is the one the
// market counts in, and the names are Pendle's own (./words.ts).

import type { ReceiptNote } from "@/components/shared/provenance";

const note = <K extends string>(notes: Record<K, ReceiptNote>): Record<K, ReceiptNote> => notes;

/** A wallet's position in a market. */
export const PENDLE_POSITION_NOTES = note({
  balance: { says: "What the wallet holds, as Pendle's contract answers." },
  value: {
    says: "What is held, turned into SY at the market's rate and then into the asset.",
    working: "balance × its rate in SY × SY's exchange rate",
  },
  valueMaturedPt: { says: "The market has matured, so each PT is counted at the most it redeems for." },
  valueMaturedYt: {
    says: "The market has matured, so YT is worth nothing. Yield it earned before can still be claimed.",
  },
  total: {
    says: "Everything held here and the yield not yet claimed, in the asset. Unclaimed rewards are not counted.",
    working: "PT + YT + LP + unclaimed yield",
  },
  interest: {
    says: "Pendle counts this yield in SY. It is turned into the asset at SY's exchange rate.",
    working: "unclaimed yield in SY × SY's exchange rate",
  },
  syZero: {
    says: "SY's exchange rate reads zero. Everything in the market is priced in SY, so it all comes to nothing.",
  },
  fixedApy: {
    says: "What each PT purchase earns in a year if held to maturity, averaged by how much PT it bought.",
  },
  fixedApyShort: {
    says: "What each PT purchase earns in a year if held to maturity, averaged by how much PT it bought. Purchases with no price are left out.",
  },
  reward: { says: "Rewards that have built up and are not yet claimed, as Pendle's contract answers." },
  lpSplit: { says: "The PT and the SY in the market's pool that this LP is a share of." },
  flow: {
    says: "What Pendle's routers recorded for this wallet in the market, added up. Tokens moved any other way are not counted.",
  },
  flowInAsset: {
    says: "Each router event in the asset, at SY's exchange rate when it happened, added up. Tokens moved any other way are not counted.",
  },
  outsideRouters: {
    says: "The balance and the wallet's router events differ by this much, so it moved some other way.",
    working: "balance − what the routers recorded",
  },
  heldAfter: {
    says: "What the wallet had received through Pendle's routers, less what it had paid, once this event was done.",
    working: "received − paid",
  },
});

/** One router event. */
export const PENDLE_EVENT_NOTES = note({
  leg: { says: "What this event moved for the wallet, as Pendle's router recorded it." },
  inAsset: {
    says: "What the event moved, counted in SY and turned into the asset at SY's exchange rate at the time.",
    working: "amount in SY × SY's exchange rate",
  },
  tradeApy: {
    says: "What the PT earns in a year on the asset it changed hands for, if held to maturity.",
    working: "(PT ÷ asset), raised to a full year − one",
  },
});

/** A market, and the list of them. */
export const PENDLE_MARKET_NOTES = note({
  impliedApy: { says: "The yearly yield that PT's price implied at the market's last trade." },
  maturity: { says: "The day the market ends, set when it was created." },
  price: {
    says: "The market's rate for it in SY, turned into the asset.",
    working: "rate in SY × SY's exchange rate",
  },
  priceAverage: {
    says: "The market's rate for it in SY, averaged over the last few minutes, turned into the asset.",
    working: "average rate in SY × SY's exchange rate",
  },
  priceMaturedPt: { says: "The market has matured, so PT is priced at the most it redeems for." },
  priceMaturedYt: { says: "The market has matured, so YT is worth nothing." },
  liquidity: {
    says: "The SY in the market's pool and its PT, turned into the asset.",
    working: "(SY + PT × its rate in SY) × SY's exchange rate",
  },
  inPool: { says: "What the market's pool holds now." },
  lpSupply: { says: "All the LP there is for this market." },
  syRate: { says: "What one SY is worth in the asset, as its contract answers." },
  token: { says: "The contract behind this name, as the market gives it." },
  underlying: { says: "Rails' name for whoever issues the token this market splits. The chain does not name them." },
  events: { says: "Every event on this market that Pendle's routers have recorded and Rails has read." },
  listed: {
    says: "Every market that Pendle's routers have recorded an event on. One never used through them is missing.",
  },
  active: { says: "Markets that have not reached their maturity." },
  matured: { says: "Markets past their maturity. One whose maturity was not read is counted here too." },
  shown: { says: "How many markets fit the filters that are set." },
  block: { says: "Every figure on this page was read at this block." },
});
