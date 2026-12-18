// Which lines of the Trove's map each timeline event moved on: the Trove
// page's side panel lists a line's events when the line is pressed, and
// lights the lines its listed events moved on. Keyed by the TroveOperation's
// name; the value is the part's select on the CDP shape's map
// (lib/shared/rail-map/shapes/, `liquityShapeFacts`): Collateral and Debt
// each a rail of Borrow's, the rate on the Trove's settings line, a batch
// manager's rate change on its line, another address's act on its actor's
// line, the liquidation reserve on its service line. An operation not listed
// is unmapped: its event joins the unfiltered list and lights nothing.

export type LiquityTroveSide = "collateral" | "debt";

/** The select of the Trove's Collateral or Debt rail in branch `k`. */
export function liquityTroveSide(k: string, side: LiquityTroveSide): string {
  return `route:borrow:${k}:${side}`;
}

/** An actor's line onto the Trove: `hit:` where the branch was redeemed
 *  against or liquidated, its tap's `lane:` where not (the shape's frame),
 *  so an event carries both. */
function act(actor: "redeemer" | "liquidator", k: string): string[] {
  return [`hit:${actor}:${k}`, `lane:tap:${actor}:position:${k}`];
}

/** The operations that move the Trove's liquidation reserve (the docs'
 *  refundable gas deposit) on its line to the Gas pool: paid in at opening, back to the owner at closing, to the liquidator
 *  on a liquidation. */
const GAS = new Set(["openTrove", "openTroveAndJoinBatch", "closeTrove", "liquidate"]);

/** An operation's lines, for branch `k`; "borrow" for the owner's moves on
 *  Collateral and Debt, each side it moved. */
const LINES: Record<string, "borrow" | ((k: string) => string | string[])> = {
  openTrove: "borrow",
  openTroveAndJoinBatch: "borrow",
  adjustTrove: "borrow",
  adjustZombieTrove: "borrow",
  closeTrove: "borrow",
  // The owner's rate, or the owner handing it to a batch manager or taking
  // it back: the Trove's settings line.
  adjustTroveInterestRate: (k) => `setting:position:${k}`,
  setInterestBatchManager: (k) => `setting:position:${k}`,
  removeFromBatch: (k) => `setting:position:${k}`,
  // The batch manager's own act: its line.
  setBatchManagerAnnualInterestRate: (k) => `party:batch-manager:${k}`,
  // Interest and redistributed debt added to the Trove.
  applyPendingDebt: (k) => `lane:interest:${k}`,
  redeemCollateral: (k) => act("redeemer", k),
  adjustUnredeemableZombieTrove: (k) => act("redeemer", k),
  liquidate: (k) => act("liquidator", k),
  // The NFT moved to another owner.
  transferTrove: () => "holder",
};

/** The lines `operation` moved on in branch `branch`: for the owner's
 *  moves, Collateral and Debt as `moved` says (both where it names neither);
 *  none where the operation is not mapped. */
export function liquityEventLines(
  operation: string | null | undefined,
  branch: string,
  moved: Partial<Record<LiquityTroveSide, boolean>> = {},
): string[] {
  const k = branch.toLowerCase();
  const f = operation ? LINES[operation] : undefined;
  if (!f) return [];
  const gas = GAS.has(operation!) ? [`service:reserve:${k}`] : [];
  if (f !== "borrow") return ([] as string[]).concat(f(k), gas);
  const sides = (["collateral", "debt"] as const).filter((s) => moved[s]);
  return [...(sides.length ? sides : (["collateral", "debt"] as const)).map((s) => liquityTroveSide(k, s)), ...gas];
}

/** Whether an event on `lines` moved on line `sel`: Borrow's stretch
 *  shared by both rails takes either rail's events. */
export function liquityLineHas(lines: readonly string[], sel: string): boolean {
  return /^route:borrow:[^:]+$/.test(sel) ? lines.some((l) => l.startsWith(`${sel}:`)) : lines.includes(sel);
}

/** A line's name for the Trove page's list heading ("Collateral events")
 *  and the full timeline's notice when it filters to the line; null for a
 *  part no event lands on. */
export function liquityLineName(sel: string): string | null {
  if (/^route:borrow:[^:]+$/.test(sel)) return "Borrow";
  if (/^route:borrow:[^:]+:collateral$/.test(sel)) return "Collateral";
  if (/^route:borrow:[^:]+:debt$/.test(sel)) return "Debt";
  if (sel.startsWith("setting:position:")) return "Interest rate";
  if (sel.startsWith("party:batch-manager:")) return "Batch manager";
  if (sel.startsWith("lane:interest:")) return "Interest";
  if (/^(hit:redeemer|lane:tap:redeemer:position):/.test(sel)) return "Redemption";
  if (/^(hit:liquidator|lane:tap:liquidator:position):/.test(sel)) return "Liquidation";
  if (sel === "holder") return "Transfer";
  if (sel.startsWith("service:reserve:")) return "Liquidation reserve";
  return null;
}

/** The full timeline's notice words while `?line=` filters it to a line
 *  ("on this Trove's collateral line"); null for a part no event lands on. */
export function liquityLineOnWords(sel: string): string | null {
  const name = liquityLineName(sel);
  return name ? `on this Trove's ${name.toLowerCase()} line` : null;
}

/** Every operation the table maps, for its test. */
export const LIQUITY_EVENT_LINE_OPS: readonly string[] = Object.keys(LINES);
