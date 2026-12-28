"use client";

// The shell a PINNED ROW is drawn in: a header panel on the spine that opens
// to a body panel beneath it.
// ----------------------------------------------------------------------------
// Two row classes stand in it, and they are not the same kind of fact. A market
// note states something that happened to the MARKET while the account did
// nothing (components/shared/market-note-row.tsx). A live window states what
// moved ONE position between its own last touch and now
// (components/protocol/polaris/polaris-sp-loan-since-touch.tsx). Neither is an
// event, and neither is counted as one; what they share is the geometry.
//
// That geometry is EventCard's outer geometry, deliberately: the same
// `--card-pad`, the same `.spine-row` shell and spine cell, the same header-
// panel / body-panel surfaces and chevron, and the `bg-note` ground that reads
// as a different KIND of row before the glyph does. On a timeline (`seg`) the
// row is plain on the timeline's ground between hairlines, as an event's is.
// The node then lands on the same vertical line as the cards' own, which is
// the whole point of giving these rows a node at all.
//
// Beside a pane a note's row (`when`) is a card of the list: a press chooses it
// and the pane draws what it holds (note-pane.tsx). It is still no event.
//
// The shell owns the geometry, the disclosure control and its keyboard
// handling, and the row's own <ProvReceiptsScope>, so the provenance inspector
// can pin the figures inside it the way it pins a card's. The glyph, the
// header's content and the body are the caller's — the shell reads none of
// them.

import { useContext, useId, useLayoutEffect, useState, type ReactNode } from "react";

import { useTimelineScale } from "@/components/shared/activity-timeline";
import { DiscChevron, ExpandChevron } from "@/components/shared/expand-chevron";
import { useEventPane, useEventPaneState, type EventPane } from "@/components/shared/event-pane";
import { NotePane, NoteSeatContext, noteCard, noteRowData } from "@/components/shared/note-pane";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { SpineRowContext, type SpineRowSlot } from "@/components/shared/mobile-spine";
import { SpineColumn, type SpineColumnProps, type SpineIcon } from "@/components/shared/spine-column";
import { disclosureProps } from "@/components/shared/disclosure";
import { useRowTarget } from "@/components/shared/row-target";
import { utcDay } from "@/components/shared/flow-day-mark";
import type { NoteWhen } from "@/lib/shared/note-moment";

export interface NoteRowShellProps {
  /** The spine glyph this row's class wears. */
  icon: SpineIcon;
  /** The spine's last node. A row that sits BETWEEN two others is not, so it
   *  defaults false. */
  isLast?: boolean;
  /** The header control's accessible name. */
  label: string;
  /** How this row is found on the page: the attribute the wrapper carries and
   *  its value. The shell adds `<attr>-open` alongside it while the body is
   *  open, so a verifier can read both the row and its state. */
  /** `notes`: how many the card stands for, where its lines draw in the pane. */
  marker: { attr: string; value: string; notes?: number };
  /** The header panel's content — the marks and figures, laid out by the row.
   *  Sits in the padded flex row the chevron shares. */
  header: ReactNode;
  /** The body panel, mounted only while the row is open — like a card's. */
  children: ReactNode;
  /** The T1 shape (ui-jobs 399): `header` is the head's words, the chevron
   *  follows them as on an event row, and this stands at the right end (the
   *  date). The row draws no ⋮ and keeps its width, so the date lines up
   *  with the event rows' dates. Under 640px the row draws as an event row
   *  does (ui-jobs 403): the node and its flank on the spine, then one
   *  caption line, the words, the date and the chevron. Unset, the chevron
   *  stands at the right end. */
  meta?: ReactNode;
  /** The spine's rate flank, on a rate note; token rows under the node, on a
   *  row that moved a share into the position (ui-jobs 402); who acted, for
   *  the node's badge (the protocol where unset, ui-jobs 408). */
  spine?: Pick<
    SpineColumnProps,
    "rateSpan" | "rateMoves" | "rateTone" | "rateProv" | "tokens" | "actor" | "noteGlyph" | "pill" | "flankText"
  >;
  /** When a note's change was: beside a pane the row is then a card of the
   *  list. Unset on a row that is no note, which opens in place. */
  when?: NoteWhen;
  /** The note's words in the list; unset, `header`. */
  words?: ReactNode;
  /** The same over the pane, in the title's ink; unset, `words`. */
  title?: string;
  /** The note in the pane: its figures, its explanation and the "?" beside
   *  that. Unset, `children` stands as its figures. */
  inPane?: { figures: ReactNode; explain?: ReactNode; aside?: ReactNode };
}

