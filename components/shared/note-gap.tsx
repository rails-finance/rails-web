"use client";

// The market notes in one gap of the timeline, each drawn as its collapsed row
// (Miles, 20 Oct 2026, ui-jobs 399: the collapsed row is the view; a bare
// marker with a blank right side is not). The row's node is the note
// glyph, its chevron opens its panel, or a group's lines, in place.
//
// What a gap holds: a note, the head slot's live notes as one card, a run of
// same-kind rate notes as one group row (`noteRuns`, lib/shared/market-note.ts),
// Polaris's PSM trades between two touches as one row (ui-jobs 402), or a
// Liquity V2 deposit's liquidations between two touches as one row.
// A note stays a note: these rows sit beside the event rows and are counted
// in nothing. The "Market notes" switch in Display hides them all.
//
// Below 640px a rate note or a run draws as an event row does, its node and
// pill on the spine and its words as the caption under them (ui-jobs 403).
// Any other row's spine cell is hidden there (app/globals.css, `.spine-row`),
// so the gap draws the node on the line above that card.

import { useMemo, type CSSProperties } from "react";

import {
  LiveNoteGroupRow,
  MarketNoteRow,
  noteActor,
  noteGlyphOf,
  noteSpine,
  NoteRunRow,
} from "@/components/shared/market-note-row";
import { useEventPane } from "@/components/shared/event-pane";
import { NoteSeatContext } from "@/components/shared/note-pane";
import { PolarisPsmGapRow } from "@/components/protocol/polaris/polaris-psm-gap-row";
import { isPsmGapNote } from "@/lib/polaris/psm-gap";
import { LiquityV2DepositLiquidationsRow } from "@/components/protocol/liquity/sp-liquidations";
import { isSpLiquidationsNote } from "@/lib/liquity-v2/sp-liquidations";
import { ProtocolChangeRow } from "@/components/shared/protocol-change-row";
import {
  isProtocolChangeGroup,
  isProtocolChangeNote,
  protocolChangeGroup,
  type ProtocolChangeGroup,
  type ProtocolChangeNote,
} from "@/lib/shared/protocol-change-note";
import { PulsingDot, SpineColumn, type SpineTip } from "@/components/shared/spine-column";
import {
  isLiveNoteGroup,
  isNoteRun,
  noteRuns,
  noteStatedTime,
  type LiveNoteGroup,
  type MarketNote,
  type NoteRun,
} from "@/lib/shared/market-note";
import { SPINE_CELL_FOOT, SPINE_CELL_TOP } from "@/lib/shared/spine-metrics";

/** What a gap holds: a note, the head slot's live notes as one card, a run
 *  of rate notes as one group row, or a protocol change (ui-jobs 448). */
export type GapItem = MarketNote | LiveNoteGroup | NoteRun | ProtocolChangeNote | ProtocolChangeGroup;

/** A gap's items with each run of same-kind rate notes as one `NoteRun` and
 *  the protocol changes standing together as one row. */
function withRuns(items: readonly GapItem[]): GapItem[] {
  const out: GapItem[] = [];
  let pending: MarketNote[] = [];
  let changes: ProtocolChangeNote[] = [];
  const flush = () => {
    out.push(...noteRuns(pending), ...(changes.length ? [protocolChangeGroup(changes)] : []));
    pending = [];
    changes = [];
  };
  for (const item of items) {
    if (isProtocolChangeNote(item)) {
      if (pending.length) flush();
      changes.push(item);
    } else if (isProtocolChangeGroup(item) || isLiveNoteGroup(item) || isNoteRun(item)) {
      flush();
      out.push(item);
    } else {
      if (changes.length) flush();
      pending.push(item);
    }
  }
  flush();
  return out;
}

/** Newest first: notes that end at one event stand by when their rates moved. */
const byMoment = (items: readonly GapItem[]): GapItem[] =>
  [...items].sort((a, b) =>
    isRateStep(a) && isRateStep(b) && a.to.block === b.to.block ? noteStatedTime(b) - noteStatedTime(a) : 0,
  );
