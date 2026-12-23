// A Dolomite account's lives, from its rows (lib/dolomite/flows.ts): a life
// runs from the log that leaves an empty account holding something to the log
// that empties it, however soon the next starts (rails-ops
// reference/events-and-liquidations-across-protocols.md). The account is empty
// when every market's balance is zero, the index's test: a balance of any
// size keeps it open. The legs of one log count together, so a trade of the
// whole of one market for another empties nothing.
//
// Client-safe.

import type { Provenance } from "@/components/shared/provenance";
import { accountLifeRows, type AccountLifeRows } from "@/lib/aave-family/account-lives";
import {
  DL,
  isDolomiteLiquidation,
  type DolomiteFlowReplay,
  type DolomiteFlowRow,
  type DolomiteReplayed,
} from "@/lib/dolomite/flows";
import type { FlowsRead } from "@/lib/shared/flows-read";
import { lifeTotals, type CTokenLife } from "@/lib/shared/ctoken-life";

/** A row's log: its id is `action:txhash:logindex:leg`. */
const logOf = (id: string) => id.slice(0, Math.max(0, id.lastIndexOf(":"))) || id;

type LifeRow = Pick<DolomiteFlowRow, "id" | "ts" | "market" | "after">;

/** Each life, oldest first, with its rows' positions in `rows`, which ascend. */
export function dolomiteLives(rows: readonly LifeRow[]): AccountLifeRows[] {
  const held = new Map<string, number>();
  const logs: { timestamp: number; holds: boolean; first: number; last: number }[] = [];
  let log: string | null = null;
  for (const [i, r] of rows.entries()) {
    held.set(r.market, r.after);
    const holds = [...held.values()].some((b) => b !== 0);
    if (logOf(r.id) === log) Object.assign(logs[logs.length - 1], { holds, last: i });
    else logs.push({ timestamp: r.ts, holds, first: i, last: i });
    log = logOf(r.id);
  }
  return accountLifeRows(logs, 0).map((l) => ({ ...l, first: logs[l.first].first, last: logs[l.last].last }));
}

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
}

/** One entry per transaction: a liquidation's debt and its seized collateral
 *  are two rows of one. */
function liquidationsIn(rows: readonly DolomiteReplayed[]): { at: number }[] {
  const byTx = new Map<string, { at: number }>();
  for (const { ev } of rows) if (isDolomiteLiquidation(ev.kind)) byTx.set(ev.tx, { at: ev.ts });
  return [...byTx.values()];
}

export function dolomiteLifeOf({ read, replay }: DolomiteLifeFlows): DolomiteLifeRead {
  if (read !== "done" || !replay) return { life: null, liquidations: null };
  const { replayed } = replay;
  const lives = dolomiteLives(replayed.map((r) => r.ev));
  const last = lives.at(-1);
  const liquidations = liquidationsIn(replayed);
  if (!last) return { life: null, liquidations };
  const rows = replayed.slice(last.first, last.last + 1);
  return {
    life: {
      from: last.from,
      to: last.to,
      before: lives.slice(0, -1).map(({ from, to }) => ({ from, to })),
      borrowed: rows.some((r) => r.ev.before < 0 || r.ev.after < 0),
      ...lifeTotals(rows, { paid: DL.accrued, earned: DL.earned, seized: DL.seized }),
      liquidations: liquidationsIn(rows).length,
    },
    liquidations,
  };
}

const prov = (summary: string, formula: string): Provenance => ({
  kind: "derived",
  via: "added up across the account's Lifetime flows replay, from its last start from nothing",
  summary,
  formula,
});

/** The overview's lifetime figures' receipts. */
export const DOLOMITE_LIFE_PROV = {
  paid: prov(
    "Interest paid. Each debt's growth between the account's events beyond what they moved, from its market's borrow index, in dollars at Dolomite's oracle price at each event, over every market, since the account last started from nothing.",
    "Σ interest accrued × price at the event",
  ),
  earned: prov(
    "Interest earned. Each supply's growth between the account's events beyond what they moved, from its market's supply index, in dollars at Dolomite's oracle price at each event, over every market, since the account last started from nothing.",
    "Σ interest earned × price at the event",
  ),
  seized: prov(
    "Collateral seized. The supplies the account's liquidations took, in dollars at Dolomite's oracle price at each liquidation, over every market, since the account last started from nothing.",
    "Σ seized × price at the liquidation",
  ),
};
