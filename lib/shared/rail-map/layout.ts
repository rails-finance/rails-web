// The rail map's drawing geometry, shared by every family (ui-jobs 938,
// 944, 875, 948): a polyline's rounded path, a route's markers' room, the
// canvases and colours the contrast tests read, a group's shades, and the
// overview's grammar (railOverview): the loop, each open group's bundle to
// its stations, the gathered stub and the routes out to the left. A family
// adds its own fixed stations and flows around what that returns.
// Coordinates are SVG user units in a view's box. Pure, and imports only
// types.

import type {
  Pt,
  RailBundle,
  RailColour,
  RailInk,
  RailMark,
  RailStation,
  RailStationMarkPlace,
  RailStationShape,
  RailStrand,
  RailStrandSide,
  RailStub,
  RailTrack,
  RailViewState,
  RailZone,
} from "./types";
import { printCount } from "../plural.ts";

/** The surfaces the map draws on, light then dark: the page canvas (the map
 *  sits on it with no panel, ui-jobs 960) and a zone's band (globals.css
 *  --background, --surface-band). */
export const RAIL_CANVAS = { light: ["#FAFAFA", "#FCFBF9"], dark: ["#171B24", "#1A1E29"] } as const;

/** The sheet over the address's whole map on one transaction's map: the
 *  canvas's colour at this opacity (ui-jobs 954). What draws beneath it
 *  shows through at the rest. */
export const RAIL_SHEET = 0.75;

/** What a mark above the sheet sits on: the canvas `bg` with `under` (a
 *  line or fill beneath the sheet) showing through. */
export const railSheetBackdrop = (bg: string, under: string): string => railMix(under, bg, RAIL_SHEET);

/** The muted neutral of a line not used, solid, or not counted, dotted,
 *  light then dark (`--rail-idle`, set in
 *  components/shared/rail-map/rail-map.tsx, which a test checks; ui-jobs
 *  961). The line is decoration: an idle station's name in
 *  `--rail-idle-text` carries the meaning, so the line sits under 3:1 on
 *  both canvases, visible and quieter than every used line. It differs
 *  from the flows' sage in lightness in both themes (Miles, 3 Dec 2026). */
export const RAIL_IDLE = { light: "#D5DAE1", dark: "#353B47" } as const;

/** An idle station's name, light then dark (`--rail-idle-text`, ui-jobs
 *  957): rb-500 light, as the idle line's label; dark, rb-500's hue raised
 *  to 4.5:1 on the dark canvas and band. */
export const RAIL_IDLE_TEXT = { light: "#7B6D71", dark: "#7A89A3" } as const;

/** A count of another address's act on a position (ui-jobs 986), its
 *  triangle and figures, light then dark (`--rail-hit-caution`,
 *  `--rail-hit-critical`, set in components/shared/rail-map/rail-map.tsx):
 *  a redemption caution-700 light, caution-400 dark (the timeline's caution
 *  text, caution-600, reads 3.4:1 on the light canvas); a liquidation
 *  `--tone-critical-text`'s red-600 and red-400. Figures 4.5:1 on both
 *  canvases, and the canvas's colour on them hovered. */
export const RAIL_HIT_INK = {
  caution: { light: "#C2410C", dark: "#FB923C" },
  critical: { light: "#E7000B", dark: "#FF6467" },
} as const;

/** The dashed flow another address's act reached, light then dark: a
 *  redemption `--tone-caution-text` (caution-600, caution-400), a
 *  liquidation the timeline's `--tone-critical` (red-500). 3:1 on both
 *  canvases. */
export const RAIL_HIT_LINE = {
  caution: { light: "#EA580C", dark: "#FB923C" },
  critical: { light: "#FB2C36", dark: "#FB2C36" },
} as const;

/** The parked router's fill under the pointer or keyboard focus, light then
 *  dark (`--rail-router-hover`, ui-jobs 958): RAIL_IDLE_TEXT a shade
 *  lighter, its words in the canvas's colour still at 4.5:1 (4.51 light,
 *  6.13 dark). */
export const RAIL_ROUTER_HOVER = { light: "#7E7074", dark: "#8E9BB1" } as const;

/** The address's loop, light then dark (`--rail-loop`, set in
 *  components/shared/rail-map/rail-map.tsx): a neutral ink, white on the dark
 *  canvas, so no line's colour is the loop's (ui-jobs 948). */
export const RAIL_LOOP = { light: "#2B303B", dark: "#E6E9EF" } as const;

/** The protocol flows' sage, light then dark (`--rail-lane`), and its text
 *  shade (`--rail-lane-text`): thinner and quieter than any route. */
export const RAIL_LANE = {
  light: "#6A9A7B",
  dark: "#7FAF91",
  textLight: "#4F7D60",
  textDark: "#8FA597",
} as const;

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

// ── Strands (ui-jobs 997) ───────────────────────────────────────────────────

/** A strand's width and the step between two strands' centres: touching,
 *  edge to edge, as the Circle and District lines run (ui-jobs 1000). */
export const RAIL_STRAND = { w: 4, step: 4 } as const;

/** The strands' colours by side, the vars app/globals.css sets for each
 *  theme (standards/color-grammar.md, position axes): blue-500, green-600
 *  and violet-500 on the light canvas; blue-400, green-500 and violet-400 on
 *  the dark one. Each 3:1 on its canvas. The map and the timeline's flanks
 *  both read them. */
export const RAIL_STRAND_INK = {
  collateral: "var(--strand-collateral)",
  debt: "var(--strand-debt)",
  "paid-in": "var(--strand-paid-in)",
} as const;

/** A dashed act's casing: the canvas dashes inside (`dash` on, `gap` off,
 *  in px), and per drawing its width and the border either side at zoom 1:
 *  the map's (rail-one-drawing.tsx) and the timeline flanks' thinner one
 *  (spine-column.tsx). */
export const RAIL_CASED = {
  dash: 6,
  gap: 5,
  map: { w: 5, edge: 1.5 },
  flank: { w: 4, edge: 1 },
} as const;

