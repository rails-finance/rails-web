// The frame every shape shares (rails-ops standards/rail-map-shapes.md
// sections 2, 3 and 5): a family's facts and each band's shape template
// turned into the one map's drawing (`RailOneMapView`). The wallet a column
// of touching circles on the west edge, the protocol bar between it and the
// bands, the outside block off its west side; sections under caps headings,
// bands one step apart, each band's stations in one column in side order,
// holdings checked together joined by a connector, the band's mechanics east
// of the column; the trunks east of the bands in rule 9's order, each
// actor's thin trunk in its act's tone, its line meeting the station the act
// took from on a node of its own, from above; marks and third parties after
// a station's name; each route's crossing, the icons of the assets it moved
// on each strand just east of the protocol bar; a two-strand route flush out
// of its station, then one rail per side to the wallet; the service lines
// thin and muted, a station's settings on one line from the wallet, a
// dedicated line where an asset passes (standard section 3). The map
// carries no count: used or not shows as solid or muted. Every place comes
// from lib/shared/rail-map-grammar.ts.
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
import { railOneDotted, railOneFan, railOneFinish, railOneShift } from "../one-map";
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
} from "./types";

/** A shape's band template from a band's facts. */
export type RailShapeTemplateFn = (band: RailShapeBand, section: RailShapeSection) => RailShapeTemplate;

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
/** A yield's return under its row. */
const UNDER = 22;
/** A route between two stations: its upright this far west of the column. */
const BACK = 34;
/** The CDP's Redeem row above its first band. */
const REDEEM_ROOM = 44;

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
  /** Each dedicated service line's row, by kind. */
  serviceRows: Map<string, number>;
}

/** A line from the wallet drawn as a service line: laid out with the
 *  routes so the wallet gives it a circle, then turned into a thin lane;
 *  `tail` its run past the routes' end, before the shift. */
