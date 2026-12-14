// Which lines of the Trove's map each timeline event moved on (ui-jobs 1028):
// the Trove page's side panel lists a line's events when the line is
// pressed, and lights the lines its listed events moved on. Keyed by the
// TroveOperation's name; the value is the part's select on the Trove's
// segment of the one map (lib/liquity-v2/rail-one-map.ts), as
// `liquityTroveSegment` gives it: Collateral and Debt each a select of its
// own. An operation not listed is unmapped: its event joins the unfiltered
// list and lights nothing.

import type { RailOneMapView } from "../shared/rail-map/one-map";
import type { Pt } from "../shared/rail-map/types";

export type LiquityTroveSide = "collateral" | "debt";

/** The select of the Trove's Collateral or Debt line in branch `k`. */
export function liquityTroveSide(k: string, side: LiquityTroveSide): string {
  return `route:borrow:${k}:${side}`;
}

/** An operation's lines, for branch `k`; "borrow" for the owner's moves on
 *  Collateral and Debt, each side it moved. */
const LINES: Record<string, "borrow" | ((k: string) => string)> = {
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
  // Other addresses' acts on it.
  redeemCollateral: (k) => `lane:from-redemptions:${k}`,
  adjustUnredeemableZombieTrove: (k) => `lane:from-redemptions:${k}`,
  liquidate: (k) => `lane:liquidations:${k}`,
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
  if (f !== "borrow") return [f(k)];
  const sides = (["collateral", "debt"] as const).filter((s) => moved[s]);
  return (sides.length ? sides : (["collateral", "debt"] as const)).map((s) => liquityTroveSide(k, s));
}

/** A line's name for the Trove page's list heading ("Collateral events")
 *  and the full timeline's notice when it filters to the line; null for a
 *  part no event lands on. */
export function liquityLineName(sel: string): string | null {
  if (sel.endsWith(":collateral")) return "Collateral";
  if (sel.endsWith(":debt")) return "Debt";
  if (sel.startsWith("mark:rate:")) return "Interest rate";
  if (sel.startsWith("lane:interest:")) return "Interest";
  if (sel.startsWith("lane:from-redemptions:")) return "Redemption";
  if (sel.startsWith("lane:liquidations:")) return "Liquidation";
  if (sel === "holder") return "Transfer";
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
  return toWheel(
    {
      ...view,
      tracks,
      icons: view.icons?.map((i) => {
        const select = i.select === borrow ? rows.get(i.at[1]) : undefined;
        return select ? { ...i, select, line: select } : i;
      }),
      counts: [],
      // The Trove's interchange as a wheel (Miles, 14 Dec 2026).
      stations: view.stations.map((st) => (st.select === `station:troves:${k}` ? { ...st, wheel: true as const } : st)),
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

/** Every line ending on the wheel's stops re-aimed at its centre (Miles,
 *  14 Dec 2026): its last stretch moved whole, so each keeps its angle and
 *  the lines meet the wheel as spokes. A level stretch only ends at the
 *  centre; an upright or 45° one moves across, a 45° one before an upright
 *  stretch lengthens down it instead. */
function toWheel(view: RailOneMapView, select: string): RailOneMapView {
  const wheel = view.stations.find((s) => s.select === select);
  const stops = wheel?.stops;
  if (!wheel || !stops) return view;
  const c: Pt = [(stops[0][0] + stops[stops.length - 1][0]) / 2, stops[0][1]];
  const onStop = (p: Pt) => stops.some((q) => q[0] === p[0] && q[1] === p[1]);
  // The line from its wheel end, re-aimed; the shift of an upright stretch.
  const aim = (q: Pt[]): { q: Pt[]; dx: number; x?: number } => {
    const [s0, a, b] = q;
    const dx = c[0] - s0[0];
    const out = [c, ...q.slice(1)];
    if (!a || a[1] === s0[1]) return { q: out, dx: 0 };
    if (a[0] === s0[0]) {
      out[1] = [a[0] + dx, a[1]];
      return { q: out, dx, x: a[0] };
    }
    out[1] = b && b[0] === a[0] ? [a[0], c[1] + Math.sign(a[1] - c[1]) * Math.abs(a[0] - c[0])] : [a[0] + dx, a[1]];
    return { q: out, dx: 0 };
  };
  const spoke = <L extends { points: Pt[]; labelAt?: Pt; chevrons?: { at: Pt }[] }>(l: L): L => {
    const end = onStop(l.points[0]) ? 0 : onStop(l.points[l.points.length - 1]) ? l.points.length - 1 : -1;
    if (end < 0) return l;
    const fwd = end === 0;
    const { q, dx, x } = aim(fwd ? [...l.points] : [...l.points].reverse());
    const moved = (p: Pt): Pt => (x != null && p[0] === x ? [p[0] + dx, p[1]] : p);
    return {
      ...l,
      points: fwd ? q : q.reverse(),
      // An upright stretch's name and chevrons move with it.
      ...(l.labelAt && x != null && dx ? { labelAt: [l.labelAt[0] + dx, l.labelAt[1]] as Pt } : {}),
      ...(l.chevrons ? { chevrons: l.chevrons.map((ch) => ({ ...ch, at: moved(ch.at) })) } : {}),
    };
  };
  return { ...view, tracks: view.tracks.map(spoke), lanes: view.lanes.map(spoke) };
}
