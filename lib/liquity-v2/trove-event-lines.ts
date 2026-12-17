// Which lines of the Trove's map each timeline event moved on (ui-jobs 1028):
// the Trove page's side panel lists a line's events when the line is
// pressed, and lights the lines its listed events moved on. Keyed by the
// TroveOperation's name; the value is the part's select on the Trove's
// segment of the one map (lib/liquity-v2/rail-one-map.ts), as
// `liquityTroveSegment` gives it: Collateral and Debt each a select of its
// own. An operation not listed is unmapped: its event joins the unfiltered
// list and lights nothing.

import type { RailOneMapView } from "../shared/rail-map/one-map";
import { railOneWheel } from "../shared/rail-map/one-map-wheel";

export type LiquityTroveSide = "collateral" | "debt";

/** The select of the Trove's Collateral or Debt line in branch `k`. */
export function liquityTroveSide(k: string, side: LiquityTroveSide): string {
  return `route:borrow:${k}:${side}`;
}

function hitOrLane(id: string, k: string): string[] {
  return [`hit:${id}:${k}`, `lane:${id}:${k}`];
}

/** The operations that move the Trove's liquidation reserve (the docs'
 *  refundable gas deposit) on its lane to the Gas pool: paid in at opening, back to the owner at closing, to the liquidator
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
  // The rate, its own or a batch manager's.
  adjustTroveInterestRate: (k) => `mark:rate:${k}`,
  setInterestBatchManager: (k) => `mark:rate:${k}`,
  removeFromBatch: (k) => `mark:rate:${k}`,
  setBatchManagerAnnualInterestRate: (k) => `mark:rate:${k}`,
  // Interest and redistributed debt added to the Trove.
  applyPendingDebt: (k) => `lane:interest:${k}`,
  // Other addresses' acts on it: the line's select is `hit:` where the
  // branch was redeemed against or liquidated, `lane:` where not
  // (`liquityOneMapView`), so an event carries both.
  redeemCollateral: (k) => hitOrLane("from-redemptions", k),
  adjustUnredeemableZombieTrove: (k) => hitOrLane("from-redemptions", k),
  liquidate: (k) => hitOrLane("liquidations", k),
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
  const gas = GAS.has(operation!) ? [`lane:gas-deposit:${k}`] : [];
  if (f !== "borrow") return ([] as string[]).concat(f(k), gas);
  const sides = (["collateral", "debt"] as const).filter((s) => moved[s]);
  return [...(sides.length ? sides : (["collateral", "debt"] as const)).map((s) => liquityTroveSide(k, s)), ...gas];
}

/** A line's name for the Trove page's list heading ("Collateral events")
 *  and the full timeline's notice when it filters to the line; null for a
 *  part no event lands on. */
export function liquityLineName(sel: string): string | null {
  if (sel.endsWith(":collateral")) return "Collateral";
  if (sel.endsWith(":debt")) return "Debt";
  if (sel.startsWith("mark:rate:")) return "Interest rate";
  if (sel.startsWith("lane:interest:")) return "Interest";
  if (/^(lane|hit):from-redemptions:/.test(sel)) return "Redemption";
  if (/^(lane|hit):liquidations:/.test(sel)) return "Liquidation";
  if (sel === "holder") return "Transfer";
  if (sel.startsWith("lane:gas-deposit:")) return "Liquidation reserve";
  return null;
}

/** The full timeline's notice words while `?line=` filters it to a line
 *  ("on this Trove’s collateral line"); null for a part no event lands on. */
export function liquityLineOnWords(sel: string): string | null {
  const name = liquityLineName(sel);
  return name ? `on this Trove’s ${name.toLowerCase()} line` : null;
}

/** Every operation the table maps, for its test. */
export const LIQUITY_EVENT_LINE_OPS: readonly string[] = Object.keys(LINES);

/** How far under the Trove's row the segment names "liquidations" and
 *  "surplus", in the map's units (the full map's MID row is 54). */
const LANE_NAME_DY = 36;

/** The Trove's segment as the Trove page draws it (Miles, 14 Dec 2026):
 *  Collateral and Debt each its own press (`liquityTroveSide`), their icons
 *  with them, and no transaction counts, which the side panel's list
 *  carries. */
export function liquityTroveSegment(view: RailOneMapView, k: string): RailOneMapView {
  const borrow = `route:borrow:${k}`;
  // Each side's select, by the row its line starts on.
  const rows = new Map<number, string>();
  const tracks = view.tracks.map((t) => {
    const side = t.select === borrow ? t.strands?.[0]?.side : undefined;
    if (side !== "collateral" && side !== "debt") return t;
    const select = liquityTroveSide(k, side);
    rows.set(t.points[0][1], select);
    return { ...t, select };
  });
  // "liquidations" and "surplus" nearer the wheel than the full map sets
  // them (Miles, 17 Dec 2026): the segment's rows stretch apart, which
  // leaves room under the rate group that the full map does not have.
  const T = view.stations.find((s) => s.select === `station:troves:${k}`)?.at[1];
  const nearer = (id: string) => id === `liquidations:${k}` || id === `surplus:${k}`;
  const lanes =
    T == null
      ? view.lanes
      : view.lanes.map((l) =>
          nearer(l.id) && l.labelAt ? { ...l, labelAt: [l.labelAt[0], T + LANE_NAME_DY] as [number, number] } : l,
        );
  // The Trove's interchange as a wheel (Miles, 14 Dec 2026).
  return railOneWheel(
    {
      ...view,
      tracks,
      lanes,
      icons: view.icons?.map((i) => {
        const select = i.select === borrow ? rows.get(i.at[1]) : undefined;
        return select ? { ...i, select, line: select } : i;
      }),
      counts: [],
      rates: view.rates.map((r) => ({
        ...r,
        own: 0,
        delegates: r.delegates.map((d) => (d.n != null ? { ...d, n: 0 } : d)),
        label: "Interest rate",
      })),
    },
    `station:troves:${k}`,
  );
}
