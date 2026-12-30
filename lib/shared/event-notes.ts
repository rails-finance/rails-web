// What a figure of one event is, in words that hold no values, for every
// protocol: the sentences are here once and a family gives its nouns
// (EVENT_NOUNS). A family writes a sentence only where the meaning differs, in
// its notes beside these (lib/liquity/event-notes.ts). "The event before" is the
// position's previous one. Each sentence has to hold for every event it can
// stand on, an ending's zero included.

import type { ReceiptNote } from "@/components/shared/provenance";

export interface EventNouns {
  /** What the protocol calls a position: "Trove", "vault", "loan". */
  position: string;
  /** What the position holds, after "how much" and "the": "collateral". */
  held: string;
  /** What it owes, after "the": "debt". */
  owed: string;
  /** Who or what sets the price, as the subject of "put on it": "Liquity", "the protocol's oracle". */
  pricedBy: string;
  /** What else an event's change in the debt has in it, as a sentence. */
  owedIncludes?: string;
}

/** Each family's nouns. */
export const EVENT_NOUNS = {
  liquity: {
    position: "Trove",
    held: "collateral",
    owed: "debt",
    pricedBy: "Liquity",
    owedIncludes: "A borrowing fee the event charged is in it.",
  },
  liquityFork: { position: "Trove", held: "collateral", owed: "debt", pricedBy: "the protocol's price feed" },
} satisfies Record<string, EventNouns>;

const says = (...sentences: (string | undefined)[]): ReceiptNote => ({ says: sentences.filter(Boolean).join(" ") });

export const eventNotes = ({ position, held, owed, pricedBy, owedIncludes }: EventNouns) => ({
  heldMoved: says(`How much ${held} this event added to the ${position}, or took out of it.`),
  owedMoved: says(`How much this event added to the ${position}'s ${owed}, or took off it.`, owedIncludes),
  heldLast: says(`The ${held} in the ${position} after the event before this one.`),
  owedLast: says(`What the ${position} owed after the event before this one.`),
  heldAfter: says(`The ${held} in the ${position} once this event was done.`),
  owedAfter: says(`What the ${position} owed once this event was done.`),
  price: says(`The price ${pricedBy} put on the ${held} at this event's block.`),
  heldUsd: says(`What the ${held} was worth at the price ${pricedBy} put on it at this event's block.`),
  /** What it holds over what it owes. */
  ratio: says(
    `What the ${held} was worth, as a share of the ${owed}, at the price ${pricedBy} put on it at this event's block.`,
  ),
  fee: says(`A fee this event charged once and added to the ${position}'s ${owed}.`),
  change: says("The figure after this event, less the figure before it."),
  changeAtPrice: says(
    "The figure after this event, less the figure before it, both at the price at this event's block.",
  ),
});
