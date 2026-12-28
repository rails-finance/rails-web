// The explorer kit's per-family contracts (rails-ops TO-DO-ui-jobs 307): a
// shared unit reads one typed contract, and a family supplies the data and
// the words, never which parts exist. `ExplorerAdapter` collects a family's
// contracts, one field per unit; a new unit is a new required field, so the
// build fails until every family fills it. Each family's adapter is
// `lib/<family>/explorer.ts`. The event page (ui-jobs 236) is the first unit.

import type { ReactNode } from "react";
import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import type { EventTitle } from "@/lib/shared/event-title";
import type { Feature } from "@/lib/shared/feature-off";

/** One row of the event page's facts table: what the card does not show. */
export interface EventPageFact {
  /** The row's name in the DOM (`data-fact`). */
  key: string;
  label: string;
  /** The text the cell shows. */
  value: string;
  /** The full value, for the cell's tooltip and the copy button. */
  full?: string;
  /** Monospace, truncated to the column (an id or an address). */
  mono?: boolean;
  /** The copy button's words; unset, the row has no button. */
  copy?: string;
  /** Where the value links (the holder's listing). */
  href?: string;
}

/** The event page's shell (`EventPageContext`): the side column's contract
 *  and the page's h1. The card draws the column in page mode where the shell
 *  provides it. */
export interface EventPageShell {
  contract: EventPageContract;
  title: ReactNode;
  /** The event's time (unix seconds), the facts table's Time row. */
  timestamp: number;
}

/** What the shell knows of the page's event (`ChainTruthTimeline`'s pinned
 *  route): the event, its place and its neighbours' links. A family's
 *  `eventPage` input extends it with the family's data. */
export interface EventPageSlot {
  event: BaseActivityEvent;
  /** 1-based, the timeline's number. */
  n: number;
  total: number;
  previousHref: string | null;
  nextHref: string | null;
  timelineHref: string;
}

/** What the event page's side column draws (`components/shared/event-page-aside.tsx`). */
export interface EventPageContract {
  /** The event's heading in words: the browser title's last words. It spells
   *  `title` out (`eventTitleWords`), so the h1 and the tab agree. */
  heading: string;
  /** The page's h1: the kind word and the event's main amounts, drawn with
   *  their token icons; no amounts where the event moves none. "head" where the
   *  route draws it from the card's head row (Liquity V2's own title form). */
  title: EventTitle | "head";
  /** The family's rows (the market, the account, its holder), above the
   *  shared rows (event n of N, block, transaction). */
  facts: EventPageFact[];
  /** 1-based, the timeline's number. */
  n: number;
  total: number;
  blockNumber: number;
  txHash: string;
  /** The event's id: the card's `data-prov-scope`. */
  eventId: string;
  /** Null at the first or last event. */
  previousHref: string | null;
  nextHref: string | null;
  /** The position page's `?at=` landing. */
  timelineHref: string;
  /** The page's metadata description. */
  description: string;
  /** The event's place is not read yet (CoW's trade page, ui-jobs 988): the
   *  column draws no "Event n of N" row and the card no previous and next
   *  arrows. `n`, `total` and the two hrefs are then not drawn. */
  unplaced?: true;
  /** The event's neighbours are read and its number is not (CoW's trade page past the heavy gate, ui-jobs 988):
   *  the card keeps its previous and next arrows and the column draws no "Event n of N" row. */
  unnumbered?: true;
  /** The "Event n of N" row's word where the family names its events its own way ("Trade", ui-jobs 988). */
  eventWord?: string;
}

/** A family's contracts, one per shared unit. `I` is what the family's
 *  event page loads. */
export interface ExplorerAdapter<I> {
  eventPage: (input: I) => EventPageContract;
  /** Copy for LLM and View as Markdown on the event page: "card" where the
   *  family's card provides the build (`EventMarkdownContext`) and the
   *  event's `.md` route serves it (S140); "copy" where the card alone makes
   *  the text, so there is no View as Markdown; `{ off }` where the family has
   *  none yet, `{ none }` where the surface has none by design (row 3.80),
   *  each with why. */
  eventMarkdown: Feature<"card" | "copy">;
}
