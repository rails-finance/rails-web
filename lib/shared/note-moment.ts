// The position at a market note's moment (components/shared/note-pane.tsx),
// from the flow model the page holds: the balances at a day's close. A note
// stands between two of the position's events, and often on the later one's
// day; the close before that day is then the last one its moment shares.

import { flowMoment, type FlowMoment } from "@/lib/shared/flow-moment";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import type { FocusEvent } from "@/lib/shared/flow-focus";
import { DAY_MS, type FlowModel } from "@/lib/shared/flows-timeline";

const DAY_S = 86_400;
const dayOf = (ts: number) => Math.floor(ts / DAY_S);

/** When a note's change was, in unix seconds. */
export interface NoteWhen {
  /** Its moment; a run's last. */
  ts: number;
  /** A run's first. */
  from?: number;
  /** The position's event before it. */
  since?: number;
  /** It runs to now. */
  live?: boolean;
}

/** The day read, or why there is none. `noClose`: the day the note's moment
 *  falls to has no balance held, said short for the charts, whose figures
 *  there read "—" too. */
export type NoteMoment = { moment: FlowMoment } | { none: string; noClose?: string };

export function noteMoment(
  model: FlowModel | null,
  events: readonly FocusEvent[],
  { ts, since, live }: NoteWhen,
): NoteMoment {
  if (live) return { none: "The row “Up to date” states the position now." };
  if (!model) return { none: "The page holds no daily balances for this position." };
  const start = model.start / DAY_MS;
  const day = dayOf(ts);
  let on = day;
  if (model.eventDays.includes(day - start)) {
    const before = Math.max(since ?? 0, events.findLast((e) => e.ts < ts)?.ts ?? 0);
    if (dayOf(before) === day)
      return { none: "The position changed earlier that day, and the page holds its balances at each day’s close." };
    on = day - 1;
  }
  const moment = flowMoment(model, events as FocusEvent[], (on + 1) * DAY_S - 1, true);
  if (moment) return { moment };
  // A chart standing alone draws no balance.
  if (model.chartAlone) return { none: "The page holds no balance for that day." };
  const dayWord = `${shortDate(on * DAY_S)} ${shortDateYear(on * DAY_S)}`;
  return on - start >= model.liveStop
    ? {
        none: "That day has not closed yet, so the page holds no balance for it.",
        noClose: `no close yet for ${dayWord}`,
      }
    : { none: "The page holds no balance for that day.", noClose: `no balance held for ${dayWord}` };
}