interface HubLine {
  track: RailOneTrack;
  tail: Pt[];
  lane: Omit<RailOneLane, "points" | "way">;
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
 *  moved, on each strand just east of the protocol bar, in strand order,
 *  side by side; past `most` on one strand, the first `most - 1` and a
 *  "+N" pill whose words name the rest. `flip` where the route's points
 *  run east to west (its strands' offsets turn over). Pushes the icons;
 *  returns the east edge of the last, or null where it carries none. */
function crossing(
  icons: RailOneIcon[],
  assets: RailShapeAssets | undefined,
  sides: readonly RailStrandSide[],
  y: number,
  line: { select: string; group: string; label: string; flip?: boolean },
): number | null {
  const X = G.crossing;
  const strands: { side: RailStrandSide | "own"; offset: number }[] = sides.length
    ? railStrands(sides)
    : [{ side: "own", offset: 0 }];
  let x = X.first;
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
 *  beside its longest upright one. */
function captionAt(points: Pt[]): { at: Pt; anchor: "start" | "middle" } {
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
  return a[1] === b[1]
    ? { at: [(a[0] + b[0]) / 2, a[1] - 9], anchor: "middle" }
    : { at: [a[0] + 9, (a[1] + b[1]) / 2], anchor: "start" };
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
 *  template. */
export function railShapeFrame(
  facts: RailShapeFacts,
  templates: Record<RailShapeKind, RailShapeTemplateFn>,
): RailOneMapView {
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
      y += REDEEM_ROOM;
    }
    for (const band of section.bands) {
      const tpl = templates[section.shape](band, section);
      const trunkOf = (t: RailShapeTapDef) => t.trunk ?? tpl.actors[t.actor];
      const Z = y;
      const slots: SlotAt[] = tpl.slots.map((slot, i) => {
        const taps = tpl.taps.filter((t) => t.slot === slot.id && trunks.has(trunkOf(t) ?? ""));
        return {
          slot,
          y: Z + B.first + B.row * i,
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
      // The service rows: a station's settings line under it, then each
      // dedicated line under the band's last row.
      const settings = settingsOf(band);
      const S = G.service;
      let low = last + (settings.has(slots[slots.length - 1].slot.id) ? S.row : 0);
      const serviceRows = new Map<string, number>();
      for (const sv of tpl.services ?? []) if (trunks.has(sv.trunk)) serviceRows.set(sv.kind, (low += S.row));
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
  /** The wallet's routes, for the hub. */
  const fan: RailOneTrack[] = [];
  /** The service lines from the wallet, laid out as routes first. */
  const hubLines: HubLine[] = [];
  /** Each rail's run past the fan's end into its route's flush stretch,
   *  before the shift. */
  const railTails = new Map<RailOneTrack, Pt[]>();
  const toWallet = new Set<string>();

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
      if (r.sides.length > 1 && !r.toWallet) {
        // Two sides leave together, then split (standard section 3): the
        // flush stretch out of the station, pressed for both sides, then a
        // rail per side to the wallet, set apart, its asset at its crossing.
        const P = G.split;
        const xf = SX - P.flush;
        const xs = xf - P.bend;
        const apart = P.gap / 2 + G.stroke.strand / 2;
        const both = railStrands(r.sides);
        tracks.push({
          route: id,
          select,
          group: g,
          look: state === "used" ? "own" : "idle",
          points: [
            [xf, s.y],
            [SX, s.y],
          ],
          strands: both,
          ...railOneDotted(state, rt.counted === "gap"),
        });
        for (const st of both) {
          const side = st.side;
          const list = rt.assets?.[side] ?? [];
          const lit = state === "used" && (!rt.assets || list.length > 0);
          const yc = s.y + Math.sign(st.offset) * apart;
          const rsel = `${select}:${side}`;
          const rail: RailOneTrack = {
            route: `${id}:${side}`,
            select: rsel,
            group: g,
            look: lit ? "own" : "idle",
            points: [
              [0, yc],
              [xs, yc],
            ],
            strands: [{ side, offset: 0 }],
            pill: [G.crossing.first, yc],
            ...railOneDotted(state, rt.counted === "gap"),
          };
          // On into the flush stretch, level where they meet.
          railTails.set(rail, [
            [xf, s.y + st.offset],
            [xf + 6, s.y + st.offset],
          ]);
          tracks.push(rail);
          fan.push(rail);
          if (lit) crossing(icons, { own: list }, [], yc, { select: rsel, group: g, label: `${r.label} ${side}` });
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
              [0, s.y],
            ]
          : [
              [0, s.y],
              [SX, s.y],
            ],
        ...strands,
        pill: [G.crossing.first, s.y],
        ...railOneDotted(state, rt.counted === "gap"),
      };
      tracks.push(t);
      fan.push(t);
      if (r.toWallet) toWallet.add(id);
      const end =
        state === "used"
          ? crossing(icons, rt.assets, r.sides, s.y, { select, group: g, label: r.label, flip: r.toWallet })
          : null;
      const nameX = Math.max(C.pip - 6, end != null ? end + 6 : -Infinity);
      texts.push({ text: r.label, at: [nameX, s.y + 13], anchor: "start", group: g, select });
    }

    // The service lines from the wallet (standard section 3). Each station
    // whose settings the wallet changed: one line on a row under it, into
    // its node at 45 degrees, named "Settings", its sheet named for them.
    const S = G.service;
    for (const s of slots) {
      if (!b.settings.has(s.slot.id)) continue;
      const ys = s.y + S.row;
      const sel = `setting:${s.slot.id}:${k}`;
      const track: RailOneTrack = {
        route: sel,
        select: sel,
        group: g,
        look,
        points: [
          [0, ys],
          [SX - S.row, ys],
        ],
      };
      tracks.push(track);
      fan.push(track);
      hubLines.push({
        track,
        tail: [[SX, s.y]],
        lane: {
          id: sel,
          select: sel,
          group: g,
          look,
          thin: true,
          label: "Settings",
          labelAt: [C.pip - 6, ys + S.label],
          anchor: "start",
        },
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
      const track: RailOneTrack = {
        route: sel,
        select: sel,
        group: g,
        look: svLook,
        points: [
          [0, yr],
          [tx, yr],
        ],
      };
      tracks.push(track);
      fan.push(track);
      meet(sv.trunk, yr, on);
      hubLines.push({
        track,
        tail: [],
        lane: {
          id: sel,
          select: sel,
          group: g,
          look: svLook,
          thin: true,
          label: sv.label,
          labelAt: [C.pip - 6, yr + S.label],
          anchor: "start",
        },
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
          label: hit ? sv.act.label : "",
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
      const cap = captionAt(points);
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
          label: n ? t.label : "",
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
        [0, ry],
        [TX.get("redemptions")!, ry],
      ],
      pill: [G.crossing.first, ry],
      ...railOneDotted(state, r.counted === "gap"),
    };
    tracks.push(t);
    fan.push(t);
    const end =
      state === "used"
        ? crossing(icons, r.assets, [], ry, { select: "route:redeem", group: "redeem", label: "Redeem" })
        : null;
    const nameX = Math.max(C.pip - 6, end != null ? end + 6 : -Infinity);
    texts.push({ text: "Redeem", at: [nameX, ry + 13], anchor: "start", group: null, select: "route:redeem" });
  }

  const lanes = [...service, ...trunkLanes, ...intoTrunks, ...actLanes, ...tapLanes];
  bridge(lanes, service.length);

  // ── The wallet, the protocol bar and the outside block ──
  fan.sort((a, b) => a.points[0][1] - b.points[0][1]);
  const H = G.hub;
  const half = Math.ceil(fan.length / 2);
  const WALL_X = H.x + 20 + H.lane * half + 14;
  const DX = WALL_X + H.wall + H.wallGap;
  railOneShift({ zones, bands, stations, tracks, lanes, parties, rates, counts, texts, triggers: [], icons }, DX);
  const { circles, ry: RY } = railOneFan(fan, H.x, (t) => toWallet.has(t.route), BOTTOM / 2, H.lane, H.chamfer);
  // The rails on into their flush stretches; the service lines from the
  // wallet turned into thin lanes, bridged where they cross a trunk.
  // A route whose circle stands within two chamfers of its row: one short
  // diagonal in place of the fan's two chamfers, so it draws no kink.
  for (const t of fan) {
    const p = t.points;
    if (p.length !== 6 || Math.abs(p[5][1] - p[0][1]) >= 2 * H.chamfer) continue;
    const [a, b, x] = [p[0], p[5], p[2][0]];
    const d = Math.abs(b[1] - a[1]) / 2;
    const w = Math.sign(b[0] - a[0]);
    const mid: Pt[] = d
      ? [
          [x - w * d, a[1]],
          [x + w * d, b[1]],
        ]
      : [];
    t.points = [a, ...mid, b];
  }
  const sx = (p: Pt): Pt => [p[0] + DX, p[1]];
  for (const [t, tail] of railTails) t.points = [...t.points, ...tail.map(sx)];
  const fromHub = lanes.length;
  for (const h of hubLines) {
    tracks.splice(tracks.indexOf(h.track), 1);
    lanes.push({ ...h.lane, points: [...h.track.points, ...h.tail.map(sx)], labelAt: sx(h.lane.labelAt), way: "two" });
  }
  bridge(lanes, fromHub);
  const stem: Pt = [H.x - H.stem, RY];
  const firstZ = list[0].Z;
  const lastB = list[list.length - 1];
  const WALL_TOP = firstZ - 8;
  const WALL_END = lastB.Z + lastB.h + 8;
  const segments =
    list.length > 1
      ? list.map((b, i) => {
          const top = i === 0 ? WALL_TOP : b.Z - 4;
          const foot = i === list.length - 1 ? WALL_END : b.Z + b.h + 4;
          return { y: top, h: foot - top, ...(i === list.length - 1 ? { chain: true as const } : {}) };
        })
      : undefined;
  const wall = {
    box: { x: WALL_X, y: WALL_TOP, w: H.wall, h: WALL_END - WALL_TOP },
    protocol: facts.protocol,
    chainId: facts.chainId,
    ...(segments ? { segments } : {}),
  };
  const label = circles[0]?.at ?? ([H.x, RY] as Pt);
  let annex: Pt | undefined;
  if (facts.outside?.uncounted) {
    annex = [stem[0] - 30, stem[1] + 56];
    texts.push({ text: facts.outside.uncounted, at: [annex[0] - 12, annex[1]], anchor: "end", group: null });
  }
  let outEnd = 0;
  const tr = facts.outside?.transfers;
  if (tr) {
    const state = stateOf(tr);
    const low = Math.max(stem[1] + 70, (circles[circles.length - 1]?.at[1] ?? stem[1]) + 28);
    const end = low + 80;
    outEnd = end;
    tracks.push({
      route: "transfers",
      select: "route:transfers",
      group: null,
      look: state === "used" ? "own" : "idle",
      holderInk: true,
      leaves: true,
      points: [stem, [stem[0], end]],
      pill: [stem[0], (stem[1] + low) / 2],
      ...railOneDotted(state, tr.counted === "gap"),
    });
    // What left for other addresses: its icons on the line out.
    if (state === "used")
      (tr.assets?.own ?? []).forEach((symbol, i) =>
        icons.push({
          select: "route:transfers",
          group: "transfers",
          line: "route:transfers",
          at: [stem[0], low + i * G.crossing.step],
          symbol,
          words: `${symbol}, sent to other addresses`,
        }),
      );
    stations.push({
      id: "transfers",
      select: "route:transfers",
      group: null,
      at: [stem[0], end],
      shape: "arrow",
      label: "Other addresses",
      labelAt: [stem[0] - 10, end - 4],
      anchor: "end",
    });
  }
  // The wallet is its circles alone (Miles, 18 Dec 2026).
  const hub = { at: [H.x, RY] as Pt, circles, stem, label, unnamed: true as const, ...(annex ? { annex } : {}) };
  railOneFinish({ zones, stations, tracks, lanes, counts, hub, icons });

  const lastX = order.length ? TX.get(order[order.length - 1].id)! : BAND_W;
  const lowest = Math.max(BOTTOM, ...lanes.flatMap((l) => l.points.map((p) => p[1])), outEnd + 30);
  return {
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
}
