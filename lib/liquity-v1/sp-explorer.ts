// The description a Liquity V1 Stability Pool deposit's event address gives the
// page.

import { formatDateLong } from "@/lib/date";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",

  description: (depositor: string, day: string) =>
    `One transaction from the Liquity V1 Stability Pool deposit of ${depositor}, on ${day}.`,
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The page's metadata description, also read on the server. */
export function spEventPageDescription(depositor: string, timestamp: number): string {
  return `${WORDS.description(short(depositor), formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}