const isRateStep = (n: GapItem): n is Extract<MarketNote, { kind: "rate-step" }> =>
  "kind" in n && n.kind === "rate-step";

/** A note row's height at rest from 640px: the header panel (the spine
 *  column's top padding, a 28px line, its bottom padding) inside the row's
 *  padding either side. The head slot reserves it while the live notes load. */
const NOTE_LINE = 28;
const NOTE_HEADER = SPINE_CELL_TOP + NOTE_LINE + SPINE_CELL_FOOT;
export const noteRowHeight = (cardPad: number) => 2 * cardPad + NOTE_HEADER;

/** The spine's x in a row from 640px: the centre of the 2/5 column inside the
 *  row's `--card-pad`. */
export const SPINE_X = "calc(var(--card-pad) + var(--spine-node-x))";

/** The row's node on a phone, where the row's spine cell is hidden: the
 *  note glyph on the line. A rate note and a run are timeline rows at
 *  both widths (`NoteRowShell`'s T1 shape), whose own cell stands on a phone,
 *  so they take none. */
function PhoneNode({ item }: { item: GapItem }) {
  if (isProtocolChangeNote(item) || isProtocolChangeGroup(item)) return null;
  if (!isLiveNoteGroup(item) && (noteSpine(item) || isPsmGapNote(item) || isSpLiquidationsNote(item))) return null;
  return (
    <div aria-hidden className="pb-1 pt-2 sm:hidden" data-note-phone-node="">
      <SpineColumn icon="market" isLast={false} tip={null} bare actor={noteActor(item)} noteGlyph={noteGlyphOf(item)} />
    </div>
  );
}

/** The notes in one gap, each as its collapsed row. `head` is the slot above
 *  the newest row: `tip` draws the tip's dot above the first. */
export function NoteGap({
  notes: given,
  datePrefixFor,
  head,
  seat = null,
}: {
  notes: GapItem[];
  datePrefixFor: (note: MarketNote) => string | null;
  head?: { tip: SpineTip | null };
  /** The row the notes stand under, by its index (-1: over the newest), where
   *  the list beside the pane holds them (note-pane.tsx). */
  seat?: number | null;
}) {
  const pane = useEventPane();
  const cards = pane != null && !pane.still && seat != null;
  const notes = useMemo(() => withRuns(byMoment(given)), [given]);
  const tip = head?.tip ?? null;
  return (
    <NoteSeatContext.Provider value={cards ? seat : null}>
      <div
        data-note-gap={head ? "head" : ""}
        data-anatomy={head ? "L5" : "L7"}
        className="relative flex flex-col gap-2"
        style={{ "--spine-x": SPINE_X, paddingTop: tip ? 22 : 0 } as CSSProperties}
      >
        {tip && (
          <div
            aria-hidden
            className="absolute left-[var(--spine-phone-x)] top-0 z-20 -translate-x-1/2 sm:left-[var(--spine-x)]"
          >
            <PulsingDot side={tip} />
          </div>
        )}
        {notes.map((item) => (
          <div key={item.id} data-note-item={item.id}>
            {!cards && <PhoneNode item={item} />}
            {isProtocolChangeGroup(item) ? (
              <ProtocolChangeRow group={item} />
            ) : isProtocolChangeNote(item) ? (
              <ProtocolChangeRow group={protocolChangeGroup([item])} />
            ) : isLiveNoteGroup(item) ? (
              <LiveNoteGroupRow group={item} />
            ) : isNoteRun(item) ? (
              <NoteRunRow run={item} />
            ) : isPsmGapNote(item) ? (
              <PolarisPsmGapRow note={item} />
            ) : isSpLiquidationsNote(item) ? (
              <LiquityV2DepositLiquidationsRow note={item} />
            ) : (
              <MarketNoteRow note={item} datePrefix={datePrefixFor(item)} />
            )}
          </div>
        ))}
      </div>
    </NoteSeatContext.Provider>
  );
}
