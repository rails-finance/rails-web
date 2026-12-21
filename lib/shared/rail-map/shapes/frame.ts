// The frame every shape shares (rails-ops standards/rail-map-shapes.md
// sections 2, 3 and 5): a family's facts and each band's shape template
// turned into the one map's drawing (`RailOneMapView`) and each position's
// window on it. The wallet an upright bar on the west edge, each line
// leaving it level with its own row, the protocol bar beside it, both cut
// into a pill per position window; the outside block off the wallet's west
// side; sections under caps headings, bands one step apart, each band's
// stations in one column in side order,
// holdings checked together joined by a connector, the band's mechanics east
// of the column; the trunks east of the bands in rule 9's order, each
// actor's thin trunk in its act's tone, its line meeting the station the act
// took from on a node of its own, from above; each route's crossing, the icons of the assets it moved
// on each strand just east of the protocol bar; a two-strand route flush out
// of its station, one rail per side set apart, then one line again before
// the protocol bar, each rail's icon nearest the bar; the service lines
// thin and muted, a station's settings on one line from the wallet above
// its routes, each third party's line from its symbol just east of the
// wallet beneath them, a dedicated line where an asset passes (standard
// section 3). The map
// carries no count: used or not shows as solid or muted. Set in stone: no
// place depends on what the wallet did, only on the shape and the
// deployment's bands. Every place comes from lib/shared/rail-map-grammar.ts.
// Pure, and imports nothing through `@/`.

import type { Pt, RailStrandSide, RailZone } from "../types";
import { railStrands } from "../layout";
import type {
  RailOneBand,
  RailOneCount,
  RailOneIcon,
  RailOneLane,
  RailOneLook,
  RailOneMapView,
  RailOneParty,
  RailOneRate,
  RailOneStation,
  RailOneText,
  RailOneTrack,
} from "../one-map";
import { railOneDotted, railOneFinish, railOneLit, railOneShift } from "../one-map";
import { railOneWheel } from "../one-map-wheel";
import { RAIL_MAP_GRAMMAR as G, type RailMapType } from "../../rail-map-grammar";
import { railShapeCentreColumns, type RailShapeColumnName } from "./columns";
import type {
  RailShapeActor,
  RailShapeAssets,
  RailShapeBand,
  RailShapeEnd,
  RailShapeFacts,
  RailShapeFlowDef,
  RailShapeKind,
  RailShapeParty,
  RailShapePartyDef,
  RailShapeRoute,
  RailShapeSection,
  RailShapeSlot,
  RailShapeTapDef,
  RailShapeTemplate,
  RailShapeTrunk,
  RailShapeWindow,
} from "./types";

/** A shape's band template from a band's facts. */
export type RailShapeTemplateFn = (band: RailShapeBand, section: RailShapeSection) => RailShapeTemplate;

/** A pill of the wallet's bar and of the protocol's: a window's, or one
 *  for lines no window holds. */
export interface RailShapePill {
  y: number;
  h: number;
  /** The window it stands beside. */
  window?: string;
}

/** A shape layout's result: the drawing, each position's window, and the
 *  wallet bar's pills (`hub.bar` draws the bar whole). */
export interface RailShapeLayout {
  view: RailOneMapView;
  windows: RailShapeWindow[];
  wallet: { x: number; w: number; pills: RailShapePill[] };
  /** The stations each of the wallet's routes reaches, by its select: its
   *  `to`, its `back` where it runs between two, and where a side's assets
   *  are held (`holds`), which that side's rail reaches too; with each, the
   *  account's wheel it stands in. */
  reaches: Record<string, string[]>;
}

/** An act's tone (decision 0075 point 6). */
const TONE: Record<RailShapeActor, "caution" | "critical"> = {
  redeemer: "caution",
  liquidator: "critical",
  absorber: "critical",
};

/** Rule 9: sinks nearest the bands, then cover, then actors, then rewards. */
const EAST: Record<RailShapeTrunk["role"], number> = { sink: 0, cover: 1, actor: 2, rewards: 3 };

/** The trunks in east order. */
export const railShapeTrunkOrder = (trunks: readonly RailShapeTrunk[]): RailShapeTrunk[] =>
  trunks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => EAST[a.t.role] - EAST[b.t.role] || a.i - b.i)
    .map(({ t }) => t);

const TOP = 24;
const SX = G.column.station;
/** The wallet's bar, the protocol bar, and the bands' west edge (x 0 while
 *  laying out, `DX` once moved). */
const BAR_X = G.hub.x;
const BAR_E = BAR_X + G.hub.wall;
const WALL_X = BAR_E + G.hub.barGap;
const DX = WALL_X + G.hub.wall + G.hub.wallGap;
/** Where every line from the wallet starts, before the move: the wallet
 *  bar's east edge. */
const WEST = BAR_E - DX;
/** A position window's east edge, before the move: every window holds
 *  the column at one point of its width. */
const WIN_EAST = SX - Math.round(G.window.at * G.window.w) + G.window.w;
/** A yield's return under its row, clear of the row's line and icons. */
const UNDER = 26;
/** A route between two stations: its upright this far west of the column. */
const BACK = 34;

// ── The labels' room (standard section 3, set in stone). The renderer
// (components/shared/rail-map/rail-one-drawing.tsx, `fs`) draws a label
// clamp(floor, base × z, cap) screen px tall, so on the map it is that over
// z, largest at the smallest zoom it shows at. Its marks scale too (k =
// 1/√z): a station, a wheel's tyre and an asset's icon by max(1, k), a
// strand max(4, 4k) wide, a thin line 2k. The names of stations, trunks,
// bands and sections show at every zoom, so their room is kept at the floor
// `G.zoom.min`; the line words (routes', rails', service lines' and flows')
// show from `G.zoom.near`, so theirs is kept there. A label stays 2 px on
// screen from another and 3 px from every mark but its own line, which it
// may sit beside ──
/** What a zoom gives a label and the marks round it, on the map. */
function roomAt(z: number) {
  const size = (t: RailMapType) => Math.min(t.cap, Math.max(t.floor, t.base * z)) / z;
  const k = 1 / Math.sqrt(z);
  const km = Math.max(1, k);
  const name = size(G.type.name);
  const strand = Math.max(G.stroke.strand, G.stroke.strand * k) / 2;
  return {
    km,
    name,
    caption: size(G.type.caption),
    holder: size(G.type.holder),
    clear: 2 / z,
    gap: 3 / z,
    /** A station name's foot over its point (`beside`): the station's
     *  edge, scaled as a station is, and 3 px. */
    nameFoot: G.station.edge * km + 3 / z,
    /** A station name's line box (`leading-tight`). */
    nameH: 1.25 * name,
    /** A strand's half width, a two-strand line's, a thin line's. */
    strand,
    pair: G.stroke.strandStep / 2 + strand,
    thin: (G.stroke.thin * k) / 2,
  };
}
const ZMIN = G.zoom.min;
/** Every zoom's names, at the floor. */
const F = roomAt(ZMIN);
/** The line words, from the zoom they show at. */
const N = roomAt(G.zoom.near);
const NAME = F.name;
const HOLDER = F.holder;
const CLEAR = F.clear;
const NAME_FOOT = F.nameFoot;
const NAME_H = F.nameH;
/** A wheel's outer radius at the floor from its hole's (the renderer's
 *  `wheelR`: the hole, never under a station's radius, then two rings and a
 *  station's white). */
const rimAt = (half: number) => Math.max(half, G.station.r * F.km) + (2 * G.station.ring + G.station.r) * F.km;
/** A route's words: over its line (or a split route's rail) by its line's
 *  half width and half the word, so the word sits beside the line. */
const WORD_OVER = Math.ceil(N.pair + N.caption / 2) + 1;
/** A service line's name over it, by the same rule. */
const SERVICE_WORD = Math.max(G.service.label, Math.ceil(N.thin + N.caption / 2) + 1);
/** A split route's rails' centres off its row. */
const APART = G.split.gap / 2 + G.stroke.strand / 2;
/** How far a station's name rises where a split route comes into it, so
 *  it clears the upper rail at every zoom and the rail's word from the zoom
 *  the word shows at. */
const LIFT = Math.max(
  0,
  ...[F, N].map((r) => APART + r.strand + r.gap - r.nameFoot),
  APART + WORD_OVER + N.caption / 2 + N.clear - N.nameFoot,
);

/** A label's width in ems in the map's face (DM Sans), letter by letter,
 *  bold or not, set a tenth wide: never narrower than the page draws it. */
export function railShapeLabelEm(text: string, bold = false): number {
  let w = 0;
  for (const ch of text)
    w += /[MW]/.test(ch)
      ? 0.95
      : /[mw]/.test(ch)
        ? 0.82
        : /[Iijl]/.test(ch)
          ? 0.3
          : /[ftr]/.test(ch)
            ? 0.38
            : /[A-Z]/.test(ch)
              ? bold
                ? 0.74
                : 0.7
              : /[a-z]/.test(ch)
                ? bold
                  ? 0.58
                  : 0.55
                : ch === " "
                  ? 0.25
                  : 0.6;
  return 1.1 * w;
}

/** A mechanic's name's width at the floor, bold. */
const mechW = (text: string) => railShapeLabelEm(text, true) * NAME;

/** The wallet's route into a station (a route between two stations aside). */
const ownRoute = (tpl: RailShapeTemplate, id: string) => tpl.routes.find((r) => r.to === id && !r.back);
/** Whether a two-strand route comes into the station, split into rails. */
const splitInto = (tpl: RailShapeTemplate, id: string) => {
  const r = ownRoute(tpl, id);
  return !!r && r.sides.length > 1 && !r.toWallet;
};
/** How far a station's name rises over its row: over a split route's upper
 *  rail, else over its route's icons, which grow as it does under zoom 1. */
const ICON_LIFT = Math.max(
  0,
  ...Array.from({ length: 15 }, (_, i) => roomAt(ZMIN + ((1 - ZMIN) * i) / 14)).map(
    (r) => (G.crossing.icon / 2) * r.km + r.gap - r.nameFoot,
  ),
);
/** How far over its row a station's settings line runs (standard section
 *  3, where third parties sit): over its route's upper rail (or icons) and
 *  the word over it, from the zoom the words show at; over the rail and
 *  icons at the floor. Its name stands over it. 0 where the station has
 *  none. */
const settingRise = (tpl: RailShapeTemplate, id: string) => {
  if (!(tpl.settings ?? []).includes(id)) return 0;
  const route = !!ownRoute(tpl, id);
  const split = splitInto(tpl, id);
  const top = split ? APART : 0;
  const reach = (r: typeof F) => (route ? Math.max(split ? r.strand : r.pair, (G.crossing.icon / 2) * r.km) : 0);
  return Math.ceil(
    Math.max(
      top + reach(N) + N.gap + N.thin,
      route ? top + WORD_OVER + N.caption / 2 + N.clear + N.thin : 0,
      top + reach(F) + F.gap + F.thin,
    ),
  );
};
/** A one-line route's name: past the room its crossing's icons can take. */
const ROUTE_NAME_X =
  G.crossing.first +
  (G.crossing.most - 1) * G.crossing.step +
  G.crossing.morePast +
  G.crossing.more / 2 +
  G.crossing.name;
/** Whether a station's name, from the zoom the words show at, could reach
 *  west over its one-line route's word: the name ending as far west as any
 *  station's does (west of a wheel's rim and a loop beside it). */
const overWord = (tpl: RailShapeTemplate, id: string) => {
  const r = ownRoute(tpl, id);
  const label = tpl.slots.find((s) => s.id === id)?.label;
  if (!r || !label || splitInto(tpl, id)) return false;
  const west = SX - rimAt(G.wheel.r) - BACK - railShapeLabelEm(label, true) * N.name;
  return west < ROUTE_NAME_X + railShapeLabelEm(r.label, true) * N.caption + N.clear;
};
/** How far a station's name rises over its row: over a split route's upper
 *  rail, else over its route's icons, and its word where the name could
 *  reach over it; and over its settings line. */
const liftOf = (tpl: RailShapeTemplate, id: string) => {
  const word = overWord(tpl, id) ? Math.ceil(WORD_OVER + N.caption / 2 + N.clear - N.nameFoot) : 0;
  const base = splitInto(tpl, id) ? LIFT : ownRoute(tpl, id) ? Math.max(Math.ceil(ICON_LIFT), word) : 0;
  const rise = settingRise(tpl, id);
  if (!rise) return base;
  return Math.max(base, Math.ceil(rise + Math.max(...[F, N].map((r) => r.thin + r.gap - r.nameFoot))));
};
/** How far a station's name reaches over its row at a zoom's room (the
 *  floor's by default). */
const nameTop = (tpl: RailShapeTemplate, id: string, r = F) =>
  tpl.slots.find((s) => s.id === id)?.label ? r.nameFoot + r.nameH + liftOf(tpl, id) : 0;
/** How far its route's line (a split route's lower rail) and icons reach
 *  under its row, from the zoom the words show at: its words stand over it. */
const wordFoot = (tpl: RailShapeTemplate, id: string) => {
  if (!ownRoute(tpl, id)) return 0;
  const icon = (G.crossing.icon / 2) * N.km;
  return splitInto(tpl, id) ? APART + Math.max(N.strand, icon) : Math.max(N.pair, icon);
};
/** How far its route's words reach over its row, from the zoom they show at. */
const wordTop = (tpl: RailShapeTemplate, id: string) =>
  ownRoute(tpl, id) ? (splitInto(tpl, id) ? APART : 0) + WORD_OVER + N.caption / 2 : 0;
/** How far a station's names reach over its row from the zoom the words
 *  show at: its own, its route's word, its settings line's name. */