/** One strand per side, their centres `RAIL_STRAND.step` apart around the
 *  line's centre. */
export const railStrands = (sides: readonly RailStrandSide[]): RailStrand[] =>
  sides.map((side, i) => ({ side, offset: (i - (sides.length - 1) / 2) * RAIL_STRAND.step }));

/** A polyline moved `offset` units to the right of its direction, each
 *  corner on the mitre of its two stretches' offsets (exact on the right
 *  angles the maps draw). */
export function railStrandPoints(points: readonly Pt[], offset: number): Pt[] {
  if (offset === 0 || points.length < 2) return points.map((p) => [p[0], p[1]] as Pt);
  const normal = (a: Pt, b: Pt): Pt => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Right of the direction in SVG's y-down frame.
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  const r = (n: number) => Math.round(n * 10) / 10;
  return points.map((p, i): Pt => {
    const before = i > 0 ? normal(points[i - 1], p) : null;
    const after = i < points.length - 1 ? normal(p, points[i + 1]) : null;
    if (!before || !after) {
      const n = (before ?? after)!;
      return [r(p[0] + n[0] * offset), r(p[1] + n[1] * offset)];
    }
    const m: Pt = [before[0] + after[0], before[1] + after[1]];
    const dot = m[0] * before[0] + m[1] * before[1] || 1;
    return [r(p[0] + (m[0] / dot) * offset), r(p[1] + (m[1] / dot) * offset)];
  });
}
// ── Markers (ui-jobs 960) ───────────────────────────────────────────────────

/** A marker's circle radius, a plain dot's radius, and the gap between two
 *  markers on one line (a route draws one, ui-jobs 961). */
export const RAIL_MARK = { r: 8, dot: 6, gap: 4 } as const;

/** A count's pill (ui-jobs 961), every count the map draws: its height, its
 *  figures' size, the room either side of them, and the gap between its foot
 *  and the marker under it. */
export const RAIL_PILL = { h: 14, size: 10.5, pad: 3, gap: 3 } as const;

/** A pill's width for its words: never narrower than it is tall. */
export const railPillWidth = (text: string): number =>
  Math.max(RAIL_PILL.h, railTextWidth(text, RAIL_PILL.size) + 2 * RAIL_PILL.pad);

/** The top of a count's pill over a marker on a line at `y`. */
export const railPillTop = (y: number): number => y - RAIL_MARK.r - RAIL_PILL.gap - RAIL_PILL.h;

/** A setting's mark on a station (decision 0075, ui-jobs 964): its
 *  circle's radius and its focus ring's. */
export const RAIL_STATION_MARK = { r: 9.5, ring: 14 } as const;

/** A mark's party badge (decision 0075, ui-jobs 965): the timeline's actor
 *  badge on a delegate's rate (spine-column.tsx `ActorBadge`, half its node
 *  across, 12 left of it and 2 up on a 32 node), scaled to the mark's
 *  circle: its centre from the mark's and its radius; a ring of the canvas
 *  `edge` wide. */
export const RAIL_PARTY_BADGE = { at: [-11.9, -5.9] as Pt, r: 4.75, edge: 1.2, glyph: 6 } as const;

/** How far inside a capsule's end an in-capsule mark's centre sits, and how
 *  far from that end the station's name keeps clear of it: the circle
 *  (r 9.5) and 4.5 more. */
export const RAIL_CAPSULE_MARK = { inset: 14, room: 28 } as const;

/** Where a station's mark sits: the centre of its leading (left) end, where
 *  its route's line meets it (`lead`), or inside a capsule 14 from its start
 *  or its end (`start`, `end`; on a dot station, beside it). */
export const railStationMarkAt = (
  s: { at: Pt; shape: RailStationShape; w?: number },
  place: RailStationMarkPlace = "lead",
): Pt => {
  const half = s.shape === "pill" ? (s.w ?? 0) / 2 : 0;
  const i = RAIL_CAPSULE_MARK.inset;
  if (place === "end") return [s.at[0] + (half ? half - i : i), s.at[1]];
  if (place === "start" && half) return [s.at[0] - half + i, s.at[1]];
  return [s.at[0] - (half || i), s.at[1]];
};

/** A capsule's name with in-capsule marks at its `start`, its `end` or
 *  both: centred on the station where it clears them, else centred in the
 *  room between them, cut short with "…" where it still does not fit
 *  (12 px bold, measured a tenth wide). */
export function railCapsuleLabel(
  s: { at: Pt; w?: number },
  label: string,
  ends: { start?: boolean; end?: boolean },
): { x: number; text: string } {
  const half = (s.w ?? 0) / 2;
  const width = (t: string) => railTextWidth(t, 13.2);
  const x0 = s.at[0] - half + (ends.start ? RAIL_CAPSULE_MARK.room : 14);
  const x1 = s.at[0] + half - (ends.end ? RAIL_CAPSULE_MARK.room : 14);
  const w = width(label);
  if (s.at[0] - w / 2 >= x0 && s.at[0] + w / 2 <= x1) return { x: s.at[0], text: label };
  const x = (x0 + x1) / 2;
  if (w <= x1 - x0) return { x, text: label };
  let n = label.length;
  while (n > 1 && width(`${label.slice(0, n).trimEnd()}…`) > x1 - x0) n--;
  return { x, text: `${label.slice(0, n).trimEnd()}…` };
}

/** A station mark's box: its circle, the count's pill above it and, with
 *  `party`, the badge at its top left. */
export function railStationMarkBox(
  [x, y]: Pt,
  count: string,
  party = false,
): { x0: number; x1: number; y0: number; y1: number } {
  const half = Math.max(RAIL_STATION_MARK.r, railPillWidth(count) / 2);
  const b = RAIL_PARTY_BADGE;
  return {
    x0: party ? Math.min(x - half, x + b.at[0] - b.r - b.edge) : x - half,
    x1: x + half,
    y0: y - RAIL_STATION_MARK.r - RAIL_PILL.gap - RAIL_PILL.h,
    y1: y + RAIL_STATION_MARK.r,
  };
}

/** The least a press area measures across (WCAG 2.5.8). */
const MIN_HIT = 24;

