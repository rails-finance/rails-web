// The protocol map's fixed three-column drawing (ui-jobs 927): one box per
// place the address transacted with directly, the places it received from on
// the left, the places it sent to on the right, the address between them. A
// box carries what went each way along its edges; a line between a box and
// the address carries no amount, one line per pair, with an arrowhead at each
// end the address used. Every line runs in the gutter between two columns, so
// none crosses a box. Pure, and imports only types: scripts/test loads it
// directly.

import { MAP_HOLDER, mapUnits, type MapAmount, type MapEdge, type MapFill, type MapLayout } from "./types";

/** Where an edge counts in the drawing: at a place's box, toward the address
 *  or away from it. An edge between the address and a place counts at the
 *  place unless the layout says otherwise (`MapEdge.box`); any other edge
 *  counts nowhere unless the layout names its box. */
export function mapEdgeBox(e: MapEdge): { node: string; toHolder: boolean } | null {
  if (e.box !== undefined) return e.box;
  if (e.from === MAP_HOLDER) return { node: e.to, toHolder: false };
  if (e.to === MAP_HOLDER) return { node: e.from, toHolder: true };
  return null;
}

export type MapSide = "left" | "right";

/** One place's box: what went to the address and what came from it, each
 *  amount with its edge's receipt, the filled edges at it, and the rows on
 *  them. */
export interface MapPlace {
  id: string;
  side: MapSide;
  /** A filled edge counts at it, or it shows a "now" line. */
  used: boolean;
  toHolder: MapAmount[];
  fromHolder: MapAmount[];
  /** The filled edges that count at it, in the layout's order: its timeline
   *  filter. */
  edges: string[];
  /** The line's arrowheads: at the address, at the box. */
  inward: boolean;
  outward: boolean;
  /** The rows on its edges: over the whole history under server totals,
   *  else over the rows the fill holds. */
  rows: number;
}

/** Amounts summed by asset, each keeping the first receipt it came with. */
function merge(xs: { a: MapAmount; receipt: MapAmount["receipt"] }[]): MapAmount[] {
  const out = new Map<string, MapAmount & { sum: bigint }>();
  for (const { a, receipt } of xs) {
    const k = `${(a.address ?? "").toLowerCase()}|${a.asset}`;
    const hit = out.get(k);
    if (hit) {
      hit.sum += BigInt(a.raw);
      // A figure summed over two edges takes neither edge's receipt.
      delete hit.receipt;
    } else
      out.set(k, { ...a, ...((a.receipt ?? receipt) ? { receipt: a.receipt ?? receipt } : {}), sum: BigInt(a.raw) });
  }
  return [...out.values()].map(({ sum, ...a }) => ({ ...a, raw: sum.toString() }));
}

const units = (xs: MapAmount[]): number => xs.reduce((s, a) => s + mapUnits(a), 0);

/** The rows on any of the edges: the server's groups under server totals,
 *  else the rows the fill holds. */
export function mapRowsOn(fill: MapFill, edges: readonly string[]): number {
  const on = (ids: string[]) => ids.some((id) => edges.includes(id));
  if (fill.totals === "ledger" && fill.groups) return fill.groups.reduce((n, g) => n + (on(g.edgeIds) ? g.rows : 0), 0);
  return fill.rows.filter((r) => on(r.edgeIds)).length;
}

/** The places the drawing shows, in the layout's order: those the address
 *  used, or with `all` every node an edge can count at. A place sits on the
 *  side of its larger flow, summed in its tokens' units: what it sent the
 *  address on the left, what the address sent it on the right; with no
 *  amounts, the side with more rows; a tie, and a place not used, by its
 *  band (a source on the left). With the edges unknown, every place a "now"
 *  line names, on its band's side. */
export function mapPlaces(layout: MapLayout, fill: MapFill, all: boolean): MapPlace[] {
  const out: MapPlace[] = [];
  for (const n of layout.nodes) {
    if (n.id === MAP_HOLDER) continue;
    const at = layout.edges.filter((e) => mapEdgeBox(e)?.node === n.id);
    const now = (fill.nodes[n.id]?.lines ?? []).some((l) => l.label === "now");
    if (at.length === 0 && !now) continue;
    const filled = fill.edgesUnknown ? [] : at.filter((e) => fill.edges[e.id]);
    const used = filled.length > 0 || now;
    if (!used && !(all && !fill.edgesUnknown)) continue;
    const side = (toHolder: boolean) =>
      filled.filter((e) => mapEdgeBox(e)!.toHolder === toHolder).map((e) => ({ e, f: fill.edges[e.id] }));
    const inward = side(true);
    const outward = side(false);
    const toHolder = merge(inward.flatMap(({ f }) => f.amounts.map((a) => ({ a, receipt: f.receipt }))));
    const fromHolder = merge(outward.flatMap(({ f }) => f.amounts.map((a) => ({ a, receipt: f.receipt }))));
    const rowsIn = inward.reduce((s, x) => s + x.f.rowCount, 0);
    const rowsOut = outward.reduce((s, x) => s + x.f.rowCount, 0);
    const byBand: MapSide = n.band === "source" ? "left" : "right";
    const amounts = toHolder.length > 0 || fromHolder.length > 0;
    const a = amounts ? units(toHolder) : rowsIn;
    const b = amounts ? units(fromHolder) : rowsOut;
    const edges = filled.map((e) => e.id);
    out.push({
      id: n.id,
      side: a > b ? "left" : a < b ? "right" : byBand,
      used,
      toHolder,
      fromHolder,
      edges,
      inward: inward.length > 0,
      outward: outward.length > 0,
      rows: edges.length > 0 ? mapRowsOn(fill, edges) : 0,
    });
  }
  return out;
}

/** The phone's list: the places sent to first, then those received from,
 *  each side in the drawing's order. */
