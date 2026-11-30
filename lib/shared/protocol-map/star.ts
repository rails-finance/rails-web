// The protocol map's fixed three-column drawing (ui-jobs 927): one box per
// place the address transacted with directly, the places it received from on
// the left, the places it sent to on the right, the address between them. A
// box carries what went each way along its edges; a line between a box and
// the address carries no amount, one line per pair, with an arrowhead at each
// end the address used. Every line runs in the gutter between two columns, so
// none crosses a box. Pure, and imports only types: scripts/test loads it
// directly.
//
// THE SIDE RULE. A place sits on the side of its larger flow (Miles, 30 Nov
// 2026). "Larger" is read as the sum of the token units each way, added
// across assets: on the Polaris map pETH, fpETH, ETH and WETH are each worth
// about one ETH, so units stand in for value. The assets a layout names in
// `sideUncounted` stay out of the sum (Polaris: vpETH and svpETH, so a split
// of 1 pETH into 1 fpETH and 1 vpETH counts 1 each way). Where an edge at the
// place states a count and no amounts (a read of the newest rows only), the
// rows each way decide instead, so an edge with no amounts never loses to one
// with amounts for having none. A place whose amounts are all left out of
// the sum falls back the same way: on a partial read (the newest rows only,
// no server totals) the rows each way decide, and on a whole read it is a
// tie. A tie goes by the layout band.
//
// A PLACE REACHED THROUGH ANOTHER (`MapNode.via`, Miles, 30 Nov 2026): the
// Polaris bonding curve, which the address's zaps reach through the zap
// router. Where an edge between it and its host is filled, its box sits
// directly under the host's, in the host's column, joined to it by a short
// line with a head toward each end an edge runs to, and at both ends where
// the edge is `twoWay`; it takes a line to the address only where the
// address traded with it directly.

import {
  MAP_HOLDER,
  mapSeries,
  mapUnits,
  type MapAmount,
  type MapEdge,
  type MapEdgeFill,
  type MapFill,
  type MapLayout,
  type MapReceipt,
} from "./types";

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
  /** The filled edges between it and the address: what its line to the
   *  address carries. */
  holderEdges: string[];
  /** Reached through another place (`MapNode.via`): the host, the filled
   *  edges between them, and the heads of the line between their boxes. */
  through?: { host: string; edges: string[]; toPlace: boolean; toHost: boolean };
}

type EdgeAt = { e: MapEdge; f: MapEdgeFill };

