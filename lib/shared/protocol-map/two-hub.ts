// A protocol map drawn as a route diagram (ui-jobs 931): small boxes placed
// by what they are, and what moved written on the lines between them. Pure,
// and imports only types and star.ts: scripts/test loads it directly.
//
// THE SIDES. The address sits in the middle. The page's protocol is to its
// right: its router beside the address, a trunk from the router's right edge,
// and the protocol's places in one column off the trunk (the hub first, a box
// beside it on the same row, then the routes), with the protocol's places
// the address used directly at the bottom of that column. Other protocols
// are to the left, one column each, the nearest first. Other addresses are
// above. Below stays empty.
//
//              other addresses
//                     │ bus
//   ┌────┐       ┌────▾───┐      ┌──────┐   ┌─────┐  ┌───┐
//   │pool│◂──────│address │──────│router│─┬─│ hub │──│fee│
//   └────┘       └───┬────┘      └──────┘ ├─│route│  └───┘
//                    │                    └─│route│
//                    └──────────────────────│direct│
//
// THE LINES (`hubDraw`), each from its inner box to its outer box:
//   top    the address's top, up to a bus, across, up into the box's bottom
//   left   the address's left edge into the gutter, along it, into the box's
//          right edge; a column past the nearest runs from the address's
//          left edge down the nearest gutter to a lane under every box,
//          along the lane and up the gutter right of its column
//   under  the address's bottom, down, across under the router into the
//          box's left edge (below the router; else by the lane)
//   mid    the address's right edge to the router's left edge
//   spoke  the router's right edge to the trunk, along it, into the box
//   side   the hub's right edge to the box beside it
// Every segment runs in a gutter, on a lane under every box, or on a box's
// row between boxes, so no line crosses a box (`mapLineCrosses`).
//
// THE LABELS. A leg carries one label per direction that moved anything:
// a glyph for the way the value moves on screen along the line's last
// segment (▸ ◂ ▾ ▴), the main amount and "+N" for the rest. "in" is value
// toward the address (or toward the router, on a spoke), "out" the other way.

import { MAP_HOLDER, type MapAmount, type MapLine } from "./types";
import type { Rect } from "./star";

export { MAP_HOLDER };

/** A box's link: "7 tx", the timeline filtered to its transactions. */
export interface HubLink {
  text: string;
  label: string;
  href: string;
  edges: string[];
  /** A key the timeline's page resolves to the transactions the edges do
   *  not hold, or null. */
  box: string | null;
}

/** Where a box stands. `left` takes its `column` (0 the nearest). */
export type HubSlot = "top" | "left" | "holder" | "router" | "hub" | "beside" | "route" | "direct";

export interface HubNode {
  id: string;
  /** Its name, allowed to wrap onto two lines. */
  title: string;
  /** What it does: the box's tooltip, and the opened box's first line. */
  tip: string;
  slot: HubSlot;
  column?: number;
  /** The one figure a closed box shows: an amount with its receipt, or words
   *  ("7 tx"). */
  figure: { amount?: MapAmount; text?: string; words?: string };
  /** What the opened box adds: what sits there now, notes, a sentence. */
  detail: MapLine[];
  nowLabel?: string;
  /** The opened box's link to its transactions. */
  link: HubLink | null;
  /** The hub's small picture of its curve, and its across axis's words. */
  sketch?: { axis: string };
  /** The places in it with a page of their own (a CDP, a deposit, a loan),
   *  each linked from the opened box. */
  places?: { text: string; href: string }[];
  /** The address's "All N transactions". */
  all?: { text: string; href: string };
}

export type HubLegKind = "top" | "left" | "under" | "mid" | "spoke" | "side";

/** What moved one way along a leg, under its words. */
export interface HubLegSide {
  words: string;
  amounts: MapAmount[];
}

export interface HubLeg {
  id: string;
  kind: HubLegKind;
  /** The box nearer the address (the address, the router or the hub), and
   *  the box further out. */
  inner: string;
  outer: string;
  /** Toward the inner box, and away from it. */
  in: HubLegSide;
  out: HubLegSide;
  /** A sentence the leg's card adds (a figure the stored rows do not hold). */
  note?: string;
  /** Its transactions, by hash, for lighting the legs that share one. */
  txs: string[];
  link: HubLink | null;
}

