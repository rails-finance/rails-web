"use client";

// A market note chosen on a timeline beside a pane (note-row-shell.tsx): its
// words, its figures and its explanation in the pane's slots, as an event's
// are (event-card.tsx), and under them the position's balances at that moment,
// from the page's flow model. The note reads nothing.

import { createContext, useMemo, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { dayStamp } from "@/components/shared/flow-day-mark";
import { useEventPaneState, useFigureTab, useHeldFigures } from "@/components/shared/event-pane";
import { PartFault } from "@/components/shared/part-fault";
import { EventExplanation } from "@/components/shared/event-explanation";
import { SheetTopline } from "@/components/shared/event-sheet-topline";
import { useFlowFocus, useFlowModelPending } from "@/components/shared/flow-focus-context";
import { useMomentSheet } from "@/components/shared/flow-moment-card";
import { momentWords } from "@/lib/shared/format-event";
import { noteMoment, type NoteWhen } from "@/lib/shared/note-moment";
import type { FigurePart } from "@/lib/shared/figure-tabs";
import type { FlowMoment } from "@/lib/shared/flow-moment";
import type { FlowModel } from "@/lib/shared/flows-timeline";

/** The list row a gap's notes stand under, by its index; -1 for the notes over
 *  the newest row. Null where the notes open in their rows: with no pane, and
 *  over a list whose events a filter hides, which chooses no row. */
export const NoteSeatContext = createContext<number | null>(null);

/** The card a note's row is in the pane's list. */
export const noteCard = (id: string) => `note:${id}`;

const NO_PARTS: readonly FigurePart[] = [];
const LABEL = "text-sm text-rb-500";

export function NotePane({
  id,
  title,
  when,
  explain,
  aside,
  children,
}: {
  id: string;
  title: ReactNode;
  when: NoteWhen;
  explain?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const slots = useEventPaneState((s) => s.slots);
  const tab = useFigureTab();
  useHeldFigures(NO_PARTS);
  const body = (part: string, slot: HTMLElement | null | undefined, node: ReactNode) =>
    slot &&
    createPortal(
      <div data-prov-scope={id} data-pane-body={id}>
        <PartFault part={`market note ${part}`} on={[id, children, explain]}>
          {node}
        </PartFault>
      </div>,
      slot,
    );
  return (
    <>
      {slots.title && createPortal(title, slots.title)}
      {(tab == null || tab === "overview") &&
        body(
          "figures",
          slots.figures,
          <div className="space-y-6" data-note-pane="">
            {children}
            <NoteStanding when={when} />
          </div>,
        )}
      {explain &&
        body(
          "explanation",
          slots.explanation,
          <EventExplanation aside={aside} when={when.live ? null : momentWords(when.from ?? when.ts, when.ts)}>
            {explain}
          </EventExplanation>,
        )}
    </>
  );
}

/** What the position held at the note's moment. */
function NoteStanding({ when }: { when: NoteWhen }) {
  const focus = useFlowFocus();
  const waiting = useFlowModelPending();
  const risk = useEventPaneState((s) => s.figureParts?.includes("risk") ?? false);
  const { ts, since, live } = when;
  const model = focus?.model ?? null;
  const events = focus?.events;
  const at = useMemo(() => noteMoment(model, events ?? [], { ts, since, live }), [model, events, ts, since, live]);
  return (
    <section className="space-y-3 border-t border-edge-raised pt-5" data-note-standing="">
      {"moment" in at && model ? (
        <>
          <h4 className={LABEL}>Position at the close of {dayStamp(at.moment.day * 86_400)}</h4>
          <Balances moment={at.moment} model={model} />
        </>
      ) : (
        <NotHeld label="Position at that moment">
          {waiting ? "Reading the daily balances…" : "none" in at ? at.none : null}
        </NotHeld>
      )}
      {risk && !live && (
        <NotHeld label="Risk and limits">The page reads these at the position’s events and today.</NotHeld>
      )}
    </section>
  );
}

function NotHeld({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div data-note-not-held="" data-prov-exempt="">
      <div className={LABEL}>{label}</div>
      <div className="mt-0.5 text-sm text-rb-500">
        <span className="text-foreground">—</span> {children}
      </div>
    </div>
  );
}

function Balances({ moment, model }: { moment: FlowMoment; model: FlowModel }) {
  return <SheetTopline sheet={useMomentSheet(moment, model)} />;
}

/** A note's moment as its row carries it for the list. */
export const noteRowData = ({ ts, from, since, live }: NoteWhen) => ({
  "data-note-at": live ? "" : ts,
  "data-note-from": live ? since : from,
});
