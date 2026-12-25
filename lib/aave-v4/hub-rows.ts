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
const TRACE = 0.0001;

const nearest = (rows: readonly HubRow[], among: number[], amount: number): number =>
  among.reduce(
    (best, i) =>
      best < 0 || Math.abs(Number(rows[i].amount) - amount) < Math.abs(Number(rows[best].amount) - amount) ? i : best,
    -1,
  );

/** Which row of a snapshot is the reserve an event moved, `after` its balance
 *  once it had; -1 where none is. A hub neither side names is settled by the
 *  balance: a liquidation does not say which hub its collateral was on. */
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

/** For each of `now`, the index of the same reserve in `then`, or -1. */
export function pairRows(now: readonly HubRow[], then: readonly HubRow[]): number[] {
  const taken = new Set<number>();
  const take = (i: number) => {
    if (i >= 0) taken.add(i);
    return i;
  };
  const first = now.map((r) =>
    take(then.findIndex((t, i) => !taken.has(i) && t.symbol === r.symbol && t.hub === r.hub)),
  );
  return now.map((r, n) => {
    if (first[n] >= 0) return first[n];
    const open = then.flatMap((t, i) => (!taken.has(i) && t.symbol === r.symbol && (!t.hub || !r.hub) ? [i] : []));
    return take(nearest(then, open, Number(r.amount)));
  });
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
