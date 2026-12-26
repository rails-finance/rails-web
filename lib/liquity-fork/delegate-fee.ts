// The yearly fee a fork Trove's delegate charges, from the events the page
// holds: the forks' listing serves none. Each change a batch manager makes is a
// row on every member Trove with the batch's fee after it, so the newest such
// row states today's while the Trove stays in the batch.

export interface DelegateFee {
  /** Percent a year. */
  pct: number;
  /** The event that states it, where the page holds one. */
  at?: { block: number; txHash: string };
}

interface FeeRow {
  timestamp: number;
  blockNumber: number;
  txHash: string;
  context: { data: { eventType?: string; batchManager?: string; batchRate?: { managementFee: string } } };
}

/** Null where no row states it, where the Trove was out of the batch since, or
 *  where a later group of rows the page has not opened may hold either. */
export function forkDelegateFee(
  events: readonly FeeRow[],
  folders: readonly { lastBlock: number; other: number; counts: readonly { key: string }[] }[] | null,
  manager: string | null | undefined,
): DelegateFee | null {
  if (!manager) return null;
  const of = manager.toLowerCase();
  let last: FeeRow | null = null;
  for (const e of events) {
    const d = e.context.data;
    if (!d.batchRate || d.batchManager?.toLowerCase() !== of) continue;
    if (!last || e.blockNumber >= last.blockNumber) last = e;
  }
  if (!last) return null;
  const { blockNumber, txHash } = last;
  // A redemption's row names no manager; one that leaves the batch, or names
  // another, says the Trove was out of it.
  const left = events.some(({ blockNumber: at, context: { data } }) => {
    if (at <= blockNumber) return false;
    return data.eventType === "removeFromBatch" || (data.batchManager?.toLowerCase() ?? of) !== of;
  });
  // A batch action other than a rate change: a fee change, a join or a leave.
  const hidden = folders?.some(
    (f) =>
      f.lastBlock > blockNumber &&
      (f.other > 0 || f.counts.some((c) => /batch/i.test(c.key) && c.key !== "setBatchManagerAnnualInterestRate")),
  );
  const pct = Number(last.context.data.batchRate!.managementFee);
  return left || hidden || !Number.isFinite(pct) ? null : { pct, at: { block: blockNumber, txHash } };
}
