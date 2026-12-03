// The rail map's drawing geometry, shared by every family (ui-jobs 938,
// 944, 875): a polyline's rounded path, the widths of a pill and a chip,
// where a group card's chips and border pills sit, and the canvases the
// contrast tests read. Coordinates are SVG user units in a view's box. Pure,
// and imports nothing.

import type { Pt } from "./types";

/** The surfaces the map draws on, light then dark: the panel (raised) and
 *  a zone's band (globals.css --surface-raised, --surface-band). */
export const RAIL_CANVAS = { light: ["#FFFFFF", "#FCFBF9"], dark: ["#151921", "#1A1E29"] } as const;

/** The grey of a line not touched, light then dark (`--rail-idle`, set in
 *  components/shared/rail-map/rail-map.tsx): a solid line at 3:1 on both
 *  canvases of its theme, under every used colour (ui-jobs 947). */
export const RAIL_IDLE = { light: "#88909c", dark: "#646c78" } as const;

/** A polyline as an SVG path, its corners rounded by `r` (shortened where a
 *  stretch is too short to take the whole radius). */
export function railPathD(points: readonly Pt[], r = 14): string {
  if (points.length === 0) return "";
  const f = (n: number) => Math.round(n * 10) / 10;
  let d = `M ${f(points[0][0])} ${f(points[0][1])}`;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i];
    if (i === points.length - 1) {
      d += ` L ${f(x)} ${f(y)}`;
      break;
    }
    const [px, py] = points[i - 1];
    const [nx, ny] = points[i + 1];
    const lin = Math.hypot(x - px, y - py);
    const lout = Math.hypot(nx - x, ny - y);
    const k = Math.min(r, lin / 2, lout / 2);
    const ax = x - ((x - px) / lin) * k;
    const ay = y - ((y - py) / lin) * k;
    const bx = x + ((nx - x) / lout) * k;
    const by = y + ((ny - y) / lout) * k;
    d += ` L ${f(ax)} ${f(ay)} Q ${f(x)} ${f(y)} ${f(bx)} ${f(by)}`;
  }
  return d;
}

/** A point on a circle at x, above (-1) or below (+1) its centre, to a
 *  tenth of a unit. */
export const railOnCircleX = (c: Pt, r: number, x: number, side: -1 | 1): Pt => [
  x,
  Math.round((c[1] + side * Math.sqrt(r ** 2 - (x - c[0]) ** 2)) * 10) / 10,
];
/** A point on a circle at y, left (-1) or right (+1) of its centre. */
export const railOnCircleY = (c: Pt, r: number, y: number, side: -1 | 1): Pt => [
  Math.round((c[0] + side * Math.sqrt(r ** 2 - (y - c[1]) ** 2)) * 10) / 10,
  y,
];

/** About how wide a group card's chip runs at 11px, with its padding: 6.2
 *  units a character, above the widest measured on localhost (4.96 a
 *  character, semibold: "Peg swap · 12 tx · 3 via Zap router" ran 171.4). */
export const railChipWidth = (text: string): number => Math.round(text.length * 6.2 + 14);

/** A group card's chips start this far in, with this gap between them. */
export const RAIL_CHIP_INSET = 14;
export const RAIL_CHIP_GAP = 6;
/** The top of a card's row of chips: the routes not used, by name; a used
 *  route's pill rests on the card's top border (ui-jobs 944). */
export const RAIL_CHIP_TOP = 41;
export const RAIL_CHIP_STEP = 24;

/** Where each chip of a card sits: in order along a row, a chip that would
 *  run past the card's inner width starting the next row. */
export function railChipPlaces(texts: string[], cardW: number): { x: number; row: number; w: number }[] {
  const inner = cardW - RAIL_CHIP_INSET * 2;
  let x = 0;
  let row = 0;
  return texts.map((t) => {
    const w = railChipWidth(t);
    if (x > 0 && x + w > inner) {
      row += 1;
      x = 0;
    }
    const at = { x: RAIL_CHIP_INSET + x, row, w };
    x += w + RAIL_CHIP_GAP;
    return at;
  });
}

/** Where a card's used routes' pills sit on its top border, from 18 in, 8
 *  apart: the x of each that fits before the corner, in order; the rest
 *  (null) go inside, after the chips (ui-jobs 944). */
export function railBorderPlaces(texts: string[], cardW: number): (number | null)[] {
  let x = 18;
  let full = false;
  return texts.map((t) => {
    const w = railPillWidth(t);
    if (full || x + w > cardW - 16) {
      full = true;
      return null;
    }
    const at = x;
    x += w + 8;
    return at;
  });
}

/** About how wide a pill's words run at 11.5px, semibold, with its padding. */
export const railPillWidth = (text: string): number => Math.round(text.length * 6.5 + 18);
