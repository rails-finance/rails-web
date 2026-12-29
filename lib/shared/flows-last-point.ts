// The Lifetime flows chart's last point, and what it rests on (ui-jobs 1269):
//   read       today's balances, read: "Today"
//   estimated  today's date, a balance worked out from its last event: "Today, estimated"
//   event      no balance of today was read: the last event's, at its date
//   closed     nothing is held after the last event: the close
// Every surface that names the last point takes its words here.

import { dayStart, holdsAtEnd, type FlowModel } from "@/lib/shared/flows-timeline";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";

const dayStamp = (tsSec: number) => `${shortDate(tsSec)} ${shortDateYear(tsSec)}`;

export type LastPointKind = "read" | "estimated" | "event" | "closed";

export function lastPointKind(m: FlowModel): LastPointKind {
  const held = m.daysOnly ? m.daysOnly.open === true : holdsAtEnd(m);
  return held ? m.lastRests : "closed";
}

/** The day the chart ends on where that is not today: the close, or the last
 *  event whose balances stand for the ones not read. */
export function endStop(m: FlowModel): number | null {
  const kind = lastPointKind(m);
  return kind === "closed" || kind === "event" ? m.lastDay : null;
}

export interface LastPointWords {
  kind: LastPointKind;
  /** The axis's end: "Today", "26 Oct '25". */
  end: string;
  /** The cursor's word: "Today", "Close", "As of 26 Oct '25". */
  word: string;
  /** The readout's date. */
  date: string;
  /** The slider's value for a screen reader. */
  value: string;
  /** In a receipt: "now", "the close on …". */
  when: string;
  /** After a segment's name: "today (…)", "at close, …". */
  at: string;
  /** What the step past the last event goes to. */
  step: string;
  /** The Key's name for the bars' dashed outline. */
  outline: string;
  /** The panel's heading over the figures of the timeline's row for today. */
  reading: string;
}

export function lastPointWords(m: FlowModel, nowSec: number): LastPointWords {
  const kind = lastPointKind(m);
  const day = dayStamp(dayStart(m, m.lastDay));
  if (kind === "closed")
    return {
      kind,
      end: day,
      word: m.words.close ?? "Close",
      date: `${m.words.close ?? "At close"}, ${day}`,
      value: `${m.words.close ?? "At close"}, ${day}`,
      when: `the close on ${day}`,
      at: `${m.words.close?.toLowerCase() ?? "at close"}, ${day}`,
      step: "the close",
      outline: "Length at close",
      reading: "At close",
    };
  if (kind === "event")
    return {
      kind,
      end: day,
      word: `As of ${day}`,
      date: `As of ${day}`,
      value: `As of ${day}`,
      when: `the last event on ${day}`,
      at: `as of ${day}`,
      step: "the last event",
      outline: "Length at the last event",
      reading: "At the last event",
    };
  const est = kind === "estimated" ? ", estimated" : "";
  return {
    kind,
    end: `Today${est}`,
    word: `Today${est}`,
    date: `${m.words.live ?? "Today"}${est}`,
    value: `${m.words.live ?? "At the latest block's price"}${est}`,
    when: "now",
    at: `today (${dayStamp(nowSec)})${est}`,
    step: "today",
    outline: est ? "Today's estimated length" : "Today's length",
    reading: est ? "Estimated from the last event" : "Latest reading",
  };
}
