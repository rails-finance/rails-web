// Which line of the Trove's map each timeline event moved on (ui-jobs 1028):
// the Trove page's side panel lists a line's events when the line is
// pressed, and lights the lines its listed events moved on. Keyed by the
// TroveOperation's name; the value is the part's select on the Trove's
// segment of the one map (lib/liquity-v2/rail-one-map.ts). An operation not
// listed is unmapped: its event joins the unfiltered list and lights nothing.

/** An operation's line, for branch `k`. */
const LINES: Record<string, (k: string) => string> = {
  // The owner's own moves on Collateral and Debt.
  openTrove: (k) => `route:borrow:${k}`,
  openTroveAndJoinBatch: (k) => `route:borrow:${k}`,
  adjustTrove: (k) => `route:borrow:${k}`,
  adjustZombieTrove: (k) => `route:borrow:${k}`,
  closeTrove: (k) => `route:borrow:${k}`,
  // The rate, its own or a batch manager's.
  adjustTroveInterestRate: (k) => `mark:rate:${k}`,
  setInterestBatchManager: (k) => `mark:rate:${k}`,
  removeFromBatch: (k) => `mark:rate:${k}`,
  setBatchManagerAnnualInterestRate: (k) => `mark:rate:${k}`,
  // Interest and redistributed debt added to the Trove.
  applyPendingDebt: (k) => `lane:interest:${k}`,
  // Other addresses' acts on it.
  redeemCollateral: (k) => `lane:from-redemptions:${k}`,
  adjustUnredeemableZombieTrove: (k) => `lane:from-redemptions:${k}`,
  liquidate: (k) => `lane:liquidations:${k}`,
  // The NFT moved to another owner.
  transferTrove: () => "holder",
};

/** The line `operation` moved on in branch `branch` (lower-cased), or null
 *  where none is mapped. */
export function liquityEventLine(operation: string | null | undefined, branch: string): string | null {
  const f = operation ? LINES[operation] : undefined;
  return f ? f(branch.toLowerCase()) : null;
}

/** Every operation the table maps, for its test. */
export const LIQUITY_EVENT_LINE_OPS: readonly string[] = Object.keys(LINES);
