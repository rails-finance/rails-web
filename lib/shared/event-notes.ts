// What a figure of one event is, in words that hold no values, for every
// protocol: the sentences are here once and a family gives its nouns
// (EVENT_NOUNS). A sentence is here only where it holds for every family. One
// about a family's fees, or how it measures a position's risk, is in the
// family's notes beside these (lib/liquity/event-notes.ts). "The event before"
// is the position's previous one. Each sentence has to hold for every event it
// can stand on, an ending's zero included.

import type { ReceiptNote } from "@/components/shared/provenance";

export interface EventNouns {
  /** What the protocol calls a position: "Trove", "vault", "loan". */
  position: string;
  /** What the position holds, after "how much" and "the": a mass noun ("collateral"), or a singular one the sentences read right with ("asset"). */
  held: string;
  /** What it owes, after "the", singular as well: "debt". */
  owed: string;
  /** Who or what sets the price, as the subject of "put on it": "Liquity", "the protocol's oracle". */
  pricedBy: string;
}

/** Each family's nouns. */
export const EVENT_NOUNS = {
  liquity: { position: "Trove", held: "collateral", owed: "debt", pricedBy: "Liquity" },
  aaveFamily: { position: "position", held: "asset", owed: "debt", pricedBy: "the Pool's oracle" },
  liquityFork: { position: "Trove", held: "collateral", owed: "debt", pricedBy: "the protocol's price feed" },
} satisfies Record<string, EventNouns>;

const says = (sentence: string): ReceiptNote => ({ says: sentence });

/** The sentences in any nouns: for the test, which reads them in a made-up family's. */
export const eventSentences = ({ position, held, owed, pricedBy }: EventNouns) => ({
  heldMoved: says(`How much ${held} this event added to the ${position}, or took out of it.`),
  owedMoved: says(`How much this event added to the ${position}'s ${owed}, or took off it.`),
  heldLast: says(`The ${held} in the ${position} after the event before this one.`),
  owedLast: says(`The ${owed} on the ${position} after the event before this one.`),
  heldAfter: says(`The ${held} in the ${position} once this event was done.`),
  owedAfter: says(`The ${owed} on the ${position} once this event was done.`),
  // These two are for a position that holds one asset. A family whose positions
  // hold several writes its own.
  price: says(`The price ${pricedBy} put on the ${held} at this event's block.`),
  heldUsd: says(`What the ${held} was worth at the price ${pricedBy} put on it at this event's block.`),
  change: says("The figure after this event, less the figure before it."),
  changeAtPrice: says(
    "The figure after this event, less the figure before it, both at the price at this event's block.",
  ),
});

/** The sentences in a family's nouns. */
export const eventNotes = (family: keyof typeof EVENT_NOUNS) => eventSentences(EVENT_NOUNS[family]);

/** A figure beside or across a position's events that no protocol's nouns
 *  enter: an amount at the page's latest price, and what the prices did. */
export const PRICE_NOTES = {
  atLatest: says("What the amount at this event is worth at the latest price."),
  allAtLatest: says("What the amounts at this event are worth, each at its latest price, added up."),
  changeAtLatest: says("The figure after this event, less the figure before it, both at the latest prices."),
  marketMove: says(
    "What the change in prices did between the event before this one and this one: this side's worth just before this event, less its worth after the event before.",
  ),
  marketMoveInterest: says(
    "What the change in prices did between the event before this one and this one: this side's worth just before this event, less its worth after the event before and the interest since.",
  ),
};

/** A row of the vaults that supply a market. */
export const VAULT_SUPPLY_NOTES = {
  amount: says("What this vault has supplied here, on behalf of everyone who deposited in it."),
  curator: says("The account that chooses where the vault's deposits go."),
  owner: says("The account that owns the vault, and can change how it is run."),
};
