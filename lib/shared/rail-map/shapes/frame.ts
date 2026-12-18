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
// took from on a node of its own, from above; marks and third parties after
// a station's name; each route's crossing, the icons of the assets it moved
// on each strand just east of the protocol bar; a two-strand route flush out
// of its station, one rail per side set apart, then one line again before
// the protocol bar, each rail's icon nearest the bar; the service lines
// thin and muted, a station's settings on one line from the wallet, a
// dedicated line where an asset passes (standard section 3). The map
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
import { railOneDotted, railOneFinish, railOneShift } from "../one-map";
import { RAIL_MAP_GRAMMAR as G } from "../../rail-map-grammar";
import type {
  RailShapeActor,
  RailShapeAssets,
  RailShapeBand,
  RailShapeEnd,
  RailShapeFacts,
  RailShapeFlowDef,
  RailShapeKind,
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
/** A yield's return under its row. */
const UNDER = 22;
/** A route between two stations: its upright this far west of the column. */
const BACK = 34;

interface SlotAt {
  slot: RailShapeSlot;
  y: number;
  /** Its nodes' x: the west node for routes, then one per actor's line. */
  nodes: number[];
  taps: RailShapeTapDef[];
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
  /** Its content's east edge. */
  east: number;
  /** The settings the wallet changed, by slot id. */
  settings: Map<string, string[]>;
  /** The stations that carry a settings line. */
  settingSlots: Set<string>;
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

/** Where a lane's caption goes: over its longest level stretch (under it
 *  where `under`, clear of the actors' lines over a station's row), else
 *  beside its longest upright one, in the widest gap between the rows in
 *  `rows` that it passes. */
function captionAt(points: Pt[], rows: readonly number[] = [], under = false): { at: Pt; anchor: "start" | "middle" } {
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
  if (a[1] === b[1]) return { at: [(a[0] + b[0]) / 2, a[1] + (under ? 13 : -9)], anchor: "middle" };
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

/** Where a window names a line it holds: under the longest level run of the
 *  line inside the window, short of the turn the run ends at (centred where
 *  it ends at none); else beside its longest upright run. Null where no run
 *  takes the name. */
function nameIn(
  points: Pt[],
  box: { x: number; y: number; w: number; h: number },
  text: string,
): { at: Pt; anchor: "start" | "middle" | "end" } | null {
  const W = G.window;
  const [x0, x1, y0, y1] = [box.x, box.x + box.w, box.y, box.y + box.h];
  const tries: { at: Pt; anchor: "start" | "middle" | "end"; len: number }[] = [];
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
      const y = a[1] + W.caption;
      const at: { at: Pt; anchor: "start" | "middle" | "end" } = inner(east as [Pt, number])
        ? { at: [hi - W.inset, y], anchor: "end" }
        : inner(west as [Pt, number])
          ? { at: [lo + W.inset, y], anchor: "start" }
          : { at: [(lo + hi) / 2, y], anchor: "middle" };
      tries.push({ ...at, len: hi - lo });
    } else if (a[0] === b[0] && a[0] >= x0 && a[0] <= x1) {
      const lo = Math.max(y0, Math.min(a[1], b[1]));
      const hi = Math.min(y1, Math.max(a[1], b[1]));
      if (hi > lo) tries.push({ at: [a[0] + 9, (lo + hi) / 2], anchor: "start", len: (hi - lo) / 4 });
    }
  }
  tries.sort((p, q) => q.len - p.len);
  const fit = tries.find((t) => railShapeFits(box, t.at, t.anchor, text));
  return fit ? { at: fit.at, anchor: fit.anchor } : null;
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
  for (const section of facts.sections) {
    headings.push({ text: section.heading.toUpperCase(), y: y + 12 });
    y += B.heading;
    const trunks = sectionTrunks(section);
    if (section.shape === "cdp" && trunks.has("redemptions")) {
      redeemRows.set(section, y + 8);
      y += B.redeem;
    }
    for (const band of section.bands) {
      const tpl = templates[section.shape](band, section);
      const trunkOf = (t: RailShapeTapDef) => t.trunk ?? tpl.actors[t.actor];
      const Z = y;
      const S = G.service;
      // A station's settings line on the row under it, then the dedicated
      // lines that serve it; the next station a row step past them.
      const settingSlots = new Set(tpl.settings ?? []);
      const tied = (id: string) => (tpl.services ?? []).filter((sv) => sv.slot === id && trunks.has(sv.trunk));
      const serviceRows = new Map<string, number>();
      let sy = Z + B.first;
      const slots: SlotAt[] = tpl.slots.map((slot) => {
        const taps = tpl.taps.filter((t) => t.slot === slot.id && trunks.has(trunkOf(t) ?? ""));
        const at = sy;
        let below = settingSlots.has(slot.id) ? S.row : 0;
        for (const sv of tied(slot.id)) serviceRows.set(sv.kind, at + (below += S.row));
        sy = at + B.row + below;
        return {
          slot,
          y: at,
          nodes: [SX, ...taps.map((_, j) => SX + G.tap.node * (j + 1))],
          taps,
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
      // The turns: the split first, then each flow between two rows.
      const cols = new Map<string, number>();
      let k = 0;
      const splitY = tpl.split != null ? rowOf(tpl.split) : null;
      const split: Pt | null = splitY != null ? [east + C.lane * ++k, splitY] : null;
      const yOf = (e: RailShapeEnd): number | null =>
        "slot" in e
          ? rowOf(e.slot)
          : "split" in e
            ? splitY
            : "mech" in e
              ? rowOf((tpl.mechs ?? []).find((m) => m.id === e.mech)!.row)
              : null;
      for (const f of flows) {
        const [a, b] = [yOf(f.from), yOf(f.to)];
        if (f.under || a == null || b == null || a === b || "split" in f.from) continue;
        cols.set(f.id, east + C.lane * ++k);
      }
      const mechs = new Map<string, Pt>();
      (tpl.mechs ?? []).forEach((m, j) => {
        const my = rowOf(m.row);
        if (my != null) mechs.set(m.id, [east + C.lane * (k + 2.5) + C.lane * 3 * j, my]);
      });
      const lastMech = [...mechs.values()].reduce((x, p) => Math.max(x, p[0]), 0);
      const under = flows.some((f) => f.under);
      const last = slots[slots.length - 1].y;
      // The dedicated lines that serve no one station, under the band's
      // last row and anything under it.
      const settings = settingsOf(band);
      let low = Math.max(
        last + (settingSlots.has(slots[slots.length - 1].slot.id) ? S.row : 0),
        ...serviceRows.values(),
      );
      for (const sv of tpl.services ?? [])
        if (trunks.has(sv.trunk) && !serviceRows.has(sv.kind)) serviceRows.set(sv.kind, (low += S.row));
      const serviceFoot = low > last ? low + S.label + 14 : 0;
      list.push({
        section,
        band,
        tpl,
        Z,
        h: Math.max(last + B.foot + (under ? UNDER : 0), serviceFoot) - Z,
        slots,
        split,
        mechs,
        cols,
        flows,
        east: Math.max(east + C.lane * (k + 1), lastMech ? lastMech + 84 : 0),
        settings,
        settingSlots,
        serviceRows,
      });
      y += list[list.length - 1].h + B.gap;
    }
  }
  const BAND_W = Math.max(...list.map((b) => b.east));
  const BOTTOM = y - B.gap;

  // ── The trunks' places, east of the bands in rule 9's order ──
  const used = new Set(facts.sections.flatMap((s) => [...sectionTrunks(s)]));
  const order = railShapeTrunkOrder(facts.trunks.filter((t) => used.has(t.id)));
  // Each further trunk a step on, wider where the two names need it (a
  // name 7 a letter at zoom 1).
  const TX = new Map<string, number>();
  order.forEach((t, i) => {
    const prev = order[i - 1];
    const x = prev
      ? TX.get(prev.id)! + Math.max(C.trunkStep, ((prev.label.length + t.label.length) / 2) * 7.5 + 14)
      : BAND_W + C.trunk;
    TX.set(t.id, x);
  });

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
  /** Where each line from the wallet leaves it, by band (or "redeem"). */
  const walletEnds: { y: number; band: string }[] = [];
  /** A route's name: past the room its crossing's icons can take. */
  const X = G.crossing;
  const NAME_X = X.first + (X.most - 1) * X.step + X.morePast + X.more / 2 + X.name;

  for (const h of headings) texts.push({ text: h.text, at: [0, h.y], anchor: "start", group: null, kind: "caps" });

  for (const b of list) {
    const { band, tpl, Z, slots } = b;
    const k = band.key;
    const g = k;
    const idle = !band.used;
    const look: RailOneLook = idle ? "idle" : "lane";
    const box = { x: 0, y: Z, w: BAND_W, h: b.h };
    bands.push({
      key: k,
      symbol: band.symbol,
      used: band.used,
      box,
      head: [10, Z + B.head],
      ...(band.name ? { title: band.name } : {}),
    });
    zones.push({ id: `band:${k}`, box, ...(idle ? { dim: true } : {}) });
    const acted = (actor: RailShapeActor) => (band.acts ?? []).filter((a) => a.actor === actor);
    const hitSel = (actor: RailShapeActor) => `hit:${actor}:${k}`;
    const slotAt = (id: string) => slots.find((s) => s.slot.id === id)!;
    const stationSel = (id: string) => `station:${id}:${k}`;

    // The stations, in side order, each named before it with its third
    // parties' symbols after the name. A setting draws no symbol: it rides
    // the station's service line.
    for (const s of slots) {
      const sel = stationSel(s.slot.id);
      const ps = (band.parties ?? []).filter((p) => p.station === s.slot.id);
      for (const p of ps)
        parties.push({
          id: `${p.role.toLowerCase().replace(/[^a-z0-9]+/g, "-")}:${k}`,
          group: g,
          role: p.role,
          sub: p.counted ? "" : "not counted",
          counted: p.counted,
          words: p.does,
          does: p.does,
          station: sel,
          at: [SX, s.y],
        });
      // The symbols' room, so they end short of the station's circle.
      // A station a route between two stations comes down into from above
      // keeps its name and symbols west of that route.
      const back = tpl.routes.some((r) => r.back === s.slot.id) ? BACK - 6 : 0;
      const room = ps.length * 18 + back;
      stations.push({
        id: `${s.slot.id}:${k}`,
        select: sel,
        group: g,
        at: s.nodes.length > 1 ? [(s.nodes[0] + s.nodes[s.nodes.length - 1]) / 2, s.y] : [SX, s.y],
        shape: "pill",
        ...(s.nodes.length > 1 ? { stops: s.nodes.map((x): Pt => [x, s.y]) } : {}),
        label: s.slot.label,
        name: { side: "above", at: [SX - 12 - room, s.y], align: "end" },
        symbols: "after",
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
          at: [SX, (ss[0].y + ss[ss.length - 1].y) / 2],
          shape: "pill",
          stops: ss.map((s): Pt => [SX, s.y]),
          label: "",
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
      const strands = r.sides.length ? { strands: railStrands(r.sides) } : {};
      if (r.back) {
        // Between two stations, west of the column: a U.
        const o = slotAt(r.back);
        const ux = SX - BACK;
        tracks.push({
          route: id,
          select,
          group: g,
          look: state === "used" ? "own" : "idle",
          points: [
            [SX, s.y],
            [ux, s.y],
            [ux, o.y],
            [SX, o.y],
          ],
          ...strands,
          ...railOneDotted(state, rt.counted === "gap"),
        });
        // Its name below the middle, clear of a settings line under `to`.
        texts.push({ text: r.label, at: [ux - 8, (s.y + o.y) / 2 + 6], anchor: "end", group: g, select });
        continue;
      }
      walletEnds.push({ y: s.y, band: k });
      if (r.sides.length > 1 && !r.toWallet) {
        // Two sides leave together, then split (standard section 3): one
        // line of both strands from the wallet across the protocol bar,
        // pressed for both sides; a rail per side set apart, its asset's
        // icon at its west end, nearest the bar; the flush stretch into the
        // station, pressed for both sides.
        const P = G.split;
        const xf = SX - P.flush;
        const xs = xf - P.bend;
        const xj = P.join;
        const apart = P.gap / 2 + G.stroke.strand / 2;
        const both = railStrands(r.sides);
        const look: RailOneLook = state === "used" ? "own" : "idle";
        const dot = railOneDotted(state, rt.counted === "gap");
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
          pill: [X.first, s.y],
          ...dot,
        });
        tracks.push({
          route: id,
          select,
          group: g,
          look,
          points: [
            [xf, s.y],
            [SX, s.y],
          ],
          strands: both,
          ...dot,
        });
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
          });
          if (lit)
            crossing(icons, { own: list }, [], yc, {
              select: rsel,
              group: g,
              label: `${r.label} ${side}`,
              from: xj + P.bend + P.icon,
            });
          // Its name past its icon, over the upper rail and under the lower.
          const word = r.rails?.[side];
          if (word)
            texts.push({
              text: word,
              at: [xj + P.bend + P.icon + X.icon / 2 + X.name, st.offset < 0 ? yc - 9 : yc + 13],
              anchor: "start",
              group: g,
              select: rsel,
            });
        }
        texts.push({ text: r.label, at: [xf + 6, s.y + 13], anchor: "start", group: g, select });
        continue;
      }
      const t: RailOneTrack = {
        route: id,
        select,
        group: g,
        look: state === "used" ? "own" : "idle",
        points: r.toWallet
          ? [
              [SX, s.y],
              [WEST, s.y],
            ]
          : [
              [WEST, s.y],
              [SX, s.y],
            ],
        ...strands,
        pill: [X.first, s.y],
        ...railOneDotted(state, rt.counted === "gap"),
      };
      tracks.push(t);
      if (state === "used")
        crossing(icons, rt.assets, r.sides, s.y, { select, group: g, label: r.label, flip: r.toWallet });
      texts.push({ text: r.label, at: [NAME_X, s.y + 13], anchor: "start", group: g, select });
    }

    // The service lines from the wallet (standard section 3). Each station
    // that has settings: one line on a row under it, into its node at 45
    // degrees, named "Settings", its sheet named for them; muted where the
    // wallet changed none.
    const S = G.service;
    for (const s of slots) {
      if (!b.settingSlots.has(s.slot.id)) continue;
      const ys = s.y + S.row;
      const sel = `setting:${s.slot.id}:${k}`;
      walletEnds.push({ y: ys, band: k });
      hubLanes.push({
        id: sel,
        select: sel,
        group: g,
        look: b.settings.has(s.slot.id) ? look : "idle",
        points: [
          [WEST, ys],
          [SX - S.row, ys],
          [SX, s.y],
        ],
        way: "two",
        thin: true,
        label: "Settings",
        labelAt: [C.pip - 6, ys + S.label],
        anchor: "start",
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
      walletEnds.push({ y: yr, band: k });
      hubLanes.push({
        id: sel,
        select: sel,
        group: g,
        look: svLook,
        points: [
          [WEST, yr],
          [tx, yr],
        ],
        way: "two",
        thin: true,
        label: sv.label,
        labelAt: [C.pip - 6, yr + S.label],
        anchor: "start",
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
          labelAt: [tx + 10, yr - 9],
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
          name: { side: "above", at, align: "middle" },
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
      const p = endAt(f.from);
      const q = endAt(f.to);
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
      const trunk = "trunk" in f.to ? f.to.trunk : "trunk" in f.from ? f.from.trunk : null;
      if (trunk) meet(trunk, points[0][1] === points[1][1] ? points[0][1] : points[points.length - 1][1], band.used);
      const rows = [
        ...slots.flatMap((s) => [s.y, ...s.taps.map((_, j) => s.y - G.tap.rise * (s.taps.length - j))]),
        ...[...b.slots].filter((s) => b.settingSlots.has(s.slot.id)).map((s) => s.y + G.service.row),
        ...b.serviceRows.values(),
      ];
      // A flow into a trunk names itself near its start, short of the
      // trunks it crosses.
      const cap =
        "trunk" in f.to && points[0][1] === points[1][1]
          ? { at: [points[0][0] + G.window.inset, points[0][1] + G.window.caption] as Pt, anchor: "start" as const }
          : captionAt(points, rows, !!f.service);
      if (f.dotted) {
        // Rails cannot see it: a dotted line (decision 0075 point 6).
        tracks.push({ route: `flow:${f.id}:${k}`, select: `lane:${f.id}:${k}`, group: g, look, dotted: true, points });
        if (f.label)
          texts.push({ text: f.label, at: cap.at, anchor: cap.anchor, group: g, select: `lane:${f.id}:${k}` });
        continue;
      }
      // An act's line out of a station is lit where the act took from that
      // station; its other lines wherever the band has the act.
      const from = "slot" in f.from ? f.from.slot : null;
      const hit = !f.act ? false : from ? acted(f.act).some((a) => a.station === from) : acted(f.act).length > 0;
      if (f.service) {
        // A service line: thin and muted, its caption naming its way.
        (trunk ? intoTrunks : service).push({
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
        });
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
        ...(f.act && hit && tpl.actors[f.act] ? { via: `station:trunk:${tpl.actors[f.act]}` } : {}),
      };
      (f.act ? actLanes : trunk ? intoTrunks : service).push(lane);
    }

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
        tapLanes.push({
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
          ...(n ? { via: `station:trunk:${trunk}` } : {}),
        });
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
              at: [tx - (t.small ? 16 : 22) - i * G.crossing.step, ty],
              symbol,
              words: `${symbol}, ${t.label || t.actor}`,
              ...(t.small ? { small: true as const } : {}),
            }),
          );
        }
      });
  }

  // ── The trunks, each drawn once beside the sections that use it ──
  const trunkLanes: RailOneLane[] = [];
  for (const t of order) {
    const x = TX.get(t.id)!;
    const served = list.filter((b) => sectionTrunks(b.section).has(t.id));
    const first = served[0];
    const redeem = t.id === "redemptions" ? redeemRows.get(first.section) : undefined;
    const top = redeem ?? first.Z;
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
      name: { side: "above", at: [x, top] },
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
    walletEnds.push({ y: ry, band: "redeem" });
    if (state === "used")
      crossing(icons, r.assets, [], ry, { select: "route:redeem", group: "redeem", label: "Redeem" });
    texts.push({ text: "Redeem", at: [NAME_X, ry + 13], anchor: "start", group: null, select: "route:redeem" });
  }

  const lanes = [...service, ...trunkLanes, ...intoTrunks, ...actLanes, ...tapLanes];
  bridge(lanes, service.length);
  // The service lines from the wallet over the trunks they cross.
  const fromHub = lanes.length;
  lanes.push(...hubLanes);
  bridge(lanes, fromHub);
  railOneShift({ zones, bands, stations, tracks, lanes, parties, rates, counts, texts, triggers: [], icons }, DX);

  // ── Each position's window (standard section 3, the cut-outs) ──
  // A window holds its stations; every line that meets them, from the
  // wallet bar to the station and on until the line passes east of the
  // station column (the mechanics side, where it leaves for another
  // station or a trunk); the split routes' rails and stretches over the
  // bar; the dedicated lines that serve its stations; the wallet bar and
  // the protocol bar beside it. East, it reaches the farthest point of
  // those lines.
  const W = G.window;
  const H = G.hub;
  const key = (p: Pt) => p.join(",");
  const lines: { select: string; group: string | null; points: Pt[]; id?: string }[] = [...tracks, ...lanes];
  const windows: RailShapeWindow[] = [];
  /** The flows each window holds, by window id, for their names. */
  const heldLanes = new Map<string, RailOneLane[]>();
  const laneSet = new Set<unknown>(lanes);
  for (const b of list) {
    const k = b.band.key;
    let firstOfBand = true;
    for (const pos of b.tpl.positions ?? []) {
      const own = b.slots.filter((s) => pos.slots.includes(s.slot.id));
      if (!own.length) continue;
      const nodes = new Set(own.flatMap((s) => s.nodes.map((x) => key([x + DX, s.y]))));
      const M = Math.max(...own.flatMap((s) => s.nodes)) + DX + G.station.r;
      const held = new Set<string>();
      const flows: RailOneLane[] = [];
      const near: Pt[] = own.map((s): Pt => [SX + DX, s.y]);
      const far: Pt[] = [];
      const tied = (b.tpl.services ?? []).filter((sv) => sv.slot && pos.slots.includes(sv.slot)).map((sv) => sv.kind);
      for (const l of lines) {
        if (l.group !== k) continue;
        const pts = l.points;
        const a = nodes.has(key(pts[0]));
        const z = nodes.has(key(pts[pts.length - 1]));
        const serves = tied.some((kind) => l.select === `service:${kind}:${k}` || l.id === `${kind}-out:${k}`);
        if (!a && !z && !serves) continue;
        held.add(l.select);
        if (laneSet.has(l)) flows.push(l as RailOneLane);
        far.push(...pts);
        if ((a && z) || serves) {
          near.push(...pts);
          continue;
        }
        for (const p of a ? pts : [...pts].reverse()) {
          if (p[0] > M) break;
          near.push(p);
        }
      }
      for (const t of tracks)
        if (
          t.group === k &&
          [...held].some((h) => h.startsWith("route:") && (t.select === h || t.select.startsWith(`${h}:`)))
        ) {
          held.add(t.select);
          near.push(...t.points);
          far.push(...t.points);
        }
      // A position that is its whole band (a market, a vault) holds the
      // band's mechanic stations and their names too.
      if (b.slots.every((sl) => pos.slots.includes(sl.slot.id)))
        for (const m of b.mechs.values()) far.push([m[0] + DX + W.name, m[1]]);
      // A band's first window holds its head, the band's name.
      if (firstOfBand) near.push([SX + DX, b.Z - W.head + W.top]);
      firstOfBand = false;
      const top = Math.min(...near.map((p) => p[1])) - W.top;
      const foot = Math.max(...near.map((p) => p[1])) + W.foot;
      const x = BAR_X - W.pad;
      const east = Math.max(M, ...far.map((p) => p[0])) + W.pad;
      windows.push({
        id: `${pos.id}:${k}`,
        band: k,
        label: pos.label,
        box: { x, y: top, w: east - x, h: foot - top },
        stations: own.map((s) => `station:${s.slot.id}:${k}`),
        lines: [...held],
      });
      heldLanes.set(`${pos.id}:${k}`, flows);
    }
  }

  // ── The pills: one per window, one per band for the wallet's lines no
  // window holds (the CDP's Redeem its own), a set gap between each ──
  const inWindow = (y: number) => windows.some((w) => y >= w.box.y && y <= w.box.y + w.box.h);
  const loose = new Map<string, number[]>();
  for (const e of walletEnds) if (!inWindow(e.y)) loose.set(e.band, [...(loose.get(e.band) ?? []), e.y]);
  const pills: (RailShapePill & { win?: RailShapeWindow })[] = [
    ...windows.map((w) => ({ y: w.box.y, h: w.box.h, window: w.id, win: w })),
    ...[...loose.values()].map((ys) => {
      const y = Math.min(...ys) - W.top;
      return { y, h: Math.max(...ys) + W.foot - y };
    }),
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
  for (const p of pills) if (p.win) p.win.box = { ...p.win.box, y: p.y, h: p.h };

  // ── Each window names the flows it holds (standard section 3, the
  // cut-outs): a caption outside every window that holds its flow goes,
  // and each window whose box misses the caption places one on the stretch
  // it holds, under its longest level run, short of the turn it ends at ──
  const byLane = new Map<RailOneLane, RailShapeWindow[]>();
  for (const w of windows) for (const l of heldLanes.get(w.id) ?? []) byLane.set(l, [...(byLane.get(l) ?? []), w]);
  for (const [l, ws] of byLane) {
    if (!l.label) continue;
    const anchor = l.anchor ?? "start";
    const shown = ws.filter((w) => railShapeFits(w.box, l.labelAt, anchor, l.label));
    for (const w of ws) {
      if (shown.includes(w)) continue;
      const at = nameIn(l.points, w.box, l.label);
      if (at) texts.push({ text: l.label, at: at.at, anchor: at.anchor, group: l.group, select: l.select });
    }
    if (!shown.length) l.label = "";
  }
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
    texts.push({ text: out.uncounted, at: [annex[0] - 12, annex[1]], anchor: "end", group: null });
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
    ...walletEnds.map((e) => ({ at: [BAR_E, e.y] as Pt })),
    ...(trY != null ? [{ at: [BAR_X, trY] as Pt }] : []),
  ];
  const hub = {
    at: [BAR_X + H.wall / 2, mid] as Pt,
    circles,
    stem,
    label: [BAR_X + H.wall / 2, pillTop + 8] as Pt,
    bar: { x: BAR_X, y: pillTop, w: H.wall, h: walletFoot - pillTop },
    unnamed: true as const,
    ...(annex ? { annex } : {}),
  };
  railOneFinish({ zones, stations, tracks, lanes, counts, hub, icons });

  const lastX = order.length ? TX.get(order[order.length - 1].id)! : BAND_W;
  const lowest = Math.max(BOTTOM, ...lanes.flatMap((l) => l.points.map((p) => p[1])), walletFoot);
  const view: RailOneMapView = {
    size: { w: DX + lastX + 120, h: lowest + 32 },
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
  return {
    view,
    windows,
    wallet: {
      x: BAR_X,
      w: H.wall,
      pills: [...pills.map(({ win: _, ...p }) => p), ...(outPill ? [outPill] : [])],
    },
  };
}