const labelTop = (tpl: RailShapeTemplate, id: string) => {
  const rise = settingRise(tpl, id);
  return Math.max(nameTop(tpl, id, N), wordTop(tpl, id), rise ? rise + SERVICE_WORD + N.caption / 2 : 0);
};
/** How far its line (a split route's lower rail) reaches under its row at
 *  the floor. */
const lineFoot = (tpl: RailShapeTemplate, id: string) => {
  const icon = ownRoute(tpl, id) ? (G.crossing.icon / 2) * F.km : 0;
  return splitInto(tpl, id) ? APART + Math.max(F.strand, icon) : Math.max(F.pair, icon);
};
/** The first line under a station's row: its name over it clear of its
 *  route's line and icons from the zoom the words show at, and the line
 *  clear of them at the floor (2 px, as one label from another, so a
 *  position's window takes it with its pill). */
const underFirst = (tpl: RailShapeTemplate, id: string) =>
  Math.ceil(Math.max(wordFoot(tpl, id) + N.gap + SERVICE_WORD + N.caption / 2, lineFoot(tpl, id) + F.clear + F.thin));
/** One line under a station to the next: room for the lower one's name
 *  over it and an asset's icon on the upper one. */
const UNDER_STEP = Math.max(G.service.row / 2, Math.ceil(SERVICE_WORD + N.caption / 2 + N.clear + N.thin));

/** A third party's line on a band: its def, and the band's party it
 *  stands for, where the wallet gave one a say. */
interface PartyAt {
  def: RailShapePartyDef;
  fact?: RailShapeParty;
}

/** A band's third-party lines: each the template gives its stations, then
 *  each other party the band has, named by its role. */
function partiesOf(tpl: RailShapeTemplate, band: RailShapeBand): PartyAt[] {
  const has = (id: string) => tpl.slots.some((s) => s.id === id);
  const out: PartyAt[] = (tpl.parties ?? [])
    .filter((d) => has(d.slot))
    .map((def) => ({ def, fact: band.parties?.find((p) => p.role === def.role && p.station === def.slot) }));
  for (const p of band.parties ?? [])
    if (has(p.station) && !out.some((o) => o.fact === p))
      out.push({ def: { role: p.role, slot: p.station, label: p.role, does: p.does }, fact: p });
  return out;
}

/** A role as a selection's word: "Rate delegate" → "rate-delegate". */
const slug = (role: string) => role.toLowerCase().replace(/[^a-z0-9]+/g, "-");

interface SlotAt {
  slot: RailShapeSlot;
  y: number;
  /** Its nodes' x: the west node for routes, then one per actor's line;
   *  in a wheel, its stops. */
  nodes: number[];
  taps: RailShapeTapDef[];
}

/** A wheel (standard section 3): its slots, its centre, its hole's radius,
 *  its outer radius, and each actor's one line down into its rim. */
interface WheelAt {
  id: string;
  slots: string[];
  c: Pt;
  half: number;
  R: number;
  taps: { actor: RailShapeActor; defs: RailShapeTapDef[]; x: number; ty: number; below?: true }[];
}

/** The lines a template draws into the slots `ids`: routes, settings and
 *  dedicated service lines, one per actor, and the mechanics. */
function linesMeeting(tpl: RailShapeTemplate, ids: ReadonlySet<string>): number {
  const at = (e: RailShapeEnd) => "slot" in e && ids.has(e.slot);
  return (
    tpl.routes.filter((r) => ids.has(r.to) || (r.back != null && ids.has(r.back))).length +
    (tpl.settings ?? []).filter((id) => ids.has(id)).length +
    (tpl.services ?? []).filter((sv) => sv.slot != null && ids.has(sv.slot)).length +
    new Set(tpl.taps.filter((t) => ids.has(t.slot)).map((t) => t.actor)).size +
    tpl.flows.filter((f) => at(f.from) || at(f.to)).length
  );
}

/** The wheels a band's template draws: its `wheels`, else each account of
 *  two or more slots that as many lines meet as meet the CDP's Troves. */
function wheelsOf(tpl: RailShapeTemplate): { id: string; slots: string[] }[] {
  const accounts = [...new Set(tpl.slots.map((s) => s.account).filter((a): a is string => !!a))];
  const ids =
    tpl.wheels ??
    accounts.filter((a) => {
      const slots = new Set(tpl.slots.filter((s) => s.account === a).map((s) => s.id));
      return slots.size > 1 && linesMeeting(tpl, slots) >= G.wheel.lines;
    });
  return ids
    .map((id) => ({ id, slots: tpl.slots.filter((s) => s.id === id || s.account === id).map((s) => s.id) }))
    .filter((w) => w.slots.length > 0);
}

/** A mechanic's end at a station: the node or wheel centre it meets, the
 *  end of its fan stretch, the wheel's outer radius, where it meets the
 *  wheel's hole, and the holding it serves inside an account's wheel. */
interface Fan {
  node: Pt;
  at: Pt;
  r: number;
  entry?: Pt;
  via?: string;
}

interface BandAt {
  section: RailShapeSection;
  band: RailShapeBand;
  tpl: RailShapeTemplate;
  Z: number;
  h: number;
  slots: SlotAt[];
  split: Pt | null;
  mechs: Map<string, Pt>;
  /** Each flow's turn, by flow id. */
  cols: Map<string, number>;
  /** The flows whose ends the band has. */
  flows: RailShapeFlowDef[];
  /** Its content's east edge: its last turn or mechanic (the window's east
   *  edge where it has neither). */
  east: number;
  /** How far east its mechanics' names reach at the floor. */
  nameEast: number;
  /** The settings the wallet changed, by slot id. */
  settings: Map<string, string[]>;
  /** The stations that carry a settings line. */
  settingSlots: Set<string>;
  /** Each settings line's row, by slot id: over the station's routes. */
  settingRows: Map<string, number>;
  /** Its third parties' lines, and each one's row under its station's
   *  routes, by `<slot>:<role>`. */
  parties: PartyAt[];
  partyRows: Map<string, number>;
  /** Its wheels. */
  wheels: WheelAt[];
  /** Each mechanic's end at a station, by `<flow>:<from|to>`: the node or
   *  wheel centre it meets, the end of its fan stretch, and the holding it
   *  serves inside an account's wheel. */
  fan: Map<string, Fan>;
  /** Each dedicated service line's row, by kind. */
  serviceRows: Map<string, number>;
}

/** The settings the wallet changed on a band, by slot. */
function settingsOf(band: RailShapeBand): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of band.marks ?? []) {
    const list = out.get(m.station) ?? [];
    if (!list.includes(m.setting)) out.set(m.station, [...list, m.setting]);
  }
  return out;
}

const routeOf = (band: RailShapeBand, kind: string): RailShapeRoute =>
  band.routes.find((r) => r.kind === kind) ?? { kind, used: false };

/** A route's counted state as the one map draws it. */
const stateOf = (r: RailShapeRoute) => (r.counted === "not-counted" ? "not-counted" : r.used ? "used" : "untouched");

/** A route's crossing (standard section 3): the icons of the assets it
 *  moved, on each strand just east of the protocol bar (or from `from`, a
 *  rail's west end), in strand order,
 *  side by side; past `most` on one strand, the first `most - 1` and a
 *  "+N" pill whose words name the rest. `flip` where the route's points
 *  run east to west (its strands' offsets turn over). Pushes the icons;
 *  returns the east edge of the last, or null where it carries none. */
function crossing(
  icons: RailOneIcon[],
  assets: RailShapeAssets | undefined,
  sides: readonly RailStrandSide[],
  y: number,
  line: { select: string; group: string; label: string; flip?: boolean; from?: number },
): number | null {
  const X = G.crossing;
  const strands: { side: RailStrandSide | "own"; offset: number }[] = sides.length
    ? railStrands(sides)
    : [{ side: "own", offset: 0 }];
  let x = line.from ?? X.first;
  let end: number | null = null;
  for (const s of strands) {
    const list = assets?.[s.side] ?? [];
    if (!list.length) continue;
    const at = y + s.offset * (line.flip ? -1 : 1);
    const shown = list.length > X.most ? X.most - 1 : list.length;
    const base = { select: line.select, group: line.group, line: line.select };
    for (const symbol of list.slice(0, shown)) {
      icons.push({ ...base, at: [x, at], symbol, words: `${symbol}, ${line.label}` });
      end = x + X.icon / 2;
      x += X.step;
    }
    if (list.length > shown) {
      const cx = x - X.step + X.morePast;
      icons.push({
        ...base,
        at: [cx, at],
        symbol: "",
        words: `${list.length - shown} more on ${line.label}: ${list.slice(shown).join(", ")}`,
        more: list.length - shown,
      });
      end = cx + X.more / 2;
      x = end + X.step - X.icon / 2;
    }
  }
  return end;
}

/** Where a lane's caption goes: over its longest level stretch, else
 *  beside its longest upright one, in the widest gap between the rows in
 *  `rows` that it passes. */
function captionAt(points: Pt[], rows: readonly number[] = []): { at: Pt; anchor: "start" | "middle" } {
  let best = 0;
  let len = -1;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    if (d > len) {
      len = d;
      best = i;
    }
  }
  const [a, b] = [points[best - 1], points[best]];
  if (a[1] === b[1]) return { at: [(a[0] + b[0]) / 2, a[1] - 9], anchor: "middle" };
  const [lo, hi] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  const stops = [lo, ...rows.filter((y) => y > lo && y < hi), hi].sort((x, y) => x - y);
  let mid = (lo + hi) / 2;
  let gap = -1;
  for (let i = 1; i < stops.length; i++)
    if (stops[i] - stops[i - 1] > gap) {
      gap = stops[i] - stops[i - 1];
      mid = (stops[i] + stops[i - 1]) / 2;
    }
  return { at: [a[0] + 9, mid], anchor: "start" };
}

/** A name's rough width at the base caption size. */
export const railShapeTextW = (text: string): number => text.length * G.window.letter;

/** Whether a name at `at`, anchored so, lies wholly inside `box`. */
export function railShapeFits(
  box: { x: number; y: number; w: number; h: number },
  at: Pt,
  anchor: "start" | "middle" | "end",
  text: string,
): boolean {
  const w = railShapeTextW(text);
  const x0 = anchor === "start" ? at[0] : anchor === "end" ? at[0] - w : at[0] - w / 2;
  const half = G.window.line / 2;
  return x0 >= box.x && x0 + w <= box.x + box.w && at[1] - half >= box.y && at[1] + half <= box.y + box.h;
}

/** Whether a line's points pass through `box` (each stretch clipped to
 *  it, Liang-Barsky). */
export function railShapeEnters(box: { x: number; y: number; w: number; h: number }, points: readonly Pt[]): boolean {
  for (let i = 1; i < points.length; i++) {
    const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]];
    const [dx, dy] = [x1 - x0, y1 - y0];
    let [t0, t1] = [0, 1];
    const ok = [
      [-dx, x0 - box.x],
      [dx, box.x + box.w - x0],
      [-dy, y0 - box.y],
      [dy, box.y + box.h - y0],
    ].every(([p, q]) => {
      if (p === 0) return q >= 0;
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      return t0 <= t1;
    });
    if (ok) return true;
  }
  return false;
}

/** Where a window names a line it holds: over the longest level run of the
 *  line inside the window, short of the turn the run ends at (centred where
 *  it ends at none); else beside its longest upright run. Null where no run
 *  takes the name. */
function nameIn(
  points: Pt[],
  box: { x: number; y: number; w: number; h: number },
  text: string,
): { at: Pt; anchor: "start" | "middle" | "end"; run?: [number, number] } | null {
  const W = G.window;
  const [x0, x1, y0, y1] = [box.x, box.x + box.w, box.y, box.y + box.h];
  const tries: { at: Pt; anchor: "start" | "middle" | "end"; len: number; run?: [number, number] }[] = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (a[1] === b[1]) {
      if (a[1] < y0 || a[1] > y1) continue;
      const lo = Math.max(x0, Math.min(a[0], b[0]));
      const hi = Math.min(x1, Math.max(a[0], b[0]));
      if (hi <= lo) continue;
      // The turn: an inner point of the line, inside the window.
      const east = a[0] > b[0] ? [a, i - 1] : [b, i];
      const west = a[0] > b[0] ? [b, i] : [a, i - 1];
      const inner = (pt: [Pt, number]) => pt[1] > 0 && pt[1] < points.length - 1 && pt[0][0] >= x0 && pt[0][0] <= x1;
      const y = a[1] - W.caption;
      const at: { at: Pt; anchor: "start" | "middle" | "end" } = inner(east as [Pt, number])
        ? { at: [hi - W.inset, y], anchor: "end" }
        : inner(west as [Pt, number])
          ? { at: [lo + W.inset, y], anchor: "start" }
          : { at: [(lo + hi) / 2, y], anchor: "middle" };
      tries.push({ ...at, len: hi - lo, run: [lo + W.inset, hi - W.inset] });
    } else if (a[0] === b[0] && a[0] >= x0 && a[0] <= x1) {
      const lo = Math.max(y0, Math.min(a[1], b[1]));
      const hi = Math.min(y1, Math.max(a[1], b[1]));
      if (hi > lo) tries.push({ at: [a[0] + 9, (lo + hi) / 2], anchor: "start", len: (hi - lo) / 4 });
    }
  }
  tries.sort((p, q) => q.len - p.len);
  const fit = tries.find((t) => railShapeFits(box, t.at, t.anchor, text));
  return fit ? { at: fit.at, anchor: fit.anchor, ...(fit.run ? { run: fit.run } : {}) } : null;
}

/** Where each later lane crosses an earlier one at a right angle, away from
 *  both lanes' ends: a bridge on the later lane, so it reads as passing
 *  over. In place. */
