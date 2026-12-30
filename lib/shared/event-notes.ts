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
  fx: { position: "position", held: "collateral", owed: "debt", pricedBy: "the pool's oracle" },
  fluid: { position: "position", held: "collateral", owed: "debt", pricedBy: "the vault's oracle" },
  frankencoin: { position: "position", held: "collateral", owed: "debt", pricedBy: "the owner" },
  liquity: { position: "Trove", held: "collateral", owed: "debt", pricedBy: "Liquity" },
  aaveFamily: { position: "position", held: "asset", owed: "debt", pricedBy: "the Pool's oracle" },
  comet: { position: "account", held: "collateral", owed: "debt", pricedBy: "the market's price feed" },
  morpho: { position: "position", held: "collateral", owed: "debt", pricedBy: "the market's oracle" },
  liquityFork: { position: "Trove", held: "collateral", owed: "debt", pricedBy: "the protocol's price feed" },
  llamalend: { position: "position", held: "collateral", owed: "debt", pricedBy: "the market's oracle" },
  dolomite: { position: "account", held: "asset", owed: "debt", pricedBy: "Dolomite's oracle" },
  makerdao: { position: "vault", held: "collateral", owed: "debt", pricedBy: "MakerDAO" },
  polaris: { position: "position", held: "collateral", owed: "debt", pricedBy: "the market's price feed" },
  polarisLoan: { position: "loan", held: "fpETH", owed: "debt", pricedBy: "the bonding curve" },
} satisfies Record<string, EventNouns>;

const says = (sentence: string, ofBlock?: string): ReceiptNote => ({ says: sentence, ...(ofBlock ? { ofBlock } : {}) });

/** The sentences in any nouns: for the test, which reads them in a made-up family's. */
export const eventSentences = ({ position, held, owed, pricedBy }: EventNouns) => ({
  heldMoved: says(`The ${held} this event added to the ${position}, or took out of it.`),
  owedMoved: says(`How much this event added to the ${position}'s ${owed}, or took off it.`),
  heldLast: says(`The ${held} in the ${position} after the event before this one.`),
  owedLast: says(`The ${owed} on the ${position} after the event before this one.`),
  heldAfter: says(
    `The ${held} in the ${position} once this event was done.`,
    `The ${held} in the ${position} at the end of this block.`,
  ),
  owedAfter: says(
    `The ${owed} on the ${position} once this event was done.`,
    `The ${owed} on the ${position} at the end of this block.`,
  ),
  // These two are for a position that holds one asset. A family whose positions
  // hold several writes its own.
  price: says(`The price ${pricedBy} put on the ${held} at this event's block.`),
  heldUsd: says(`What the ${held} was worth at the price ${pricedBy} put on it at this event's block.`),
  change: says("The figure after this event, less the figure before it."),
  changeAtPrice: says(
    "The figure after this event, less the figure before it, both at the price at this event's block.",
  ),
});

/** What more a position could borrow, where the figure stops at zero. */
export const BORROWABLE_NOTE = says(
  "How much more the position could borrow after this event. It is zero where the debt is at the limit or past it.",
);

/** The sentences in a family's nouns. */
export const eventNotes = (family: keyof typeof EVENT_NOUNS) => eventSentences(EVENT_NOUNS[family]);

type Side = "supply" | "debt";
type When = "before" | "after";
type Step = "event" | "transaction";

const at = (when: When, step: Step) => (when === "before" ? `just before this ${step}` : `once this ${step} was done`);

/** A sentence about the time after an event, with the one for the end of its block. */
const either = (when: When, step: Step, sentence: (at: string) => string): ReceiptNote =>
  says(sentence(at(when, step)), when === "after" ? sentence("at the end of this block") : undefined);

/** One asset's balance either side of an event, or of the whole transaction,
 *  where interest builds on it. `position`: the family's noun. */
export const balanceNote = (side: Side, when: When, step: Step, position = "position"): ReceiptNote =>
  either(
    when,
    step,
    (then) =>
      `What the ${position} ${side === "supply" ? "supplied" : "owed"} of this asset ${then}, with the interest ${side === "supply" ? "earned" : "charged"} up to then.`,
  );

