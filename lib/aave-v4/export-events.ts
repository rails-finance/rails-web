// What an Aave V4 position's copy carries of its page (lib/aave-v4/spoke-to-markdown.ts;
// ui-jobs 1244): the overview as drawn, and the newest events in the page's
// sentences, from the rows and the health reads the page holds.

import { aaveV4EventProse, aaveV4ExplanationRuns, aaveV4OtherOwner, type AaveV4Event } from "@/lib/aave-v4/event-prose";
import { aaveV4T1Kind } from "@/lib/aave-v4/event-label";
import { aaveV4PositionOwner } from "@/lib/aave-v4/other-owner";
import { healthPairOf, heldHealthFactorAround } from "@/lib/aave-v4/use-health-factor-around";
import type { AaveV4ExportPage } from "@/lib/aave-v4/spoke-to-markdown";
import { EXPORT_SENTENCE_EVENTS, type ExportedEvent } from "@/lib/shared/export-sentences";
import type { TellEvent } from "@/lib/shared/export-page";
import { overviewMarkdown, overviewNotes } from "@/lib/shared/overview-markdown";
import { underOverview } from "@/lib/shared/page-text";
import { shortAddr } from "@/lib/shared/format-event";
import { isAaveV4Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** The timeline as the page holds it. */
export interface AaveV4HeldTimeline {
  /** The rows the timeline draws, oldest first: a swap is one. */
  rows: BaseActivityEvent[];
  numberOf: (e: BaseActivityEvent) => number;
  siblings: ReadonlyMap<string, AaveV4Event[]>;
  previousRates: ReadonlyMap<string, number>;
  /** Null where the page holds part of the history. */
  debtLifeInterest: ReadonlyMap<string, number> | null;
}

/** The event's word on the timeline, naming the account where it moved another's position. */
function titleOf(e: AaveV4Event): string {
  const other = aaveV4OtherOwner(e);
  return `${aaveV4T1Kind(e.context.data)}${other ? ` · for ${shortAddr(other)}` : ""}`;
}

/** One of the timeline's rows in the page's sentences, for its copy and the position's. */
export const tellAaveV4Event =
  (tl: Omit<AaveV4HeldTimeline, "rows" | "numberOf">): TellEvent =>
  (row) => {
    if (!isAaveV4Event(row)) return null;
    const event = row as AaveV4Event;
    const ctx = event.context.data;
    // A collateral switch's card asks for no health factor.
    const owner = ctx.eventType === "collateral_toggle" ? undefined : aaveV4PositionOwner(ctx, event.wallet);
    const read = heldHealthFactorAround(ctx.spokeAddress, owner, event.blockNumber, ctx.reserveSymbol, ctx.reserveId);
    const prose = aaveV4EventProse({
      ctx,
      siblings: tl.siblings.get(event.txHash ?? "") ?? [event],
      self: event,
      hf: healthPairOf(read, ctx.reserveId),
      previousRate: tl.previousRates.get(event.id),
      debtLifeInterest: tl.debtLifeInterest?.get(event.id),
    });
    return {
      title: titleOf(event),
      sentences: aaveV4ExplanationRuns(prose).flatMap((run) => run.sentences.map((s) => s.text)),
      notLoaded: owner != null && read.status !== "ok",
    };
  };

/** The newest `EXPORT_SENTENCE_EVENTS` of the timeline's rows. */
export function aaveV4ExportEvents(tl: AaveV4HeldTimeline): ExportedEvent[] {
  const tell = tellAaveV4Event(tl);
  return tl.rows.slice(-EXPORT_SENTENCE_EVENTS).map((row): ExportedEvent => {
    const said = tell(row, new Set()) ?? { title: row.actionLabel, sentences: null };
    return { n: tl.numberOf(row), timestamp: row.timestamp, ...said };
  });
}

/** What the page says and holds, read at the press. `older`: the events before
 *  the rows, null where they are not counted. */
export function aaveV4ExportPage(tl: AaveV4HeldTimeline, older: number | null): AaveV4ExportPage {
  const drawn = document.querySelector("[data-first-view-stack]");
  const { origin, pathname } = window.location;
  return {
    url: `${origin}${pathname}`,
    overview: overviewMarkdown(drawn) ?? [],
    more: underOverview(drawn),
    notes: overviewNotes(drawn),
    rows: tl.rows,
    totalEvents: older == null ? null : tl.rows.length + older,
    numberOf: tl.numberOf,
    titleOf,
    movesAnother: (e) => aaveV4OtherOwner(e) != null,
    told: aaveV4ExportEvents(tl),
  };
}