function bridge(lanes: RailOneLane[], from: number): void {
  const segs = (l: RailOneLane) => l.points.slice(1).map((b, i) => [l.points[i], b] as [Pt, Pt]);
  const inside = (v: number, a: number, b: number) => v > Math.min(a, b) + 1 && v < Math.max(a, b) - 1;
  for (let i = Math.max(1, from); i < lanes.length; i++) {
    const out: Pt[] = [];
    for (const [a, b] of segs(lanes[i]))
      for (let j = 0; j < i; j++)
        for (const [c, d] of segs(lanes[j])) {
          const level = a[1] === b[1] && c[0] === d[0];
          const upright = a[0] === b[0] && c[1] === d[1];
          if (level && inside(c[0], a[0], b[0]) && inside(a[1], c[1], d[1])) out.push([c[0], a[1]]);
          if (upright && inside(c[1], a[1], b[1]) && inside(a[0], c[0], d[0])) out.push([a[0], c[1]]);
        }
    const seen = new Set<string>();
    const uniq = out.filter((p) => !seen.has(p.join(",")) && seen.add(p.join(",")));
    if (uniq.length) lanes[i].bridges = [...(lanes[i].bridges ?? []), ...uniq];
  }
}

/** The map for `facts`, each section's bands laid out by its shape's
 *  template, and each position's window on it. */
