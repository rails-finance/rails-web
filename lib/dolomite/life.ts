// A Dolomite account's last life as its overview tells it, from the page's
// Lifetime flows replay (lib/dolomite/flows.ts) and its lives
// (lib/dolomite/lives.ts): the interest it paid and earned and what
// liquidations seized within it, in dollars at each event's oracle price.
//
// Client-safe.

import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { DL, isDolomiteLiquidation, type DolomiteFlowReplay, type DolomiteReplayed } from "@/lib/dolomite/flows";
import { dolomiteLives } from "@/lib/dolomite/lives";
import { endedInLiquidation } from "@/lib/shared/ended-borrowing";
import type { FlowsRead } from "@/lib/shared/flows-read";
import { lifeTotals, type CTokenLife } from "@/lib/shared/ctoken-life";
import { DOLOMITE_POSITION_NOTES } from "@/lib/dolomite/receipt-notes";

/** The page's Lifetime flows, as `useDolomiteFlows` gives them. */
export interface DolomiteLifeFlows {
  read: FlowsRead;
  replay: DolomiteFlowReplay | null;
}

export interface DolomiteLifeRead {
  /** The last life; null until the whole history is read, or where no row
   *  left the account holding anything. */
  life: CTokenLife | null;
  /** When each liquidation of the account ran, over every life, oldest
   *  first; null until the whole history is read. */
  liquidations: { at: number }[] | null;
  /** The last row that moved a debt was a liquidation's; false until the
   *  whole history is read. */
  endedDebt: boolean;
}

/** One entry per transaction: a liquidation's debt and its seized collateral
 *  are two rows of one. */
function liquidationsIn(rows: readonly DolomiteReplayed[]): { at: number }[] {
  const byTx = new Map<string, { at: number }>();
  for (const { ev } of rows) if (isDolomiteLiquidation(ev.kind)) byTx.set(ev.tx, { at: ev.ts });
  return [...byTx.values()];
}

export function dolomiteLifeOf({ read, replay }: DolomiteLifeFlows): DolomiteLifeRead {
  if (read !== "done" || !replay) return { life: null, liquidations: null, endedDebt: false };
  const { replayed } = replay;
  const lives = dolomiteLives(replayed.map((r) => r.ev));
  const last = lives.at(-1);
  const liquidations = liquidationsIn(replayed);
  const endedDebt = endedInLiquidation(
    replayed,
    (r) => r.ev.before < 0 || r.ev.after < 0,
    (r) => isDolomiteLiquidation(r.ev.kind),
  );
  if (!last) return { life: null, liquidations, endedDebt };
  const rows = replayed.slice(last.first, last.last + 1);
  return {
    life: {
      from: last.from,
      to: last.to,
      reopened: lives.length > 1,
      borrowed: rows.some((r) => r.ev.before < 0 || r.ev.after < 0),
      ...lifeTotals(
        rows.map((r) => ({ ...r, ts: r.ev.ts })),
        { paid: DL.accrued, earned: DL.earned, seized: DL.seized },
      ),
      liquidations: liquidationsIn(rows).length,
    },
    liquidations,
    endedDebt,
  };
}

const prov = (words: ReceiptNote, summary: string, rule: string): Provenance => ({
  kind: "derived",
  via: "added up across the account's Lifetime flows replay, from its last start from nothing",
  words,
  summary,
  rule,
});

/** The overview's lifetime figures' receipts. */
export const DOLOMITE_LIFE_PROV = {
  paid: prov(
    DOLOMITE_POSITION_NOTES.lifePaid,
    "Interest paid. Each debt's growth between the account's events beyond what they moved, from its market's borrow index, in dollars at Dolomite's oracle price at each event, over every market, since the account last started from nothing.",
    "interest charged × the price at the event, added up",
  ),
  earned: prov(
    DOLOMITE_POSITION_NOTES.lifeEarned,
    "Interest earned. Each supply's growth between the account's events beyond what they moved, from its market's supply index, in dollars at Dolomite's oracle price at each event, over every market, since the account last started from nothing.",
    "interest earned × the price at the event, added up",
  ),
  seized: prov(
    DOLOMITE_POSITION_NOTES.lifeSeized,
    "Collateral seized. The supplies the account's liquidations took, in dollars at Dolomite's oracle price at each liquidation, over every market, since the account last started from nothing.",
    "each supply seized × the price at the liquidation, added up",
  ),
};
