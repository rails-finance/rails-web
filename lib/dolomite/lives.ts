// A Dolomite account's lives, from its rows: a life runs from the log that
// leaves an empty account holding something to the log that empties it, however
// soon the next starts (rails-ops
// reference/events-and-liquidations-across-protocols.md). The account is empty
// when every market's balance is zero, the index's test: a balance of any
// size keeps it open. The legs of one log count together, so a trade of the
// whole of one market for another empties nothing.
//
// Client-safe.

import { accountLifeRows, type AccountLifeRows } from "@/lib/aave-family/account-lives";

/** A row's log: its id is `action:txhash:logindex:leg`. */
export const dolomiteLogOf = (id: string): string => id.slice(0, Math.max(0, id.lastIndexOf(":"))) || id;

/** One leg of a log: `after`, the market's balance after it, in par or tokens. */
export interface DolomiteLifeRow {
  id: string;
  ts: number;
  market: string;
  after: number;
}

/** Each log, with its rows' positions and whether the account holds or owes
 *  anything after it. `rows` ascend. */
export function dolomiteLogs(
  rows: readonly DolomiteLifeRow[],
): { timestamp: number; holds: boolean; first: number; last: number }[] {
  const held = new Map<string, number>();
  const logs: { timestamp: number; holds: boolean; first: number; last: number }[] = [];
  let log: string | null = null;
  for (const [i, r] of rows.entries()) {
    held.set(r.market, r.after);
    const holds = [...held.values()].some((b) => b !== 0);
    if (dolomiteLogOf(r.id) === log) Object.assign(logs[logs.length - 1], { holds, last: i });
    else logs.push({ timestamp: r.ts, holds, first: i, last: i });
    log = dolomiteLogOf(r.id);
  }
  return logs;
}

/** Each life, oldest first, with its rows' positions in `rows`, which ascend. */
export function dolomiteLives(rows: readonly DolomiteLifeRow[]): AccountLifeRows[] {
  const logs = dolomiteLogs(rows);
  return accountLifeRows(logs, 0).map((l) => ({ ...l, first: logs[l.first].first, last: logs[l.last].last }));
}