export function railShapeFrame(
  facts: RailShapeFacts,
  templates: Record<RailShapeKind, RailShapeTemplateFn>,
  /** Room added over each section's start and under its Redeem line where
   *  the trunks' names need it (the layout's own second pass). */
  room: { above?: number[]; redeem?: number[] } = {},
  pass = 0,
): RailShapeLayout {
  const B = G.band;
  const C = G.column;
  const known = new Map(facts.trunks.map((t) => [t.id, t]));
  const sectionTrunks = (s: RailShapeSection) => new Set(s.trunks.filter((t) => known.has(t)));

  // ── First pass: rows, nodes and turns, from x 0 at the bands' west edge ──
  const list: BandAt[] = [];
  const headings: { text: string; y: number }[] = [];
  const redeemRows = new Map<RailShapeSection, number>();
  let y = TOP;
  /** The last position window so far: the middle of its rows, and the
   *  lowest line of its band. */
  let prev: { centre: number; low: number } | null = null;
  /** Each section's start, before the room its trunks' names take. */
  const starts: number[] = [];
  for (const [si, section] of facts.sections.entries()) {
    starts.push(y);
    y += room.above?.[si] ?? 0;
    headings.push({ text: section.heading.toUpperCase(), y: y + 12 });
    y += B.heading;
    const trunks = sectionTrunks(section);
    if (section.shape === "cdp" && trunks.has("redemptions")) {
      redeemRows.set(section, y + 8);
      // The trunks' names under the Redeem line at the floor.
      y += Math.max(B.redeem, 8 + G.stroke.strand * F.km + F.gap + NAME_FOOT + NAME_H) + (room.redeem?.[si] ?? 0);
    }
    for (const band of section.bands) {
      const tpl = templates[section.shape](band, section);
      const trunkOf = (t: RailShapeTapDef) => t.trunk ?? tpl.actors[t.actor];
      // A station's settings line over its routes; its third parties'
      // lines under them, then the dedicated lines that serve it; the next
      // station a row step past them.
      const settingSlots = new Set(tpl.settings ?? []);
      const parties = partiesOf(tpl, band);
      const partyRows = new Map<string, number>();
      const pkey = (pa: PartyAt) => `${pa.def.slot}:${pa.def.role}`;
      const tied = (id: string) => (tpl.services ?? []).filter((sv) => sv.slot === id && trunks.has(sv.trunk));
      const serviceRows = new Map<string, number>();
      const settingRows = new Map<string, number>();
      // A wheel's slots: an account's a wheel row apart, their third
      // parties' and dedicated lines under the last; a lone station's stops either side
      // of its centre. Its actors' lines meet the wheel's rim.
      const wheelDefs = wheelsOf(tpl);
      const wheelOfSlot = (id: string) => wheelDefs.find((w) => w.slots.includes(id));
      // One holding of a wheel to the next: a wheel step, or room for the
      // first's line and icons, a route between the two on a line of its
      // own, and the next one's names from the zoom the words show at; and for the
      // first's line and the next one's name at the floor.
      const holdStep = (wd: { slots: string[] }, i: number) => {
        const [a, b] = [wd.slots[i], wd.slots[i + 1]];
        const back = tpl.routes.some((r) => r.back && [r.to, r.back].includes(a) && [r.to, r.back].includes(b));
        return Math.max(
          Math.min(G.wheel.gap, G.wheel.span / (wd.slots.length - 1)),
          wordFoot(tpl, a) + N.clear + (back ? N.caption + N.clear : 0) + labelTop(tpl, b),
          lineFoot(tpl, a) + F.gap + nameTop(tpl, b),
        );
      };
      const spread = (wd: { slots: string[] }) => wd.slots.slice(1).reduce((s, _, i) => s + holdStep(wd, i), 0);
      // How far a slot's lines and names reach above its row: an actor's
      // line per tap (over a wheel's rim), else a split route's upper rail
      // and its name.
      const above = (id: string) => {
        const wd = wheelOfSlot(id);
        const actors = new Set(
          tpl.taps
            .filter((t) => (wd ? wd.slots : [id]).includes(t.slot) && trunks.has(trunkOf(t) ?? ""))
            .filter((t) => !wd || !t.below)
            .map((t) => t.actor),
        ).size;
        const settings = settingRise(tpl, id) ? settingRise(tpl, id) + 24 : 0;
        if (wd) return Math.max(spread(wd) / 2 + 2 * G.station.ring + G.station.r + G.tap.rise * actors + 20, settings);
        return Math.max(actors ? G.tap.rise * actors + 20 : 30, settings);
      };
      // A row's step: room for the row's lines under it, and set so the
      // next row's window takes none of this row's lines and this row's
      // window none of the next row's (standard section 3, the cut-outs).
      const posOf = (id: string) => (tpl.positions ?? []).findIndex((p) => p.slots.includes(id));
      // Never under the room a row's line and icons (or its service lines)
      // and the next row's names over it take from the zoom the words show at, nor
      // under the room its lines (its station, a lone wheel's rim) and the
      // next row's name take at the floor.
      const step = (i: number, below: number) => {
        const next = tpl.slots[i + 1];
        const id = tpl.slots[i].id;
        const wd = wheelOfSlot(id);
        const foot = Math.max(wordFoot(tpl, id), below ? below + N.thin : 0);
        const mark = Math.max(
          lineFoot(tpl, id),
          wd && wd.slots.length === 1 ? rimAt(G.wheel.r) : (G.station.r + G.station.ring / 2) * F.km,
          below ? below + F.thin : 0,
        );
        const room = next ? Math.max(foot + N.clear + labelTop(tpl, next.id), mark + F.gap + nameTop(tpl, next.id)) : 0;
        const [a, z] = [posOf(tpl.slots[i].id), next ? posOf(next.id) : -1];
        if (a < 0 || z < 0 || a === z) return Math.max(B.row + below, room);
        return Math.max(B.row + below, room, G.window.h / 2 + Math.max(below + 24, above(next.id)));
      };
      // The first row under the band's name, its own name clear of it at
      // the floor.
      const first = Math.max(
        B.first,
        B.head + 12 + HOLDER / 2 + CLEAR + Math.max(nameTop(tpl, tpl.slots[0].id), labelTop(tpl, tpl.slots[0].id)),
      );
      // The same between two bands' windows: the band starts low enough that
      // the last window takes none of its lines, and its window none of the
      // last band's.
      if (prev && posOf(tpl.slots[0].id) >= 0) {
        const need =
          Math.max(prev.centre + G.window.h / 2 + above(tpl.slots[0].id), prev.low + 24 + G.window.h / 2) - first;
        if (need > y) {
          // A section's first band takes its heading (and Redeem row) down with it.
          if (band === section.bands[0]) {
            headings[headings.length - 1].y += need - y;
            const r = redeemRows.get(section);
            if (r != null) redeemRows.set(section, r + need - y);
          }
          y = need;
        }
      }
      const Z = y;
      let sy = Z + first;
      const slots: SlotAt[] = tpl.slots.map((slot, i) => {
        const wd = wheelOfSlot(slot.id);
        const taps = wd ? [] : tpl.taps.filter((t) => t.slot === slot.id && trunks.has(trunkOf(t) ?? ""));
        const at = sy;
        if (wd && wd.slots.length > 1) {
          if (slot.id !== wd.slots[wd.slots.length - 1]) {
            sy = at + holdStep(wd, wd.slots.indexOf(slot.id));
            return { slot, y: at, nodes: [SX], taps };
          }
          let below = 0;
          const next = () => (below = below ? below + UNDER_STEP : underFirst(tpl, slot.id));
          for (const id of wd.slots)
            for (const pa of parties) if (pa.def.slot === id) partyRows.set(pkey(pa), at + next());
          for (const id of wd.slots) for (const sv of tied(id)) serviceRows.set(sv.kind, at + next());
          sy = at + step(i, below);
          return { slot, y: at, nodes: [SX], taps };
        }
        let below = 0;
        const next = () => (below = below ? below + UNDER_STEP : underFirst(tpl, slot.id));
        for (const pa of parties) if (pa.def.slot === slot.id) partyRows.set(pkey(pa), at + next());
        for (const sv of tied(slot.id)) serviceRows.set(sv.kind, at + next());
        sy = at + step(i, below);
        return {
          slot,
          y: at,
          nodes: wd ? [SX - G.wheel.r, SX + G.wheel.r] : [SX, ...taps.map((_, j) => SX + G.tap.node * (j + 1))],
          taps,
        };
      });
      for (const sl of slots)
        if (settingSlots.has(sl.slot.id)) settingRows.set(sl.slot.id, sl.y - settingRise(tpl, sl.slot.id));
      const wheels: WheelAt[] = wheelDefs.map((wd) => {
        const ys = slots.filter((s) => wd.slots.includes(s.slot.id)).map((s) => s.y);
        // Every wheel the Troves' size; an account's holdings keep their
        // rows round it and bend into its rim.
        const half = G.wheel.r;
        // An account's on a whole unit, so its hole's edge stops stand
        // evenly round it.
        const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
        const c: Pt = [SX, wd.slots.length > 1 ? Math.round(mid) : mid];
        const R = half + 2 * G.station.ring + G.station.r;
        // The actors' rows over the rim and over the highest holding's row.
        const top = Math.min(c[1] - R, Math.min(...ys) - (2 * G.station.ring + G.station.r));
        // One line per actor, down into the rim side by side.
        const byActor = new Map<RailShapeActor, RailShapeTapDef[]>();
        for (const t of tpl.taps)
          if (wd.slots.includes(t.slot) && trunks.has(trunkOf(t) ?? ""))
            byActor.set(t.actor, [...(byActor.get(t.actor) ?? []), t]);
        // Those that come in from under it on rows apart, set once
        // the mechanics' lines out of its east side are (`low`).
        const overs = [...byActor].filter(([, defs]) => !defs.every((t) => t.below));
        const unders = [...byActor].filter(([, defs]) => defs.every((t) => t.below));
        const m = overs.length;
        return {
          ...wd,
          c,
          half,
          R,
          taps: [
            ...overs.map(([actor, defs], j) => ({
              actor,
              defs,
              x: c[0] + (j - (m - 1) / 2) * G.wheel.tap,
              ty: top - G.tap.rise * (m - j),
            })),
            ...unders.map(([actor, defs], j) => ({
              actor,
              defs,
              below: true as const,
              x: c[0] + (j - (unders.length - 1) / 2) * G.wheel.tap,
              ty: c[1] + R + G.tap.rise * (j + 1),
            })),
          ],
        };
      });
      const rowOf = (id: string) => slots.find((s) => s.slot.id === id)?.y ?? null;
      const east = Math.max(...slots.map((s) => s.nodes[s.nodes.length - 1]));
      const has = (e: RailShapeEnd) =>
        "slot" in e
          ? rowOf(e.slot) != null
          : "split" in e
            ? tpl.split != null && rowOf(tpl.split) != null
            : "mech" in e
              ? (tpl.mechs ?? []).some((m) => m.id === e.mech && rowOf(m.row) != null)
              : trunks.has(e.trunk);
      const flows = tpl.flows.filter((f) => has(f.from) && has(f.to));
      // Each station's mechanics leave it east fanned out, a fan step apart
      // centred on its row (a wheel's on its centre), each into its own level
      // stub, so a window names each on the stretch it holds; they turn and
      // meet their mechanics only east of every window (standard section 3,
      // the cut-outs).
      const fan = new Map<string, Fan>();
      const anchors = new Map<string, { node: Pt; r: number; ends: string[] }>();
      for (const f of flows) {
        if (f.under) continue;
        for (const [end, e] of [
          ["from", f.from],
          ["to", f.to],
        ] as const) {
          if (!("slot" in e)) continue;
          const w = wheels.find((x) => x.slots.includes(e.slot));
          const sl = slots.find((x) => x.slot.id === e.slot)!;
          const id = w ? `wheel:${w.id}` : `slot:${e.slot}`;
          const a = anchors.get(id) ?? {
            node: w ? w.c : [sl.nodes[sl.nodes.length - 1], sl.y],
            r: w ? w.R : 0,
            ends: [],
          };
          a.ends.push(`${f.id}:${end}:${e.slot}`);
          anchors.set(id, a);
        }
      }
      for (const [id, a] of anchors)
        a.ends.forEach((key, i) => {
          const n = a.ends.length;
          const dy = (i - (n - 1) / 2) * C.fan;
          const slot = key.split(":").slice(2).join(":");
          // Into a wheel, each at its own point on the hole's east side,
          // spread over `G.wheel.east` degrees either side of level, the
          // last run 45 degrees from its row (standard section 3, the wheel).
          const phi = n > 1 ? ((((2 * i) / (n - 1) - 1) * G.wheel.east) / 180) * Math.PI : 0;
          const entry: Pt | null = a.r
            ? [a.node[0] + G.wheel.r * Math.cos(phi), a.node[1] + G.wheel.r * Math.sin(phi)]
            : null;
          fan.set(key.split(":").slice(0, 2).join(":"), {
            node: a.node,
            r: a.r,
            at: entry
              ? [entry[0] + Math.abs(a.node[1] + dy - entry[1]), a.node[1] + dy]
              : [a.node[0] + Math.abs(dy), a.node[1] + dy],
            ...(entry ? { entry } : {}),
            // An account's holding inside a wheel: its lines name it.
            ...(id.startsWith("wheel:") && wheels.find((w) => `wheel:${w.id}` === id)!.slots.length > 1
              ? { via: slot }
              : {}),
          });
        });
      // A wheel's actors' lines from under it: a tap rise apart, the first
      // a tap rise under its rim and under the lowest of its mechanics'
      // lines out of its east side. Those from over it rise, where they
      // must, so the highest of those lines' names stands clear under them.
      // (A cased act's line is the widest over it: its half width at the
      // near zoom.)
      const fanWord = G.window.caption + N.caption / 2 + N.gap + G.stroke.cased.w / Math.sqrt(G.zoom.near) / 2;
      for (const w of wheels) {
        const out = [...fan.values()].filter((e) => e.node === w.c).map((e) => e.at[1]);
        const low = Math.max(w.c[1] + w.R, ...out);
        w.taps.filter((t) => t.below).forEach((t, j) => (t.ty = low + G.tap.rise * (j + 1)));
        const overs = w.taps.filter((t) => !t.below);
        if (!out.length || !overs.length) continue;
        const short = Math.max(...overs.map((t) => t.ty)) - (Math.min(...out) - Math.ceil(fanWord));
        if (short > 0) overs.forEach((t) => (t.ty -= short));
      }
      const underFoot = Math.max(0, ...wheels.flatMap((w) => w.taps.filter((t) => t.below).map((t) => t.ty)));
      // The mechanics east of every window (rule 9, packed west): the first
      // turn `out` past where a window holding the column ends, each further
      // turn a lane on.
      const mx = Math.max(east, SX + G.window.w - Math.round(G.window.at * G.window.w));
      // The turns: the split first, then each flow between two rows.
      const cols = new Map<string, number>();
      let k = 0;
      const turn = () => mx + C.out + C.lane * k++;
      const into = flows.find((f) => "split" in f.to && "slot" in f.from && !f.under);
      const splitY = tpl.split != null ? (into ? fan.get(`${into.id}:from`)!.at[1] : rowOf(tpl.split)) : null;
      const split: Pt | null = splitY != null ? [turn(), splitY] : null;
      // A mechanic's row: over the split, the row of the line it feeds into
      // a station; else its slot's.
      const mechY = (id: string): number | null => {
        const m = (tpl.mechs ?? []).find((x) => x.id === id)!;
        const feed = flows.find((f) => "mech" in f.from && f.from.mech === id && "slot" in f.to);
        const over = m.atSplit && split && feed ? fan.get(`${feed.id}:to`)?.at[1] : undefined;
        return over ?? rowOf(m.row);
      };
      const yOf = (f: RailShapeFlowDef, end: "from" | "to"): number | null => {
        const e = f[end];
        return "slot" in e
          ? (fan.get(`${f.id}:${end}`)?.at[1] ?? rowOf(e.slot))
          : "split" in e
            ? splitY
            : "mech" in e
              ? mechY(e.mech)
              : null;
      };
      for (const f of flows) {
        const [a, b] = [yOf(f, "from"), yOf(f, "to")];
        if (f.under || a == null || b == null || a === b || "split" in f.from) continue;
        cols.set(f.id, turn());
      }
      // Each mechanic a lane past the last turn (or `out` past the window),
      // its name, over it, clear of the window, of the last turn's line and
      // of the mechanic before at the floor.
      const lastTurn = k ? mx + C.out + C.lane * (k - 1) : null;
      const mechs = new Map<string, Pt>();
      let mechEast = 0;
      let before: { x: number; w: number } | null = null;
      for (const m of tpl.mechs ?? []) {
        const my = mechY(m.id);
        if (my == null) continue;
        const w = mechW(m.label);
        if (m.atSplit && split) {
          mechs.set(m.id, [split[0], my]);
          mechEast = Math.max(mechEast, split[0] + w);
          continue;
        }
        const x: number = before
          ? before.x + Math.max(C.lane, Math.ceil((before.w + w) / 2 + CLEAR))
          : lastTurn != null
            ? lastTurn + Math.max(C.lane, Math.ceil(w / 2 + (G.stroke.flow * F.km) / 2 + F.gap + CLEAR))
            : mx + Math.max(C.out, Math.ceil(w / 2 + CLEAR));
        mechs.set(m.id, [x, my]);
        mechEast = Math.max(mechEast, x + w / 2);
        before = { x, w };
      }
      const under = flows.some((f) => f.under);
      const last = slots[slots.length - 1].y;
      // The dedicated lines that serve no one station, under the band's
      // last row and anything under it.
      const settings = settingsOf(band);
      let low = Math.max(last, ...partyRows.values(), ...serviceRows.values());
      for (const sv of tpl.services ?? [])
        if (trunks.has(sv.trunk) && !serviceRows.has(sv.kind)) serviceRows.set(sv.kind, (low += G.service.row));
      const serviceFoot = low > last ? low + SERVICE_WORD + 14 : 0;
      const lastPos = (tpl.positions ?? []).at(-1);
      if (lastPos) {
        const ys = slots.filter((s) => lastPos.slots.includes(s.slot.id)).map((s) => s.y);
        if (ys.length) prev = { centre: (Math.min(...ys) + Math.max(...ys)) / 2, low: low + SERVICE_WORD };
      }
      list.push({
        section,
        band,
        tpl,
        Z,
        h: Math.max(last + B.foot + (under ? UNDER : 0), serviceFoot, underFoot ? underFoot + B.foot : 0) - Z,
        slots,
        split,
        mechs,
        cols,
        flows,
        east: Math.max(lastTurn ?? mx, before?.x ?? 0),
        nameEast: mechEast,
        fan,
        settings,
        settingSlots,
        settingRows,
        parties,
        partyRows,
        serviceRows,
        wheels,
      });
      y += list[list.length - 1].h + B.gap;
    }
  }
  // ── The trunks' places, east of the bands in rule 9's order, packed
  // west: the first a trunk step past the last turn (clear of the
  // mechanics' names), each further one a trunk step on ──
  const used = new Set(facts.sections.flatMap((s) => [...sectionTrunks(s)]));
  const order = railShapeTrunkOrder(facts.trunks.filter((t) => used.has(t.id)));
  const disc = (G.station.r + G.station.ring / 2) * F.km;
  const turnsEast = Math.max(...list.map((b) => b.east));
  const namesEast = Math.max(0, ...list.map((b) => b.nameEast));
  const firstTrunk = Math.ceil(Math.max(turnsEast + C.trunkStep, namesEast + disc + F.gap));
  /** The bands' ground: half a step short of the first trunk, past every
   *  mechanic's name. */
  const BAND_W = Math.max(order.length ? firstTrunk - C.trunkStep / 2 : turnsEast + C.lane / 2, namesEast + CLEAR);
  const BOTTOM = y - B.gap;
  const TX = new Map<string, number>(order.map((t, i) => [t.id, firstTrunk + C.trunkStep * i]));
  // Each trunk's name ends at its top, over it. Its top: Redemptions' at the
  // Redeem row, else its first band's; raised a name's height over each
  // earlier trunk its name would reach, and clear of every window, so the
  // names step up eastward and no line crosses one.
  const baseOf = (id: string) => {
    const first = list.find((b) => sectionTrunks(b.section).has(id))!;
    return (id === "redemptions" ? redeemRows.get(first.section) : undefined) ?? first.Z;
  };
  const nameW = (t: RailShapeTrunk) => railShapeLabelEm(t.label, true) * NAME;
  const boxes = list.flatMap((b) =>
    (b.tpl.positions ?? []).flatMap((pos) => {
      const ys = b.slots.filter((s) => pos.slots.includes(s.slot.id)).map((s) => s.y);
      if (!ys.length) return [];
      const x0 = SX - Math.round(G.window.at * G.window.w);
      const y0 = (Math.min(...ys) + Math.max(...ys)) / 2 - G.window.h / 2;
      return [{ x0, x1: x0 + G.window.w, y0, y1: y0 + G.window.h }];
    }),
  );
  const TT = new Map<string, number>();
  for (const t of order) {
    const x = TX.get(t.id)!;
    const west = x - nameW(t) - disc - F.gap;
    let top = baseOf(t.id);
    for (const e of order.slice(0, order.indexOf(t)))
      if (TX.get(e.id)! > west) top = Math.min(top, TT.get(e.id)! - NAME_H - CLEAR);
    for (const w of boxes)
      if (w.x1 > west && w.x0 < x && top - NAME_FOOT - NAME_H < w.y1 && top - NAME_FOOT > w.y0)
        top = w.y0 - CLEAR + NAME_FOOT;
    TT.set(t.id, top);
  }
  const topOf = (id: string) => TT.get(id)!;
  // Where the names reach over a section's start, or over its Redeem line,
  // more room above it: the layout again with that room.
  const more = { above: [...(room.above ?? [])], redeem: [...(room.redeem ?? [])] };
  let grow = false;
  facts.sections.forEach((section, si) => {
    const own = order.filter((t) => list.find((b) => sectionTrunks(b.section).has(t.id))?.section === section);
    if (!own.length) return;
    const nameTop = (t: RailShapeTrunk) => topOf(t.id) - NAME_FOOT - NAME_H;
    const over = starts[si] - TOP / 3 - Math.min(...own.map(nameTop));
    if (over > 0.5) {
      more.above[si] = (more.above[si] ?? 0) + Math.ceil(over);
      grow = true;
    }
    const ry = redeemRows.get(section);
    if (ry == null || !TX.has("redemptions")) return;
    const line = ry + G.stroke.strand * F.km + F.gap;
    const under = own.filter((t) => t.id !== "redemptions" && TX.get(t.id)! < TX.get("redemptions")!);
    const short = under.length ? line - Math.min(...under.map(nameTop)) : 0;
    if (short > 0.5) {
      more.redeem[si] = (more.redeem[si] ?? 0) + Math.ceil(short);
      grow = true;
    }
  });
  if (grow && pass < 4) return railShapeFrame(facts, templates, more, pass + 1);
  if (grow && process.env.NODE_ENV !== "production")
    console.warn(
      "railShapeFrame: the names still reach over a section after the last relayout pass; some overlap is left",
    );

  const zones: RailZone[] = [];
  const bands: RailOneBand[] = [];
  const stations: RailOneStation[] = [];
  const tracks: RailOneTrack[] = [];
  /** Always empty: the map carries no count (standard section 3). */
  const counts: RailOneCount[] = [];
  const icons: RailOneIcon[] = [];
  const texts: RailOneText[] = [];
  /** Always empty: a setting rides its station's service line. */
  const rates: RailOneRate[] = [];
  const parties: RailOneParty[] = [];
  const reaches: Record<string, string[]> = {};
  // Lanes by layer: the bands' service lines, the trunks, the lines into
  // trunks, the acts' lines, the actors' lines.
  const service: RailOneLane[] = [];
  const intoTrunks: RailOneLane[] = [];
  const actLanes: RailOneLane[] = [];
  const tapLanes: RailOneLane[] = [];
  /** The rows each trunk is met at, and those of used bands (or of bands
   *  an actor acted on). */
  const meets = new Map<string, { y: number; hot: boolean }[]>();
  const meet = (id: string, at: number, hot: boolean) => meets.set(id, [...(meets.get(id) ?? []), { y: at, hot }]);
  /** The service lines from the wallet, drawn over the trunks. */
  const hubLanes: RailOneLane[] = [];
  /** The names in each station's column, centred once every mark stands. */
  const column: RailShapeColumnName[] = [];
  /** Where each line from the wallet leaves it, by band (or "redeem"). */
  const walletEnds: { y: number; band: string; select: string; circle?: false }[] = [];
  /** A route's name: past the room its crossing's icons can take. */
  const X = G.crossing;
  const NAME_X = ROUTE_NAME_X;

  for (const h of headings) texts.push({ text: h.text, at: [0, h.y], anchor: "start", group: null, kind: "caps" });

  for (const b of list) {
    const { band, tpl, Z, slots } = b;
    const k = band.key;
    const g = k;
    const idle = !band.used;
    const look: RailOneLook = idle ? "idle" : "lane";
    const box = { x: 0, y: Z, w: BAND_W, h: b.h };
    // A band of several reserves names a line in the template's words,
    // its market after them in place of a symbol (`nameOf`).
    const titled = (title: string) => (band.multi ? { title } : {});
    bands.push({
      key: k,
      symbol: band.symbol,
      used: band.used,
      ...(band.multi ? { multi: band.multi } : {}),
      box,
      head: [10, Z + B.head],
      // Its name a bold watermark at its head, no icon (standard section
      // 3, the band's ground and name).
      title: band.name ?? band.symbol,
      plain: true,
      mark: true,
    });
    zones.push({ id: `band:${k}`, box, ...(idle ? { dim: true } : {}) });
    const acted = (actor: RailShapeActor) => (band.acts ?? []).filter((a) => a.actor === actor);
    const hitSel = (actor: RailShapeActor) => `hit:${actor}:${k}`;
    const slotAt = (id: string) => slots.find((s) => s.slot.id === id)!;
    const stationSel = (id: string) => `station:${id}:${k}`;
    const wheelOf = (id: string) => b.wheels.find((w) => w.slots.includes(id));
    const accountOf = (id: string) => {
      const w = wheelOf(id);
      return w && w.slots.length > 1 ? w : undefined;
    };
    /** A station's column on one side: its wheel's where it stands in one. */
    const columnOf = (id: string, side: "west" | "east") => `${k}:${wheelOf(id)?.id ?? id}:${side}`;
    // An account's holding comes in on its row and turns for the wheel's
    // centre at 45 degrees, so it meets the rim on the diagonal (standard
    // section 3, the wheel); a holding on the centre's row comes straight in.
    const into = (id: string, y: number): Pt[] => {
      const w = accountOf(id);
      if (!w) return [[SX, y]];
      const run = Math.abs(y - w.c[1]);
      return run ? [[w.c[0] - run, y], w.c] : [w.c];
    };
    /** A wheel's diagonals, from each holding's row to its centre. */
    const diagonals = (w: WheelAt): [Pt, Pt][] =>
      w.slots
        .map((id) => slotAt(id).y)
        .filter((y) => y !== w.c[1])
        .map((y) => [[w.c[0] - Math.abs(y - w.c[1]), y], w.c]);

    // The stations, in side order, each named before it and nothing after
    // the name: a setting rides the station's settings line, a third party
    // its own line.
    for (const s of slots) {
      const sel = stationSel(s.slot.id);
      // A station a route between two stations comes down into from above
      // keeps its name west of that route. An account's
      // holdings inside a wheel name themselves west of its rim; a lone
      // wheel's stops are either side of its centre, which is one too.
      const w = wheelOf(s.slot.id);
      const inAccount = w && w.slots.length > 1;
      const bare = inAccount && (tpl.bareWheels ?? []).includes(w.id);
      const back = !w && tpl.routes.some((r) => r.back === s.slot.id) ? BACK - 6 : 0;
      // Where the name ends at the floor: west of the wheel's rim, and of a
      // route between two of its holdings hugging it; else west of the
      // station and of the connector joining it to the account's others.
      const nameEnd = (id: string) => {
        const wh = wheelOf(id);
        if (!wh) return SX - Math.max(12, (G.station.link / 2) * F.km + F.gap + 1);
        const loop = tpl.routes.some((r) => r.back && wh.slots.includes(r.to) && wh.slots.length > 1);
        const ux = wh.c[0] - wh.R - G.wheel.tap - 2;
        let xe = Math.min(wh.c[0] - rimAt(wh.half) - F.gap - 1, loop ? ux - F.pair - F.gap - 1 : Infinity);
        if (wh.slots.length < 2) return xe;
        // And clear of the diagonals into the rim at the floor.
        const yb = slotAt(id).y - liftOf(tpl, id) - NAME_FOOT;
        const yt = yb - NAME_H;
        const clear = (x: number) =>
          diagonals(wh).every(([a, z]) => {
            const n = Math.ceil(Math.hypot(z[0] - a[0], z[1] - a[1]));
            for (let i = 0; i <= n; i++) {
              const q: Pt = [a[0] + ((z[0] - a[0]) * i) / n, a[1] + ((z[1] - a[1]) * i) / n];
              if (Math.hypot(Math.max(0, q[0] - x), Math.max(0, yt - q[1], q[1] - yb)) < F.gap + F.pair) return false;
            }
            return true;
          });
        while (!clear(xe)) xe -= 1;
        return xe;
      };
      const room = back;
      const stops: Pt[] | null =
        w && !inAccount
          ? [[s.nodes[0], s.y], w.c, [s.nodes[1], s.y]]
          : s.nodes.length > 1
            ? s.nodes.map((x): Pt => [x, s.y])
            : null;
      stations.push({
        id: `${s.slot.id}:${k}`,
        select: sel,
        group: g,
        // An account's holdings on its column inside the hole, under the
        // tyre, first to last.
        at: inAccount
          ? [SX, w.c[1] + (w.slots.indexOf(s.slot.id) / (w.slots.length - 1) - 0.5) * 2 * w.half]
          : w
            ? w.c
            : s.nodes.length > 1
              ? [(s.nodes[0] + s.nodes[s.nodes.length - 1]) / 2, s.y]
              : [SX, s.y],
        shape: "pill",
        ...(stops ? { stops } : {}),
        // A bare wheel's holding draws no name: its label is its title. A
        // wheel of one station carries its name inside the hoop.
        ...(bare
          ? { label: "", title: s.slot.label }
          : w && !inAccount
            ? {
                label: s.slot.label,
                inside: true as const,
                ...(tpl.wheelWhole?.[s.slot.id] ? { press: tpl.wheelWhole[s.slot.id] } : {}),
              }
            : {
                label: s.slot.label,
                // Over a split route's upper rail's word where the route comes in.
                name: {
                  side: "above" as const,
                  at: [nameEnd(s.slot.id) - room, s.y - liftOf(tpl, s.slot.id)] as Pt,
                  align: "end" as const,
                },
              }),
        ...(idle ? { idle: true as const } : {}),
      });
    }
    // Holdings checked together: their west nodes joined by one connector.
    const accounts = new Map<string, SlotAt[]>();
    for (const s of slots)
      if (s.slot.account) accounts.set(s.slot.account, [...(accounts.get(s.slot.account) ?? []), s]);
    for (const [acc, ss] of accounts)
      if (ss.length > 1)
        stations.push({
          id: `${acc}:${k}`,
          select: `station:${acc}:${k}`,
          group: g,
          at: b.wheels.find((w) => w.id === acc)?.c ?? [SX, (ss[0].y + ss[ss.length - 1].y) / 2],
          shape: "pill",
          // A wheel's: its centre a stop between two on the hole's edge.
          stops: b.wheels.some((w) => w.id === acc)
            ? (() => {
                const w = b.wheels.find((x) => x.id === acc)!;
                return [[SX, w.c[1] - w.half], w.c, [SX, w.c[1] + w.half]] as Pt[];
              })()
            : ss.map((s): Pt => [SX, s.y]),
          // A joined wheel's one name, inside its hoop, where the template
          // gives one.
          ...(b.wheels.some((w) => w.id === acc) && tpl.wheelNames?.[acc]
            ? {
                label: tpl.wheelNames[acc],
                inside: true as const,
                ...(tpl.wheelWhole?.[acc] ? { press: tpl.wheelWhole[acc] } : {}),
              }
            : { label: "" }),
          title: `${ss.map((s) => s.slot.label).join(" and ")}, checked together`,
          ...(idle ? { idle: true as const } : {}),
        });

    // The wallet's routes: one strand per side, the crossing's icons just
    // east of the protocol bar, the name after them.
    for (const r of tpl.routes) {
      const s = slots.find((x) => x.slot.id === r.to);
      if (!s) continue;
      const id = `${r.kind}:${k}`;
      const rt = routeOf(band, r.kind);
      const state = stateOf(rt);
      const select = `route:${id}`;
      const holds = Object.values(r.holds ?? {}).filter((x): x is string => x != null && x !== r.to);
      // A station in an account's wheel brings the wheel: the junction the
      // route enters (Miles, 21 Dec 2026).
      const reach = (id: string) => {
        const w = accountOf(id);
        return [stationSel(id), ...(w ? [stationSel(w.id)] : [])];
      };
      reaches[select] = [...new Set([...reach(r.to), ...(r.back ? reach(r.back) : []), ...holds.flatMap(reach)])];
      for (const [side, at] of Object.entries(r.holds ?? {})) if (at) reaches[`${select}:${side}`] = reach(at);
      const strands = r.sides.length ? { strands: railStrands(r.sides) } : {};
      if (r.back) {
        // Between two stations, west of the column: a U; west of the rim
        // where the two are inside a wheel.
        const o = slotAt(r.back);
        const w = wheelOf(r.to);
        // Inside a wheel: a loop hugging its rim's west side, out of it and
        // back in either side of its centre, between the diagonals.
        const ux = w ? w.c[0] - w.R - G.wheel.tap - 2 : SX - BACK;
        const [y0, y1] = w ? [w.c[1] - w.half / 2, w.c[1] + w.half / 2] : [s.y, o.y];
        tracks.push({
          route: id,
          select,
          group: g,
          look: state === "used" ? "own" : "idle",
          points: [
            [SX, y0],
            [ux, y0],
            [ux, y1],
            [SX, y1],
          ],
          ...strands,
          ...railOneDotted(state, rt.counted === "gap"),
          ...(w ? { via: stationSel(r.to) } : {}),
          ...titled(r.label),
        });
        // Its name below the middle, clear of a settings line under `to`;
        // a wheel's beside the loop on the side of the holding it goes to,
        // over that holding's name where the holding is the lower, on a line
        // apart under the upper holding's line where it is the upper.
        const up = s.y < o.y ? s : o;
        const ny = !w
          ? (y0 + y1) / 2 + 6
          : up === s
            ? up.y + wordFoot(tpl, up.slot.id) + N.clear + N.caption / 2
            : s.y - nameTop(tpl, s.slot.id, N) - N.clear - N.caption / 2;
        texts.push({ text: r.label, at: [ux - 8, ny], anchor: "end", group: g, select, near: true });
        continue;
      }
      walletEnds.push({ y: s.y, band: k, select });
      // A line into an account's wheel names the holding it serves.
      const held = accountOf(r.to) ? { via: stationSel(r.to) } : {};
      if (r.sides.length > 1 && !r.toWallet) {
        // Two sides leave together, then split (standard section 3): one
        // line of both strands from the wallet across the protocol bar,
        // pressed for both sides; a rail per side set apart, its asset's
        // icon at its west end, nearest the bar; the flush stretch into the
        // station, pressed for both sides. Each flush stretch lights strand
        // by strand (`sided`): a pressed rail lights its strand there too,
        // and the other side's mutes.
        const P = G.split;
        // Into an account's wheel, flush a level run before its diagonal
        // starts: the rails rejoin on the level, their ends inside the run,
        // and the pair turns into the diagonal as one rounded stroke.
        const turn = into(r.to, s.y);
        const xf = Math.min(SX - P.flush, turn[0][0] - P.bend * 1.5);
        const xs = xf - P.bend;
        const xj = P.join;
        const apart = APART;
        const both = railStrands(r.sides);
        const look: RailOneLook = state === "used" ? "own" : "idle";
        const dot = railOneDotted(state, rt.counted === "gap");
        const flushAt = tracks.length;
        tracks.push({
          route: `${id}:joined`,
          select,
          group: g,
          look,
          points: [
            [WEST, s.y],
            [xj, s.y],
          ],
          strands: both,
          sided: true,
          pill: [X.first, s.y],
          ...dot,
          ...titled(r.label),
        });
        tracks.push({
          route: id,
          select,
          group: g,
          look,
          points: turn[0][0] === xf ? (turn.length > 1 ? turn : [[xf, s.y], ...turn]) : [[xf, s.y], ...turn],
          strands: both,
          sided: true,
          ...dot,
          ...held,
          ...titled(r.label),
        });
        // Each rail's word over it, both just past the icons the rails
        // carry, so the lower rail's ends short of its bend back up.
        const from = xj + P.bend + P.icon;
        const words: { text: string; at: Pt; select: string; lit: boolean; side: RailStrandSide }[] = [];
        let iconsEnd = from - X.icon / 2 - X.name;
        for (const st of both) {
          const side = st.side;
          const list = rt.assets?.[side] ?? [];
          const lit = state === "used" && (!rt.assets || list.length > 0);
          const yc = s.y + Math.sign(st.offset) * apart;
          const ys = s.y + st.offset;
          const rsel = `${select}:${side}`;
          // Each end overlaps its two-strand stretch, level where they meet.
          tracks.push({
            route: `${id}:${side}`,
            select: rsel,
            group: g,
            of: select,
            look: lit ? "own" : "idle",
            points: [
              [xj - P.bend / 2, ys],
              [xj, ys],
              [xj + P.bend, yc],
              [xs, yc],
              [xf, ys],
              [xf + P.bend / 2, ys],
            ],
            strands: [{ side, offset: 0 }],
            ...dot,
            ...titled(`${r.label} ${side}`),
          });
          const end = lit
            ? crossing(icons, { own: list }, [], yc, { select: rsel, group: g, label: `${r.label} ${side}`, from })
            : null;
          if (end != null) iconsEnd = Math.max(iconsEnd, end);
          const word = r.rails?.[side];
          if (word) words.push({ text: word, at: [0, yc - WORD_OVER], select: rsel, lit, side });
        }
        for (const w of words) {
          const word: RailOneText = {
            text: w.text,
            at: [iconsEnd + X.name, w.at[1]],
            anchor: "start",
            group: g,
            select: w.select,
            near: true,
            ...(w.lit ? { ink: w.side } : {}),
          };
          texts.push(word);
          column.push({
            column: columnOf(r.to, "west"),
            text: w.text,
            bold: w.lit,
            select: w.select,
            lo: iconsEnd + X.name,
            hi: xs,
            of: word,
          });
        }
        // The flush stretches over the rails, so a rail's end under its
        // strand shows no cap where the two take different inks.
        tracks.push(...tracks.splice(flushAt, 2));
        // No name between the rails: their side words name the route, and
        // its tooltip and aria label keep its name.
        continue;
      }
      const t: RailOneTrack = {
        route: id,
        select,
        group: g,
        look: state === "used" ? "own" : "idle",
        points: r.toWallet ? [...into(r.to, s.y)].reverse().concat([[WEST, s.y]]) : [[WEST, s.y], ...into(r.to, s.y)],
        ...strands,
        pill: [X.first, s.y],
        ...railOneDotted(state, rt.counted === "gap"),
        ...held,
        ...titled(r.label),
      };
      tracks.push(t);
      if (state === "used")
        crossing(icons, rt.assets, r.sides, s.y, { select, group: g, label: r.label, flip: r.toWallet });
      // A used one-side line's name in its side's ink (Miles, 18 Dec 2026).
      const ink = state === "used" && r.sides.length === 1 ? { ink: r.sides[0] } : {};
      const name: RailOneText = {
        text: r.label,
        at: [NAME_X, s.y - WORD_OVER],
        anchor: "start",
        group: g,
        select,
        near: true,
        ...ink,
      };
      texts.push(name);
      column.push({
        column: columnOf(r.to, "west"),
        text: r.label,
        bold: !!name.ink,
        select,
        lo: NAME_X,
        hi: Math.min(SX, into(r.to, s.y)[0][0]),
        of: name,
      });
    }

    // The service lines from the wallet (standard section 3). Each station
    // that has settings: one line on a row over its routes, down into it at
    // 45 degrees from above, named "Settings", its sheet named for them;
    // muted where the wallet changed none. Into a wheel it aims at the
    // centre, or alongside a holding's own diagonal where one runs there.
    /** A 45 degree run into a wheel from a row: its offset `o` from the
     *  centre, square to the run, toward the side `n`. Off the centre it
     *  ends a little past the point nearest it, inside the hole, so it ends
     *  on no other line. */
    const diagonalInto = (w: WheelAt, row: number, o: number, n: Pt): Pt[] => {
      const q: Pt = [w.c[0] + (o * n[0]) / Math.SQRT2, w.c[1] + (o * n[1]) / Math.SQRT2];
      const start: Pt = [q[0] - Math.abs(row - q[1]), row];
      if (!o) return [start, q];
      const past = 6 / Math.SQRT2;
      return [start, [q[0] + past, q[1] + Math.sign(q[1] - row) * past]];
    };
    /** Whether a holding comes into its account's wheel on a diagonal. */
    const slanted = (id: string) => {
      const w = accountOf(id);
      return !!w && slotAt(id).y !== w.c[1];
    };
    for (const s of slots) {
      if (!b.settingSlots.has(s.slot.id)) continue;
      const ys = b.settingRows.get(s.slot.id)!;
      const sel = `setting:${s.slot.id}:${k}`;
      walletEnds.push({ y: ys, band: k, select: sel });
      const w = wheelOf(s.slot.id);
      const line: RailOneLane = {
        id: sel,
        select: sel,
        group: g,
        look: b.settings.has(s.slot.id) ? look : "idle",
        points: [
          [WEST, ys],
          ...(w
            ? diagonalInto(w, ys, slanted(s.slot.id) ? G.wheel.tap : 0, [1, -1])
            : ([
                [SX - (s.y - ys), ys],
                [SX, s.y],
              ] as Pt[])),
        ],
        way: "two",
        thin: true,
        label: "Settings",
        labelAt: [C.pip - 6, ys - SERVICE_WORD],
        anchor: "start",
        labelNear: true,
        ...(accountOf(s.slot.id) ? { via: stationSel(s.slot.id) } : {}),
      };
      hubLanes.push(line);
      column.push({
        column: columnOf(s.slot.id, "west"),
        text: "Settings",
        bold: false,
        select: sel,
        lo: C.pip - 6,
        hi: line.points[1][0],
        of: line,
      });
    }
    // Each third party's line (standard section 3, where third parties
    // sit): from its pink symbol just east of the wallet, across the
    // protocol bar, on a row under its station's routes, up into it at 45
    // degrees from below. Into a wheel, the lowest aims at the centre and
    // each above it alongside, so none crosses another; where the holding
    // comes in on its own diagonal, each alongside under it. Muted where the
    // wallet gave no such party a say; dotted where Rails does not read its
    // acts.
    const PARTY_X = (BAR_E + WALL_X) / 2 - DX;
    for (const s of slots) {
      const here = b.parties.filter((pa) => pa.def.slot === s.slot.id);
      const w = wheelOf(s.slot.id);
      here.forEach((pa, j) => {
        const yp = b.partyRows.get(`${pa.def.slot}:${pa.def.role}`)!;
        const id = `${slug(pa.def.role)}:${k}`;
        const sel = `party:${id}`;
        const on = !!pa.fact;
        const counted = !pa.def.dotted && (pa.fact?.counted ?? true);
        const o = slanted(s.slot.id) ? (j + 1) * G.wheel.tap : (j - (here.length - 1)) * G.wheel.tap;
        walletEnds.push({ y: yp, band: k, select: sel, circle: false });
        const line: RailOneLane = {
          id: `party:${pa.def.slot}:${id}`,
          select: sel,
          group: g,
          look: on ? look : "idle",
          points: [
            [PARTY_X, yp],
            ...(w
              ? diagonalInto(w, yp, o, [1, 1])
              : ([
                  [SX - (yp - s.y), yp],
                  [SX, s.y],
                ] as Pt[])),
          ],
          way: "two",
          thin: true,
          ...(counted ? {} : { dotted: true as const }),
          label: pa.def.label,
          labelAt: [C.pip - 6, yp - SERVICE_WORD],
          anchor: "start",
          labelNear: true,
          via: stationSel(s.slot.id),
        };
        hubLanes.push(line);
        column.push({
          column: columnOf(s.slot.id, "west"),
          text: pa.def.label,
          bold: false,
          select: sel,
          lo: C.pip - 6,
          hi: line.points[1][0],
          of: line,
        });
        parties.push({
          id,
          group: g,
          role: pa.def.label,
          sub: counted ? "" : "not counted",
          counted,
          words: pa.def.does,
          does: pa.fact?.does ?? pa.def.does,
          station: stationSel(s.slot.id),
          at: [PARTY_X, yp],
          on: true,
          ...(on ? {} : { idle: true as const }),
        });
      });
    }
    // A dedicated line where an asset passes: to its trunk, a small icon at
    // its crossing; on to the actor's trunk where an act takes it.
    for (const sv of tpl.services ?? []) {
      const yr = b.serviceRows.get(sv.kind);
      if (yr == null) continue;
      const fact = band.services?.find((x) => x.kind === sv.kind);
      const on = !!fact?.used;
      const sel = `service:${sv.kind}:${k}`;
      const tx = TX.get(sv.trunk)!;
      const svLook: RailOneLook = on ? "lane" : "idle";
      meet(sv.trunk, yr, on);
      walletEnds.push({ y: yr, band: k, select: sel });
      // Through the wheel of the station it serves: up into its rim and
      // down out of it on to the trunk. A line whose value never sits in
      // the station passes under the wheel on its row, clear of the rim
      // (Miles, 21 Dec 2026).
      const w = sv.slot && !sv.passes ? wheelOf(sv.slot) : undefined;
      const u = G.wheel.tap / 2 + 1;
      const line: RailOneLane = {
        id: sel,
        select: sel,
        group: g,
        look: svLook,
        points: w
          ? [
              [WEST, yr],
              [w.c[0] - u, yr],
              [w.c[0] - u, w.c[1]],
              [w.c[0] + u, w.c[1]],
              [w.c[0] + u, yr],
              [tx, yr],
            ]
          : [
              [WEST, yr],
              [tx, yr],
            ],
        way: "two",
        thin: true,
        label: sv.label,
        labelAt: [C.pip - 6, yr - SERVICE_WORD],
        anchor: "start",
        labelNear: true,
      };
      hubLanes.push(line);
      if (sv.slot && b.slots.some((x) => x.slot.id === sv.slot))
        column.push({
          column: columnOf(sv.slot, "west"),
          text: sv.label,
          bold: false,
          select: sel,
          lo: C.pip - 6,
          hi: Math.min(SX, line.points[1][0]),
          of: line,
        });
      if (on)
        (fact.assets ?? []).forEach((symbol, i) =>
          icons.push({
            select: sel,
            group: g,
            line: sel,
            at: [G.crossing.first + i * G.crossing.step, yr],
            symbol,
            words: `${symbol}, ${sv.label}`,
            small: true,
            art: true,
          }),
        );
      const at = sv.act ? tpl.actors[sv.act.actor] : undefined;
      if (sv.act && at && TX.has(at) && sectionTrunks(b.section).has(at)) {
        const hit = acted(sv.act.actor).length > 0;
        const ax = TX.get(at)!;
        const asel = hit ? hitSel(sv.act.actor) : `lane:${sv.kind}-out:${k}`;
        meet(at, yr, hit);
        actLanes.push({
          id: `${sv.kind}-out:${k}`,
          select: asel,
          group: g,
          look: hit ? TONE[sv.act.actor] : "idle",
          points: [
            [tx, yr],
            [ax, yr],
          ],
          way: "one",
          dashed: true,
          label: sv.act.label,
          // Past the last trunk it crosses, or past the actor's trunk where
          // the step between them is too short for the words.
          labelAt: [
            (() => {
              const from = Math.max(tx, ...[...TX.values()].filter((x) => x > tx && x < ax)) + 10;
              const w = railShapeLabelEm(sv.act.label) * N.caption + N.clear + N.gap + F.thin;
              return from + w < ax ? from : ax + 10;
            })(),
            // Over the small icons on the line (12 px artwork, scaled as a
            // station is).
            yr - Math.ceil(6 * N.km + N.gap + N.caption / 2),
          ],
          anchor: "start",
          labelNear: true,
          ...(hit ? { via: `station:trunk:${at}` } : {}),
        });
        if (hit && on)
          (fact.assets ?? []).forEach((symbol, i) =>
            icons.push({
              select: asel,
              group: g,
              line: asel,
              at: [ax - 16 - i * G.crossing.step, yr],
              symbol,
              words: `${symbol}, ${sv.act!.label}`,
              small: true,
              art: true,
            }),
          );
      }
    }

    // The split and the band's mechanic stations.
    if (b.split)
      stations.push({
        id: `split:${k}`,
        select: `station:split:${k}`,
        group: g,
        at: b.split,
        shape: "dot",
        label: "",
        title: "Interest split",
        ...(idle ? { idle: true as const } : {}),
      });
    for (const m of tpl.mechs ?? []) {
      const at = b.mechs.get(m.id);
      if (at)
        stations.push({
          id: `${m.id}:${k}`,
          select: stationSel(m.id),
          group: g,
          at,
          shape: "pill",
          label: m.label,
          // Over the split its name starts at it, so none of it reaches
          // back into the window it stands just east of.
          name: m.atSplit ? { side: "above", at, align: "start" } : { side: "above", at, align: "middle" },
          ...(idle ? { idle: true as const } : {}),
        });
    }

    // The mechanics east of the column.
    const endAt = (e: RailShapeEnd): Pt | null =>
      "slot" in e
        ? (() => {
            const s = slotAt(e.slot);
            return [s.nodes[s.nodes.length - 1], s.y] as Pt;
          })()
        : "split" in e
          ? b.split
          : "mech" in e
            ? (b.mechs.get(e.mech) ?? null)
            : null;
    for (const f of b.flows) {
      // A station's end at its fan stretch's end; the stretch in at 45
      // degrees from the node or wheel centre once the way is set.
      const fa = b.fan.get(`${f.id}:from`);
      const fz = b.fan.get(`${f.id}:to`);
      const p = fa ? fa.at : endAt(f.from);
      const q = fz ? fz.at : endAt(f.to);
      let points: Pt[];
      if ("trunk" in f.to && p) points = [p, [TX.get(f.to.trunk)!, p[1]]];
      else if ("trunk" in f.from && q) points = [[TX.get(f.from.trunk)!, q[1]], q];
      else if (!p || !q) continue;
      else if (f.under) points = [p, [p[0], p[1] + UNDER], [q[0], q[1] + UNDER], q];
      else if (p[1] === q[1]) points = [p, q];
      else {
        const xc = "split" in f.from ? p[0] : (b.cols.get(f.id) ?? q[0]);
        points = [p, [xc, p[1]], [xc, q[1]], q].filter(
          (pt, i, a) => i === 0 || pt[0] !== a[i - 1][0] || pt[1] !== a[i - 1][1],
        ) as Pt[];
      }
      const same = (u: Pt, v: Pt) => u[0] === v[0] && u[1] === v[1];
      const inner = (e: Fan) => e.entry ?? e.node;
      if (fa && !same(inner(fa), points[0])) points = [inner(fa), ...points];
      if (fz && !same(inner(fz), points[points.length - 1])) points = [...points, inner(fz)];
      const viaSlot = fa?.via ?? fz?.via;
      const trunk = "trunk" in f.to ? f.to.trunk : "trunk" in f.from ? f.from.trunk : null;
      if (trunk) meet(trunk, "trunk" in f.to ? points[points.length - 1][1] : points[0][1], band.used);
      const via = viaSlot ? { via: `station:${viaSlot}:${k}` } : {};
      const rows = [
        ...slots.flatMap((s) => [s.y, ...s.taps.map((_, j) => s.y - G.tap.rise * (s.taps.length - j))]),
        ...b.wheels.flatMap((w) => w.taps.map((t) => t.ty)),
        ...b.settingRows.values(),
        ...b.serviceRows.values(),
      ];
      // A flow into a trunk names itself near its start, short of the
      // trunks it crosses.
      const cap =
        "trunk" in f.to && p
          ? { at: [p[0] + G.window.inset + 8, p[1] - G.window.caption] as Pt, anchor: "start" as const }
          : fa || fz
            ? // On its fan stretch, near the station, so a window holds it.
              {
                at: [
                  Math.max((fa ?? fz)!.at[0], (fa ?? fz)!.node[0] + (fa ?? fz)!.r) + G.window.inset + 8,
                  (fa ?? fz)!.at[1] - G.window.caption,
                ] as Pt,
                anchor: "start" as const,
              }
            : captionAt(points, rows);
      // A caption on its fan stretch stands in its station's column east
      // of it, short of the window's east edge and of its stretch's turn.
      const capFan = "trunk" in f.to ? fa : (fa ?? fz);
      const inColumn = (of: RailOneText | RailOneLane, select: string, bold: boolean) => {
        if (!capFan || !f.label) return;
        const e = capFan === fa ? f.from : f.to;
        if (!("slot" in e)) return;
        const i = points.findIndex((pt) => same(pt, capFan.at));
        const next = i < 0 ? undefined : points[capFan === fa ? i + 1 : i - 1];
        const end = next && next[1] === capFan.at[1] && next[0] > capFan.at[0] ? next[0] : Infinity;
        column.push({
          column: columnOf(e.slot, "east"),
          text: f.label,
          bold,
          select,
          lo: cap.at[0],
          hi: Math.min(WIN_EAST - G.window.inset, end),
          of,
        });
      };
      if (f.dotted) {
        // Rails cannot see it: a dotted line (decision 0075 point 6).
        tracks.push({
          route: `flow:${f.id}:${k}`,
          select: `lane:${f.id}:${k}`,
          group: g,
          look,
          dotted: true,
          points,
          ...via,
          ...(f.label ? titled(f.label) : {}),
        });
        if (f.label) {
          const caption: RailOneText = {
            text: f.label,
            at: cap.at,
            anchor: cap.anchor,
            group: g,
            select: `lane:${f.id}:${k}`,
            near: true,
          };
          texts.push(caption);
          inColumn(caption, caption.select!, false);
        }
        continue;
      }
      // An act's line out of a station is lit where the act took from that
      // station; its other lines wherever the band has the act.
      const from = "slot" in f.from ? f.from.slot : null;
      const hit = !f.act ? false : from ? acted(f.act).some((a) => a.station === from) : acted(f.act).length > 0;
      if (f.service) {
        // A service line: thin and muted, its caption naming its way.
        const line: RailOneLane = {
          id: `${f.id}:${k}`,
          select: `lane:${f.id}:${k}`,
          group: g,
          look,
          points,
          way: "two",
          thin: true,
          label: f.label,
          labelAt: cap.at,
          anchor: cap.anchor,
          labelNear: true,
          ...via,
        };
        (trunk ? intoTrunks : service).push(line);
        inColumn(line, line.select, false);
        continue;
      }
      const lane: RailOneLane = {
        id: `${f.id}:${k}`,
        select: f.act && hit ? hitSel(f.act) : `lane:${f.id}:${k}`,
        group: g,
        look: f.act ? (hit ? TONE[f.act] : "idle") : look,
        points,
        way: "one",
        ...(f.act ? { dashed: true as const } : { head: "right" as const }),
        label: f.label,
        labelAt: cap.at,
        anchor: cap.anchor,
        labelNear: true,
        ...(f.act && hit && tpl.actors[f.act] ? { via: `station:trunk:${tpl.actors[f.act]}` } : via),
        ...(f.act && hit ? { labelInk: TONE[f.act] } : {}),
      };
      (f.act ? actLanes : trunk ? intoTrunks : service).push(lane);
      inColumn(lane, lane.select, !!lane.labelInk);
    }

    // An act's icons by the position (Miles, 18 Dec 2026): on its line's
    // level run just past its name, which stands over the run from `x`
    // until it takes its column's centre and the icons move with it.
    const afterName = (x: number, label: string, small: boolean, i: number) =>
      x +
      8 +
      (label ? railShapeLabelEm(label, true) * N.caption + N.gap : 0) +
      (small ? 6 : G.crossing.icon / 2) * N.km +
      i * G.crossing.step;

    // The actors' lines: each from its trunk along a row above the station,
    // down onto a node of its own; thin where it carries no value, cased
    // where the act's value moves between the station and the trunk.
    for (const s of slots)
      s.taps.forEach((t, j) => {
        const trunk = t.trunk ?? tpl.actors[t.actor]!;
        const x = s.nodes[j + 1];
        const ty = s.y - G.tap.rise * (s.taps.length - j);
        const tx = TX.get(trunk)!;
        const n = acted(t.actor).length > 0 && (t.inward || acted(t.actor).some((a) => a.station === s.slot.id));
        meet(trunk, ty, n);
        const points: Pt[] = t.inward
          ? [
              [tx, ty],
              [x, ty],
              [x, s.y],
            ]
          : [
              [x, s.y],
              [x, ty],
              [tx, ty],
            ];
        const line: RailOneLane = {
          id: `tap:${t.actor}:${s.slot.id}:${k}`,
          select: n ? hitSel(t.actor) : `lane:tap:${t.actor}:${s.slot.id}:${k}`,
          group: g,
          look: n ? TONE[t.actor] : "idle",
          points,
          way: "two",
          ...(t.cased ? { dashed: true as const } : { thin: true as const }),
          label: t.label,
          labelAt: [x + 8, ty - 9],
          anchor: "start",
          labelNear: true,
          ...(n ? { via: `station:trunk:${trunk}`, labelInk: TONE[t.actor] } : {}),
        };
        tapLanes.push(line);
        const from = icons.length;
        // What the act took out to the other address, its icons on the
        // line short of the trunk (small where it is service-level).
        if (n && !t.inward) {
          const took = acted(t.actor)
            .filter((a) => a.station === s.slot.id)
            .flatMap((a) => a.assets ?? []);
          took.forEach((symbol, i) =>
            icons.push({
              select: hitSel(t.actor),
              group: g,
              line: hitSel(t.actor),
              at: [afterName(x, t.label, !!t.small, i), ty],
              symbol,
              words: `${symbol}, ${t.label || t.actor}`,
              ...(t.small ? { small: true as const, art: true as const } : {}),
            }),
          );
        }
        if (t.label)
          column.push({
            column: columnOf(s.slot.id, "east"),
            text: t.label,
            bold: !!line.labelInk,
            select: line.select,
            lo: x + 8,
            hi: Math.min(WIN_EAST - G.window.inset, tx),
            of: line,
            icons: icons.slice(from),
          });
      });

    // A wheel's actors' lines: one per actor, from its trunk along a row
    // over the rim, down into it; an act that touches two holdings inside
    // the wheel enters it once (standard section 3, the wheel).
    for (const w of b.wheels)
      for (const wt of w.taps) {
        const trunk = wt.defs[0].trunk ?? tpl.actors[wt.actor]!;
        const tx = TX.get(trunk)!;
        const inwardOnly = wt.defs.every((t) => t.inward);
        const acts = acted(wt.actor).filter((a) => w.slots.includes(a.station));
        const n = acted(wt.actor).length > 0 && (wt.defs.some((t) => t.inward) || acts.length > 0);
        meet(trunk, wt.ty, n);
        const down: Pt[] = [
          [tx, wt.ty],
          [wt.x, wt.ty],
          [wt.x, w.c[1]],
        ];
        // One name opens with a capital: a word after the first drops its
        // capital ("Seized and repaid"), a brand's word keeping its case.
        const label = [...new Set(wt.defs.map((t) => t.label).filter(Boolean))]
          .map((t, i) => (i > 0 && /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t))
          .join(" and ");
        const small = wt.defs.some((t) => t.small);
        const line: RailOneLane = {
          id: `tap:${wt.actor}:${w.id}:${k}`,
          select: n ? hitSel(wt.actor) : `lane:tap:${wt.actor}:${w.id}:${k}`,
          group: g,
          look: n ? TONE[wt.actor] : "idle",
          points: inwardOnly ? down : [...down].reverse(),
          way: "two",
          ...(wt.defs.some((t) => t.cased) ? { dashed: true as const } : { thin: true as const }),
          label,
          // Under its row where it comes in from under the wheel, clear of
          // the mechanics' lines over it.
          labelAt: [wt.x + 8, wt.ty - 9],
          anchor: "start",
          labelNear: true,
          ...(n ? { via: `station:trunk:${trunk}`, labelInk: TONE[wt.actor] } : {}),
        };
        tapLanes.push(line);
        const from = icons.length;
        if (n && !inwardOnly)
          acts
            .flatMap((a) => a.assets ?? [])
            .forEach((symbol, i) =>
              icons.push({
                select: hitSel(wt.actor),
                group: g,
                line: hitSel(wt.actor),
                at: [afterName(wt.x, label, small, i), wt.ty],
                symbol,
                words: `${symbol}, ${label || wt.actor}`,
                ...(small ? { small: true as const, art: true as const } : {}),
              }),
            );
        if (label)
          column.push({
            column: columnOf(w.slots[0], "east"),
            text: label,
            bold: !!line.labelInk,
            select: line.select,
            lo: wt.x + 8,
            hi: Math.min(WIN_EAST - G.window.inset, tx),
            of: line,
            icons: icons.slice(from),
          });
      }
  }

  // ── The trunks, each drawn once beside the sections that use it ──
  const trunkLanes: RailOneLane[] = [];
  for (const t of order) {
    const x = TX.get(t.id)!;
    const served = list.filter((b) => sectionTrunks(b.section).has(t.id));
    const top = topOf(t.id);
    const rows = meets.get(t.id) ?? [];
    const low = rows.length
      ? Math.max(...rows.map((r) => r.y))
      : served[served.length - 1].Z + served[served.length - 1].h;
    const end = low + G.column.trunk / 2;
    const hot = rows.filter((r) => r.hot).map((r) => r.y);
    const lowHot = hot.length ? Math.max(...hot) : null;
    const actor = t.role === "actor";
    // The act kind this trunk stands for, its tone down to the lowest band
    // it acted on.
    const kind = actor
      ? served.flatMap((b) => Object.entries(b.tpl.actors)).find(([, id]) => id === t.id)?.[0]
      : undefined;
    const sel = `station:trunk:${t.id}`;
    stations.push({
      id: `trunk:${t.id}`,
      select: sel,
      group: null,
      at: [x, top],
      shape: "pill",
      label: t.label,
      name: { side: "above", at: [x, top], align: "end" },
    });
    if (t.dotted) {
      tracks.push({
        route: `trunk:${t.id}`,
        select: sel,
        group: null,
        look: "lane",
        dotted: true,
        points: [
          [x, top],
          [x, end],
        ],
      });
      continue;
    }
    const hotLook: RailOneLook = actor ? (kind ? TONE[kind as RailShapeActor] : "idle") : "lane";
    const base = {
      select: sel,
      group: null,
      way: "two" as const,
      label: "",
      ...(actor ? { thin: true as const } : {}),
    };
    if (lowHot != null)
      trunkLanes.push({
        ...base,
        id: `trunk:${t.id}:hot`,
        look: hotLook,
        points: [
          [x, top],
          [x, lowHot],
        ],
        labelAt: [x, top],
      });
    if (lowHot == null || lowHot < end)
      trunkLanes.push({
        ...base,
        id: `trunk:${t.id}:idle`,
        look: "idle",
        points: [
          [x, lowHot ?? top],
          [x, end],
        ],
        labelAt: [x, top],
      });
  }

  // CDP: the wallet's Redeem route along the top, to Redemptions.
  for (const [section, ry] of redeemRows) {
    const r = section.redeem ?? { kind: "redeem", used: false };
    const state = stateOf(r);
    const t: RailOneTrack = {
      route: `redeem:${section.heading}`,
      select: "route:redeem",
      group: null,
      look: state === "used" ? "own" : "idle",
      points: [
        [WEST, ry],
        [TX.get("redemptions")!, ry],
      ],
      pill: [X.first, ry],
      ...railOneDotted(state, r.counted === "gap"),
    };
    tracks.push(t);
    walletEnds.push({ y: ry, band: "redeem", select: "route:redeem" });
    if (state === "used")
      crossing(icons, r.assets, [], ry, { select: "route:redeem", group: "redeem", label: "Redeem" });
    texts.push({
      text: "Redeem",
      at: [NAME_X, ry - WORD_OVER],
      anchor: "start",
      group: null,
      select: "route:redeem",
      near: true,
    });
  }

  const lanes = [...service, ...trunkLanes, ...intoTrunks, ...actLanes, ...tapLanes];
  bridge(lanes, service.length);
  // The service lines from the wallet over the trunks they cross.
  const fromHub = lanes.length;
  lanes.push(...hubLanes);
  bridge(lanes, fromHub);
  railOneShift({ zones, bands, stations, tracks, lanes, parties, rates, counts, texts, triggers: [], icons }, DX);
  for (const n of column) {
    n.lo += DX;
    n.hi += DX;
  }

  // ── Each position's window (standard section 3, the cut-outs): one
  // size on every map, its west edge a pad west of the wallet bar, the
  // position's station (or wheel) at a set share of its width, centred on
  // its row. It holds the lines that meet its stations (and the dedicated
  // lines that serve them); the trunks and the mechanics stand east of it ──
  const W = G.window;
  const H = G.hub;
  const key = (p: Pt) => p.join(",");
  const lines: { select: string; group: string | null; points: Pt[]; id?: string }[] = [...tracks, ...lanes];
  const windows: RailShapeWindow[] = [];
  for (const b of list) {
    const k = b.band.key;
    for (const pos of b.tpl.positions ?? []) {
      const own = b.slots.filter((s) => pos.slots.includes(s.slot.id));
      if (!own.length) continue;
      const nodes = new Set(own.flatMap((s) => s.nodes.map((x) => key([x + DX, s.y]))));
      // A wheel's lines meet it anywhere inside its rim.
      const wheels = b.wheels.filter((w) => w.slots.some((id) => pos.slots.includes(id)));
      const meets = (p: Pt) =>
        nodes.has(key(p)) || wheels.some((w) => Math.hypot(p[0] - w.c[0] - DX, p[1] - w.c[1]) < w.R);
      const held = new Set<string>();
      const tied = (b.tpl.services ?? []).filter((sv) => sv.slot && pos.slots.includes(sv.slot)).map((sv) => sv.kind);
      for (const l of lines) {
        if (l.group !== k) continue;
        const pts = l.points;
        const serves = tied.some((kind) => l.select === `service:${kind}:${k}` || l.id === `${kind}-out:${k}`);
        if (meets(pts[0]) || meets(pts[pts.length - 1]) || serves) held.add(l.select);
      }
      // A split route's rails with it.
      for (const t of tracks) if (t.of && held.has(t.of)) held.add(t.select);
      const ys = own.map((s) => s.y);
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const cx = SX + DX;
      const box = { x: cx - Math.round(W.at * W.w), y: cy - W.h / 2, w: W.w, h: W.h };
      windows.push({
        id: `${pos.id}:${k}`,
        band: k,
        label: pos.label,
        box,
        stations: own.map((s) => `station:${s.slot.id}:${k}`),
        // Only what reaches into it: a line that serves a station from the
        // mechanics side stays outside.
        lines: [...held].filter((sel) => lines.some((l) => l.select === sel && railShapeEnters(box, l.points))),
      });
    }
  }

  // ── The pills: one per window, spanning the wallet's rows it holds; one
  // per band for the wallet's lines no window holds (the CDP's Redeem its
  // own); where two would overlap, each gives up half the overlap and a set
  // gap stands between them ──
  const span = (ys: number[]) => {
    const y = Math.min(...ys) - W.top;
    return { y, h: Math.max(...ys) + W.foot - y };
  };
  const loose = new Map<string, number[]>();
  for (const e of walletEnds)
    if (!windows.some((w) => w.lines.includes(e.select))) loose.set(e.band, [...(loose.get(e.band) ?? []), e.y]);
  const pills: RailShapePill[] = [
    ...windows.flatMap((w) => {
      const ys = walletEnds.filter((e) => w.lines.includes(e.select)).map((e) => e.y);
      return ys.length ? [{ ...span(ys), window: w.id }] : [];
    }),
    ...[...loose.values()].map(span),
  ].sort((a, b) => a.y - b.y);
  for (let i = 1; i < pills.length; i++) {
    const [a, b] = [pills[i - 1], pills[i]];
    if (b.y >= a.y + a.h + W.gap) continue;
    const mid = (a.y + a.h + b.y) / 2;
    const bFoot = b.y + b.h;
    a.h = mid - W.gap / 2 - a.y;
    b.y = mid + W.gap / 2;
    b.h = bFoot - b.y;
  }

  // ── Each window names every line that enters it, wholly inside it
  // (standard section 3, the cut-outs): a name of the line already inside
  // stands; else the window places one on the stretch it holds, under its
  // longest level run, short of the turn it ends at, shown from the near
  // zoom. A flow's own caption that no window it enters shows goes ──
  const namesOf = new Map<string, { text: string; at: Pt; anchor: "start" | "middle" | "end" }[]>();
  for (const t of texts)
    if (t.select && t.kind !== "caps")
      namesOf.set(t.select, [...(namesOf.get(t.select) ?? []), { text: t.text, at: t.at, anchor: t.anchor }]);
  const shownSomewhere = new Set<RailOneLane>();
  const entered = new Set<RailOneLane>();
  for (const w of windows) {
    const bySel = new Map<string, { points: Pt[][]; group: string | null; lane?: RailOneLane }>();
    for (const l of lines) {
      if (!railShapeEnters(w.box, l.points)) continue;
      const e = bySel.get(l.select) ?? { points: [], group: l.group };
      e.points.push(l.points);
      if (lanes.includes(l as RailOneLane) && (l as RailOneLane).label) e.lane = l as RailOneLane;
      bySel.set(l.select, e);
    }
    for (const [sel, e] of bySel) {
      const own = e.lane ? [{ text: e.lane.label, at: e.lane.labelAt, anchor: e.lane.anchor ?? "start" }] : [];
      const names = [...own, ...(namesOf.get(sel) ?? [])];
      if (!names.length) continue;
      if (e.lane) entered.add(e.lane);
      if (e.lane && railShapeFits(w.box, e.lane.labelAt, e.lane.anchor ?? "start", e.lane.label))
        shownSomewhere.add(e.lane);
      if (names.some((n) => railShapeFits(w.box, n.at, n.anchor, n.text))) continue;
      const text = names[0].text;
      const at = e.points.map((pts) => nameIn(pts, w.box, text)).find(Boolean);
      if (!at) continue;
      const name: RailOneText = { text, at: at.at, anchor: at.anchor, group: e.group, select: sel, near: true };
      texts.push(name);
      namesOf.set(sel, [...(namesOf.get(sel) ?? []), { text, at: at.at, anchor: at.anchor }]);
      // On a level run beside the window's station, the name stands in
      // that station's column.
      const b = list.find((x) => x.band.key === w.band);
      const id = w.stations[0]?.slice("station:".length, -(w.band.length + 1));
      if (at.run && at.anchor === "start" && b && id)
        column.push({
          column: `${w.band}:${b.wheels.find((x) => x.slots.includes(id))?.id ?? id}:${at.at[0] > SX + DX ? "east" : "west"}`,
          text,
          bold: false,
          select: sel,
          lo: at.at[0],
          hi: at.run[1],
          of: name,
        });
    }
  }
  for (const l of entered) if (!shownSomewhere.has(l)) l.label = "";
  railShapeCentreColumns(
    column.filter((n) => !("labelAt" in n.of) || n.of.label),
    {
      stations,
      wheels: list.flatMap((b) =>
        b.wheels.map((w) => ({
          select: w.slots.length > 1 ? `station:${w.id}:${b.band.key}` : `station:${w.slots[0]}:${b.band.key}`,
          c: [w.c[0] + DX, w.c[1]] as Pt,
          half: w.half,
        })),
      ),
      tracks,
      lanes,
      texts,
      icons,
      parties,
      bands,
    },
    railShapeLabelEm,
  );
  const pillTop = pills[0].y;
  const pillFoot = Math.max(...pills.map((p) => p.y + p.h));

  // ── The outside block: a pill of the wallet's under the rest, its lines
  // leaving the wallet bar's west side ──
  const out = facts.outside;
  let outPill: RailShapePill | null = null;
  let annexY: number | null = null;
  let trY: number | null = null;
  if (out?.uncounted || out?.transfers) {
    const top = pillFoot + W.gap;
    let row = top + H.foot;
    if (out.uncounted) {
      annexY = row;
      row += H.outStep;
    }
    if (out.transfers) trY = row;
    outPill = { y: top, h: (trY ?? annexY!) + H.foot - top };
  }
  const walletFoot = outPill ? outPill.y + outPill.h : pillFoot;
  const mid = (pillTop + pillFoot) / 2;
  const stem: Pt = [BAR_X, annexY ?? trY ?? mid];
  let annex: Pt | undefined;
  if (out?.uncounted && annexY != null) {
    annex = [BAR_X - H.out, annexY];
    // Clear of the dotted link's end at the floor.
    texts.push({ text: out.uncounted, at: [annex[0] - 14, annex[1]], anchor: "end", group: null });
  }
  const tr = out?.transfers;
  if (tr && trY != null) {
    const state = stateOf(tr);
    const end: Pt = [BAR_X - H.out, trY];
    tracks.push({
      route: "transfers",
      select: "route:transfers",
      group: null,
      look: state === "used" ? "own" : "idle",
      holderInk: true,
      leaves: true,
      points: [[BAR_X, trY], end],
      pill: [BAR_X - H.out / 2, trY],
      ...railOneDotted(state, tr.counted === "gap"),
    });
    // What left for other addresses: its icons on the line out.
    if (state === "used")
      (tr.assets?.own ?? []).forEach((symbol, i) =>
        icons.push({
          select: "route:transfers",
          group: "transfers",
          line: "route:transfers",
          at: [BAR_X - X.step - i * X.step, trY],
          symbol,
          words: `${symbol}, sent to other addresses`,
        }),
      );
    stations.push({
      id: "transfers",
      select: "route:transfers",
      group: null,
      at: end,
      shape: "arrow",
      label: "Other addresses",
      labelAt: [end[0] - 12, trY + 4],
      anchor: "end",
    });
  }

  // The protocol bar a segment per pill, its mark at each top; the chain's
  // glyph at the foot of each window's, so each cut-out has both. A pill too
  // short for the mark is bare.
  const wall = {
    box: { x: WALL_X, y: pillTop, w: H.wall, h: pillFoot - pillTop },
    protocol: facts.protocol,
    chainId: facts.chainId,
    segments: pills.map((p) => ({
      y: p.y,
      h: p.h,
      ...(p.window ? { chain: true as const } : p.h < W.mark ? { bare: true as const } : {}),
    })),
  };
  // The wallet's bar whole (`hub.bar`); its pills ride the layout's result.
  // Each line leaves its east edge level with its row: a circle there for
  // what a press on the wallet lights, none drawn.
  const circles = [
    ...walletEnds.filter((e) => e.circle !== false).map((e) => ({ at: [BAR_E, e.y] as Pt })),
    ...(trY != null ? [{ at: [BAR_X, trY] as Pt }] : []),
  ];
  const hub = {
    at: [BAR_X + H.wall / 2, mid] as Pt,
    circles,
    stem,
    label: [BAR_X + H.wall / 2, pillTop + 8] as Pt,
    bar: {
      x: BAR_X,
      y: pillTop,
      w: H.wall,
      h: walletFoot - pillTop,
      // A pill per window, the face at each top (standard section 3).
      segments: [...pills.map((p) => ({ y: p.y, h: p.h })), ...(outPill ? [{ y: outPill.y, h: outPill.h }] : [])],
    },
    unnamed: true as const,
    ...(annex ? { annex, annexDot: true as const } : {}),
  };
  railOneFinish({ zones, stations, tracks, lanes, counts, hub, icons });

  const lastX = order.length ? TX.get(order[order.length - 1].id)! : BAND_W;
  /** An act's words past the last trunk (the lanes stand moved by now). */
  const wordsEast = actLanes
    .filter((l) => l.label && l.labelAt && l.labelAt[0] - DX > lastX)
    .map((l) => Math.ceil(l.labelAt![0] - DX + railShapeLabelEm(l.label!) * N.caption + CLEAR));
  const lowest = Math.max(BOTTOM, ...lanes.flatMap((l) => l.points.map((p) => p[1])), walletFoot);
  let view: RailOneMapView = {
    size: { w: DX + Math.max(lastX + C.trunk, ...wordsEast), h: lowest + 32 },
    ground: "raised",
    zones,
    bands,
    hub,
    wall,
    stations,
    tracks,
    lanes,
    parties,
    rates,
    counts,
    icons,
    texts,
  };
  // The wheels (standard section 3): each line that ends on an account's
  // holding first names it (`via`), so choosing the holding still lights
  // it once the wheel aims it at its centre.
  for (const b of list)
    for (const w of b.wheels) {
      const k = b.band.key;
      if (w.slots.length > 1)
        for (const id of w.slots) {
          const at = key([SX + DX, b.slots.find((s) => s.slot.id === id)!.y]);
          const via = `station:${id}:${k}`;
          for (const l of [...view.tracks, ...view.lanes])
            if (l.group === k && !l.via && (key(l.points[0]) === at || key(l.points[l.points.length - 1]) === at))
              l.via = via;
        }
      view = railOneWheel(view, w.slots.length > 1 ? `station:${w.id}:${k}` : `station:${w.slots[0]}:${k}`);
    }
  return {
    view,
    windows,
    wallet: {
      x: BAR_X,
      w: H.wall,
      pills: [...pills, ...(outPill ? [outPill] : [])],
    },
    reaches,
  };
}