const plural = (n: number, one: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : `${one}s`}`;

/** The amounts of a box's edges one way, summed by asset. An asset on one
 *  edge keeps that edge's receipt; an asset summed over several edges takes
 *  one receipt naming them all, its rows the rows on any of them. */
function sumAt(layout: MapLayout, fill: MapFill, place: string, words: string, edges: EdgeAt[]): MapAmount[] {
  // The address by its words mid-sentence, a place by its title.
  const title = (id: string) =>
    id === MAP_HOLDER ? "this address" : (layout.nodes.find((n) => n.id === id)?.title ?? id);
  const by = new Map<string, { a: MapAmount; sum: bigint; from: EdgeAt[] }>();
  for (const x of edges)
    for (const a of x.f.amounts) {
      const k = `${(a.address ?? "").toLowerCase()}|${a.asset}`;
      const hit = by.get(k);
      if (hit) {
        hit.sum += BigInt(a.raw);
        if (!hit.from.includes(x)) hit.from.push(x);
      } else by.set(k, { a, sum: BigInt(a.raw), from: [x] });
    }
  return [...by.values()].map(({ a, sum, from }) => {
    const { receipt: own, ...rest } = a;
    const receipt: MapReceipt =
      from.length === 1
        ? (own ?? from[0].f.receipt)
        : (() => {
            const rows = mapRowsOn(
              fill,
              from.map((x) => x.e.id),
            );
            const vias = [...new Set(from.map((x) => x.f.receipt.via).filter((v): v is string => v != null))];
            // A sentence an edge's receipt adds after its summary ("It includes …").
            const more = from
              .map((x) => x.f.receipt.summary.match(/ It includes .*$/)?.[0] ?? "")
              .filter((t, i, xs) => t !== "" && xs.indexOf(t) === i)
              .join("");
            return {
              ...from[0].f.receipt,
              summary: `${place}, ${words} — the ${a.asset} summed over ${mapSeries(
                from.map((x) => `${title(x.e.from)} → ${title(x.e.to)}`),
              )}, over ${plural(rows, "transaction")}.${more}`,
              ...(vias.length > 0 ? { via: vias.join("; ") } : {}),
              formula: "Σ amount over the transactions on these routes",
              rows,
            };
          })();
    return { ...rest, raw: sum.toString(), receipt };
  });
}

/** The units the side sum counts: every amount but the layout's
 *  `sideUncounted` assets. */
const units = (layout: MapLayout, xs: MapAmount[]): number =>
  xs.reduce((s, a) => s + (layout.sideUncounted?.includes(a.asset) ? 0 : mapUnits(a)), 0);

/** The rows on any of the edges: the server's groups under server totals,
 *  else the rows the fill holds. */
export function mapRowsOn(fill: MapFill, edges: readonly string[]): number {
  const on = (ids: string[]) => ids.some((id) => edges.includes(id));
  if (fill.totals === "ledger" && fill.groups) return fill.groups.reduce((n, g) => n + (on(g.edgeIds) ? g.rows : 0), 0);
  return fill.rows.filter((r) => on(r.edgeIds)).length;
}

/** The places the drawing shows, in the layout's order: those the address
 *  used, or with `all` every node an edge can count at. A place sits on the
 *  side of its larger flow (THE SIDE RULE): what it sent the address on the
 *  left, what the address sent it on the right; a tie, and a place not
 *  used, by its band (a source on the left). With the edges unknown, every place a "now"
 *  line names, on its band's side. */
export function mapPlaces(layout: MapLayout, fill: MapFill, all: boolean): MapPlace[] {
  const out: MapPlace[] = [];
  for (const n of layout.nodes) {
    if (n.id === MAP_HOLDER) continue;
    const at = layout.edges.filter((e) => mapEdgeBox(e)?.node === n.id);
    const now = (fill.nodes[n.id]?.lines ?? []).some((l) => l.label === "now");
    if (at.length === 0 && !now && !n.via) continue;
    const isFilled = (e: MapEdge) => !fill.edgesUnknown && fill.edges[e.id] != null;
    const filled = at.filter(isFilled);
    // Through its host: the filled edges between them.
    const hostEdges = n.via
      ? layout.edges.filter((e) => isFilled(e) && [e.from, e.to].sort().join() === [n.via, n.id].sort().join())
      : [];
    const used = filled.length > 0 || now || hostEdges.length > 0;
    if (!used && !(all && !fill.edgesUnknown)) continue;
    const side = (toHolder: boolean) =>
      filled.filter((e) => mapEdgeBox(e)!.toHolder === toHolder).map((e) => ({ e, f: fill.edges[e.id] }));
    const inward = side(true);
    const outward = side(false);
    const toHolder = sumAt(layout, fill, n.title, "to this address", inward);
    const fromHolder = sumAt(layout, fill, n.title, "from this address", outward);
    const rowsIn = inward.reduce((s, x) => s + x.f.rowCount, 0);
    const rowsOut = outward.reduce((s, x) => s + x.f.rowCount, 0);
    const byBand: MapSide = n.band === "source" ? "left" : "right";
    // Units where every edge states amounts and some are counted, else rows
    // on a partial read and a tie on a whole one (THE SIDE RULE).
    const amounts = [...inward, ...outward].every((x) => x.f.amounts.length > 0);
    const [uIn, uOut] = [units(layout, toHolder), units(layout, fromHolder)];
    const counted = amounts && (uIn > 0 || uOut > 0);
    const partial = fill.counted.rows < fill.counted.total && fill.totals !== "ledger";
    const [a, b] = counted ? [uIn, uOut] : !amounts || partial ? [rowsIn, rowsOut] : [0, 0];
    // Its timeline filter: the edges that count at it, and for a place
    // reached through another every filled edge it is an end of (the
    // curve's fee to the fee router among them).
    const edges = n.via
      ? layout.edges
          .filter((e) => isFilled(e) && (filled.includes(e) || e.from === n.id || e.to === n.id))
          .map((e) => e.id)
      : filled.map((e) => e.id);
    out.push({
      id: n.id,
      side: a > b ? "left" : a < b ? "right" : byBand,
      used,
      toHolder,
      fromHolder,
      edges,
      holderEdges: filled.map((e) => e.id),
      inward: inward.length > 0,
      outward: outward.length > 0,
      rows: edges.length > 0 ? mapRowsOn(fill, edges) : 0,
      ...(n.via && (hostEdges.length > 0 || (!used && all))
        ? {
            through: {
              host: n.via,
              edges: hostEdges.map((e) => e.id),
              toPlace: hostEdges.some((e) => e.to === n.id || e.twoWay === true),
              toHost: hostEdges.some((e) => e.to === n.via || e.twoWay === true),
            },
          }
        : {}),
    });
  }
  // A place reached through another sits directly under its host, on its side.
  for (const p of out.filter((x) => x.through)) {
    const host = out.find((x) => x.id === p.through!.host);
    if (!host) continue;
    out.splice(out.indexOf(p), 1);
    out.splice(out.indexOf(host) + 1, 0, { ...p, side: host.side });
  }
  return out;
}

/** What kept sides (`mapKeepSides`) hold for: one layout, one address and
 *  one kind of read. A partial read (the newest rows only, no server totals)
 *  keeps its sides while older rows load; when the read turns whole the key
 *  changes, so the boxes settle once on the whole history's sides. */
export function mapSideKey(layout: MapLayout, fill: MapFill): string {
  const partial = fill.counted.rows < fill.counted.total && fill.totals !== "ledger";
  return `${layout.id}|${fill.subject.address}|${partial ? "partial" : "whole"}`;
}

/** The places with each box on the side it was first placed on: a side in
 *  `kept` stands, a place reached through another takes its host's, and a
 *  place not yet in `kept` is added to it. On a partial read the rows each
 *  way can change as older rows load; kept sides hold a box in its column.
 *  Run again on the same places it answers the same. */
export function mapKeepSides(places: MapPlace[], kept: Map<string, MapSide>): MapPlace[] {
  const placed = places.map((p) => (p.through ? p : { ...p, side: kept.get(p.id) ?? p.side }));
  const sideOf = new Map(placed.map((p) => [p.id, p.side]));
  const out = placed.map((p) =>
    p.through ? { ...p, side: sideOf.get(p.through.host) ?? kept.get(p.id) ?? p.side } : p,
  );
  for (const p of out) if (!kept.has(p.id)) kept.set(p.id, p.side);
  return out;
}

/** Whether a line is lit by the selection's edges: a line to the address by
 *  the place's edges with the address alone, the line to its host by the
 *  edges between them. */
export const mapLineHot = (p: MapPlace, hot: ReadonlySet<string>, through: boolean): boolean =>
  (through ? (p.through?.edges ?? []) : p.holderEdges).some((id) => hot.has(id));

/** Whether a place's box has a line to the address: an edge between them is
 *  filled, or, unused and reached through no other place, it is drawn dashed. */
export const mapLinesToHolder = (p: MapPlace): boolean => p.inward || p.outward || (!p.used && !p.through);

/** The short line between a place reached through another and its host,
 *  from the place's top to the host's bottom, down the middle of the column
 *  the two boxes share. */
export function mapThroughLine(id: string, host: Rect, box: Rect, toPlace: boolean, toHost: boolean): MapStarLine {
  const x = Math.min(host.x + host.w / 2, box.x + box.w / 2);
  return {
    id,
    points: [
      [x, box.y],
      [x, host.y + host.h],
    ],
    atBox: toPlace,
    atHolder: toHost,
  };
}

/** A box's timeline link: "4 tx →", or past the first read, where its rows
 *  are the newest ones the page holds and the box's "in all" line counts the
 *  rest, "4 newest tx →". The accessible name starts with the visible words. */
export function mapTxLink(p: MapPlace, title: string, fill: MapFill): { text: string; label: string } | null {
  if (p.rows === 0) return null;
  const n = p.rows.toLocaleString("en-US");
  const partial = fill.counted.rows < fill.counted.total && fill.totals !== "ledger";
  const words = partial ? `${n} newest tx` : `${n} tx`;
  const which = partial
    ? `${n} of the newest ${plural(fill.counted.rows, "transaction")}`
    : `${p.rows === 1 ? "" : "the "}${plural(p.rows, "transaction")}`;
  return { text: `${words} →`, label: `${words}: show ${which} with ${title} in the timeline` };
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
 *  segment runs across or along). */
export function mapArrowHead(tip: [number, number], from: [number, number], s = 5): string {
  const [x, y] = tip;
  if (Math.abs(y - from[1]) > Math.abs(x - from[0])) {
    const dir = Math.sign(y - from[1]) || 1;
    return `${x},${y} ${x - s},${y - dir * s * 1.4} ${x + s},${y - dir * s * 1.4}`;
  }
  const dir = Math.sign(x - from[0]) || 1;
  return `${x},${y} ${x - dir * s * 1.4},${y - s} ${x - dir * s * 1.4},${y + s}`;
}