/** A count as a marker writes it: "1,234". */
export const railMarkCount = (n: number): string => n.toLocaleString("en-US");

/** Whether a marker draws its count: all but a router marker whose count
 *  is the route's. */
export const railMarkCounted = (m: Pick<RailMark, "all">): boolean => !m.all;

type MarkSize = Pick<RailMark, "kind" | "n" | "all">;

/** One marker's room along its line: its circle or its count's pill, the
 *  wider, and a counted marker at least as wide as its press area, with the
 *  gap, needs (24, WCAG 2.5.8). */
export const railMarkWidth = (m: MarkSize): number =>
  Math.max(
    2 * RAIL_MARK.r,
    railMarkCounted(m) ? Math.max(railPillWidth(railMarkCount(m.n)), MIN_HIT - RAIL_MARK.gap) : 0,
  );

/** A route's markers' room along its line, side by side. */
export const railMarksWidth = (marks: readonly MarkSize[]): number =>
  marks.reduce((w, m, i) => w + railMarkWidth(m) + (i > 0 ? RAIL_MARK.gap : 0), 0);

/** The way toward a stretch's station at a point on it: along the segment
 *  the point lies on, against the points where the stretch's head marks its
 *  start (`head`: it runs from the station to the address). */
export function railMarkDir(
  points: readonly (readonly [number, number])[],
  at: readonly [number, number],
  head: boolean,
): Pt {
  let best: Pt = [1, 0];
  let bestD = Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len2 = dx * dx + dy * dy || 1;
    const k = Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / len2));
    const d = Math.hypot(a[0] + k * dx - at[0], a[1] + k * dy - at[1]);
    if (d < bestD) {
      bestD = d;
      const len = Math.sqrt(len2);
      best = [dx / len, dy / len];
    }
  }
  return head ? [-best[0], -best[1]] : best;
}

/** Each marker's box, its count above it, the row centred on `at` along a
 *  level line: what a marker keeps clear of. */
export function railMarkBoxes(
  marks: readonly MarkSize[],
  [x, y]: Pt,
): { x0: number; x1: number; y0: number; y1: number }[] {
  const cs = railMarkCentres(marks, x);
  return marks.map((m, i) => {
    const w = railMarkWidth(m);
    return {
      x0: cs[i] - w / 2,
      x1: cs[i] + w / 2,
      y0: railMarkCounted(m) ? railPillTop(y) : y - RAIL_MARK.r,
      y1: y + RAIL_MARK.r,
    };
  });
}

/** Each counted marker's press area (ui-jobs 960): its circle and its count,
 *  from the count's top to past the circle, reaching half the gap toward
 *  each neighbour, so neighbours' areas meet and never overlap, and at the
 *  row's ends only as far as 24 across needs (WCAG 2.5.8). A router marker
 *  with no count has none: it opens nothing. */
export function railMarkHitBoxes(
  marks: readonly MarkSize[],
  [x, y]: Pt,
): ({ x0: number; x1: number; y0: number; y1: number } | null)[] {
  const cs = railMarkCentres(marks, x);
  const half = RAIL_MARK.gap / 2;
  return marks.map((m, i) => {
    if (!railMarkCounted(m)) return null;
    const w = railMarkWidth(m);
    const first = i === 0;
    const last = i === marks.length - 1;
    let l = first ? 0 : half;
    let r = last ? 0 : half;
    const short = Math.max(0, MIN_HIT - (w + l + r));
    if (first && last) [l, r] = [short / 2, short / 2];
    else if (first) l += short;
    else if (last) r += short;
    return { x0: cs[i] - w / 2 - l, x1: cs[i] + w / 2 + r, y0: railPillTop(y) - 1, y1: y + RAIL_MARK.r + 2 };
  });
}

/** Each marker's middle along its line, the row centred on `at`. */
export function railMarkCentres(marks: readonly MarkSize[], at: number): number[] {
  let x = at - railMarksWidth(marks) / 2;
  return marks.map((m) => {
    const w = railMarkWidth(m);
    const c = x + w / 2;
    x += w + RAIL_MARK.gap;
    return Math.round(c * 10) / 10;
  });
}

// ── Colour ──────────────────────────────────────────────────────────────────

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