/** What a lit or chosen part lights besides itself in window `win` of
 *  `layout` (`railOneLit`), each set read once: a split route's rail its
 *  route's stretches either side, which both rails share; a route, or a
 *  line serving a station (`via`), the stations it reaches, so a station a
 *  used line comes into is named in full ink (standard section 3, the
 *  three line states); any part of a band its band's head (`band:<key>`),
 *  so the heading takes full ink with its parts; the window's station
 *  nothing more. */
export function railShapeLights(
  layout: RailShapeLayout,
  win: RailShapeWindow | undefined,
): (sel: string, part: string) => boolean {
  const { view } = layout;
  const band = new Map<string, string>();
  for (const x of [
    ...view.tracks,
    ...view.lanes,
    ...view.stations,
    ...view.rates,
    ...view.parties.map((p) => ({ select: `party:${p.id}`, group: p.group })),
    ...(view.icons ?? []),
  ])
    if (x.group != null && !band.has(x.select)) band.set(x.select, x.group);
  const sets = new Map<string, Set<string>>();
  const own = new Set(win?.stations ?? []);
  const of = new Map(view.tracks.flatMap((t) => (t.of ? [[t.select, t.of] as const] : [])));
  const reach = new Map(Object.entries(layout.reaches).map(([sel, st]) => [sel, new Set(st)]));
  for (const l of [...view.tracks, ...view.lanes])
    if (l.via) reach.set(l.select, (reach.get(l.select) ?? new Set()).add(l.via));
  return (sel, part) => {
    if (part.startsWith("band:")) return band.has(sel) && part === `band:${band.get(sel)}`;
    if (own.has(sel)) return false;
    if (of.get(sel) === part) return true;
    if (reach.get(sel)?.has(part) || reach.get(of.get(sel) ?? "")?.has(part)) return true;
    if (!sets.has(sel)) sets.set(sel, railOneLit(view, sel));
    return sets.get(sel)!.has(part);
  };
}