export interface HubModel {
  nodes: HubNode[];
  legs: HubLeg[];
  /** The narrow list's groups, in order, each its legs in order. */
  groups: { title: string; legs: string[] }[];
  /** Some figures count the newest transactions read, not all. */
  partial: boolean;
}

/** The legs that share a transaction with `id`, the leg among them. */
export function hubLegsSharing(m: Pick<HubModel, "legs">, id: string): Set<string> {
  const leg = m.legs.find((l) => l.id === id);
  const out = new Set<string>([id]);
  if (!leg) return out;
  const txs = new Set(leg.txs);
  for (const l of m.legs) if (l.txs.some((h) => txs.has(h))) out.add(l.id);
  return out;
}

export type HubGlyph = "▸" | "◂" | "▾" | "▴";

/** One leg's drawing: its corners from the inner box to the outer box, the
 *  heads at each end, and its labels. */
export interface HubPath {
  id: string;
  points: [number, number][];
  atInner: boolean;
  atOuter: boolean;
}
export interface HubLabel {
  leg: string;
  dir: "in" | "out";
  glyph: HubGlyph;
  x: number;
  y: number;
}

/** The glyph for travel from `a` to `b` on screen. */
function glyphOf(a: [number, number], b: [number, number]): HubGlyph {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "▸" : "◂";
  return dy >= 0 ? "▾" : "▴";
}
const OPPOSITE: Record<HubGlyph, HubGlyph> = { "▸": "◂", "◂": "▸", "▾": "▴", "▴": "▾" };

/** How far right of the router's edge the trunk runs. */
export const HUB_TRUNK = 28;
/** The gap between a lane and the lowest box, and between two lanes. */
const LANE_GAP = 20;
/** Two labels on one leg stand this far either side of its anchor: above
 *  and below a line that ends across, left and right of one that ends up or
 *  down (a label is wider than it is tall). */
const LABEL_SPLIT = 14;
const LABEL_SPLIT_SIDEWAYS = 56;

const cx = (r: Rect) => r.x + r.w / 2;
const cy = (r: Rect) => r.y + r.h / 2;

/** Every leg's line and labels, from the measured boxes. A leg whose boxes
 *  did not measure is left out. */
