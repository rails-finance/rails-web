// The two-hub drawing of a protocol map (ui-jobs 931): the address's places
// in the left column, the address, a router between the address and the
// second hub, the hub on the right with its routes stacked under it. Every
// line runs in a gutter or along the frame's right edge, so none crosses a
// box. Pure, and imports only types and star.ts: scripts/test loads it
// directly.
//
//   places ─┐            ┌──────┐       ┌──────┐
//   places ─┼─ address ──│router│──────│ hub  │──┐
//   places ─┘            └──────┘       └──────┘  │ trunk
//                                       ┌──────┐  │
//                                       │route │◄─┤
//                                       └──────┘  │
//                                       ┌──────┐  │
//                                       │route │◄─┘
//                                       └──────┘
//
// A place's line follows star.ts's left side (`mapStarLines`). The address
// and the router, and the router and the hub, are joined by one straight
// line across the gutter between them where their boxes share a height,
// else by a line that turns down or up in the middle of that gutter. The
// routes hang off a trunk run down the frame's right of the hub's column,
// HUB_TRUNK past its edge: a line from the hub's right edge into the trunk,
// down it, and into each route's right edge, with a head at the route.

import { MAP_HOLDER, type MapAmount, type MapLine } from "./types";
import { mapStarLines, type Rect } from "./star";

/** Amounts one way under their words, as a box draws "from this address". */
export interface HubFlow {
  words: string;
  amounts: MapAmount[];
}

export interface HubLink {
  text: string;
  label: string;
  href: string;
  edges: string[];
  txs: string[];
}

export interface HubBox {
  id: string;
  title: string;
  blurb: string;
  flows: HubFlow[];
  /** The fill's lines after the flows: "now", notes, a via sentence. */
  lines: MapLine[];
  nowLabel?: string;
  tx: HubLink | null;
  /** The heads of its line: toward its hub, toward the box. */
  toHub: boolean;
  fromHub: boolean;
}

export interface HubModel {
  holder: {
    now: MapLine[];
    nowLabel: string;
    /** USDp, GOLDp and POLAR held at the head, each with its receipt. */
    tokens: MapAmount[];
    total: number;
    allHref: string;
  };
  /** The address's places, the left column, in the layout's order. */
  places: HubBox[];
  /** The router between the address and the hub (Polaris: the zap router). */
  zap: HubBox | null;
  /** The second hub (Polaris: the bonding curve), with the price now and
   *  its floor where read. */
  curve: (HubBox & { spot: MapAmount | null; floor: MapAmount | null }) | null;
  /** Under the hub: its routes (Polaris: the USDp PSM, the GOLDp PSM, POLAR,
   *  the fee router). */
  routes: HubBox[];
  /** The rows the hub boxes read are the newest the page holds, not all. */
  partial: boolean;
}

/** The phone list's order: the address, the zap router, the curve with its
 *  routes nested under it, then the places. */
export function hubPhoneOrder(m: HubModel): { id: string; nested: boolean }[] {
  return [
    { id: MAP_HOLDER, nested: false },
    ...(m.zap ? [{ id: m.zap.id, nested: false }] : []),
    ...(m.curve
      ? [{ id: m.curve.id, nested: false }, ...m.routes.map((r) => ({ id: r.id, nested: true }))]
      : m.routes.map((r) => ({ id: r.id, nested: false }))),
    ...m.places.map((p) => ({ id: p.id, nested: false })),
  ];
}

/** How far right of the hub's column the routes' trunk runs. */
export const HUB_TRUNK = 16;

export type HubTone = "holder" | "hub";

/** One line of the drawing: its corners, its tone (the address's transfers,
 *  or the hub's routes) and its heads, at its first point and at its last. */
export interface HubLine {
  id: string;
  tone: HubTone;
  points: [number, number][];
  atStart: boolean;
  atEnd: boolean;
}

/** A line across the gutter between two boxes side by side, `a` left of
 *  `b`: straight where they share a height, else turning in the gutter. */
export function hubJoin(id: string, tone: HubTone, a: Rect, b: Rect): HubLine {
  const x0 = a.x + a.w;
  const x1 = b.x;
  const lo = Math.max(a.y, b.y);
  const hi = Math.min(a.y + a.h, b.y + b.h);
  if (hi - lo >= 8) {
    // The shared band's middle, no lower than 40px into it, so the line sits
    // near the boxes' heads where their titles are.
    const y = lo + Math.min((hi - lo) / 2, 40);
    return {
      id,
      tone,
      points: [
        [x0, y],
        [x1, y],
      ],
      atStart: true,
      atEnd: true,
    };
  }
  const ya = a.y + a.h / 2;
  const yb = b.y + b.h / 2;
  const mx = (x0 + x1) / 2;
  return {
    id,
    tone,
    points: [
      [x0, ya],
      [mx, ya],
      [mx, yb],
      [x1, yb],
    ],
    atStart: true,
    atEnd: true,
  };
}

/** Every line of the drawing, from the measured boxes. */
export function hubLines(m: {
  holder: Rect;
  places: { id: string; r: Rect; atHolder: boolean; atBox: boolean }[];
  router?: { id: string; r: Rect } | null;
  hub?: { id: string; r: Rect } | null;
  routes: { id: string; r: Rect }[];
}): HubLine[] {
  const out: HubLine[] = mapStarLines(
    m.holder,
    m.places.map((p) => ({ ...p, side: "left" as const })),
  ).map((l) => ({ id: l.id, tone: "holder", points: l.points, atStart: l.atBox, atEnd: l.atHolder }));
  if (m.router) out.push(hubJoin(m.router.id, "holder", m.holder, m.router.r));
  if (m.router && m.hub)
    out.push({ ...hubJoin(m.hub.id, "hub", m.router.r, m.hub.r), id: `${m.router.id}<->${m.hub.id}` });
  if (m.hub && m.routes.length > 0) {
    const h = m.hub.r;
    const right = Math.max(h.x + h.w, ...m.routes.map((r) => r.r.x + r.r.w));
    const tx = right + HUB_TRUNK;
    // Out of the hub's right edge near its head, as the joins above sit.
    const y0 = h.y + Math.min(h.h / 2, 40);
    for (const r of m.routes) {
      const y1 = r.r.y + Math.min(r.r.h / 2, 24);
      out.push({
        id: r.id,
        tone: "hub",
        points: [
          [h.x + h.w, y0],
          [tx, y0],
          [tx, y1],
          [r.r.x + r.r.w, y1],
        ],
        atStart: false,
        atEnd: true,
      });
    }
  }
  return out;
}
