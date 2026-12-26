// The position at a market note's moment (components/shared/note-pane.tsx),
// from the flow model the page holds: the balances at a day's close. A note
// stands between two of the position's events, and often on the later one's
// day; the close before that day is then the last one its moment shares.

import { flowMoment, type FlowMoment } from "@/lib/shared/flow-moment";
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

export function noteMoment(
  model: FlowModel | null,
  events: readonly FocusEvent[],
  { ts, since, live }: NoteWhen,
): { moment: FlowMoment } | { none: string } {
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
  return moment ? { moment } : { none: "The page holds no balance for that day." };
}