export function NoteRowShell(props: NoteRowShellProps) {
  const pane = useEventPane();
  const seat = useContext(NoteSeatContext);
  // Who set it, in the row's name: the disc draws no badge.
  const { actor, rateTone } = props.spine ?? {};
  const by =
    actor === "governance" || rateTone === "governance" ? "governance" : rateTone === "formula" ? "the protocol" : null;
  const label = by ? `${props.label}, set by ${by}` : props.label;
  return pane && seat != null && props.when ? (
    <NoteCard {...props} name={label} when={props.when} pane={pane} seat={seat} />
  ) : (
    <NoteInRow {...props} label={label} />
  );
}

/** Beside a pane the row's word stands next to its drawing, so the drawing
 *  leaves no room for a caption under it. */
const BESIDE_WORDS: SpineRowSlot = { target: true, titled: true, byOwner: true };

/** A note's row as a card of the list beside the pane. */
function NoteCard({
  icon,
  isLast = false,
  label,
  name,
  marker,
  header,
  children,
  spine,
  when,
  words = header,
  title,
  inPane,
  pane,
  seat,
}: NoteRowShellProps & { name: string; when: NoteWhen; pane: EventPane; seat: number }) {
  const scale = useTimelineScale();
  const registry = useReceiptRegistry();
  const id = noteCard(marker.value);
  const chosen = useEventPaneState((s) => s.card === id);
  const choose = () => {
    pane.seekCard(id);
    pane.set({ open: true });
  };
  const target = useRowTarget(choose);
  // The scrubber's stop for it.
  const day = utcDay(when.live ? Date.now() / 1000 : when.ts);
  const from = when.from != null && !when.live ? utcDay(when.from) : day;
  const change = marker.attr === "data-protocol-change-row";
  const { ts, from: first, since, live } = when;
  useLayoutEffect(() => {
    const note = { card: id, day, from, when: { ts, from: first, since, live }, words: label, change };
    pane.set({ notes: [...pane.get().notes, note] });
    return () => pane.set({ notes: pane.get().notes.filter((n) => n !== note) });
  }, [pane, id, day, from, ts, first, since, live, label, change]);
  return (
    <ProvReceiptsScope registry={registry}>
      <div
        data-note-shell=""
        {...{ [marker.attr]: marker.value, [`${marker.attr}-open`]: chosen ? "" : undefined }}
        data-note-lines={marker.notes}
        data-anatomy="L7"
        className={`spine-row evt-row evt-row-target spine-seg pane-row relative ${scale.cardRounded}`}
        data-pane-card={id}
        data-pane-selected={chosen ? "" : undefined}
        data-prov-scope={id}
        data-note-seat={seat}
        {...noteRowData(when)}
        {...target}
      >
        <div className="spine-cell">
          <SpineRowContext.Provider value={BESIDE_WORDS}>
            <SpineColumn icon={icon} isLast={isLast} {...spine} />
          </SpineRowContext.Provider>
          {/* The keyboard's; the row takes the pointer. */}
          <button
            type="button"
            className="pointer-events-none absolute inset-0 z-20 rounded-xl"
            data-spine-toggle=""
            aria-label={name}
            aria-controls="event-pane-panel"
            aria-current={chosen ? "true" : undefined}
            onClick={choose}
          />
        </div>
        {/* A note's words are smaller on a phone: the margin centres them on the node. */}
        <div className="pane-row-title max-sm:mt-0.5" data-pane-title="">
          {words}
        </div>
      </div>
      {chosen && (
        <NotePane id={id} title={title ?? words} when={when} explain={inPane?.explain} aside={inPane?.aside}>
          {inPane?.figures ?? <div className="-mx-5">{children}</div>}
        </NotePane>
      )}
    </ProvReceiptsScope>
  );
}