export const mapPhoneOrder = (places: MapPlace[]): MapPlace[] => [
  ...places.filter((p) => p.side === "right"),
  ...places.filter((p) => p.side === "left"),
];

/** Whether the drawing has nothing unused to show: every node an edge can
 *  count at is used. With the edges unknown, nothing to show. */
export function mapStarNothingUnused(layout: MapLayout, fill: MapFill): boolean {
  if (fill.edgesUnknown) return true;
  return mapPlaces(layout, fill, true).every((p) => p.used);
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One line between a box and the address: its corners from the box's inner
 *  edge to the address's, and the arrowheads to draw. */
export interface MapStarLine {
  id: string;
  points: [number, number][];
  /** Arrowheads: at the address's end, at the box's. */
  atHolder: boolean;
  atBox: boolean;
}

/** The gap kept between two lines where they meet the address's box. */
const LINE_GAP = 14;
/** How far from the address's top and bottom a line meets it. */
const LINE_INSET = 18;

/** The lines of one side: each from the box's inner edge, along the box's
 *  middle into the gutter, down or up in the gutter, then into the address's
 *  box at a height kept LINE_GAP from its neighbours'. A line whose box's
 *  middle meets the address's box runs straight. Each turns at a separate place
 *  across the gutter: a line going down turns nearer the address the higher
 *  its box, a line going up nearer the address the lower its box, so two
 *  lines on one side do not cross. */
function sideLines(
  holder: Rect,
  side: MapSide,
  boxes: { id: string; r: Rect; atHolder: boolean; atBox: boolean }[],
): MapStarLine[] {
  if (boxes.length === 0) return [];
  const xs = [...boxes].sort((p, q) => p.r.y - q.r.y);
  const left = side === "left";
  const inner = (r: Rect) => (left ? r.x + r.w : r.x);
  // The gutter: from the column's inner edge to the address's box.
  const colEdge = left ? Math.max(...xs.map((b) => inner(b.r))) : Math.min(...xs.map((b) => inner(b.r)));
  const holderEdge = left ? holder.x : holder.x + holder.w;
  const top = holder.y + LINE_INSET;
  const bottom = holder.y + holder.h - LINE_INSET;
  // Where each line meets the address: its box's middle held inside the
  // address's box, then spread LINE_GAP apart, downward first and back up
  // from the bottom.
  const at = xs.map((b) => Math.min(bottom, Math.max(top, b.r.y + b.r.h / 2)));
  for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + LINE_GAP);
  for (let i = at.length - 1; i >= 0; i--) at[i] = Math.min(at[i], i === at.length - 1 ? bottom : at[i + 1] - LINE_GAP);
  for (let i = 0; i < at.length; i++) at[i] = Math.max(at[i], i === 0 ? top : at[i - 1] + 1);
  // The turn's place across the gutter, as a share from the column (0) to
  // the address (1): going down, the higher box nearer the address; going
  // up, the lower box nearer it.
  const down = xs.map((b, i) => b.r.y + b.r.h / 2 < at[i]);
  const order = [
    ...xs.map((_, i) => i).filter((i) => down[i]),
    ...xs
      .map((_, i) => i)
      .filter((i) => !down[i])
      .reverse(),
  ];
  const k = xs.length;
  const turn = new Array<number>(k);
  order.forEach((i, rank) => (turn[i] = (k - rank) / (k + 1)));
  return xs.map((b, i) => {
    const y0 = b.r.y + b.r.h / 2;
    const x0 = inner(b.r);
    const tx = colEdge + (holderEdge - colEdge) * turn[i];
    const points: [number, number][] =
      Math.abs(y0 - at[i]) < 0.5
        ? [
            [x0, y0],
            [holderEdge, y0],
          ]
        : [
            [x0, y0],
            [tx, y0],
            [tx, at[i]],
            [holderEdge, at[i]],
          ];
    return { id: b.id, points, atHolder: b.atHolder, atBox: b.atBox };
  });
}

/** Every line of the drawing, from the measured boxes: the address's, and
 *  each place's with its side and its arrowheads. */
export function mapStarLines(
  holder: Rect,
  boxes: { id: string; side: MapSide; r: Rect; atHolder: boolean; atBox: boolean }[],
): MapStarLine[] {
  return [
    ...sideLines(
      holder,
      "left",
      boxes.filter((b) => b.side === "left"),
    ),
    ...sideLines(
      holder,
      "right",
      boxes.filter((b) => b.side === "right"),
    ),
  ];
}

/** Whether a line passes through a box's inside: a segment touching the box's
 *  edge, as a line meets its box, does not. */
export function mapLineCrosses(line: Pick<MapStarLine, "points">, r: Rect): boolean {
  const e = 0.5;
  const [x1, y1, x2, y2] = [r.x + e, r.y + e, r.x + r.w - e, r.y + r.h - e];
  for (let i = 1; i < line.points.length; i++) {
    const [ax, ay] = line.points[i - 1];
    const [bx, by] = line.points[i];
    const [lx, hx] = [Math.min(ax, bx), Math.max(ax, bx)];
    const [ly, hy] = [Math.min(ay, by), Math.max(ay, by)];
    // Each segment runs across or along: it crosses where its span meets the
    // box's inside on both axes.
    if (hx > x1 && lx < x2 && hy > y1 && ly < y2) return true;
  }
  return false;
}

/** An arrowhead at a line's end, pointing along its last segment (every
 *  segment runs across or along, so the head is level). */
export function mapArrowHead(tip: [number, number], from: [number, number], s = 5): string {
  const [x, y] = tip;
  const dir = Math.sign(x - from[0]) || 1;
  return `${x},${y} ${x - dir * s * 1.4},${y - s} ${x - dir * s * 1.4},${y + s}`;
}
