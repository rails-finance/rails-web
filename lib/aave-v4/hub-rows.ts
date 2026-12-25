// A spoke can list one token in two reserves, one per hub (Bluechip borrows
// USDC from Prime and from Core). Each is a balance of its own, so an event's
// rows are matched by token and hub, and a row's name says which hub where the
// side holds the token on more than one.

import { hubLabel } from "@/components/protocol/aave-v4/aave-v4-spoke-constants";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";

export interface HubRow {
  symbol: string;
  amount: string;
  hub?: string;
}

/** The api's line: a snapshot leaves out a balance at or under it. */
export const TRACE = 0.0001;

/** No row is the reserve. */
export const NO_ROW = -1;
/** More than one row could be, and nothing tells them apart. */
export const UNCLEAR = -2;

/** The row whose balance is nearest, `UNCLEAR` where two are as near. */
function nearest(rows: readonly HubRow[], among: readonly number[], amount: number): number {
  if (among.length === 0) return NO_ROW;
  const off = (i: number) => Math.abs(Number(rows[i].amount) - amount);
  const least = Math.min(...among.map(off));
  const at = among.filter((i) => off(i) === least);
  return at.length > 1 ? UNCLEAR : at[0];
}

/** Which row of a snapshot is the reserve an event moved, `after` its balance
 *  once it had; `NO_ROW` where none is, `UNCLEAR` where two could be. A hub
 *  neither side names is settled by the balance: a liquidation does not say
 *  which hub its collateral was on. */
export function movedRow(
  rows: readonly HubRow[],
  moved: { symbol: string | undefined; hub?: string; after: string | undefined },
  taken: ReadonlySet<number> = new Set(),
): number {
  const same = rows.flatMap((r, i) => (r.symbol === moved.symbol && !taken.has(i) ? [i] : []));
  const on = moved.hub ? same.find((i) => rows[i].hub === moved.hub) : undefined;
  if (on != null) return on;
  const open = moved.hub ? same.filter((i) => !rows[i].hub) : same;
  const after = Number(moved.after ?? "0");
  return nearest(rows, after > TRACE ? open : open.filter((i) => Number(rows[i].amount) <= TRACE), after);
}

/** For each of `now`, the index of the same reserve in `then`: `NO_ROW` where
 *  it was not held, `UNCLEAR` where two could be it. By token and hub first;
 *  where a side leaves the hub out, by the balance, a grown one before one that shrank. */
export function pairRows(now: readonly HubRow[], then: readonly HubRow[]): number[] {
  const taken = new Set<number>();
  const out = now.map((r) => {
    const i = r.hub ? then.findIndex((t, k) => !taken.has(k) && t.symbol === r.symbol && t.hub === r.hub) : NO_ROW;
    if (i >= 0) taken.add(i);
    return i;
  });
  const left = new Set(now.flatMap((_, n) => (out[n] < 0 ? [n] : [])));
  while (left.size > 0) {
    // The nearest pair of all goes first, so no row takes another's.
    const tries = [...left].map((n) => {
      const amount = Number(now[n].amount);
      const open = then.flatMap((t, i) =>
        !taken.has(i) && t.symbol === now[n].symbol && (!t.hub || !now[n].hub) ? [i] : [],
      );
      const grown = open.filter((i) => Number(then[i].amount) <= amount + TRACE);
      const i = nearest(then, grown.length > 0 ? grown : open, amount);
      return { n, i, off: i >= 0 ? Math.abs(Number(then[i].amount) - amount) : i === UNCLEAR ? Infinity : -1 };
    });
    // Whatever has no row is done; a tie waits until the clear pairs are made.
    const next = tries.reduce((a, b) => (b.off < a.off ? b : a));
    const rivals = next.i < 0 ? [next] : tries.filter((t) => t.i === next.i && t.off === next.off);
    for (const t of rivals) {
      out[t.n] = rivals.length > 1 ? UNCLEAR : next.i;
      left.delete(t.n);
    }
    if (next.i >= 0) taken.add(next.i);
  }
  return out;
}

/** Whether `rows` hold a row's token on another hub as well. */
export const onTwoHubs = (rows: readonly HubRow[], row: Pick<HubRow, "symbol">): boolean =>
  rows.filter((r) => r.symbol === row.symbol).length > 1;

/** " (Core hub)" after a name, where `rows` hold the token on more than one hub. */
export const hubSuffix = (rows: readonly HubRow[], row: Pick<HubRow, "symbol" | "hub">): string =>
  onTwoHubs(rows, row) ? ` (${hubLabel(row.hub) ?? "hub not named"})` : "";

/** A row's token as the reader sees it, with its hub where that tells it apart. */
export const rowName = (rows: readonly HubRow[], row: Pick<HubRow, "symbol" | "hub">): string =>
  `${aaveV4DisplaySymbol(row.symbol)}${hubSuffix(rows, row)}`;
