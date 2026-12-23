// What each liquidation of a Compound V2-family account did, read from its
// rows: how much of which debt the liquidator repaid, that debt just before
// it, and whether the owner repaid the rest afterwards.

export interface StoryRow {
  timestamp: number;
  txHash: string;
  kind: "liquidation" | "repay" | "borrow" | "other";
  market: string;
  symbol: string;
  /** Underlying amount (unsigned). */
  amount?: number;
  debtBefore?: number;
  debtAfter?: number;
  /** True when the owner sent or made the row (not a liquidator or a third
   *  party). */
  byOwner?: boolean;
}

export interface LiquidationStory {
  at: number;
  symbol: string;
  repaid: number;
  /** The debt in that market just before the liquidation, when a row states it. */
  debtBefore: number | null;
  /** The owner's own repayment that took this market's debt to zero after
   *  the liquidation, with how long after, and what the owner borrowed in
   *  that market between the two (0 when nothing). */
  ownerRepaidRest: { amount: number; afterSeconds: number; borrowedSince: number } | null;
}

export function liquidationStories(rows: readonly StoryRow[]): LiquidationStory[] {
  const sorted = [...rows].sort((a, b) => a.timestamp - b.timestamp);
  const out: LiquidationStory[] = [];
  sorted.forEach((r, i) => {
    if (r.kind !== "liquidation") return;
    // Moonwell: the debt before sits on the liquidator's RepayBorrow row in
    // the same transaction.
    const debtBefore =
      r.debtBefore ??
      sorted.find((x) => x.txHash === r.txHash && x.kind === "repay" && x.market === r.market)?.debtBefore ??
      null;
    let rest: LiquidationStory["ownerRepaidRest"] = null;
    let borrowedSince = 0;
    for (const x of sorted.slice(i + 1)) {
      if (x.market !== r.market) continue;
      if (x.kind === "liquidation") break;
      if (x.kind === "borrow") borrowedSince += x.amount ?? 0;
      if (x.kind === "repay" && x.byOwner && x.txHash !== r.txHash) {
        if (x.debtAfter != null && x.debtAfter <= 1e-12) {
          rest = { amount: x.amount ?? 0, afterSeconds: x.timestamp - r.timestamp, borrowedSince };
          break;
        }
      }
    }
    out.push({ at: r.timestamp, symbol: r.symbol, repaid: r.amount ?? 0, debtBefore, ownerRepaidRest: rest });
  });
  return out;
}
