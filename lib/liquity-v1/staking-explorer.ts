// The description a Liquity V1 LQTY stake's event address gives the page.

import { formatDateLong } from "@/lib/date";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",

  description: (staker: string, day: string) =>
    `One transaction from the Liquity V1 LQTY stake of ${staker}, on ${day}.`,
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The page's metadata description, also read on the server. */
export function stEventPageDescription(staker: string, timestamp: number): string {
  return `${WORDS.description(short(staker), formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}
