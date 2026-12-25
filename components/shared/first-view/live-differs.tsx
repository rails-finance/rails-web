// The line under an overview's balances where the live read finds a side
// empty that the page still shows, or holds collateral the page's events do
// not show. The balances stay the events', as the history below them is; this
// says whose they are. One sentence for every family, built from what the
// family's live read says (`LiveSides`).

import type { ReactNode } from "react";

/** What the live read says of the two sides. A side it cannot speak for (an
 *  asset with no price, a head that is not collateral) is left out. */
export interface LiveSides {
  /** What was read, opening the sentence ("The Pool"). */
  reader: string;
  block: number;
  holds?: boolean;
  owes?: boolean;
}

/** `shown`: the sides the overview states a balance for. Null where the two
 *  agree. `stale`: a balance shown is one the read no longer finds. */
export function liveDiffers(
  live: LiveSides | null | undefined,
  shown: { holds: boolean; owes: boolean },
): { stale: boolean; line: ReactNode } | null {
  if (!live) return null;
  const block = live.block.toLocaleString("en-US");
  const gone = [
    ...(shown.holds && live.holds === false ? ["no collateral"] : []),
    ...(shown.owes && live.owes === false ? ["no debt"] : []),
  ];
  if (gone.length > 0)
    return {
      stale: true,
      line: `${live.reader} reads ${gone.join(" and ")} at block ${block}; the balances shown are from the last event we hold.`,
    };
  if (!shown.holds && live.holds === true)
    return {
      stale: false,
      line: `${live.reader} reads collateral at block ${block} that the events we hold do not show.`,
    };
  return null;
}
