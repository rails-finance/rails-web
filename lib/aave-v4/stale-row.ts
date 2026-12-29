// What a listed Aave V4 position's balances are where its last read of the
// spoke is missing or older than its last event (`chainHfStale`, ui-jobs
// 1269). On Ethereum the server sends the balances after that event, interest
// included, where it can state them in full (`balancesAtLastEvent`), else its
// events' amounts added up, which hold no interest; on Base, the last read it
// has. Client-safe.

import type { AaveV4SpokePositionRow } from "@/lib/api/fetch-aave-v4-spoke-positions";
import { scaleChainBalance } from "@/lib/api/fetch-aave-v4-spoke-position";
import { asOfWords } from "@/lib/shared/as-of";

export interface AaveV4StaleRow {
  /** Under the figure. */
  short: string;
  /** In its receipt. */
  long: string;
}

/** Null where the row's balances are the spoke's as last read. */
export function aaveV4StaleRow(
  row: AaveV4SpokePositionRow,
  session: "aave-v4" | "aave-v4-base",
): AaveV4StaleRow | null {
  if (!row.chainHfStale) return null;
  if (session === "aave-v4-base")
    return {
      short: row.chainBlock != null ? asOfWords({ block: row.chainBlock }) : "from an earlier read",
      long: "The spoke's balance at the last read Rails has, from before the position's last event or a read that failed.",
    };
  const at = row.balancesAtLastEvent;
  return at
    ? {
        short: asOfWords({ at: at.timestamp }),
        long: `The spoke's shares valued at the hub's state at block ${at.blockNumber.toLocaleString("en-US")}, the position's last event. Interest since then is left out.`,
      }
    : {
        short: "interest left out",
        long: "The position's events added up, with no interest in it; the spoke's balance after its last event is not stored yet.",
      };
}

/** The row with its balances after its last event in place of its events added
 *  up, and the health factor worked out from them, as the server works out the
 *  other; the row as it is where the server sent none. */
export function aaveV4RowAtLastEvent(row: AaveV4SpokePositionRow): AaveV4SpokePositionRow {
  const at = row.chainHfStale ? row.balancesAtLastEvent : undefined;
  // Every held reserve is described by the row; one that is not leaves the row as it is.
  // The wallet's stored rows give the reserve's id as text.
  const heldBy = (r: { reserveId?: number | string }) => at?.reserves.find((h) => h.reserveId === Number(r.reserveId));
  if (!at || at.reserves.length !== row.reserves.filter(heldBy).length) return row;
  const reserves = row.reserves.flatMap((r) => {
    const held = heldBy(r);
    return held ? [{ ...r, supplyBalanceRaw: held.supplyBalanceRaw, debtBalanceRaw: held.debtBalanceRaw }] : [];
  });
  let backing = 0;
  let debt = 0;
  for (const r of reserves) {
    const usd = r.usdPrice ?? 0;
    if (r.isCollateral) backing += scaleChainBalance(r.supplyBalanceRaw, r.decimals) * usd * (r.lt ?? 0);
    debt += scaleChainBalance(r.debtBalanceRaw, r.decimals) * usd;
  }
  // The wallet's stored row has no health factor at all where its read is old.
  const priced = reserves.every((r) => r.usdPrice != null);
  return {
    ...row,
    reserves,
    healthFactor: debt > 0 && (priced || row.healthFactor != null) ? backing / debt : row.healthFactor,
  };
}