/** `a` mixed with `b` by `t` (0 is `a`). */
export function railMix(a: string, b: string, t: number): string {
  const [x, y] = [hex(a), hex(b)];
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i] - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase()}`;
}

const luminance = (c: string) => {
  const f = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = hex(c).map(f);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The WCAG contrast of two colours. */
export function railContrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** The backdrops a mark above the sheet sits on, light then dark: each
 *  canvas, and the sheet over a zone's band. A mark crossing a dimmed line
 *  sits on that line's colour at a quarter, which `railSheetBackdrop` gives. */
export function railSheetBackdrops(): { light: string[]; dark: string[] } {
  const of = ([canvas, band]: readonly [string, string]) => [canvas, band, railSheetBackdrop(canvas, band)];
  return { light: of(RAIL_CANVAS.light), dark: of(RAIL_CANVAS.dark) };
}

/** What a mark above the sheet sits on where it crosses a dimmed line or
 *  a zone's edge, light then dark: its halo, the canvas's colour
 *  (components/shared/rail-map/rail-map.tsx, HALO), so no dimmed colour
 *  shows through beside it. */
export const railSheetCrossing = (): { light: string; dark: string } => ({
  light: RAIL_CANVAS.light[0],
  dark: RAIL_CANVAS.dark[0],
});

/** How far toward white each route of a group runs, first to last: the
 *  first in the group's colour, then lighter tints. */
export const RAIL_SHADE_TINTS = [0, 0.38, 0.62] as const;

/** The most a colour can mix toward white and still read at `min` on every
 *  light canvas. */
function tintRoom(c: string, min: number): number {
  const ok = (t: number) => RAIL_CANVAS.light.every((bg) => railContrast(railMix(c, "#FFFFFF", t), bg) >= min);
  if (!ok(0)) return 0;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** A line louder than the idle grey on the light canvas (3.2:1 there). */
const SHADE_MIN = 3.4;

/** A group's shades, one a route, first to last (ui-jobs 948): the first
 *  the group's colour; each after it a lighter tint. On the dark canvas a
 *  tint mixes toward white; on the light one it is held where the line
 *  still reads (SHADE_MIN, its casing where the colour is pale) and its
 *  text at 4.5:1, the tints scaled into that room so they stay apart. */
export function railShades(c: RailInk, n: number): RailInk[] {
  const tints = Array.from({ length: n }, (_, i) => RAIL_SHADE_TINTS[i] ?? Math.min(0.8, 0.31 * i));
  const last = tints[n - 1] || 1;
  const ink = c.ink ?? c.light;
  const lineRoom = c.cased ? 1 : Math.min(1, tintRoom(c.light, SHADE_MIN) / last);
  const inkRoom = Math.min(1, tintRoom(ink, 4.5) / last);
  return tints.map((t, i) => {
    if (i === 0) return c;
    const light = railMix(c.light, "#FFFFFF", t * lineRoom);
    const text = railMix(ink, "#FFFFFF", t * inkRoom);
    return {
      light,
      dark: railMix(c.dark, "#FFFFFF", t),
      ...(text !== light ? { ink: text } : {}),
      ...(c.cased ? { cased: true } : {}),
    };
  });
}

/** The colour of a group's `i`th route: its group's for the first, a
 *  shade (`--rail-market-<key>-<i>`) after. */
export const railShadeColour = (group: string, i: number): RailColour =>
  i === 0 ? `market:${group}` : `market:${group}-${i}`;

// ── Text ────────────────────────────────────────────────────────────────────

/** About how wide a run of text is at `size`, semibold: above what Inter
 *  measures, so a label given this room never runs into what follows. */
export const railTextWidth = (text: string, size: number): number => Math.round(text.length * size * 0.6);

/** The words of the gathered stub's capsule: "A", "A and B", or two names
 *  and "and N others" ("ysyBOLD, sfrxUSD and 2 others"). */
export function railStubText(names: readonly string[]): string {
  if (names.length <= 2) return names.join(" and ");
  const rest = names.length - 2;
  return `${names.slice(0, 2).join(", ")} and ${rest} ${rest === 1 ? "other" : "others"}`;
}

// ── Lines ───────────────────────────────────────────────────────────────────

const dedupe = (pts: Pt[]): Pt[] =>
  pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.05);

/** The longest a band's 45° step runs before it turns vertical. */
const STEP_RUN = 30;
/** Two bands' verticals sit this far apart. */
const BAND_STEP = 34;

/** A route's bend radius on the overview (`railPathD`'s default). */
const BEND_R = 14;

/** A band's step at full length for a rise of `dy`: half the rise, up to
 *  STEP_RUN. */
const bandRun = (dy: number): number => (Math.abs(dy) <= 1 ? 0 : Math.min(Math.abs(dy) / 2, STEP_RUN));

/** The least rise a band takes as a step, a vertical and a step with
 *  every corner's whole radius: a vertical of 2 × BEND_R between two
 *  diagonals of 2 × BEND_R. */
const STEP_RISE = 2 * BEND_R * (1 + Math.SQRT2);

/** A band from its junction `j` to height `ty`, running out in `dir`, its
 *  last point level at `ty` (ui-jobs 967). A rise under STEP_RISE is one
 *  45° diagonal centred on `xv`, whose corners take smaller arcs when the
 *  rise is short. A rise from STEP_RISE up is level, a 45° step, vertical
 *  at `xv`, a 45° step and level again, the steps shortened so the
 *  vertical holds two whole bends. */
export function bandPoints(j: Pt, ty: number, xv: number, dir: 1 | -1): Pt[] {
  const dy = ty - j[1];
  if (Math.abs(dy) <= 1) return [j, [xv, ty]];
  const s = Math.sign(dy);
  if (Math.abs(dy) < STEP_RISE) {
    const a = Math.abs(dy) / 2;
    return dedupe([j, [xv - dir * a, j[1]], [xv + dir * a, ty]]);
  }
  const a = Math.min(STEP_RUN, (Math.abs(dy) - 2 * BEND_R) / 2);
  return dedupe([j, [xv - dir * a, j[1]], [xv, j[1] + s * a], [xv, ty - s * a], [xv + dir * a, ty]]);
}

/** Each band's vertical: those rising, top first, and those falling,
 *  bottom first, each a step further out, so no two cross. */
function bandVerticals(items: { jy: number; ty: number }[], x0: number, dir: 1 | -1): number[] {
  const up = items.map((x, i) => (x.ty < x.jy - 1 ? i : -1)).filter((i) => i >= 0);
  const down = items
    .map((x, i) => (x.ty > x.jy + 1 ? i : -1))
    .filter((i) => i >= 0)
    .reverse();
  const xv = items.map(() => x0 + dir * STEP_RUN);
  up.forEach((i, rank) => (xv[i] = x0 + dir * (STEP_RUN + rank * BAND_STEP)));
  down.forEach((i, rank) => (xv[i] = x0 + dir * (STEP_RUN + rank * BAND_STEP)));
  return xv;
}

/** Each line's vertical, for lines leaving one side of the loop in groups
 *  (a bundle's lines, ui-jobs 960): those rising, top first, and those
 *  falling, bottom first, each further out, a bundle's lines a line's
 *  width apart and the next group's a band's step further, so no two cross. */
function lineVerticals(items: { jy: number; ty: number; group: number }[], x0: number): number[] {
  const xv = items.map(() => x0 + STEP_RUN);
  const up = items.map((x, i) => (x.ty < x.jy - 1 ? i : -1)).filter((i) => i >= 0);
  const down = items
    .map((x, i) => (x.ty > x.jy + 1 ? i : -1))
    .filter((i) => i >= 0)
    .reverse();
  for (const run of [up, down]) {
    let x = x0 + STEP_RUN;
    run.forEach((i, rank) => {
      if (rank > 0) x += items[i].group === items[run[rank - 1]].group ? RAIL_BUNDLE_GAP : BAND_STEP;
      xv[i] = x;
    });
  }
  return xv;
}

// ── The overview ────────────────────────────────────────────────────────────

/** A bundle's lines sit this far apart; its stations this far apart. */
export const RAIL_BUNDLE_GAP = 8;
export const RAIL_ROW_STEP = 46;
/** A station pill's least width. */
const STATION_W = 170;
/** A route's name ends this far left of its station; its markers end this
 *  far left of its name. */
const NAME_GAP = 14;
const MARK_GAP = 8;
/** The overview's name size (the drawing's). */
export const RAIL_NAME_SIZE = 12;
/** The left column's ends, their names over them. */
const OUT_X = 50;
const OUT_NAME_X = 38;

/** An "arrow" station's head (ui-jobs 967): an open chevron, its tip `tip`
 *  left of the station's point, where the route's line ends, and its two
 *  arms running `back` right of the tip and `half` above and below it, at
 *  45°, drawn at the line's weight with a mitred point. `hit` is the side
 *  of the square a press lands in, centred on the head. */
export const RAIL_ARROW = { tip: 5, back: 6, half: 6, hit: 24 } as const;

/** An arrow station's head as a path: one arm, the tip, the other arm.
 *  `way` -1 points it left (the map's); 1 points it right (a pop-up's
 *  drawing, whose line runs left to right). */
export const railArrowD = ([x, y]: Pt, way: -1 | 1 = -1): string => {
  const { tip, back, half } = RAIL_ARROW;
  const t = x + way * tip;
  return `M ${t - way * back} ${y - half} L ${t} ${y} L ${t - way * back} ${y + half}`;
};

/** An arrow's arm, tip to end. */
export const RAIL_ARROW_ARM = Math.hypot(RAIL_ARROW.back, RAIL_ARROW.half);

/** What a family gives the overview's grammar. */
export interface RailOverviewSpec {
  groups: readonly { key: string; short: string }[];
  /** The route kinds every group has, top first, with their names. */
  routes: readonly { kind: string; name: string }[];
  /** A group's own route kinds where groups differ (Morpho's markets and
   *  vaults, ui-jobs 963); absent, `routes`. */
  routesOf?: (group: string) => readonly { kind: string; name: string }[];
  /** A group route's station on the overview: its id and name. */
  station: (group: string, kind: string) => { id: string; label: string };
  /** "branch" and "branches": the stub's count. */
  noun: { one: string; many: string };
  state: RailViewState;
  /** The loop's least centre x and radius. */
  loopX: number;
  loopR: number;
  /** The top of the bundles' column. */
  top: number;
  /** The least height of the loop's top, where lines rise from it to rows
   *  above (ui-jobs 960: none runs down into it). */
  loopTop?: number;
  /** The least x of the stations' column. */
  minStationX: number;
  /** The routes out to the left (Outside), top first. `leaves`: its far
   *  end is outside the protocol (another address, a pool, a DEX), so it
   *  ends in an arrow; else in a station (ui-jobs 967). */
  outside: readonly { route: string; name: string; leaves: boolean }[];
  /** The zones the groups sit in, top first (ui-jobs 963): one zone each,
   *  holding its groups' bundles and one stub for those it gathers.
   *  Absent, each open group takes a zone and every
   *  gathered group goes into one stub under them. */
  zones?: readonly RailOverviewZone[];
}

/** A zone of groups on the overview (ui-jobs 963): its key, its name
 *  ("Core"), its groups' keys, and whether it carries its name as a title. */
export interface RailOverviewZone {
  key: string;
  name: string;
  groups: readonly string[];
  titled?: boolean;
  /** Its title keeps its name's case (a market's token symbols, "wstETH /
   *  USDC · 86%"); absent, the title is in capitals. */
  keepCase?: boolean;
  /** Lines under its title, each taking RAIL_ZONE_NOTE.room more above
   *  the zone's first row. */
  note?: readonly string[];
  /** The zone and the groups in it draw dimmed. */
  dim?: boolean;
}

/** A zone's title (ui-jobs 963): its size, its letters' tracking, its
 *  baseline's inset from the zone's top-left corner, and the room it takes
 *  above the zone's first row. Drawn in --rail-idle-text, which reads at
 *  4.5:1 on the band in both themes. */
export const RAIL_ZONE_TITLE = { size: 10.5, tracking: 0.9, x: 12, y: 18, room: 22 } as const;

/** A zone title's width: its letters with their tracking, measured as
 *  capitals, above what Inter draws, as railTextWidth is. */
export const railZoneTitleWidth = (text: string): number =>
  Math.round(text.length * (RAIL_ZONE_TITLE.size * 0.75 + RAIL_ZONE_TITLE.tracking));

/** A zone's note under its title: its size, and each line's step below
 *  the one above, the room it adds above the zone's first row. */
export const RAIL_ZONE_NOTE = { size: 11, room: 15 } as const;

/** The least width a titled zone takes so its title and note fit. */
const zoneTextWidth = (z: RailOverviewZone): number =>
  z.titled
    ? Math.max(railZoneTitleWidth(z.name), ...(z.note ?? []).map((l) => railTextWidth(l, RAIL_ZONE_NOTE.size))) +
      2 * RAIL_ZONE_TITLE.x
    : 0;

/** A zone's title placed in its box's top-left, in capitals unless
 *  `keepCase`. */
export const railZoneTitle = (
  box: RailZone["box"],
  name: string,
  keepCase = false,
): NonNullable<RailZone["title"]> => ({
  text: keepCase ? name : name.toUpperCase(),
  at: [box.x + RAIL_ZONE_TITLE.x, box.y + RAIL_ZONE_TITLE.y],
});

/** Where a mark for the whole zone sits (ui-jobs 963, a market's E-Mode):
 *  a circle's centre a step right of its title, on the title's middle. */
export const railZoneTitleAnchor = (t: NonNullable<RailZone["title"]>): Pt => [
  t.at[0] + railZoneTitleWidth(t.text) + 16,
  t.at[1] - Math.round(RAIL_ZONE_TITLE.size * 0.35),
];

/** The overview's grammar, laid out: the loop, the stations' column (its x,
 *  width and right end), each open group's station rows, the stub's row,
 *  the column's bottom, and the pieces of the view it draws. */
export interface RailOverviewBase {
  loop: { c: Pt; r: number };
  stationX: number;
  stationW: number;
  stationEnd: number;
  rows: { group: string; ys: number[] }[];
  /** The stub's row; null with zones, whose stubs carry theirs. */
  stubY: number | null;
  bottom: number;
  tracks: RailTrack[];
  stations: RailStation[];
  zones: RailZone[];
  bundles: RailBundle[];
  stub: RailStub | null;
  /** With zones, each zone's stub, top first; else none. */
  stubs: RailStub[];
  routeStations: Record<string, string[]>;
}

/** A route's name over its line, ending left of the station at `x`, and
 *  its markers' place left of the name, `mw` their room. */
export function railNameLeftOf(x: number, y: number, name: string, mw: number) {
  const end = x - NAME_GAP;
  return {
    name: { text: name, at: [end, y - 10] as Pt, anchor: "end" as const },
    pill: [Math.round((end - railTextWidth(name, RAIL_NAME_SIZE) - MARK_GAP - mw / 2) * 10) / 10, y] as Pt,
    w: railTextWidth(name, RAIL_NAME_SIZE) + (mw > 0 ? MARK_GAP + mw : 0),
  };
}

/** A group's map's left side as the overview draws a group's zone (ui-jobs
 *  965): the zone's left edge 10 left of `x`, the leftmost thing the zone
 *  holds; each route's name over its line, right-aligned 4 short of that
 *  edge, as `railNameLeftOf` sets it; and every route's markers on one
 *  centre, the middle of the level run from the last junction (`from`, the
 *  rightmost of the routes' junctions) to left of the widest name. */
export function railGroupLeft(x: number, names: readonly string[], from: number) {
  const end = x - NAME_GAP;
  const runTo = end - Math.max(...names.map((n) => railTextWidth(n, RAIL_NAME_SIZE))) - MARK_GAP;
  const mid = Math.round(((from + 10 + runTo) / 2) * 10) / 10;
  return {
    edge: x - 10,
    name: (text: string, y: number) => ({ text, at: [end, y - 10] as Pt, anchor: "end" as const }),
    pill: (y: number): Pt => [mid, y],
  };
}

export function railOverview(spec: RailOverviewSpec): RailOverviewBase {
  const { state } = spec;
  const routesOf = (g: string) => spec.routesOf?.(g) ?? spec.routes;
  const halfOf = (n: number) => ((n - 1) / 2) * RAIL_ROW_STEP;
  // The zones the column runs through: the family's, or one holding every
  // group, whose open groups take a zone each and whose stub sits under
  // them all.
  const zoned = spec.zones != null;
  const zoneList: readonly RailOverviewZone[] = spec.zones ?? [
    { key: "", name: "", groups: spec.groups.map((g) => g.key) },
  ];
  const openZones = state.openZones ?? (state.open ? zoneList.map((z) => z.key) : []);

  // The column, top down, zone by zone: each open group's rows, then the
  // zone's stub. A zone's stub is shut until the reader opens it.
  let y = spec.top;
  const items: { group: string | null; zone: string; yb: number; top: number; bottom: number; lines: number }[] = [];
  const stubRows: { zone: RailOverviewZone; y: number; shut: boolean; groups: RailOverviewSpec["groups"] }[] = [];
  const zoneSpans: {
    key: string;
    name: string;
    titled: boolean;
    keepCase: boolean;
    note?: readonly string[];
    dim?: boolean;
    top: number;
    bottom: number;
  }[] = [];
  const open: RailOverviewSpec["groups"][number][] = [];
  for (const z of zoneList) {
    const mine = spec.groups.filter((g) => z.groups.includes(g.key));
    const gathered = mine.filter((g) => state.gathered.includes(g.key));
    const shut = gathered.length > 0 && !openZones.includes(z.key);
    const top = y;
    // A titled zone's rows start under its title.
    if (zoned && z.titled) y += RAIL_ZONE_TITLE.room + (z.note?.length ?? 0) * RAIL_ZONE_NOTE.room;
    const first = y;
    let last = y;
    for (const g of mine.filter((x) => !shut || !state.gathered.includes(x.key))) {
      open.push(g);
      const n = routesOf(g.key).length;
      const half = halfOf(n);
      const yb = y + 50 + half;
      items.push({ group: g.key, zone: z.key, yb, top: y, bottom: yb + half + 26, lines: n });
      last = yb + half + 26;
      y = last + 22;
    }
    if (gathered.length > 0) {
      // A zone of its stub alone keeps its count's room above the line.
      const sy = zoned && last === first ? first + 34 : y + 18;
      stubRows.push({ zone: z, y: sy, shut, groups: gathered });
      if (shut) items.push({ group: null, zone: z.key, yb: sy, top: sy - 15, bottom: sy + 15, lines: 1 });
      last = sy + 15 + (zoned ? 14 : 0);
    }
    if (zoned) {
      // Its edge clears its last group's zone by 6.
      zoneSpans.push({
        key: z.key,
        name: z.name,
        titled: z.titled === true,
        keepCase: z.keepCase === true,
        ...(z.note?.length ? { note: z.note } : {}),
        ...(z.dim ? { dim: true } : {}),
        top,
        bottom: last + 6,
      });
      y = last + 6 + 22;
    }
  }
  const lone = zoned ? null : (stubRows[0] ?? null);
  const stubY = lone?.y ?? null;
  const bottom = zoned
    ? zoneSpans.length
      ? zoneSpans[zoneSpans.length - 1].bottom
      : spec.top
    : stubY != null
      ? stubY + 15
      : y - 22;

  // The loop: centred on the column, wide enough that its junctions sit
  // apart, and far enough right that the left column's names fit.
  const m = items.length;
  const r = Math.max(spec.loopR, m > 1 ? ((m - 1) * 44) / 1.6 : 0);
  const cy = Math.max(
    m > 0 ? Math.round((items[0].yb + items[m - 1].yb) / 2) : spec.top + 120,
    (spec.loopTop ?? 0) + r,
  );
  // The routes out to the left: each junction and row, and each line's
  // vertical out from the loop's left. A route's markers sit right of its
  // name on the run it holds level, which the loop moves right to make.
  const no = spec.outside.length;
  const lsp = Math.max(120, Math.min(160, (bottom - spec.top) / Math.max(1, no)));
  const ojys = spec.outside.map((_, k) => Math.round(cy + (k - (no - 1) / 2) * 0.6 * r));
  const lys = spec.outside.map((_, k) => Math.round(cy + (k - (no - 1) / 2) * lsp));
  const lOff = bandVerticals(
    spec.outside.map((_, k) => ({ jy: ojys[k], ty: lys[k] })),
    0,
    -1,
  );
  const outMarksW = spec.outside.map((o) => railMarksWidth(state.marks[o.route] ?? []));
  const outMarkAt = spec.outside.map((o) => Math.max(OUT_X + 14, OUT_NAME_X + railTextWidth(o.name, 13) + 10));
  const outNameW = Math.max(0, ...spec.outside.map((o) => railTextWidth(o.name, 13)));
  const leftNeed = Math.max(
    OUT_NAME_X + outNameW + 8 + 2 * STEP_RUN,
    ...spec.outside.map((_, k) => (outMarksW[k] > 0 ? outMarkAt[k] + outMarksW[k] + MARK_GAP + STEP_RUN - lOff[k] : 0)),
    // A line coming down onto its row turns level right of its name, which
    // sits over the row (a loop grown tall, ui-jobs 963).
    ...spec.outside.map((o, k) =>
      lys[k] > ojys[k] + 1 ? OUT_NAME_X + railTextWidth(o.name, 13) + 6 + STEP_RUN - lOff[k] : 0,
    ),
  );
  const cx = Math.max(spec.loopX, Math.round(leftNeed + 24 + r));
  const c: Pt = [cx, cy];
  const jsp = m > 1 ? Math.min(64, (1.6 * r) / (m - 1)) : 0;
  const onRight = (jy: number): Pt => [Math.round((cx + Math.sqrt(r ** 2 - (jy - cy) ** 2)) * 10) / 10, jy];
  const js = items.map((_, i) => onRight(Math.round(cy + (i - (m - 1) / 2) * jsp)));

  // Each line on its own band (ui-jobs 960): from the interchange's outer
  // edge, or the loop where the loop runs further out at the line's height
  // (the stub's from its junction on the loop), level, one step to its
  // row and level again, so no line draws inside the loop and none turns
  // twice the same way.
  const x1 = cx + r + 24;
  const lines = items.flatMap((it, i) =>
    it.group == null
      ? [{ item: i, k: 0, from: js[i], ty: it.yb }]
      : Array.from({ length: it.lines }, (_, k) => ({
          item: i,
          k,
          from: ((y): Pt => [Math.max(js[i][0] + 9, onRight(y)[0]), y])(
            js[i][1] + (k - (it.lines - 1) / 2) * RAIL_BUNDLE_GAP,
          ),
          ty: it.yb + (k - (it.lines - 1) / 2) * RAIL_ROW_STEP,
        })),
  );
  const lineXv = lineVerticals(
    lines.map((l) => ({ jy: l.from[1], ty: l.ty, group: l.item })),
    x1,
  );
  const bands = lines.map((l, j) => bandPoints(l.from, l.ty, lineXv[j], 1));
  // Where each band's step would end at full length: the column and the
  // markers sit from there, so a step shortened for its bends moves neither.
  const reach = lines.map((l, j) => lineXv[j] + bandRun(l.ty - l.from[1]));
  const runFrom = Math.max(x1 + 30, ...reach);

  // The stations' column: right of the fans, with room for every name
  // and markers over its line.
  const count = (k: number) => `${printCount(k)} ${k === 1 ? spec.noun.one : spec.noun.many}`;
  const stubTextOf = (row: (typeof stubRows)[number]) =>
    row.shut ? railStubText(row.groups.map((g) => g.short)) : `Gather ${count(row.groups.length)}`;
  // A group's markers share one centre x (ui-jobs 960), so its column
  // holds its widest name and, left of every name, its widest markers.
  const allRoutes = [spec.routes, ...open.map((g) => routesOf(g.key))].flat();
  const nameW = Math.max(...allRoutes.map((rt) => railTextWidth(rt.name, RAIL_NAME_SIZE)));
  const marksW = Math.max(
    0,
    ...open.flatMap((g) => routesOf(g.key).map((rt) => railMarksWidth(state.marks[`${rt.kind}:${g.key}`] ?? []))),
  );
  const labelW = Math.max(
    nameW + (marksW > 0 ? MARK_GAP + marksW + 16 : 0),
    ...stubRows.filter((row) => row.shut).map((row) => railTextWidth(count(row.groups.length), RAIL_NAME_SIZE)),
  );
  const S0 = Math.max(spec.minStationX, Math.ceil((runFrom + 16 + labelW + NAME_GAP) / 10) * 10);
  const labels = open.flatMap((g) => routesOf(g.key).map((rt) => spec.station(g.key, rt.kind).label));
  // The stub's capsule is as wide as a station, its words given room.
  const stubWords = stubRows.map(stubTextOf);
  const SW = Math.max(
    STATION_W,
    ...labels.map((l) => railTextWidth(l, 12) + 24),
    ...stubWords.map((t) => railTextWidth(t, 12) + 52),
    // A zone's box is 30 wider than the column.
    ...(zoned ? zoneList.map((z) => zoneTextWidth(z) - 30) : []),
  );
  const E = S0 + SW;

  const tracks: RailTrack[] = [];
  const stations: RailStation[] = [];
  const zones: RailZone[] = [];
  const bundles: RailBundle[] = [];
  const rows: { group: string; ys: number[] }[] = [];
  const routeStations: Record<string, string[]> = {};
  items.forEach((it, i) => {
    if (it.group == null) return;
    const g = it.group;
    const routes = routesOf(g);
    const n = routes.length;
    const ys = routes.map((_, k) => it.yb + (k - (n - 1) / 2) * RAIL_ROW_STEP);
    rows.push({ group: g, ys });
    routes.forEach((rt, k) => {
      const id = `${rt.kind}:${g}`;
      const ty = ys[k];
      const band = bands[lines.findIndex((l) => l.item === i && l.k === k)];
      const pts: Pt[] = [...band, [S0, ty]];
      const at = railNameLeftOf(S0, ty, rt.name, railMarksWidth(state.marks[id] ?? []));
      tracks.push({ route: id, points: pts, pill: at.pill, name: at.name });
      const st = spec.station(g, rt.kind);
      stations.push({ id: st.id, at: [S0 + SW / 2, ty], shape: "pill", w: SW, label: st.label });
      routeStations[id] = [st.id];
    });
    // Its markers share one centre: the middle of the run every line holds
    // level, from the last line to turn level to left of the widest name.
    const own = tracks.slice(-n);
    const runFrom = Math.max(...reach.filter((_, j) => lines[j].item === i));
    const runTo = S0 - NAME_GAP - nameW - MARK_GAP;
    const mid = Math.round(((runFrom + runTo) / 2) * 10) / 10;
    for (const t of own) t.pill = [mid, t.points[t.points.length - 1][1]];
    // A group's zone is the link to its map (ui-jobs 965); inside a family's
    // zone it sits inset, clear of the zone's edge.
    const box = zoned
      ? { x: S0 - 4, y: it.top, w: SW + 14, h: it.bottom - it.top }
      : { x: S0 - 10, y: it.top, w: SW + 20, h: it.bottom - it.top };
    zones.push({ id: `group:${g}`, box, ...(zoneSpans.find((z) => z.key === it.zone)?.dim ? { dim: true } : {}) });
    bundles.push({
      group: g,
      interchange: { at: js[i], h: (n - 1) * RAIL_BUNDLE_GAP + 18 },
    });
  });

  // Each zone's box, from its top to its last row, its title in its
  // top-left where it carries one (ui-jobs 963); first in the list, so its
  // groups' zones draw over it.
  zones.unshift(
    ...zoneSpans.map((z) => {
      const box = { x: S0 - 10, y: z.top, w: SW + 30, h: z.bottom - z.top };
      const title = z.titled ? railZoneTitle(box, z.name, z.keepCase) : null;
      return {
        id: `zone:${z.key}`,
        box,
        ...(title ? { title } : {}),
        ...(title && z.note
          ? { note: { lines: [...z.note], at: [title.at[0], title.at[1] + RAIL_ZONE_NOTE.room] as Pt } }
          : {}),
        ...(z.dim ? { dim: true } : {}),
      };
    }),
  );

  const stubOf = (row: (typeof stubRows)[number]): RailStub => {
    const i = items.findIndex((it) => it.group == null && it.zone === row.zone.key);
    return {
      groups: row.groups.map((g) => g.key),
      ...(zoned ? { zone: row.zone.key, name: row.zone.name } : {}),
      open: !row.shut,
      points: row.shut ? [...bands[lines.findIndex((l) => l.item === i)], [S0, row.y]] : [],
      junction: row.shut ? js[i] : null,
      at: [S0, row.y],
      w: SW,
      text: stubTextOf(row),
      count: { text: row.shut ? count(row.groups.length) : "", at: [S0 - NAME_GAP, row.y - 10] },
    };
  };
  const stub = lone ? stubOf(lone) : null;
  const stubs = zoned ? stubRows.map(stubOf) : [];

  // The routes out to the left, spread over the column, each with its name
  // over it. A route that leaves the protocol ends in an arrow pointing away
  // from the loop; any other ends in a station (ui-jobs 967).
  const ojs = ojys.map((jy): Pt => [Math.round((cx - Math.sqrt(r ** 2 - (jy - cy) ** 2)) * 10) / 10, jy]);
  const x1l = cx - r - 24;
  const lxv = lOff.map((o) => x1l + o);
  spec.outside.forEach((o, k) => {
    const ly = lys[k];
    const end = o.leaves ? OUT_X - RAIL_ARROW.tip : OUT_X + 9;
    const pts = [...bandPoints(ojs[k], ly, lxv[k], -1), [end, ly] as Pt];
    tracks.push({
      route: o.route,
      points: pts,
      junction: ojs[k],
      pill: [Math.round((outMarkAt[k] + outMarksW[k] / 2) * 10) / 10, ly],
    });
    stations.push({
      id: o.route,
      at: [OUT_X, ly],
      shape: o.leaves ? "arrow" : "dot",
      label: o.name,
      labelAt: [OUT_NAME_X, ly - 16],
    });
    routeStations[o.route] = [o.route];
  });

  return {
    loop: { c, r },
    stationX: S0,
    stationW: SW,
    stationEnd: E,
    rows,
    stubY,
    // Below the loop too, so a line down from its bottom runs down.
    bottom: Math.max(bottom, cy + r - 30, ...lys.map((v) => v + 12)),
    tracks,
    stations,
    zones,
    bundles,
    stub,
    stubs,
    routeStations,
  };
}

/** A view's stubs: one per zone, or its one stub (ui-jobs 963). */
export const railStubsOf = (v: { stub: RailStub | null; stubs?: RailStub[] }): RailStub[] =>
  v.stubs ?? (v.stub ? [v.stub] : []);

/** A stub's key among the zones the reader opened: its zone's, or "" for
 *  a view's one stub. */
export const railStubKey = (s: Pick<RailStub, "zone">): string => s.zone ?? "";

/** A stub's pop-up and junction id: "stub", or "stub:<zone>". */
export const railStubPopupId = (s: Pick<RailStub, "zone">): string => (s.zone ? `stub:${s.zone}` : "stub");

/** The overview drawn with every group open and no markers: a view with
 *  no model (a test's, or a page before its answer). */
export const RAIL_VIEW_STATE_NONE: RailViewState = { gathered: [], open: false, marks: {} };