export function hubDraw(
  m: Pick<HubModel, "nodes" | "legs">,
  boxes: Record<string, Rect>,
): { paths: HubPath[]; labels: HubLabel[] } {
  const me = boxes[MAP_HOLDER];
  if (!me) return { paths: [], labels: [] };
  const all = Object.values(boxes);
  const lowest = Math.max(...all.map((r) => r.y + r.h));
  const nodeOf = new Map(m.nodes.map((n) => [n.id, n]));
  // The left columns' right edges and left edges, nearest first.
  const cols = new Map<number, Rect[]>();
  for (const n of m.nodes)
    if (n.slot === "left" && boxes[n.id]) cols.set(n.column ?? 0, [...(cols.get(n.column ?? 0) ?? []), boxes[n.id]]);
  const colRight = (k: number) => Math.max(...(cols.get(k) ?? []).map((r) => r.x + r.w));
  const colLeft = (k: number) => Math.min(...(cols.get(k) ?? []).map((r) => r.x));
  // The nearest gutter's middle, between column 0 and the address.
  const g0 = cols.has(0) ? (colRight(0) + me.x) / 2 : me.x - 24;
  const tops = m.nodes.filter((n) => n.slot === "top" && boxes[n.id]).map((n) => boxes[n.id]);
  const bus = tops.length ? (Math.max(...tops.map((r) => r.y + r.h)) + me.y) / 2 : me.y - 24;
  const routerNode = m.nodes.find((n) => n.slot === "router");
  const ro = routerNode ? boxes[routerNode.id] : undefined;
  let lanes = 0;
  const paths: HubPath[] = [];
  const labels: HubLabel[] = [];
  for (const leg of m.legs) {
    const A = boxes[leg.inner];
    const B = boxes[leg.outer];
    if (!A || !B) continue;
    let pts: [number, number][];
    let anchor: [number, number];
    let vertical = false;
    switch (leg.kind) {
      case "top":
        pts = [
          [cx(A), A.y],
          [cx(A), bus],
          [cx(B), bus],
          [cx(B), B.y + B.h],
        ];
        anchor = [cx(B), (B.y + B.h + bus) / 2];
        vertical = true;
        break;
      case "left": {
        const k = nodeOf.get(leg.outer)?.column ?? 0;
        if (k === 0) {
          pts = [
            [A.x, cy(A)],
            [g0, cy(A)],
            [g0, cy(B)],
            [B.x + B.w, cy(B)],
          ];
          anchor = [g0, cy(B)];
        } else {
          const gk = (colRight(k) + colLeft(k - 1)) / 2;
          const lane = lowest + LANE_GAP * ++lanes;
          const y0 = A.y + A.h - 10;
          pts = [
            [A.x, y0],
            [g0, y0],
            [g0, lane],
            [gk, lane],
            [gk, cy(B)],
            [B.x + B.w, cy(B)],
          ];
          anchor = [gk, cy(B)];
        }
        break;
      }
      case "under": {
        const clear = Math.max(A.y + A.h, ro ? ro.y + ro.h : 0) + 8;
        if (cy(B) > clear)
          pts = [
            [cx(A), A.y + A.h],
            [cx(A), cy(B)],
            [B.x, cy(B)],
          ];
        else {
          const lane = lowest + LANE_GAP * ++lanes;
          pts = [
            [cx(A), A.y + A.h],
            [cx(A), lane],
            [B.x - 12, lane],
            [B.x - 12, cy(B)],
            [B.x, cy(B)],
          ];
        }
        const last = pts[pts.length - 1];
        anchor = [(cx(A) + B.x) / 2, last[1]];
        break;
      }
      case "mid": {
        const x = (A.x + A.w + B.x) / 2;
        pts = [
          [A.x + A.w, cy(A)],
          [x, cy(A)],
          [x, cy(B)],
          [B.x, cy(B)],
        ];
        anchor = [x, cy(A)];
        break;
      }
      case "spoke": {
        const t = A.x + A.w + HUB_TRUNK;
        pts = [
          [A.x + A.w, cy(A)],
          [t, cy(A)],
          [t, cy(B)],
          [B.x, cy(B)],
        ];
        anchor = [(t + B.x) / 2 + 4, cy(B)];
        break;
      }
      case "side":
        pts = [
          [A.x + A.w, cy(A)],
          [B.x, cy(A)],
        ];
        anchor = [(A.x + A.w + B.x) / 2, cy(A)];
        break;
    }
    // Drop repeated corners, so every segment has a length.
    pts = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
    const hasIn = leg.in.amounts.length > 0;
    const hasOut = leg.out.amounts.length > 0;
    paths.push({ id: leg.id, points: pts, atInner: hasIn, atOuter: hasOut });
    const out = glyphOf(pts[pts.length - 2], pts[pts.length - 1]);
    const both = hasIn && hasOut;
    const at = (d: "in" | "out"): [number, number] => {
      if (!both) return anchor;
      const sign = d === "out" ? -1 : 1;
      return vertical
        ? [anchor[0] + sign * LABEL_SPLIT_SIDEWAYS, anchor[1]]
        : [anchor[0], anchor[1] + sign * LABEL_SPLIT];
    };
    if (hasOut) labels.push({ leg: leg.id, dir: "out", glyph: out, x: at("out")[0], y: at("out")[1] });
    if (hasIn) labels.push({ leg: leg.id, dir: "in", glyph: OPPOSITE[out], x: at("in")[0], y: at("in")[1] });
  }
  return { paths, labels };
}

/** A label's words: the main amount and "+N" for the rest. */
export function hubLabelParts(
  side: HubLegSide,
  format: (a: MapAmount) => string,
): { main: string; more: number } | null {
  if (side.amounts.length === 0) return null;
  return { main: format(side.amounts[0]), more: side.amounts.length - 1 };
}