function NoteInRow({ icon, isLast = false, label, marker, header, children, meta, spine }: NoteRowShellProps) {
  const scale = useTimelineScale();
  const registry = useReceiptRegistry();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  // Beside a pane the words start where an event row's do.
  const pane = useEventPane() != null;
  const toggle = () => setOpen((o) => !o);
  const rowClick = useRowTarget(toggle);

  // The T1 shape is a timeline row at both widths (`.spine-seg`, app/globals.css):
  // under 640px the spine cell stands with the node and its flank, and the
  // header draws as the caption over the cell's foot, as an event row's does.
  const seg = meta !== undefined;

  // Beside a pane the T1 shape is the list's row: the words in the title's
  // column at every width, and the body under them.
  if (seg && pane)
    return (
      <ProvReceiptsScope registry={registry}>
        <div
          data-note-shell=""
          {...{ [marker.attr]: marker.value, [`${marker.attr}-open`]: open ? "" : undefined }}
          data-anatomy="L7"
          className={`spine-row evt-row evt-row-target spine-seg pane-row relative ${scale.cardRounded}`}
          {...rowClick}
        >
          <div className="spine-cell">
            <SpineRowContext.Provider value={BESIDE_WORDS}>
              <SpineColumn icon={icon} isLast={isLast} {...spine} />
            </SpineRowContext.Provider>
          </div>
          <div
            className="group/evt disc-row disc-row-slow pane-row-title cursor-pointer max-sm:mt-0.5 outline-none"
            data-pane-title=""
            {...disclosureProps<HTMLDivElement>(open, panelId, toggle, "role")}
            aria-label={label}
          >
            <span className="min-w-0">{header}</span>
            {meta}
            <span className="inline-flex h-5 items-center" data-evt-head-chev="">
              <DiscChevron isOpen={open} />
            </span>
          </div>
          {open && (
            <div className="spine-content">
              <div
                id={panelId}
                // On a phone the body runs from the line to the row's end, so
                // the line stays clear beside it.
                className="spine-body cursor-auto max-sm:col-span-full! max-sm:mt-2 max-sm:pl-[calc(var(--spine-gutter)+var(--spine-flank-l)+var(--spine-pill-w,24px))]"
                data-row-body=""
              >
                {children}
              </div>
            </div>
          )}
        </div>
      </ProvReceiptsScope>
    );

  return (
    <ProvReceiptsScope registry={registry}>
      <div
        data-note-shell=""
        {...{ [marker.attr]: marker.value, [`${marker.attr}-open`]: open ? "" : undefined }}
        data-anatomy="L7"
        className={`spine-row${seg ? " spine-seg" : ""} relative cursor-pointer ${scale.cardRounded}`}
        // The whole row opens and closes the note, as an event card's does.
        {...rowClick}
      >
        <div className="spine-cell">
          <SpineColumn icon={icon} isLast={isLast} {...spine} />
        </div>
        <div className="spine-content">
          {/* ── Header panel — what the row states at rest ──────────────── */}
          <div
            className={`overflow-visible rounded-xl ${seg ? "spine-t1" : `bg-note ${open ? "rounded-b-none" : ""}`}`}
          >
            <div
              className={`group/evt cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-500${seg ? " disc-row disc-row-slow pointer-events-auto" : ""}`}
              {...disclosureProps<HTMLDivElement>(open, panelId, toggle, "role")}
              aria-label={label}
            >
              {seg ? (
                // From 640px: 56px tall, the marks row's height, so every note
                // row stands the same height whichever shape it is
                // (note-gap.tsx). Under it: the caption, centred on the spine
                // on the page's ground — the date alone, as an event row's
                // phone caption carries no words.
                <div
                  className={`flex min-h-14 flex-wrap items-center gap-1.5 pb-3 pl-5 pr-5 pt-4 max-sm:min-h-0 max-sm:justify-center max-sm:px-7 max-sm:pb-2.5 max-sm:pt-1.5 sm:pr-[52px]${meta === null ? " max-sm:hidden" : ""}`}
                >
                  <span
                    className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-xs leading-5 max-sm:flex-wrap max-sm:justify-center max-sm:px-2 sm:contents"
                    style={{ backgroundColor: "var(--spine-ground, var(--background))" }}
                    data-note-caption=""
                  >
                    <span className="contents max-sm:hidden">{header}</span>
                    <span className="inline-flex items-center self-center max-sm:hidden" data-evt-head-chev="">
                      <DiscChevron isOpen={open} />
                    </span>
                    {/* The date stays whole: under 640px the caption wraps
                        and the date drops to the next line in one piece
                        (ui-jobs 620). */}
                    <span className="contents max-sm:inline-flex max-sm:shrink-0 max-sm:whitespace-nowrap">{meta}</span>
                  </span>
                </div>
              ) : (
                <div className="relative flex items-start gap-2 evt-has-chev">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 pl-5 pt-4 pb-3">
                    {header}
                  </div>
                  <ExpandChevron
                    isOpen={open}
                    group="evt"
                    className="absolute right-0 top-0 mr-5 mt-[18px] sm:static"
                  />
                </div>
              )}
            </div>
          </div>

          {/* ── Body panel — mounted only while open, like a card's ─────── */}
          {open && (
            <div
              id={panelId}
              className={`cursor-auto rounded-b-xl${seg ? " spine-body max-sm:mt-2 max-sm:rounded-t-xl" : " bg-note"}`}
              data-row-body=""
            >
              {children}
            </div>
          )}
        </div>
      </div>
    </ProvReceiptsScope>
  );
}