/** The same from the amounts the events moved, where no index is held. */
export const principalNote = (side: Side, when: When, position = "position"): ReceiptNote =>
  says(
    `What the ${position} ${
      side === "supply"
        ? "had put into this supply, less what had left it,"
        : "had borrowed of this asset, less what had been cleared,"
    } ${when === "before" ? "before this event" : "once this event was done"}. Interest is not in it.`,
  );

/** The most of one asset a position that has ended held or owed. */
export const peakNotes = (position: string) => ({
  supplied: says(
    `The most of this asset the ${position} supplied, taken after each of its events, with the interest up to then.`,
  ),
  owed: says(
    `The most of this asset the ${position} owed, taken after each of its events, with the interest up to then.`,
  ),
});

/** A peak's words where it counts from the position's last opening. */
export const sinceOpened = (note: ReceiptNote): ReceiptNote => ({
  ...note,
  says: note.says.replace(", taken after", " since it was last opened, taken after"),
});

/** What a position's last life added up to, in dollars. */
export const lifeNotes = (position: string) => ({
  lifePaid: says(
    `The interest charged between one event and the next since the ${position} last started from nothing, each part at the price at the event that ended it.`,
  ),
  lifeEarned: says(
    `The interest earned between one event and the next since the ${position} last started from nothing, each part at the price at the event that ended it.`,
  ),
  lifeSeized: says(
    `The collateral that liquidations took since the ${position} last started from nothing, each at the price at that liquidation.`,
  ),
});

/** What a whole side was worth around an event, where its assets' prices were
 *  not all read at one block, so that each row names its own. */
export const sideWorthNote = (side: Side, when: When | "last", step: Step): ReceiptNote =>
  says(
    `What the ${side === "supply" ? "supplies were" : "debt was"} worth ${
      when === "last" ? `after the ${step} before this one` : at(when, step)
    }, each ${side === "supply" ? "" : "asset "}at the price in its row.`,
  );

/** `sideWorthNote`'s moment by the words a sheet's totals name it with. */
export const SIDE_WORTH_WHEN: Readonly<Record<string, When | "last">> = {
  "before this event": "before",
  "after this event": "after",
  "at the last event": "last",
};

/** A total's words where it leaves assets out for want of a price. */
export const leavesOutUnpriced = (note: ReceiptNote): ReceiptNote => ({
  ...note,
  says: `${note.says} An asset with no price is not in it.`,
});

/** An amount's dollars at such a price. */
export const ROW_PRICE_NOTES = {
  moved: says("What the amount that moved was worth, at the price in its row."),
  held: says("What the balance was worth, at the price in its row."),
  interest: says("What that interest was worth, at the price in its row."),
  interestAll: says(
    "What all the interest since the transaction before this one was worth, each asset at the price in its row.",
  ),
};

/** A figure beside or across a position's events that no protocol's nouns
 *  enter: an amount at the page's latest price, and what the prices did. */
export const PRICE_NOTES = {
  atRead: says("The price of the collateral, as Rails last read it."),
  atEnd: says("The price of the collateral in the block of the event that ended the position."),
  atLatest: says("What the amount at this event is worth at the latest price."),
  allAtLatest: says("What the amounts at this event are worth, each at its latest price, added up."),
  changeAtLatest: says("The figure after this event, less the figure before it, both at the latest prices."),
  marketMove: says(
    "What the change in prices did between the event before this one and this one: this side's worth just before this event, less its worth after the event before.",
  ),
  marketMoveInterest: says(
    "What the change in prices did between the event before this one and this one: this side's worth just before this event, less its worth after the event before and the interest since.",
  ),
  groupMove: says(
    "What the change in prices did across these events: what the side was worth after the last of them, less its worth before the first and what the events moved.",
  ),
  groupMoveInterest: says(
    "What the change in prices did across these events: what the side was worth after the last of them, less its worth before the first, what the events moved and the interest between them.",
  ),
};

/** A row of the vaults that supply a market. */
export const VAULT_SUPPLY_NOTES = {
  amount: says("What this vault has supplied here, on behalf of everyone who deposited in it."),
  curator: says("The account that chooses where the vault's deposits go."),
  owner: says("The account that owns the vault, and can change how it is run."),
};
