// Which lines of the market's window each Aave V3 timeline event moved on:
// the first view's side panel lists a line's events when the line is
// pressed, and lights the lines its listed events moved on. The value is the
// part's select on the pooled lending shape's map
// (lib/shared/rail-map/shapes/, `aaveShapeFacts`): Supply's route for a
// reserve supplied with collateral off or in a market with no debt,
// Borrow's Collateral rail for one supplied as collateral where the market
// owes (its state now, as the map draws it, so a reserve's every supply
// event lands where its icon stands), Borrow's Debt
// rail, repay with aTokens' U, Supply's settings line (E-Mode), the
// credit delegate's line, the liquidator's line, and the wallet's bar for
// aToken transfers (Other addresses stands outside the window). An event of
// no line (a bad debt write-off's row sits beside its liquidation's) joins the
// unfiltered list and lights no line. Pure, and imports nothing
// through `@/`.

/** The parts of an event's context the lines read. */
export interface AaveLineEventFacts {
  eventType: string;
  /** The row's reserve, lowercase. */
  reserve?: string;
  useATokens?: boolean;
  txFrom?: string;
  poolCaller?: string;
  swap?: { kind: string };
}

/** The select of Borrow's Debt rail in market `m`. */
export const aaveDebtRail = (m: string) => `route:borrow:${m}:debt`;

/** The select of Borrow's Collateral rail in market `m`. */
export const aaveCollateralRail = (m: string) => `route:borrow:${m}:collateral`;

/** The liquidator's line onto the account: `hit:` where the market was
 *  liquidated, its tap's `lane:` where not (the shape's frame), so an event
 *  carries both. */
const liquidator = (m: string) => [`hit:liquidator:${m}`, `lane:tap:liquidator:account:${m}`];

/** The lines a swap moved on, by its kind: what it took from and put into
 *  the position. */
const SWAP: Record<string, ("supply" | "debt")[]> = {
  collateral_swap: ["supply"],
  withdraw_and_swap: ["supply"],
  supply_from_swap: ["supply"],
  debt_swap: ["debt"],
  repay_with_collateral: ["supply", "debt"],
};

/** The lines event `e` of the account `owner` moved on in market `market`;
 *  none where its kind has no line. `collateral`: the market's reserves the
 *  account's supply backs borrowing with now, lowercase
 *  (`aaveCollateralKeys`, empty where the market owes nothing); a supply of
 *  one moves on Borrow's Collateral rail, any other on Supply. */
export function aaveEventLines(
  e: AaveLineEventFacts,
  market: string,
  owner: string,
  collateral: ReadonlySet<string> = new Set(),
): string[] {
  const m = market.toLowerCase();
  const supply =
    e.reserve != null && collateral.has(e.reserve.toLowerCase()) ? aaveCollateralRail(m) : `route:supply:${m}`;
  const debt = aaveDebtRail(m);
  switch (e.eventType) {
    case "supply":
    case "withdraw":
      return [supply];
    case "repay":
      return e.useATokens ? [`route:repay-atokens:${m}`] : [debt];
    case "borrow": {
      // Another address borrowing on the account's debt: a credit delegate.
      const o = owner.toLowerCase();
      const other = e.txFrom != null && e.poolCaller != null && e.txFrom !== o && e.poolCaller !== o;
      return other ? [debt, `party:credit-delegate:${m}`] : [debt];
    }
    case "liquidation":
      return liquidator(m);
    case "emode":
      return [`setting:supply:${m}`];
    case "transfer_in":
    case "transfer_out":
      return ["holder"];
    case "swap":
      return (SWAP[e.swap?.kind ?? ""] ?? []).map((s) => (s === "supply" ? supply : debt));
    default:
      return [];
  }
}

/** Whether an event on `lines` moved on line `sel`: Borrow's stretch shared
 *  by both rails takes either rail's events. */
export function aaveLineHas(lines: readonly string[], sel: string): boolean {
  return /^route:borrow:[^:]+$/.test(sel) ? lines.some((l) => l.startsWith(`${sel}:`)) : lines.includes(sel);
}

/** A line's name for the panel's heading ("Supply events"), as the map names
 *  it; null for a part that is not a line. */
export function aaveLineName(sel: string): string | null {
  if (/^route:supply:[^:]+$/.test(sel)) return "Supply";
  if (/^route:borrow:[^:]+$/.test(sel)) return "Borrow";
  if (/^route:borrow:[^:]+:debt$/.test(sel)) return "Debt";
  if (/^route:borrow:[^:]+:collateral$/.test(sel)) return "Collateral";
  if (/^route:repay-atokens:/.test(sel)) return "Repay with aTokens";
  if (sel.startsWith("setting:supply:")) return "Settings";
  if (sel.startsWith("party:credit-delegate:")) return "Credit delegate";
  if (/^(hit:liquidator|lane:tap:liquidator:account):/.test(sel)) return "Liquidation";
  if (sel === "holder") return "Transfer";
  // The lines no account event lands on, as the map names them.
  if (sel.startsWith("lane:rewards:")) return "Rewards";
  if (sel.startsWith("lane:interest-earned:")) return "Interest earned";
  if (sel.startsWith("lane:interest:")) return "Interest charged";
  return null;
}

/** Every event kind the lines map, for the test. */
export const AAVE_EVENT_LINE_KINDS: readonly string[] = [
  "supply",
  "withdraw",
  "repay",
  "borrow",
  "liquidation",
  "emode",
  "transfer_in",
  "transfer_out",
  "swap",
];
