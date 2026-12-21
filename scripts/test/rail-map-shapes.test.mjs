// The rail map shapes (rails-ops standards/rail-map-shapes.md):
// each fixture's facts through its shape layout, checked for the standard's
// invariants: no coordinate in the facts, each band's stations in slot
// order, the trunks in rule 9's east order, every act met by its actor's
// trunk on the station it took from, holdings checked together joined,
// Borrow one route of two strands, flush out of its station, a rail per side,
// then one line again before the protocol bar; no count anywhere on the map,
// each used route's assets east of the protocol bar, each line's sheet
// leading to the filtered timeline, settings and service flows as thin
// service lines, the liquidation reserve's line to the gas pool; the wallet
// a bar beside the protocol bar, both a pill per position window; the layout
// set in stone whatever the wallet did; every window one 3:2 size, its
// station at one point in it, no trunk inside it, and every named line that
// enters it named wholly inside; a wheel's lines meeting its rim.

import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    for (const tail of [".ts", "/index.ts"]) {
      const url = new URL(specifier + tail, context.parentURL).href;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { railShapeMap, railShapeLayout, RAIL_SHAPE_TEMPLATES } = await import(
  "../../lib/shared/rail-map/shapes/index.ts"
);
const { railShapeTrunkOrder, railShapeFits, railShapeEnters, railShapeLabelEm, railShapeLights } = await import(
  "../../lib/shared/rail-map/shapes/frame.ts"
);
const { RAIL_SHAPE_FIXTURES } = await import("../../lib/shared/rail-map/shapes/fixtures/index.ts");
const { railShapeTimelineBox, railShapeTimelineHref, railShapeTitle } = await import(
  "../../lib/shared/rail-map/shapes/timeline.ts"
);
const { RAIL_MAP_GRAMMAR } = await import("../../lib/shared/rail-map-grammar.ts");
const { railOneLit, nameOf } = await import("../../lib/shared/rail-map/one-map.ts");

/** The wheel (if any) a point of `band` stands inside: its centre (the
 *  middle of its stops) and outer radius. */
function wheelAt(view, band, p) {
  const G = RAIL_MAP_GRAMMAR.station;
  for (const s of view.stations) {
    if (!s.wheel || !s.select.endsWith(`:${band}`)) continue;
    const st = s.stops ?? [s.at];
    const c = [(st[0][0] + st.at(-1)[0]) / 2, (st[0][1] + st.at(-1)[1]) / 2];
    const half = Math.max(...st.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1])));
    const R = half + 2 * G.ring + 9;
    if (Math.hypot(p[0] - c[0], p[1] - c[1]) <= R + 0.5) return { c, R };
  }
  return null;
}

/** Whether a line ends on the station `st`: on one of its stops, or inside
 *  the wheel that holds it. */
function endsOn(view, band, st, p) {
  if ((st.stops ?? [st.at]).some((q) => q.join(",") === p.join(","))) return true;
  const w = wheelAt(view, band, p);
  return !!w && Math.hypot(st.at[0] - w.c[0], st.at[1] - w.c[1]) <= w.R;
}

const COORD = new Set(["x", "y", "at", "box", "points", "w", "h", "size", "stops"]);

/** Every key in a value, nested. */
function keys(v, out = []) {
  if (Array.isArray(v)) for (const x of v) keys(x, out);
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) {
      out.push(k);
      keys(x, out);
    }
  return out;
}

for (const f of RAIL_SHAPE_FIXTURES) {
  test(`${f.key}: the facts carry no coordinate`, () => {
    assert.deepEqual(
      keys(f.facts).filter((k) => COORD.has(k)),
      [],
    );
  });

  test(`${f.key}: the answer key names what it holds, did and who else acted`, () => {
    for (const part of ["holds", "did", "others"]) assert.ok(f.answer[part].length > 0, part);
    assert.match(f.address, /^0x9630+[1-9]$/);
  });

  const view = railShapeMap(f.facts);

  test(`${f.key}: each band's stations stand in slot order, one column`, () => {
    for (const s of f.facts.sections)
      for (const band of s.bands) {
        const slots = RAIL_SHAPE_TEMPLATES[s.shape](band, s).slots;
        const st = slots.map((sl) => view.stations.find((x) => x.select === `station:${sl.id}:${band.key}`));
        assert.ok(st.every(Boolean), `${band.key}: every slot drawn`);
        const ys = st.map((x) => x.at[1]);
        assert.deepEqual(
          ys,
          [...ys].sort((a, b) => a - b),
          `${band.key}: rows in slot order`,
        );
        // A wheel by its centre, any other station by its first stop.
        const col = (x) => (x.wheel ? x.at[0] : (x.stops ?? [x.at])[0][0]);
        assert.equal(new Set(st.map(col)).size, 1, `${band.key}: one column`);
      }
  });

  test(`${f.key}: the trunks stand east of the bands in rule 9's order`, () => {
    const used = new Set(f.facts.sections.flatMap((s) => s.trunks));
    const order = railShapeTrunkOrder(f.facts.trunks.filter((t) => used.has(t.id)));
    const xs = order.map((t) => view.stations.find((x) => x.select === `station:trunk:${t.id}`).at[0]);
    assert.deepEqual(
      xs,
      [...xs].sort((a, b) => a - b),
    );
    const east = Math.max(...view.bands.map((b) => b.box.x + b.box.w));
    for (const x of xs) assert.ok(x > east, "east of every band");
  });

  test(`${f.key}: east of each window the map packs west, the trunks a trunk step apart`, () => {
    const C = RAIL_MAP_GRAMMAR.column;
    const used = new Set(f.facts.sections.flatMap((s) => s.trunks));
    const order = railShapeTrunkOrder(f.facts.trunks.filter((t) => used.has(t.id)));
    const xs = order.map((t) => view.stations.find((x) => x.select === `station:trunk:${t.id}`).at[0]);
    for (let i = 1; i < xs.length; i++) assert.equal(xs[i] - xs[i - 1], C.trunkStep, `${order[i].id}: one step on`);
    if (xs.length) {
      const lastTurn = Math.max(
        ...view.lanes
          .filter((l) => !l.id.startsWith("trunk:"))
          .flatMap((l) => l.points.map((p) => p[0]))
          .filter((x) => x < xs[0]),
        ...view.stations.filter((s) => !s.select.startsWith("station:trunk:") && s.at[0] < xs[0]).map((s) => s.at[0]),
      );
      // A trunk step past the last turn at the least; further when a mechanic's name reaches past it.
      assert.ok(xs[0] - lastTurn >= C.trunkStep, `the first trunk ${xs[0] - lastTurn} past the last turn`);
    }
    // The trunk names step up eastward: each later trunk's name stands above the one before.
    const ny = order.map((t) => view.stations.find((x) => x.select === `station:trunk:${t.id}`).at[1]);
    for (let i = 1; i < ny.length; i++) assert.ok(ny[i] < ny[i - 1], `${order[i].id}: its name above the one before`);
    for (const w of railShapeLayout(f.facts).windows) {
      const edge = w.box.x + w.box.w;
      const mine = (s) => s.group === w.band;
      const marks = [
        ...view.lanes.filter(mine).flatMap((l) => l.points.map((p) => p[0])),
        ...view.stations.filter(mine).map((s) => s.at[0]),
        ...xs,
      ].filter((x) => x > edge + 0.5);
      const first = Math.min(...marks);
      // A split or a turn `out` past the edge; a mechanic as near as its
      // name, over it, lets it stand at the floor.
      const named = view.stations.find((s) => mine(s) && s.at[0] === first && s.label);
      const room = named ? Math.max(C.out, (railShapeLabelEm(named.label, true) * 31.25) / 2 + 7) : C.out;
      assert.ok(first - edge <= room + 0.5, `${w.id}: its first junction ${Math.round(first - edge)} past the edge`);
    }
  });

  test(`${f.key}: every act is met by its actor's line on the station it took from`, () => {
    for (const s of f.facts.sections)
      for (const band of s.bands)
        for (const a of band.acts ?? []) {
          const sel = `hit:${a.actor}:${band.key}`;
          const tpl = RAIL_SHAPE_TEMPLATES[s.shape](band, s);
          const trunk = tpl.actors[a.actor];
          const tx = view.stations.find((x) => x.select === `station:trunk:${trunk}`).at[0];
          const st = view.stations.find((x) => x.select === `station:${a.station}:${band.key}`);
          const taps = view.lanes.filter((l) => l.select === sel && l.id.startsWith("tap:"));
          assert.ok(
            taps.some(
              (l) =>
                l.points.some((p) => p[0] === tx) &&
                (endsOn(view, band.key, st, l.points[0]) || endsOn(view, band.key, st, l.points.at(-1))),
            ),
            `${sel}: a tap from x ${tx} onto ${a.station}`,
          );
          const tone = a.actor === "redeemer" ? "caution" : "critical";
          assert.ok(
            view.lanes.some((l) => l.id.startsWith(`trunk:${trunk}`) && l.look === tone && l.thin),
            `${trunk}: a thin trunk in the act's tone`,
          );
        }
  });

  test(`${f.key}: the wallet is a bar west of the protocol bar, every line leaving it level with its row`, () => {
    const H = RAIL_MAP_GRAMMAR.hub;
    const bar = view.hub.bar;
    assert.ok(bar, "the wallet drawn as a bar, so no circle is drawn");
    const west = Math.min(...view.bands.map((b) => b.box.x));
    assert.ok(view.wall.box.x + view.wall.box.w < west, "the protocol bar west of the bands");
    assert.equal(view.wall.box.x - (bar.x + bar.w), H.barGap, "the bars the token gap apart");
    assert.equal(bar.w, view.wall.box.w);
    assert.ok(bar.y <= view.wall.box.y && bar.y + bar.h >= view.wall.box.y + view.wall.box.h, "the full height");
    // Every circle stands on the bar's edge (none drawn apart from it).
    for (const c of view.hub.circles) assert.ok(c.at[0] === bar.x + bar.w || c.at[0] === bar.x, c.at.join(","));
    // Each line from the wallet meets the bar's east edge at its own row,
    // level, with no bend to gather it.
    const fromWallet = [...view.tracks, ...view.lanes].filter(
      (l) => l.points[0][0] === bar.x + bar.w || l.points.at(-1)[0] === bar.x + bar.w,
    );
    assert.ok(fromWallet.length > 0);
    const rows = new Map();
    for (const l of fromWallet) {
      const [a, b] = l.points[0][0] === bar.x + bar.w ? [l.points[0], l.points[1]] : [l.points.at(-1), l.points.at(-2)];
      assert.equal(a[1], b[1], `${l.select}: level out of the bar`);
      assert.ok(a[1] > bar.y && a[1] < bar.y + bar.h, `${l.select}: on the bar`);
      const was = rows.get(a[1]);
      assert.ok(!was || was === l.select, `${l.select}: a row of its own (${was})`);
      rows.set(a[1], l.select);
    }
  });

  test(`${f.key}: the wallet carries no name and no outside heading`, () => {
    assert.equal(view.hub.unnamed, true);
    for (const t of view.texts) assert.doesNotMatch(t.text, /^OUTSIDE /, t.text);
  });
}

for (const f of RAIL_SHAPE_FIXTURES) {
  const view = railShapeMap(f.facts);

  test(`${f.key}: the map carries no count`, () => {
    assert.deepEqual(view.counts, []);
    for (const r of view.rates) {
      assert.equal(r.own, 0, r.select);
      for (const d of r.delegates) assert.ok(d.n == null || d.n === 0, r.select);
      assert.doesNotMatch(r.label, /\d/, r.select);
    }
    for (const p of view.parties) assert.equal(p.n, undefined, p.id);
    for (const t of view.texts) if (t.mark) assert.doesNotMatch(t.mark.label, /\d/, t.mark.select);
    assert.doesNotMatch(JSON.stringify(f.answer), /\b(once|twice|\d+ times)\b/);
  });

  test(`${f.key}: each used route's assets ride its strands just east of the protocol bar`, () => {
    const wallEast = view.wall.box.x + view.wall.box.w;
    const C = RAIL_MAP_GRAMMAR.crossing;
    for (const s of f.facts.sections)
      for (const band of s.bands) {
        const defs = RAIL_SHAPE_TEMPLATES[s.shape](band, s).routes;
        for (const r of band.routes) {
          const route = `route:${r.kind}:${band.key}`;
          const def = defs.find((d) => d.kind === r.kind);
          const split = def.sides.length > 1 && !def.toWallet && !def.back;
          // A split route's icons ride its rails, one line per side.
          const lines = split
            ? def.sides.map((side) => ({ sel: `${route}:${side}`, want: r.assets?.[side] ?? [] }))
            : [{ sel: route, want: Object.values(r.assets ?? {}).flat() }];
          if (split) assert.equal((view.icons ?? []).filter((i) => i.select === route).length, 0, route);
          for (const { sel, want } of lines) {
            const ics = (view.icons ?? []).filter((i) => i.select === sel);
            if (!r.used || !want.length) {
              assert.equal(ics.length, 0, sel);
              continue;
            }
            const t = view.tracks.find((x) => x.select === sel);
            // A rail's icons ride its apart stretch; any other route's its
            // run east of the bar.
            const y = split ? t.points[2][1] : t.points.find((p) => p[0] > wallEast)[1];
            const shown = ics.filter((i) => i.more == null).map((i) => i.symbol);
            const more = ics.reduce((n, i) => n + (i.more ?? 0), 0);
            assert.equal(shown.length + more, want.length, `${sel}: every asset named`);
            for (const i of ics) {
              assert.ok(Math.abs(i.at[1] - y) <= 4, `${sel}: ${i.symbol} on the line`);
              assert.ok(i.at[0] - C.icon / 2 > wallEast, `${sel}: ${i.symbol} east of the bar`);
              assert.ok(i.at[0] < wallEast + 140, `${sel}: ${i.symbol} next to the bar`);
            }
            const xs = ics.map((i) => i.at[0]);
            for (let k = 1; k < xs.length; k++) assert.ok(xs[k] - xs[k - 1] >= C.icon, `${sel}: side by side`);
          }
        }
      }
  });

  test(`${f.key}: settings draw as one thin service line per station, and no setting symbol`, () => {
    assert.deepEqual(view.rates, []);
    for (const t of view.texts) assert.equal(t.mark, undefined, t.text);
    for (const s of f.facts.sections)
      for (const band of s.bands) {
        const at = new Set((band.marks ?? []).map((m) => m.station));
        for (const slot of at) {
          const sel = `setting:${slot}:${band.key}`;
          const lanes = view.lanes.filter((l) => l.select === sel);
          assert.equal(lanes.length, 1, `${sel}: one line for every setting there`);
          const [l] = lanes;
          assert.ok(l.thin && l.look === "lane", `${sel}: thin and muted`);
          assert.equal(l.label, "Settings");
          // From one of the wallet's circles, across the bar, into the
          // station's node, with no icon.
          const hub = new Set(view.hub.circles.map((c) => c.at.join(",")));
          assert.ok(hub.has(l.points[0].join(",")), `${sel}: from the wallet`);
          const st = view.stations.find((x) => x.select === `station:${slot}:${band.key}`);
          assert.ok(endsOn(view, band.key, st, l.points.at(-1)), `${sel}: into the station`);
          assert.equal((view.icons ?? []).filter((i) => i.select === sel).length, 0);
          assert.equal(railShapeTimelineBox(f.facts, sel), `${slot}:${band.key}`);
          const names = [...new Set(band.marks.filter((m) => m.station === slot).map((m) => m.setting))];
          const title = railShapeTitle(f.facts, view, sel);
          for (const n of names) assert.match(title.toLowerCase(), new RegExp(n.toLowerCase()), sel);
        }
      }
    assert.ok(!view.lanes.some((l) => l.select.startsWith("setting:") && !l.thin));
  });

  test(`${f.key}: interest, fees and the reserve factor are thin service lines`, () => {
    const ids = [
      "interest",
      "pool-share",
      "fee-share",
      "to-suppliers",
      "reserve-factor",
      "supply-rate",
      "spread",
      "yield",
      "fees",
    ];
    const flows = view.lanes.filter((l) => ids.some((id) => l.id.startsWith(`${id}:`)));
    for (const l of flows) {
      assert.ok(l.thin, `${l.id}: thin`);
      assert.ok(l.look === "lane" || l.look === "idle", `${l.id}: muted`);
    }
    const shapes = new Set(f.facts.sections.map((s) => s.shape));
    if (!shapes.has("swaps") || shapes.size > 1) assert.ok(flows.length > 0, "some service flow drawn");
  });

  test(`${f.key}: a used line's sheet links to the filtered timeline; an unused one to none`, () => {
    for (const s of f.facts.sections)
      for (const band of s.bands)
        for (const r of band.routes) {
          const box = railShapeTimelineBox(f.facts, `route:${r.kind}:${band.key}`);
          assert.equal(box, r.used ? `${r.kind}:${band.key}` : null);
          for (const side of ["collateral", "debt", "paid-in"]) {
            const rail = railShapeTimelineBox(f.facts, `route:${r.kind}:${band.key}:${side}`);
            const lit = r.used && (!r.assets || (r.assets[side] ?? []).length > 0);
            assert.equal(rail, lit ? `${r.kind}:${band.key}:${side}` : null, `${r.kind}:${band.key}:${side}`);
          }
        }
    const href = railShapeTimelineHref(f.facts.timeline, "borrow:weth", f.address);
    assert.ok(href.startsWith("/dev/map-shapes?shape="), "a placeholder page that reads nothing");
    assert.match(href, /&box=route%3Aborrow%3Aweth&by=0x9630+[1-9]$/);
  });
}

test("pooled lending: past three assets on a strand, two icons and a pill naming the rest", () => {
  const view = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "pooled").facts);
  const ics = view.icons.filter((i) => i.select === "route:borrow:core:collateral");
  assert.deepEqual(
    ics.map((i) => i.symbol || `+${i.more}`),
    ["WETH", "wstETH", "+2"],
  );
  assert.match(ics[2].words, /USDC, LINK/);
  // The reserve's icon is on the crossing, none on the station's mark.
  assert.ok(view.rates.every((r) => !r.icon));
});

test("CDP: Borrow leaves Troves flush, splits into a collateral rail and a debt rail, and rejoins before the bar", () => {
  const f = RAIL_SHAPE_FIXTURES.find((x) => x.key === "cdp");
  const view = railShapeMap(f.facts);
  const S = RAIL_MAP_GRAMMAR.split;
  const wallEast = view.wall.box.x + view.wall.box.w;
  const bar = view.hub.bar;
  const st = view.stations.find((x) => x.select === "station:position:weth");
  const node = (st.stops ?? [st.at])[0];
  // Two stretches of both strands, pressed for both sides: the flush one
  // out of the station, and the rejoined one over the protocol bar.
  const both = view.tracks.filter((t) => t.select === "route:borrow:weth");
  assert.equal(both.length, 2);
  for (const t of both)
    assert.deepEqual(
      t.strands.map((x) => x.side),
      ["collateral", "debt"],
    );
  const joined = both.find((t) => t.points[0][0] === bar.x + bar.w);
  const flush = both.find((t) => t !== joined);
  // Troves is a wheel: the flush stretch runs on to its centre.
  assert.ok(st.wheel, "Troves a wheel");
  assert.deepEqual(flush.points.at(-1), st.at, "into the wheel's centre");
  assert.equal(st.at[0] - flush.points[0][0], S.flush, "a short stretch out of the station");
  assert.equal(flush.pill, undefined);
  assert.deepEqual(joined.points[0], [bar.x + bar.w, node[1]], "one line from the wallet bar at the row");
  assert.ok(joined.points.at(-1)[0] > wallEast, "rejoined before the bar, east of it");
  assert.equal(joined.points.at(-1)[1], node[1]);
  assert.equal(railShapeTimelineBox(f.facts, "route:borrow:weth"), "borrow:weth");
  // Between them, one rail per side, its own select, set apart by the gap.
  const coll = view.tracks.find((t) => t.select === "route:borrow:weth:collateral");
  const debt = view.tracks.find((t) => t.select === "route:borrow:weth:debt");
  assert.deepEqual(coll.strands, [{ side: "collateral", offset: 0 }]);
  assert.deepEqual(debt.strands, [{ side: "debt", offset: 0 }]);
  const apart = (t) => t.points[2][1];
  const w = RAIL_MAP_GRAMMAR.stroke.strand;
  assert.ok(apart(debt) - apart(coll) - w >= S.gap, "the rails' edges a clear gap apart");
  assert.ok(apart(coll) < node[1] && apart(debt) > node[1], "collateral above, debt below");
  for (const [t, off] of [
    [coll, -2],
    [debt, 2],
  ]) {
    // Each end overlaps its two-strand stretch on its strand.
    assert.equal(t.points[0][1], node[1] + off);
    assert.equal(t.points.at(-1)[1], node[1] + off);
    assert.ok(t.points[0][0] < joined.points.at(-1)[0], "west end under the rejoined stretch");
    assert.ok(t.points.at(-1)[0] > flush.points[0][0], "east end under the flush stretch");
    assert.ok(t.points[0][0] > wallEast, "the rails all east of the bar");
  }
  // Each rail's icon at the west end of its apart stretch, nearest the bar;
  // none on the stretches of both strands.
  const icon = (sel) => view.icons.filter((i) => i.select === sel);
  assert.deepEqual(
    icon("route:borrow:weth:collateral").map((i) => i.symbol),
    ["WETH"],
  );
  assert.deepEqual(
    icon("route:borrow:weth:debt").map((i) => i.symbol),
    ["BOLD"],
  );
  assert.equal(icon("route:borrow:weth").length, 0);
  for (const t of [coll, debt]) {
    const [i] = icon(t.select);
    assert.equal(i.at[1], apart(t));
    assert.equal(i.at[0], t.points[2][0] + S.icon, "just past the west bend");
    assert.ok(i.at[0] < (t.points[2][0] + t.points[3][0]) / 2, "in the west half of the apart stretch");
  }
});

test("CDP: the liquidation reserve is a thin line to the gas pool trunk with a small WETH icon", () => {
  const f = RAIL_SHAPE_FIXTURES.find((x) => x.key === "cdp");
  const view = railShapeMap(f.facts);
  const wallEast = view.wall.box.x + view.wall.box.w;
  const gas = view.stations.find((x) => x.select === "station:trunk:gas-pool");
  assert.ok(gas, "a gas pool trunk");
  // Rule 9: a sink, nearest the bands, west of the actor trunks.
  const x = (id) => view.stations.find((s) => s.select === `station:trunk:${id}`).at[0];
  assert.ok(x("fees") < x("gas-pool") && x("gas-pool") < x("redemptions") && x("gas-pool") < x("liquidators"));
  for (const band of ["weth", "wsteth"]) {
    const sel = `service:reserve:${band}`;
    const l = view.lanes.find((y) => y.select === sel);
    assert.ok(l.thin && l.look === "lane", `${sel}: thin and muted`);
    assert.equal(l.points.at(-1)[0], gas.at[0], `${sel}: ends at the gas pool trunk`);
    assert.ok(
      view.hub.circles.some((c) => c.at.join(",") === l.points[0].join(",")),
      `${sel}: from the wallet`,
    );
    const ics = view.icons.filter((i) => i.select === sel);
    assert.equal(ics.length, 1);
    assert.equal(ics[0].symbol, "WETH");
    assert.equal(ics[0].small, true);
    assert.equal(ics[0].at[1], l.points.at(-1)[1]);
    assert.ok(ics[0].at[0] > wallEast && ics[0].at[0] < wallEast + 40, `${sel}: at its crossing`);
    assert.equal(railShapeTimelineBox(f.facts, sel), `reserve:${band}`);
    assert.equal(railShapeTitle(f.facts, view, sel), "Liquidation reserve");
  }
  // The liquidated Trove's reserve goes on to the liquidator, cased in the
  // act's tone, its small icon on it.
  const out = view.lanes.find((l) => l.id === "reserve-out:wsteth");
  assert.equal(out.select, "hit:liquidator:wsteth");
  assert.equal(out.look, "critical");
  assert.equal(out.points.at(-1)[0], x("liquidators"));
  assert.ok(view.icons.some((i) => i.select === "hit:liquidator:wsteth" && i.small && i.symbol === "WETH"));
  // The unused branch's line is drawn muted.
  assert.equal(view.lanes.find((l) => l.select === "service:reserve:reth").look, "idle");
  assert.equal(railShapeTimelineBox(f.facts, "service:reserve:reth"), null);
});

test("CDP: the liquidation reserve passes under the Trove's wheel, clear of the rim, and lights nothing there", () => {
  const f = RAIL_SHAPE_FIXTURES.find((x) => x.key === "cdp");
  const layout = railShapeLayout(f.facts);
  const { view } = layout;
  const gas = view.stations.find((x) => x.select === "station:trunk:gas-pool");
  for (const band of ["weth", "wsteth", "reth"]) {
    const sel = `service:reserve:${band}`;
    const l = view.lanes.find((y) => y.select === sel);
    const wheel = view.stations.find((s) => s.select === `station:position:${band}`);
    // One level line from the wallet to the gas pool trunk.
    assert.equal(l.points.length, 2, `${sel}: one stretch`);
    assert.equal(l.points[0][1], l.points[1][1], `${sel}: level`);
    assert.equal(l.points[1][0], gas.at[0], `${sel}: to the gas pool trunk`);
    // Under the wheel, clear of its rim.
    const w = wheelAt(view, band, wheel.at);
    assert.ok(l.points[0][1] > w.c[1] + w.R, `${sel}: under the rim`);
    assert.ok(!l.points.some((p) => wheelAt(view, band, p)), `${sel}: no point inside the wheel`);
    assert.ok(!l.via, `${sel}: names no station it serves`);
    // Its press lights neither the wheel nor the Trove station.
    const win = layout.windows.find((x) => x.stations.includes(`station:position:${band}`));
    const lights = railShapeLights(layout, win);
    const lit = railOneLit(view, sel);
    for (const part of [`station:position:${band}`, `station:pool:${band}`])
      assert.ok(!lit.has(part) && !lights(sel, part), `${sel}: ${part} not lit`);
    // The liquidators' gas compensation leaves from the gas pool.
    const out = view.lanes.find((y) => y.id === `reserve-out:${band}`);
    if (out) assert.deepEqual(out.points[0], l.points[1], `${sel}: the act from the gas pool`);
  }
});

test("value leaving for another address has a line to flow to, with its icons", () => {
  const cdp = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts);
  const icon = (view, sel, symbol) => view.icons.find((i) => i.select === sel && i.symbol === symbol);
  // Sent to other addresses: on the line out to "Other addresses".
  const tr = icon(cdp, "route:transfers", "BOLD");
  const line = cdp.tracks.find((t) => t.select === "route:transfers");
  assert.ok(tr && tr.at[1] === line.points[0][1]);
  // Off the wallet bar's west side, to Other addresses.
  assert.equal(line.points[0][0], cdp.hub.bar.x);
  assert.ok(line.points.at(-1)[0] < cdp.hub.bar.x && tr.at[0] < cdp.hub.bar.x);
  // A redeemer's take, on its line to Redemptions, by the Troves past the
  // line's name (Miles, 18 Dec 2026).
  const red = icon(cdp, "hit:redeemer:weth", "WETH");
  const troves = cdp.stations.find((s) => s.select === "station:position:weth").at[0];
  const tap = cdp.lanes.find((l) => l.id === "tap:redeemer:position:weth");
  assert.ok(red && !red.small && red.at[0] > tap.labelAt[0] && red.at[0] - troves < 200);
  assert.ok(tap.points.some((p) => p[1] === red.at[1]));
  // A liquidator's collateral compensation: small, on its line to Liquidators.
  assert.ok(icon(cdp, "hit:liquidator:wsteth", "wstETH").small);
  // Pooled and Morpho: the seized collateral on the liquidator's line.
  const pooled = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "pooled").facts);
  assert.ok(icon(pooled, "hit:liquidator:core", "WETH"));
  const morpho = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "morpho").facts);
  assert.ok(icon(morpho, "hit:liquidator:wsteth-weth", "wstETH"));
});

test("pooled lending: Supply above Debt, joined as one account; Borrow two strands ending on Debt", () => {
  const view = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "pooled").facts);
  const sup = view.stations.find((x) => x.select === "station:supply:core");
  const debt = view.stations.find((x) => x.select === "station:debt:core");
  assert.ok(sup.at[1] < debt.at[1]);
  // The account is one wheel the Troves' size: its centre a stop between two
  // on the hole's edge, Supply and Debt on its column inside.
  const acc = view.stations.find((x) => x.select === "station:account:core");
  assert.ok(acc.wheel);
  const [cx, cy] = acc.at;
  const { r } = RAIL_MAP_GRAMMAR.wheel;
  assert.deepEqual(acc.stops, [[cx, cy - r], acc.at, [cx, cy + r]]);
  for (const st of [sup, debt]) assert.ok(st.at[0] === cx && Math.abs(st.at[1] - cy) <= r);
  const borrow = view.tracks.find((t) => t.route === "borrow:core");
  assert.deepEqual(
    borrow.strands.map((s) => s.side),
    ["collateral", "debt"],
  );
  // Supply in on its row above the wheel, Borrow on Debt's under it, each
  // turning for the centre at 45 degrees outside the rim.
  const rim = r + 2 * RAIL_MAP_GRAMMAR.station.ring + RAIL_MAP_GRAMMAR.station.r;
  const supply = view.tracks.find((t) => t.route === "supply:core");
  for (const [t, side] of [
    [supply, -1],
    [borrow, 1],
  ]) {
    const [a, b, z] = t.points.slice(-3);
    assert.deepEqual(z, acc.at, `${t.route}: on to the centre`);
    assert.equal(a[1], b[1], `${t.route}: level on its row`);
    assert.equal(Math.sign(b[1] - cy), side, `${t.route}: its row`);
    assert.ok(Math.abs(Math.abs(z[0] - b[0]) - Math.abs(z[1] - b[1])) < 1e-9, `${t.route}: 45 degrees`);
    assert.ok(Math.hypot(b[0] - cx, b[1] - cy) > rim, `${t.route}: the turn outside the rim`);
    assert.equal(t.via, `station:${side < 0 ? "supply" : "debt"}:core`);
  }
  assert.ok(view.parties.some((p) => p.station === "station:debt:core" && p.role === "Credit delegate"));
});

test("isolated markets: collateral between Supply and Debt, joined to Debt; Supply alone", () => {
  const view = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "isolated").facts);
  const y = (id) => view.stations.find((x) => x.select === `station:${id}:cusdcv3`).at[1];
  assert.ok(y("supply") < y("coll-weth") && y("coll-weth") < y("coll-wsteth") && y("coll-wsteth") < y("debt"));
  // Its account (two collateral assets, eight lines, as many as meet a
  // Trove) is a wheel; Supply stands apart from it.
  const acc = view.stations.find((x) => x.select === "station:account:cusdcv3");
  assert.ok(acc.wheel);
  const [cx, cy] = acc.at;
  const { r } = RAIL_MAP_GRAMMAR.wheel;
  assert.deepEqual(acc.stops, [[cx, cy - r], acc.at, [cx, cy + r]]);
  // Each holding's route in on its own row, in slot order, on to the
  // centre; Supply's ends on its own station.
  const rows = ["collateral-weth", "collateral-wsteth", "borrow"].map((kind) => {
    const t = view.tracks.find((x) => x.route === `${kind}:cusdcv3`);
    assert.deepEqual(t.points.at(-1), acc.at, `${kind}: on to the centre`);
    return t.points.at(-2)[1];
  });
  assert.deepEqual(
    rows,
    [...rows].sort((a, b) => a - b),
  );
  assert.equal(new Set(rows).size, 3);
  assert.ok(!view.tracks.find((x) => x.route === "supply:cusdcv3").points.some((p) => p.join() === acc.at.join()));
});

test("Morpho's stack: MARKETS above VAULTS, the Liquidators trunk beside MARKETS only", () => {
  const view = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "morpho").facts);
  const head = (t) => view.texts.find((x) => x.text === t).at[1];
  assert.ok(head("MARKETS") < head("VAULTS"));
  const vaultTop = view.bands.find((b) => b.key === "steak-usdc").box.y;
  const trunk = view.lanes.filter((l) => l.id.startsWith("trunk:liquidators"));
  assert.ok(trunk.length > 0);
  for (const l of trunk) for (const p of l.points) assert.ok(p[1] < vaultTop);
});

test("CDP: the rate delegate a line of its own from a pink symbol, the batch manager's dotted; Trove, nothing after it", () => {
  const view = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts);
  const p = view.parties.find((x) => x.id === "rate-delegate:weth");
  assert.equal(p.role, "Delegate");
  assert.equal(p.n, undefined);
  assert.ok(p.on && p.counted && !p.idle);
  const line = view.lanes.find((l) => l.select === "party:rate-delegate:weth");
  assert.ok(line.thin && !line.dotted && line.look === "lane" && line.label === "Delegate");
  assert.deepEqual(line.points[0], p.at, "from its symbol");
  assert.equal(
    railShapeTimelineBox(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts, line.select),
    "rate-delegate:weth",
  );
  // The batch manager: Rails stores no BatchUpdated per Trove, so the
  // answer lists "rate-delegate:batch" in not_counted: dotted on every
  // branch, its symbol a ring where a manager holds the rate.
  for (const band of ["weth", "wsteth", "reth"]) {
    const bm = view.lanes.find((l) => l.select === `party:batch-manager:${band}`);
    assert.ok(bm?.dotted && bm.thin, `${band}: the batch manager's line dotted`);
    assert.equal(view.parties.find((x) => x.id === `batch-manager:${band}`).counted, false);
  }
  assert.ok(view.lanes.some((l) => l.select === "setting:position:weth"));
  const st = view.stations.find((x) => x.select === "station:position:weth");
  assert.equal(st.label, "Trove");
  assert.equal(st.symbols, undefined);
  assert.ok(st.inside && !st.name, "named inside its wheel");
  // The unused branch is greyed, every mechanic drawn muted.
  const reth = view.bands.find((b) => b.key === "reth");
  assert.equal(reth.used, false);
  assert.ok(view.lanes.filter((l) => l.group === "reth").every((l) => l.look === "idle"));
});

// ── Where third parties sit (Miles, 18 Dec 2026): the wallet's settings
// line over a station's first route, entering from above; each third party's
// line from a pink symbol just east of the wallet bar, across the protocol
// bar, under the station's routes, entering from below; nothing after a
// station's name; no name between a split route's rails. ──
for (const f of RAIL_SHAPE_FIXTURES) {
  const view = railShapeMap(f.facts);
  const bandOf = (sel) => sel.split(":").at(-1);
  /** The points of the station's own routes (rails included). */
  const routePts = (band, slot) => {
    const tpl = (() => {
      for (const s of f.facts.sections)
        for (const b of s.bands) if (b.key === band) return RAIL_SHAPE_TEMPLATES[s.shape](b, s);
    })();
    const kinds = tpl.routes.filter((r) => r.to === slot && !r.back).map((r) => `route:${r.kind}:${band}`);
    return view.tracks.filter((t) => kinds.includes(t.select) || kinds.includes(t.of)).flatMap((t) => t.points);
  };

  test(`${f.key}: each settings line runs over its station's first route and enters it from above`, () => {
    for (const l of view.lanes.filter((x) => x.select.startsWith("setting:"))) {
      const [, slot, band] = l.select.split(":");
      const row = l.points[1][1];
      assert.equal(l.points[0][1], row, `${l.select}: level from the wallet`);
      const pts = routePts(band, slot);
      if (pts.length) assert.ok(row < Math.min(...pts.map((p) => p[1])), `${l.select}: over the station's routes`);
      const [a, z] = l.points.slice(-2);
      assert.ok(
        z[1] > a[1] && Math.abs(Math.abs(z[0] - a[0]) - (z[1] - a[1])) < 1e-6,
        `${l.select}: down into it at 45°`,
      );
      const st = view.stations.find((x) => x.select === `station:${slot}:${band}`);
      assert.ok(endsOn(view, band, st, z), `${l.select}: into the station`);
    }
  });

  test(`${f.key}: each third party's line leaves its symbol east of the wallet, under the station's routes, into it from below`, () => {
    const bar = view.hub.bar;
    const wall = view.wall.box;
    const parties = view.lanes.filter((x) => x.select.startsWith("party:"));
    for (const s of f.facts.sections)
      for (const b of s.bands)
        for (const pt of b.parties ?? [])
          assert.ok(
            parties.some((l) => l.group === b.key && view.parties.find((x) => `party:${x.id}` === l.select)),
            `${b.key}: ${pt.role} has a line`,
          );
    for (const l of parties) {
      const band = bandOf(l.select);
      const p = view.parties.find((x) => `party:${x.id}` === l.select);
      assert.ok(p?.on, `${l.select}: its symbol on the line`);
      assert.deepEqual(l.points[0], p.at, `${l.select}: from its symbol`);
      assert.ok(p.at[0] > bar.x + bar.w && p.at[0] < wall.x, `${l.select}: just east of the wallet bar`);
      assert.ok(l.thin && l.label, `${l.select}: thin and named`);
      assert.ok(!view.hub.circles.some((c) => c.at[1] === p.at[1]), `${l.select}: no wallet circle on its row`);
      const row = l.points[0][1];
      assert.equal(l.points[1][1], row, `${l.select}: level across the protocol bar`);
      assert.ok(l.points[1][0] > wall.x + wall.w, `${l.select}: across the protocol bar`);
      const slot = p.station.split(":")[1];
      const pts = routePts(band, slot);
      if (pts.length) assert.ok(row > Math.max(...pts.map((q) => q[1])), `${l.select}: under the station's routes`);
      const [a, z] = l.points.slice(-2);
      assert.ok(
        z[1] < a[1] && Math.abs(Math.abs(z[0] - a[0]) - (a[1] - z[1])) < 1e-6,
        `${l.select}: up into it at 45°`,
      );
      const st = view.stations.find((x) => x.select === p.station);
      assert.ok(endsOn(view, band, st, z), `${l.select}: into the station`);
      assert.ok(railOneLit(view, p.station).has(l.select), `${l.select}: lit with its station`);
    }
  });

  test(`${f.key}: nothing stands after a station's name`, () => {
    for (const st of view.stations) assert.equal(st.symbols, undefined, st.select);
    for (const p of view.parties) assert.ok(p.on, `party:${p.id}: on its own line`);
    assert.deepEqual(view.rates, []);
  });

  // The lower rail's word stands over it, so between the two; no other.
  test(`${f.key}: a split route shows no name between its rails but the lower rail's`, () => {
    for (const t of view.tracks.filter((x) => x.of)) {
      const pair = view.tracks.filter((x) => x.of === t.of);
      const ys = pair.map((x) => x.points[2][1]);
      const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
      const lower = pair.find((x) => x.points[2][1] === hi).select;
      const [x0, x1] = [t.points[2][0], t.points[3][0]];
      for (const w of view.texts)
        assert.ok(
          w.select === lower || !(w.at[1] > lo && w.at[1] < hi && w.at[0] >= x0 && w.at[0] <= x1),
          `"${w.text}" between the rails of ${t.of}`,
        );
      assert.ok(!view.texts.some((w) => w.select === t.of), `${t.of}: no name of its own on the map`);
    }
  });
}

/** `facts` with every `used` flag set to `on`; off, with no setting changed
 *  and no other address's act. */
function flip(facts, on) {
  const c = structuredClone(facts);
  for (const s of c.sections) {
    if (s.redeem) s.redeem.used = on;
    for (const b of s.bands) {
      b.used = on;
      for (const r of b.routes) r.used = on;
      for (const sv of b.services ?? []) sv.used = on;
      if (!on) {
        b.marks = [];
        b.acts = [];
      }
    }
  }
  if (c.outside?.transfers) c.outside.transfers.used = on;
  return c;
}

/** Every place a layout sets: stations, tracks, lanes (a trunk by its
 *  whole span, which its used stretch only colours), the wallet, the bars,
 *  the bands, the windows and the pills. */
function places({ view: v, windows, wallet }) {
  const trunks = {};
  for (const l of v.lanes.filter((x) => x.id.startsWith("trunk:"))) {
    const id = l.id.split(":")[1];
    const ys = [...(trunks[id] ?? []).slice(0, 2), ...l.points.map((p) => p[1])];
    trunks[id] = [Math.min(...ys), Math.max(...ys), l.points[0][0]];
  }
  return {
    stations: v.stations.map((x) => [x.id, x.at, x.stops ?? null]),
    tracks: v.tracks.map((t) => [t.route, t.points]),
    lanes: v.lanes.filter((l) => !l.id.startsWith("trunk:")).map((l) => [l.id, l.points]),
    trunks,
    hub: [v.hub.at, v.hub.circles.map((c) => c.at), v.hub.stem, v.hub.annex ?? null, v.hub.bar],
    wall: v.wall,
    bands: v.bands.map((b) => [b.key, b.box]),
    size: v.size,
    windows: windows.map((w) => [w.id, w.box]),
    pills: wallet.pills,
  };
}

for (const f of RAIL_SHAPE_FIXTURES) {
  const layout = railShapeLayout(f.facts);
  const { view, windows, wallet } = layout;

  test(`${f.key}: set in stone, every place the same whatever the wallet did`, () => {
    const want = places(layout);
    assert.deepEqual(places(railShapeLayout(flip(f.facts, false))), want, "nothing used");
    assert.deepEqual(places(railShapeLayout(flip(f.facts, true))), want, "everything used");
  });

  test(`${f.key}: every station with settings draws its settings line, muted where none changed`, () => {
    for (const s of f.facts.sections)
      for (const band of s.bands) {
        const tpl = RAIL_SHAPE_TEMPLATES[s.shape](band, s);
        for (const slot of tpl.settings ?? []) {
          const l = view.lanes.find((x) => x.select === `setting:${slot}:${band.key}`);
          assert.ok(l && l.thin, `${slot}:${band.key}: drawn`);
          const changed = band.used && (band.marks ?? []).some((m) => m.station === slot);
          assert.equal(l.look, changed ? "lane" : "idle", `${slot}:${band.key}`);
        }
      }
  });

  test(`${f.key}: a window per position, one 3:2 size, its station at one point in it`, () => {
    const want = f.facts.sections.flatMap((s) =>
      s.bands.flatMap((b) => (RAIL_SHAPE_TEMPLATES[s.shape](b, s).positions ?? []).map((p) => `${p.id}:${b.key}`)),
    );
    assert.deepEqual(
      windows.map((w) => w.id),
      want,
    );
    const W = RAIL_MAP_GRAMMAR.window;
    assert.equal(W.w / W.h, 3 / 2, "the token 3:2");
    for (const w of windows) {
      const b = w.box;
      assert.deepEqual([b.w, b.h], [W.w, W.h], `${w.id}: the one size`);
      assert.equal(b.x, view.hub.bar.x - W.pad, `${w.id}: a pad west of the wallet bar`);
      const st = w.stations.map((sel) => view.stations.find((x) => x.select === sel));
      for (const x of st)
        assert.equal(
          x.wheel ? x.at[0] : (x.stops ?? [x.at])[0][0],
          b.x + Math.round(W.at * W.w),
          `${w.id}: ${x.select} at the set share of its width`,
        );
      // A holding inside a wheel by the row its route comes in on.
      const row = (x) => view.tracks.find((t) => t.via === x.select && !t.of)?.points.at(-2)[1] ?? x.at[1];
      const ys = st.map(row);
      assert.equal(b.y + b.h / 2, (Math.min(...ys) + Math.max(...ys)) / 2, `${w.id}: centred on its rows`);
    }
  });

  test(`${f.key}: each window's pills span the wallet's rows it holds, a set gap apart`, () => {
    const W = RAIL_MAP_GRAMMAR.window;
    const barE = view.hub.bar.x + view.hub.bar.w;
    for (const w of windows) {
      const rows = [...view.tracks, ...view.lanes]
        .filter((l) => w.lines.includes(l.select) && l.points[0][0] === barE)
        .map((l) => l.points[0][1]);
      if (!rows.length) continue;
      const p = wallet.pills.find((x) => x.window === w.id);
      assert.ok(p, `${w.id}: a wallet pill`);
      for (const y of rows) assert.ok(y > p.y && y < p.y + p.h, `${w.id}: row ${y} on its pill`);
      assert.ok(p.y >= w.box.y && p.y + p.h <= w.box.y + w.box.h, `${w.id}: the pill inside its window`);
      assert.ok(
        view.wall.segments.some((g) => g.y === p.y && g.h === p.h && g.chain && !g.bare),
        `${w.id}: a protocol pill beside it, its mark and the chain's`,
      );
    }
    for (const list of [wallet.pills, view.wall.segments]) {
      const sorted = [...list].sort((a, b) => a.y - b.y);
      for (let i = 1; i < sorted.length; i++)
        assert.ok(sorted[i].y - (sorted[i - 1].y + sorted[i - 1].h) >= W.gap - 1e-9, `pill ${i}: the gap`);
    }
    const bar = view.hub.bar;
    for (const p of wallet.pills) assert.ok(p.y >= bar.y && p.y + p.h <= bar.y + bar.h, "inside the wallet bar");
  });

  test(`${f.key}: each window holds both bars and its stations, the lines that meet them, and no trunk`, () => {
    const inside = (b, p) => p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h;
    const trunkX = view.stations.filter((x) => x.select.startsWith("station:trunk:")).map((x) => x.at[0]);
    const trunkLanes = view.lanes.filter((l) => l.id.startsWith("trunk:"));
    for (const w of windows) {
      const b = w.box;
      assert.ok(b.x <= view.hub.bar.x && b.x + b.w >= view.wall.box.x + view.wall.box.w, `${w.id}: both bars`);
      const st = w.stations.map((sel) => view.stations.find((x) => x.select === sel));
      for (const p of st.flatMap((x) => x.stops ?? [x.at])) assert.ok(inside(b, p), `${w.id}: its station at ${p}`);
      const all = [...view.tracks, ...view.lanes];
      for (const sel of w.lines)
        assert.ok(
          all.some((l) => l.select === sel && railShapeEnters(b, l.points)),
          `${w.id}: ${sel} enters`,
        );
      for (const x of trunkX) assert.ok(x > b.x + b.w, `${w.id}: trunk at ${x} east of it`);
      for (const l of trunkLanes) assert.ok(!railShapeEnters(b, l.points), `${w.id}: ${l.id} outside`);
    }
  });
}

test("the cut-outs: Liquity a Troves and a Stability Pool per branch, Aave an account per market, none for swaps", () => {
  const ids = (key) => railShapeLayout(RAIL_SHAPE_FIXTURES.find((f) => f.key === key).facts).windows.map((w) => w.id);
  assert.deepEqual(ids("cdp"), [
    "position:weth",
    "pool:weth",
    "position:wsteth",
    "pool:wsteth",
    "position:reth",
    "pool:reth",
  ]);
  assert.deepEqual(ids("pooled"), ["account:core", "account:prime"]);
  assert.deepEqual(ids("swaps"), []);
  // The liquidation reserve rides the Troves window.
  const cdp = railShapeLayout(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts);
  assert.ok(cdp.windows[0].lines.includes("service:reserve:weth"));
  assert.ok(!cdp.windows[1].lines.includes("service:reserve:weth"));
});

for (const f of RAIL_SHAPE_FIXTURES) {
  const { view, windows } = railShapeLayout(f.facts);

  test(`${f.key}: every named line that enters a window is named wholly inside it`, () => {
    for (const w of windows) {
      const bySel = new Map();
      for (const l of [...view.tracks, ...view.lanes])
        if (railShapeEnters(w.box, l.points)) bySel.set(l.select, [...(bySel.get(l.select) ?? []), l]);
      for (const [sel, ls] of bySel) {
        const names = [
          ...ls.filter((l) => l.label).map((l) => ({ text: l.label, at: l.labelAt, anchor: l.anchor ?? "start" })),
          ...view.texts.filter((t) => t.select === sel && t.kind !== "caps"),
        ];
        if (!names.length) continue;
        assert.ok(
          names.some((n) => railShapeFits(w.box, n.at, n.anchor, n.text)),
          `${w.id}: ${sel} named inside`,
        );
      }
    }
  });
}

test("the wheels: Liquity's Troves, Aave's account, Compound's cUSDCv3 account; none for a one-asset market", () => {
  const wheels = (key) =>
    railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === key).facts)
      .stations.filter((s) => s.wheel)
      .map((s) => s.select);
  assert.deepEqual(wheels("cdp"), ["station:position:weth", "station:position:wsteth", "station:position:reth"]);
  assert.deepEqual(wheels("pooled"), ["station:account:core", "station:account:prime"]);
  assert.deepEqual(wheels("isolated"), ["station:account:cusdcv3"]);
  assert.deepEqual(wheels("morpho"), []);
  assert.deepEqual(wheels("lido-lend"), []);
});

for (const f of RAIL_SHAPE_FIXTURES) {
  const view = railShapeMap(f.facts);
  test(`${f.key}: every line into a wheel meets its rim, an actor's once per wheel`, () => {
    for (const s of view.stations.filter((x) => x.wheel)) {
      const band = s.select.split(":").at(-1);
      const w = wheelAt(view, band, s.at);
      const ends = [...view.tracks, ...view.lanes].filter(
        (l) =>
          l.group === band &&
          [l.points[0], l.points.at(-1)].some((p) => wheelAt(view, band, p)?.c.join() === w.c.join()),
      );
      assert.ok(ends.length > 0, `${s.select}: lines meet it`);
      // Each such line's last run crosses the rim: one end inside, the
      // point before it outside; and no two lines come in at one place.
      const hole = RAIL_MAP_GRAMMAR.wheel.r;
      const rim = hole + 2 * RAIL_MAP_GRAMMAR.station.ring + RAIL_MAP_GRAMMAR.station.r;
      const d = (p) => Math.hypot(p[0] - w.c[0], p[1] - w.c[1]);
      const entries = [];
      for (const l of ends)
        for (const pts of [l.points, [...l.points].reverse()]) {
          if (d(pts[0]) > w.R) continue;
          const i = pts.findIndex((x) => d(x) > w.R - 0.5);
          assert.ok(i > 0, `${s.select}: ${l.select} reaches the rim`);
          const [p, q] = [pts[i - 1], pts[i]];
          // Where the run meets the rim.
          let [lo, hi] = [0, 1];
          for (let i = 0; i < 40; i++) {
            const m = (lo + hi) / 2;
            if (d([p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m]) < rim) lo = m;
            else hi = m;
          }
          entries.push({ sel: l.select, at: [p[0] + (q[0] - p[0]) * lo, p[1] + (q[1] - p[1]) * lo] });
        }
      for (let i = 0; i < entries.length; i++)
        for (let j = i + 1; j < entries.length; j++) {
          const [a, b] = [entries[i], entries[j]];
          assert.ok(
            Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) >= 8,
            `${s.select}: ${a.sel} and ${b.sel} come in apart`,
          );
        }
      const taps = ends.filter((l) => l.id?.startsWith("tap:"));
      const actors = taps.map((l) => l.select);
      assert.equal(new Set(actors).size, actors.length, `${s.select}: one line per actor`);
    }
  });
}

test("CDP: choosing Borrow lights both its rails and their icons", () => {
  const view = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts);
  const lit = railOneLit(view, "route:borrow:weth");
  assert.ok(lit.has("route:borrow:weth:collateral") && lit.has("route:borrow:weth:debt"));
  assert.ok(!lit.has("route:borrow:wsteth:collateral"));
});

test("the full map's zoom stays inside its floor and cap", async () => {
  const { railOneZoomBounds } = await import("../../lib/shared/rail-map/one-map.ts");
  const Z = RAIL_MAP_GRAMMAR.zoom;
  const tall = railOneZoomBounds({ w: 1700, h: 2500 }, { w: 1400, h: 800 }, true, 1.6, 2.4, Z);
  assert.deepEqual(tall, { min: Z.min, max: Z.max }, "a map fitted below the floor opens at the floor");
  const small = railOneZoomBounds({ w: 1200, h: 500 }, { w: 1400, h: 800 }, true, 1.6, 2.4, Z);
  assert.equal(small.min, Math.min(1400 / 1200, 800 / 500), "a map fitted above the floor stays fitted");
  assert.equal(small.max, Z.max);
  const live = railOneZoomBounds({ w: 1700, h: 2500 }, { w: 1400, h: 800 }, true, 1.6, 2.4);
  assert.deepEqual(live, { min: 800 / 2500, max: 2.4 }, "without limits the fitted floor and shared cap stand");
});

// ── The labels clear of each other at every zoom from the floor to the cap ──
// Each label's box on the map, as components/shared/rail-map/rail-one-drawing.tsx
// draws it on the label layer at zoom z. A label's font is `fs(base, floor,
// cap)` = clamp(floor, base × z, cap) screen px, so on the map it is that
// over z: under about zoom 0.8 every label sits on its floor and grows as 1/z
// against the map (`--one-k` = 1/√z scales strokes and stations only). Its
// width is the layout's per-letter estimate in ems (DM Sans,
// `railShapeLabelEm`), scaled by 1.1; checked
// against the page's own text ranges at every shape's opening zoom, it never
// came out narrower than the drawn text (from 1.02 to 1.36 of it). Its height
// is 1 em, centred on its line box. The dev page's window names are drawn
// too (map-shapes-view.tsx): 12 px at any zoom, ending 6 px west of the
// window's top corner, their baseline 14 px under it.
const { RAIL_ONE_STATION } = await import("../../lib/shared/rail-map/one-map.ts");
const { readFileSync } = await import("node:fs");
const DRAWING = readFileSync(new URL("../../components/shared/rail-map/rail-one-drawing.tsx", import.meta.url), "utf8");
const WINDOW_SRC = readFileSync(
  new URL("../../components/shared/rail-map/rail-shape-window.tsx", import.meta.url),
  "utf8",
);
const AAVE_FACTS_SRC = readFileSync(new URL("../../lib/aave-v3/rail-shape-facts.ts", import.meta.url), "utf8");
const NEAR_Z = Number(/export const NEAR_Z = ([\d.]+);/.exec(DRAWING)[1]);
// The shape maps show their near-only names from the grammar's `near` zoom
// (the renderer's `zoom.near`), in place of NEAR_Z.
const NEAR = RAIL_MAP_GRAMMAR.zoom.near ?? NEAR_Z;

const { railShapeLabelEm: ems } = await import("../../lib/shared/rail-map/shapes/frame.ts");

/** Every label shown at zoom `z`, as a box on the map. */
function labelBoxes(view, windows, z) {
  const T = RAIL_MAP_GRAMMAR.type;
  const em = (t) => Math.min(t.cap, Math.max(t.floor, t.base * z)) / z;
  const near = z >= NEAR;
  const out = [];
  // `x` the anchor, `cy` the line box's centre, `f` the font on the map.
  // `sel` the part it names (none for a heading, a band's or a window's).
  const add = (text, x, cy, anchor, f, { bold = false, track = 0, sel = null, kind = "label" } = {}) => {
    const w = ems(text, bold) * f + text.length * track * f;
    const x0 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
    out.push({ text, sel, kind, x0, x1: x0 + w, y0: cy - f / 2, y1: cy + f / 2 });
  };
  const k = 1 / Math.sqrt(z);
  for (const s of view.stations) {
    if (!s.label) continue;
    // A wheel's name inside its hoop: the floor at the near zoom, growing
    // with the hoop, shown past that zoom (`HUB_FONT`, `HUB_SHOW`).
    if (s.inside) {
      if (z > NEAR)
        add(s.label, s.at[0], s.at[1], "middle", T.name.floor / NEAR, { bold: true, sel: s.select, kind: "inside" });
      continue;
    }
    const f = em(T.name);
    assert.ok(!s.note, `${s.id}: a station's note is not modelled`);
    if (s.name) {
      assert.equal(s.name.side, "above", `${s.id}: only names above are modelled`);
      // `beside`: its foot the station's edge (× max(1, k)) and 3 px over the point.
      const foot = s.name.at[1] - RAIL_ONE_STATION.edge * Math.max(1, k) - 3 / z;
      add(s.label, s.name.at[0], foot - (1.25 * f) / 2, s.name.align ?? "middle", f, { bold: true, sel: s.select });
    } else
      add(s.label, (s.labelAt ?? s.at)[0], (s.labelAt ?? s.at)[1], s.anchor ?? "middle", f, {
        bold: true,
        sel: s.select,
      });
  }
  for (const b of view.bands) {
    if (b.bare) continue;
    assert.ok(b.plain && !b.names, `${b.key}: only a plain band's title is modelled`);
    add(b.title ?? b.symbol, b.head[0], b.head[1] + 12, "start", em(T.holder), { bold: true, kind: "band" });
  }
  assert.ok(!view.tracks.some((t) => t.name), "a track's name is not modelled");
  for (const l of view.lanes)
    if (l.label && (near || !l.labelNear))
      add(l.label, l.labelAt[0], l.labelAt[1], l.anchor ?? "start", em(T.caption), {
        sel: l.select,
        bold: !!l.labelInk,
      });
  for (const t of view.texts) {
    assert.ok(!t.along && !t.after && !t.mark && !t.link, `${t.text}: only plain words are modelled`);
    if (t.near && !near) continue;
    const caps = t.kind === "caps";
    add(t.text, t.at[0], t.at[1], t.anchor ?? "middle", caps ? em(T.caps) : em(T.caption), {
      bold: caps || !!t.ink,
      track: caps ? 0.05 : 0,
      sel: t.select ?? null,
    });
  }
  // Shown from the near zoom, as the line words are.
  for (const w of near ? windows : []) {
    const f = 12 / z;
    add(w.label, w.box.x - 6 / z, w.box.y + 14 / z - 0.25 * f, "end", f, { bold: true, kind: "window" });
  }
  return out;
}

const at = (b) => `[${[b.x0, b.x1, b.y0, b.y1].map(Math.round).join(" ")}]`;

/** The zooms checked: the floor, the near zoom's first step, the zoom the
 *  map opens at, each tenth between, and the cap. */
const ZOOMS = (() => {
  const { min, max, open } = RAIL_MAP_GRAMMAR.zoom;
  const zs = [min, NEAR + 0.001, open, max];
  for (let z = Math.ceil(min * 10) / 10; z < max; z += 0.1) zs.push(Math.round(z * 100) / 100);
  return [...new Set(zs)].sort((a, b) => a - b);
})();

for (const f of RAIL_SHAPE_FIXTURES) {
  const { view, windows } = railShapeLayout(f.facts);
  test(`${f.key}: no two labels overlap at any zoom from the floor to the cap`, () => {
    const hits = [];
    for (const z of ZOOMS) {
      // 2 px clear between any two, on screen.
      const gap = 2 / z;
      const bs = labelBoxes(view, windows, z);
      for (let i = 0; i < bs.length; i++)
        for (let j = i + 1; j < bs.length; j++) {
          const [a, b] = [bs[i], bs[j]];
          if (a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap)
            hits.push(`z ${z}: "${a.text}" ${at(a)} × "${b.text}" ${at(b)}`);
        }
    }
    assert.deepEqual(hits, []);
  });
}

// ── The labels clear of the marks at every zoom from the floor to the cap ──
// Each mark as components/shared/rail-map/rail-one-drawing.tsx draws it at
// zoom z, on the map (k = 1/√z, KM = max(1, k)): a station's disc r + ring/2
// (6) × KM round each stop, an interchange's connector `link` (8) × KM wide;
// a wheel's disc out to its rim, max(half, r × KM) + (2 ring + r) × KM from
// the middle of its stops; an asset's icon 18 × KM square (a small one's
// artwork 12, a dot 8, a "+N" pill 26 by 18); a strand max(4, 4k) wide on its
// offset, a one-line route 4 × KM, a flow 5k, a cased act 5k, a thin line
// 2k, each through its corners as the drawing rounds them (`railPathD`, 14
// for a route, 10 for a flow). A label keeps 3 px on screen from every mark
// but the line it names (and that line's rails), which it may sit beside
// but not on; an icon on its own line counts as any other mark.
const STATION_DISC = RAIL_ONE_STATION.r + RAIL_ONE_STATION.ring / 2;

/** A polyline through its rounded corners, each curve in short chords. */
function rounded(points, r) {
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [p, c, n] = [points[i - 1], points[i], points[i + 1]];
    const lin = Math.hypot(c[0] - p[0], c[1] - p[1]);
    const lout = Math.hypot(n[0] - c[0], n[1] - c[1]);
    const k = Math.min(r, lin / 2, lout / 2);
    if (!lin || !lout) continue;
    const a = [c[0] - ((c[0] - p[0]) / lin) * k, c[1] - ((c[1] - p[1]) / lin) * k];
    const b = [c[0] + ((n[0] - c[0]) / lout) * k, c[1] + ((n[1] - c[1]) / lout) * k];
    for (let s = 0; s <= 6; s++) {
      const t = s / 6;
      out.push([
        (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t ** 2 * b[0],
        (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t ** 2 * b[1],
      ]);
    }
  }
  out.push(points.at(-1));
  return out;
}

/** A polyline moved `off` to the right of its way (y down), mitred. */
function offsetLine(points, off) {
  if (!off) return points;
  const nrm = (a, b) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  return points.map((p, i) => {
    const n0 = i > 0 ? nrm(points[i - 1], p) : null;
    const n1 = i < points.length - 1 ? nrm(p, points[i + 1]) : null;
    const a = n0 ?? n1;
    const b = n1 ?? n0;
    const m = [a[0] + b[0], a[1] + b[1]];
    const d = m[0] * a[0] + m[1] * a[1] || 1;
    return [p[0] + (m[0] / d) * off, p[1] + (m[1] / d) * off];
  });
}

/** The distance from a point to a box (0 inside). */
const toBox = (b, [x, y]) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));

/** The distance from a stretch to a box (0 where it crosses it). */
function segToBox(b, p, q) {
  const inside = (pt) => pt[0] >= b.x0 && pt[0] <= b.x1 && pt[1] >= b.y0 && pt[1] <= b.y1;
  if (inside(p) || inside(q)) return 0;
  // Liang-Barsky against the box.
  const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
  let [t0, t1] = [0, 1];
  const ok = [
    [-dx, p[0] - b.x0],
    [dx, b.x1 - p[0]],
    [-dy, p[1] - b.y0],
    [dy, b.y1 - p[1]],
  ].every(([u, v]) => {
    if (u === 0) return v >= 0;
    const r = v / u;
    if (u < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    return t0 <= t1;
  });
  if (ok) return 0;
  const toSeg = (c) => {
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((c[0] - p[0]) * dx + (c[1] - p[1]) * dy) / l2));
    return Math.hypot(c[0] - p[0] - t * dx, c[1] - p[1] - t * dy);
  };
  return Math.min(
    toBox(b, p),
    toBox(b, q),
    ...[
      [b.x0, b.y0],
      [b.x1, b.y0],
      [b.x0, b.y1],
      [b.x1, b.y1],
    ].map(toSeg),
  );
}

/** Every mark drawn at zoom `z`: `gap(box)` its distance from a label's box
 *  past its own edge; `sel` the part it draws, `own` the sels it belongs to. */
function markList(view, z) {
  const k = 1 / Math.sqrt(z);
  const KM = Math.max(1, k);
  const out = [];
  for (const s of view.stations) {
    if (s.shape === "arrow") continue;
    const pts = s.stops ?? [s.at];
    if (s.wheel) {
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      const half = Math.max(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
      const R = Math.max(half, RAIL_ONE_STATION.r * KM) + (2 * RAIL_ONE_STATION.ring + RAIL_ONE_STATION.r) * KM;
      out.push({ what: `wheel ${s.select}`, own: [s.select], gap: (b) => toBox(b, c) - R });
      continue;
    }
    for (const p of pts)
      out.push({ what: `station ${s.select}`, own: [s.select], gap: (b) => toBox(b, p) - STATION_DISC * KM });
    for (let i = 1; i < pts.length; i++)
      out.push({
        what: `station ${s.select}`,
        own: [s.select],
        gap: (b) => segToBox(b, pts[i - 1], pts[i]) - (RAIL_ONE_STATION.link * KM) / 2,
      });
  }
  for (const i of view.icons ?? []) {
    const [w, h] = i.small ? (i.art ? [12, 12] : [8, 8]) : i.more != null ? [26, 18] : [18, 18];
    const box = {
      x0: i.at[0] - (w * KM) / 2,
      x1: i.at[0] + (w * KM) / 2,
      y0: i.at[1] - (h * KM) / 2,
      y1: i.at[1] + (h * KM) / 2,
    };
    out.push({
      what: `icon ${i.symbol || `+${i.more}`} on ${i.line}`,
      own: [],
      gap: (b) => Math.hypot(Math.max(box.x0 - b.x1, 0, b.x0 - box.x1), Math.max(box.y0 - b.y1, 0, b.y0 - box.y1)),
    });
  }
  // A third party's symbol at the start of its line: 0.9em of a 12 px
  // label (`PartySymbol`, `fs(12)`).
  for (const p of view.parties.filter((x) => x.on)) {
    const h = (0.9 * Math.min(15, Math.max(10, 12 * z))) / z / 2;
    const box = { x0: p.at[0] - h, x1: p.at[0] + h, y0: p.at[1] - h, y1: p.at[1] + h };
    out.push({
      what: `party ${p.id}`,
      own: [`party:${p.id}`],
      gap: (b) => Math.hypot(Math.max(box.x0 - b.x1, 0, b.x0 - box.x1), Math.max(box.y0 - b.y1, 0, b.y0 - box.y1)),
    });
  }
  const line = (what, own, points, r, hw) => {
    const pts = rounded(points, r);
    out.push({
      what,
      own,
      line: true,
      gap: (b) => Math.min(...pts.slice(1).map((q, i) => segToBox(b, pts[i], q))) - hw,
    });
  };
  for (const t of view.tracks) {
    const own = [t.select, ...(t.of ? [t.of] : [])];
    if (t.strands)
      for (const s of t.strands)
        line(`track ${t.select}`, own, offsetLine(t.points, s.offset), 14, Math.max(4, 4 * k) / 2);
    else line(`track ${t.select}`, own, t.points, 14, (4 * KM) / 2);
  }
  for (const l of view.lanes) {
    if (l.hitOnly) continue;
    line(`lane ${l.id}`, [l.select], l.points, 10, ((l.thin ? 2 : 5) * k) / 2);
  }
  return out;
}

for (const f of RAIL_SHAPE_FIXTURES) {
  const { view, windows } = railShapeLayout(f.facts);
  test(`${f.key}: every label clears every mark at any zoom from the floor to the cap`, () => {
    const hits = new Map();
    for (const z of ZOOMS) {
      const clear = 3 / z;
      const marks = markList(view, z);
      for (const b of labelBoxes(view, windows, z)) {
        if (b.kind === "window" && b.x0 < 0) hits.set(`"${b.text}" west of the map`, z);
        // A wheel's name sits in its hole, over the spokes the hole covers.
        if (b.kind === "inside") continue;
        for (const m of marks) {
          const own = b.sel && m.own.includes(b.sel);
          const g = m.gap(b);
          if (g < (own ? 0 : clear)) {
            const key = `"${b.text}" × ${m.what}`;
            if (!hits.has(key)) hits.set(key, z);
          }
        }
      }
    }
    assert.deepEqual(
      [...hits].map(([k, z]) => `${k} (z ${z})`),
      [],
    );
  });
}

// ── A line's name above its line (Miles, 19 Dec 2026) ──
// Every name of a line (a route, a rail, a service line, a third party's,
// a mechanic's flow, an act's, a window's) sits above the line it names:
// at its x the label's foot is no lower than the line's stroke centre plus
// its half width. A name beside an upright stretch, which no level or
// slanted stretch of its line passes under, has no line at its x and is
// left to the clash tests.
/** The line's y at `x` on each stretch of `points` that spans it. */
function ysAt(points, x) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (a[0] === b[0]) continue;
    const [lo, hi] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
    if (x < lo || x > hi) continue;
    out.push(a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]));
  }
  return out;
}

for (const f of RAIL_SHAPE_FIXTURES) {
  const { view, windows } = railShapeLayout(f.facts);
  test(`${f.key}: every line's name sits above its line at any zoom from the floor to the cap`, () => {
    const caps = new Set(view.texts.filter((t) => t.kind === "caps").map((t) => t.text));
    const misses = new Map();
    let checked = 0;
    for (const z of ZOOMS) {
      const k = 1 / Math.sqrt(z);
      const KM = Math.max(1, k);
      // Each named line's stretches, each with its stroke's half width.
      const lines = new Map();
      const add = (sel, points, hw) => lines.set(sel, [...(lines.get(sel) ?? []), { points, hw }]);
      for (const t of view.tracks) {
        const hw = t.strands
          ? Math.max(...t.strands.map((s) => Math.abs(s.offset))) + Math.max(4, 4 * k) / 2
          : (4 * KM) / 2;
        add(t.select, t.points, hw);
      }
      for (const l of view.lanes) if (!l.hitOnly) add(l.select, l.points, ((l.thin ? 2 : 5) * k) / 2);
      for (const b of labelBoxes(view, windows, z)) {
        if (b.kind !== "label" || !b.sel || caps.has(b.text) || !lines.has(b.sel)) continue;
        if (view.stations.some((s) => s.select === b.sel && s.label === b.text)) continue;
        const cy = (b.y0 + b.y1) / 2;
        const cx = (b.x0 + b.x1) / 2;
        // The line under (or nearest) the label, sampled across its width.
        let best = null;
        for (const { points, hw } of lines.get(b.sel))
          for (const x of [b.x0, cx, b.x1])
            for (const y of ysAt(points, x)) if (!best || Math.abs(y - cy) < Math.abs(best.y - cy)) best = { y, hw, x };
        if (!best) continue;
        checked++;
        if (b.y1 > best.y + best.hw + 1e-6) {
          const key = `"${b.text}" (${b.sel})`;
          if (!misses.has(key))
            misses.set(key, `foot ${b.y1.toFixed(1)} under its line at ${best.y.toFixed(1)}, z ${z}`);
        }
      }
    }
    assert.ok(checked > 0, "no line's name was checked");
    assert.deepEqual(
      [...misses].map(([key, at]) => `${key}: ${at}`),
      [],
    );
  });
}

// ── Room for assets by the nucleus (Miles, 18 Dec 2026) ──
// Every line that meets a position's station or wheel has room, on its
// first level or upright run out of it, for an asset's icon (two side by
// side on a line that carries value; one on a thin service line), clear of
// every other line, icon and mark and of every label, from the open zoom
// up. On an act's line, its name and its icons stand inside the window.
const boxGap = (a, b) => Math.hypot(Math.max(a.x0 - b.x1, 0, b.x0 - a.x1), Math.max(a.y0 - b.y1, 0, b.y0 - a.y1));

for (const f of RAIL_SHAPE_FIXTURES) {
  const { view, windows } = railShapeLayout(f.facts);
  test(`${f.key}: every line by a position has room for its icons by the nucleus`, () => {
    const misses = new Set();
    const Z = RAIL_MAP_GRAMMAR.zoom;
    for (const z of [Z.open, Z.max]) {
      const KM = Math.max(1, 1 / Math.sqrt(z));
      const clear = 3 / z;
      const marks = markList(view, z);
      const labels = labelBoxes(view, windows, z);
      for (const w of windows) {
        const st = w.stations.map((sel) => view.stations.find((x) => x.select === sel));
        const on = (p) => st.some((s) => endsOn(view, w.band, s, p));
        // How far from a point the nucleus reaches: a wheel's rim, else a station's disc.
        const reach = (p) => {
          const wh = wheelAt(view, w.band, p);
          return wh ? { c: wh.c, r: wh.R } : { c: p, r: STATION_DISC * KM };
        };
        for (const l of [...view.tracks, ...view.lanes]) {
          if (l.group !== w.band || !w.lines.includes(l.select)) continue;
          // A split route's icons ride its rails, where the marks test holds them.
          if (view.tracks.some((t) => t.of === l.select)) continue;
          const [a0, a1] = [on(l.points[0]), on(l.points.at(-1))];
          if (a0 === a1) continue;
          const pts = a0 ? l.points : [...l.points].reverse();
          const { c, r } = reach(pts[0]);
          const own = new Set([l.select, ...(l.of ? [l.of] : [])]);
          const n = l.thin ? 1 : 2;
          const fits = (box) =>
            marks.every((m) => {
              if (m.own.some((s) => own.has(s))) return true;
              if (m.what.startsWith("icon") && [...own].some((s) => m.what.endsWith(` on ${s}`))) return true;
              return m.gap(box) >= clear;
            }) && labels.every((b) => boxGap(box, b) >= (b.sel && own.has(b.sel) ? 0 : clear));
          let found = null;
          // Along a level, upright or 45 degree run, `n` icons a crossing
          // step apart.
          const step = RAIL_MAP_GRAMMAR.crossing.step;
          for (let i = 1; i < pts.length && !found; i++) {
            const [p, q] = [pts[i - 1], pts[i]];
            const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
            if (dx && dy && Math.abs(Math.abs(dx) - Math.abs(dy)) > 1e-6) continue;
            const L = Math.hypot(dx, dy);
            const u = [dx / L, dy / L];
            const h = 9 * KM * (dx && dy ? Math.SQRT2 : 1);
            const len = 2 * h + (n - 1) * step;
            for (let t = 0; t + len <= L && !found; t += 2) {
              const boxes = Array.from({ length: n }, (_, j) => {
                const m = [p[0] + u[0] * (t + h + j * step), p[1] + u[1] * (t + h + j * step)];
                return { x0: m[0] - 9 * KM, x1: m[0] + 9 * KM, y0: m[1] - 9 * KM, y1: m[1] + 9 * KM };
              });
              if (boxes.some((box) => toBox(box, c) < r + clear)) continue;
              if (boxes.every(fits))
                found = { x0: Math.min(...boxes.map((b) => b.x0)), x1: Math.max(...boxes.map((b) => b.x1)) };
            }
          }
          if (!found) misses.add(`${w.id}: ${l.select} (${l.id ?? l.route}) has no room at z ${z}`);
          else if (l.dashed && (found.x0 < w.box.x || found.x1 > w.box.x + w.box.w))
            misses.add(`${w.id}: ${l.select} (${l.id}) has its room outside the window at z ${z}`);
        }
        // An act's line: its name and icons inside the window.
        for (const l of view.lanes) {
          if (l.group !== w.band || !l.dashed || !w.lines.includes(l.select)) continue;
          if (!on(l.points[0]) && !on(l.points.at(-1))) continue;
          // Inside this window, or another that holds the line.
          const inside = (p) =>
            windows.some(
              (v) =>
                v.lines.includes(l.select) &&
                p[0] >= v.box.x &&
                p[0] <= v.box.x + v.box.w &&
                p[1] >= v.box.y &&
                p[1] <= v.box.y + v.box.h,
            );
          if (l.label && !inside(l.labelAt)) misses.add(`${w.id}: ${l.id}'s name outside the window`);
          for (const i of view.icons ?? [])
            if (i.line === l.select && l.points.some((p) => p[1] === i.at[1]) && !inside(i.at))
              misses.add(`${w.id}: ${i.symbol} on ${l.id} outside the window`);
        }
      }
    }
    assert.deepEqual([...misses], []);
  });
}

// ── Every line state shows: used, unused and not read by Rails (Miles,
// 18 Dec 2026). Each family's not-counted rules, read from its live map,
// and how the shape draws each: dotted lines (a pattern on their part) or
// words on the outside block's dotted link. A rule that holds only while a
// vault is not served is left out. A vault's allocations and CoW's solvers
// are dotted by their shapes (standard section 4). ──
const { liquityNotCounted } = await import("../../lib/liquity-fork/rail-map-family.ts");
const { AAVE_NOT_COUNTED } = await import("../../lib/aave-v3/rail-map-family.ts");
const { COMPOUND_NOT_COUNTED } = await import("../../lib/compound-v3/rail-map-family.ts");
const { MORPHO_NOT_COUNTED } = await import("../../lib/morpho/rail-map-family.ts");
const { COW_NOT_COUNTED } = await import("../../lib/cow/rail-map.ts");

const MORPHO_DRAWN = { "flash-loans": "Flash loans", transfers: /^route:transfers$/ };
const COW_DRAWN = { "to-other-direct": "orders paying another address", "aave-v4": /^route:trade-aave:/ };
const NOT_COUNTED = {
  cdp: [
    liquityNotCounted({ staking: "LQTY staking" }),
    { surplus: /^route:claim:/, "stake-vote": "LQTY staking", pools: "pools", "dex-swaps": "DEX swaps" },
  ],
  pooled: [
    AAVE_NOT_COUNTED,
    {
      rewards: /^(lane:rewards:|station:trunk:rewards$)/,
      "as-liquidator": "liquidating others",
      "flash-loans": "Flash loans",
    },
  ],
  isolated: [
    COMPOUND_NOT_COUNTED,
    { rewards: /^(lane:rewards:|station:trunk:rewards$)/, "as-absorber": "Absorbing other accounts" },
  ],
  vaults: [MORPHO_NOT_COUNTED, MORPHO_DRAWN],
  morpho: [MORPHO_NOT_COUNTED, MORPHO_DRAWN],
  "lido-lend": [MORPHO_NOT_COUNTED, MORPHO_DRAWN],
  swaps: [COW_NOT_COUNTED, COW_DRAWN],
  cow: [COW_NOT_COUNTED, COW_DRAWN],
};
const SHAPE_DOTTED = [/^lane:allocation:/, /^station:trunk:solvers$/];
/** A third party whose acts Rails does not read draws its line dotted:
 *  Liquity's batch manager ("rate-delegate:batch", which the answer lists in
 *  not_counted while Rails stores no BatchUpdated per Trove), and any party
 *  the facts say Rails does not count. */
const PARTY_DOTTED = (view) => view.parties.filter((p) => !p.counted).map((p) => new RegExp(`^party:${p.id}$`));

for (const f of RAIL_SHAPE_FIXTURES) {
  const view = railShapeMap(f.facts);
  test(`${f.key}: its family's not-counted lines are dotted, and all three line states show`, () => {
    const [rules, drawn] = NOT_COUNTED[f.key];
    const lines = [...view.tracks, ...view.lanes];
    const words = f.facts.outside?.uncounted ?? "";
    const patterns = [];
    for (const [kind, rule] of Object.entries(rules)) {
      if (rule.when !== "always") continue;
      const d = drawn[kind];
      assert.ok(d, `${kind}: drawn on the shape`);
      if (typeof d === "string") assert.ok(words.includes(d), `${kind}: on the outside link ("${words}")`);
      else {
        patterns.push(d);
        // Where the shape draws a station for it (CoW's paths are per band).
        const hit = lines.filter((l) => d.test(l.select));
        if (kind !== "aave-v4" || view.stations.some((s) => s.select.startsWith("station:aave:")))
          assert.ok(hit.length > 0, `${kind}: a line for it`);
        for (const l of hit) assert.ok(l.dotted, `${kind}: ${l.select} dotted`);
      }
    }
    // Every dotted line is one of them.
    for (const l of lines.filter((x) => x.dotted))
      assert.ok(
        [...patterns, ...SHAPE_DOTTED, ...PARTY_DOTTED(view)].some((p) => p.test(l.select)),
        `${l.select}: dotted for a reason`,
      );
    // Each party Rails does not count is dotted, and only those.
    for (const pt of view.parties) {
      const l = view.lanes.find((x) => x.select === `party:${pt.id}`);
      assert.equal(!!l.dotted, !pt.counted, `${l.select}: dotted where not counted`);
    }
    for (const s of f.facts.sections)
      for (const band of s.bands)
        for (const pt of band.parties ?? []) {
          const sel = view.lanes.find((l) => l.select.startsWith("party:") && l.group === band.key && l.label);
          assert.ok(sel, `${band.key}: a party line`);
          if (!pt.counted)
            assert.ok(
              view.parties.some((x) => x.group === band.key && !x.counted),
              `${band.key}: ${pt.role} not counted, dotted`,
            );
        }
    // Used: coloured; unused: muted solid; not read: dotted.
    assert.ok(
      lines.some((l) => !l.dotted && l.look !== "idle"),
      "a used line",
    );
    assert.ok(
      lines.some((l) => !l.dotted && l.look === "idle"),
      "an unused line",
    );
    assert.ok(lines.some((l) => l.dotted) || words, "a line Rails does not read");
  });
}

test("a window's lit route lights the stations it reaches and its band's heading, so their names take full ink", () => {
  for (const f of RAIL_SHAPE_FIXTURES) {
    const layout = railShapeLayout(f.facts);
    for (const win of layout.windows) {
      const lights = railShapeLights(layout, win);
      for (const sel of win.lines) {
        const route = layout.view.tracks.find((t) => t.select === sel)?.of ?? sel;
        for (const st of layout.reaches[route] ?? [])
          assert.ok(lights(sel, st), `${f.key} ${win.id}: ${sel} leaves ${st} unlit`);
        // Its band's heading takes full ink with it; no other band's.
        assert.ok(lights(sel, `band:${win.band}`), `${f.key} ${win.id}: ${sel} leaves its band's head unlit`);
        for (const b of layout.view.bands)
          if (b.key !== win.band)
            assert.ok(!lights(sel, `band:${b.key}`), `${f.key} ${win.id}: ${sel} lights ${b.key}'s head`);
      }
      for (const st of win.stations) assert.ok(lights(st, `band:${win.band}`), `${f.key} ${win.id}: ${st}`);
    }
  }
  // Pooled: Supply lights the Supply holding, Borrow's Debt rail the Debt
  // holding, and the Debt holding is no part of Supply.
  const layout = railShapeLayout(RAIL_SHAPE_FIXTURES.find((f) => f.key === "pooled").facts);
  const lights = railShapeLights(
    layout,
    layout.windows.find((w) => w.id === "account:prime"),
  );
  assert.ok(lights("route:supply:prime", "station:supply:prime"));
  assert.ok(lights("route:borrow:prime:debt", "station:debt:prime"));
  assert.ok(!lights("route:supply:prime", "station:debt:prime"));
  // Borrow's Collateral rail lights the Supply holding, where the collateral
  // is held.
  assert.ok(lights("route:borrow:prime:collateral", "station:supply:prime"));
});

test("a route into an account's wheel, or either of its rails, lights the wheel it enters", () => {
  // Pooled: Supply and Borrow come into holdings inside the account's wheel.
  const pooled = railShapeLayout(RAIL_SHAPE_FIXTURES.find((f) => f.key === "pooled").facts);
  const lights = railShapeLights(
    pooled,
    pooled.windows.find((w) => w.id === "account:prime"),
  );
  for (const sel of [
    "route:supply:prime",
    "route:borrow:prime",
    "route:borrow:prime:collateral",
    "route:borrow:prime:debt",
  ])
    assert.ok(lights(sel, "station:account:prime"), `${sel} leaves the wheel unlit`);
  // Another market's wheel stays out.
  assert.ok(!lights("route:borrow:prime:collateral", "station:account:core"));
  // CDP: the Trove's wheel, as before.
  const cdp = railShapeLayout(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts);
  const win = cdp.windows.find((w) => w.stations.includes("station:position:weth"));
  const cdpLights = railShapeLights(cdp, win);
  for (const sel of ["route:borrow:weth:collateral", "route:borrow:weth:debt"])
    assert.ok(cdpLights(sel, "station:position:weth"), `${sel} leaves the Trove unlit`);
});

test("a press on the protocol's bar lights every line through it and the stations at their ends", () => {
  const cdp = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts);
  const lit = railOneLit(cdp, "protocol");
  for (const s of ["route:borrow:weth", "route:redeem", "route:borrow:weth:collateral", "station:position:weth"])
    assert.ok(lit.has(s), `${s} stays unlit`);
  // The wallet's line out of the map does not run through the bar.
  assert.ok(!lit.has("route:transfers"));
  assert.ok(!lit.has("holder"));
  // A map with no protocol's bar lights nothing for it.
  assert.equal(railOneLit({ ...cdp, wall: undefined }, "protocol").size, 0);
});

test("a pressed rail lights its side's strand on the shared stretches and mutes the other's; the shared stretch lights both", () => {
  let routes = 0;
  for (const f of RAIL_SHAPE_FIXTURES) {
    const layout = railShapeLayout(f.facts);
    const { tracks } = layout.view;
    for (const win of layout.windows) {
      const lights = railShapeLights(layout, win);
      for (const shared of new Set(tracks.filter((t) => t.of && win.lines.includes(t.select)).map((t) => t.of))) {
        const flush = tracks.filter((t) => t.select === shared);
        const rails = tracks.filter((t) => t.of === shared);
        assert.ok(flush.length >= 2, `${f.key} ${win.id}: ${shared} has its flush stretches`);
        assert.ok(rails.length > 1, `${f.key} ${win.id}: ${shared} splits`);
        for (const t of flush) {
          assert.ok(t.sided, `${f.key} ${t.route}: sided`);
          assert.ok(t.strands.length > 1, `${f.key} ${t.route}: both strands`);
        }
        const sides = flush[0].strands.map((s) => s.side);
        for (const side of sides) assert.ok(lights(shared, `${shared}#${side}`), `${f.key} ${shared}: ${side} unlit`);
        for (const rail of rails) {
          const own = rail.strands[0].side;
          assert.ok(lights(rail.select, shared), `${f.key} ${rail.select}: its shared stretch unlit`);
          for (const side of sides)
            assert.equal(
              lights(rail.select, `${shared}#${side}`),
              side === own,
              `${f.key} ${win.id}: ${rail.select} on ${shared}'s ${side} strand`,
            );
        }
        routes++;
      }
    }
  }
  assert.ok(routes > 0, "a split route in a window");
});

// The pooled lending shape as the standard's section 4.2 has it (Miles, 19
// Dec 2026): collateral on Borrow's Collateral rail, repay with aTokens on
// the debt side, two interest lines, the reserve factor, the liquidation
// from under the wheel.
const pooledView = () => railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "pooled").facts);
const iconsOn = (view, sel) => view.icons.filter((i) => i.select === sel).map((i) => i.symbol || `+${i.more}`);

test("pooled lending: where the account owes, a reserve supplied as collateral rides Borrow's Collateral rail; one with collateral off, Supply; with no debt, Supply", () => {
  const view = pooledView();
  assert.deepEqual(iconsOn(view, "route:supply:core"), ["WBTC"]);
  assert.deepEqual(iconsOn(view, "route:borrow:core:collateral"), ["WETH", "wstETH", "+2"]);
  assert.deepEqual(iconsOn(view, "route:borrow:core:debt"), ["USDC"]);
  // Prime: supplied with no debt, so on Supply; Borrow unused.
  assert.deepEqual(iconsOn(view, "route:supply:prime"), ["wstETH"]);
  assert.deepEqual(iconsOn(view, "route:borrow:prime:collateral"), []);
  const look = (sel) => view.tracks.find((t) => t.select === sel).look;
  assert.equal(look("route:supply:prime"), "own");
  assert.equal(look("route:borrow:prime:collateral"), "idle");
  assert.equal(look("route:borrow:prime:debt"), "idle");
});

test("pooled lending: a debt stands on lit collateral, and the blue strand runs unbroken from the wallet into the wheel", () => {
  const view = pooledView();
  const tracks = (sel) => view.tracks.filter((t) => t.select === sel);
  assert.equal(tracks("route:borrow:core:debt")[0].look, "own");
  assert.equal(tracks("route:borrow:core:collateral")[0].look, "own");
  // Every stretch of Borrow carrying the collateral strand is lit.
  for (const t of view.tracks.filter((t) => /^borrow:core(:joined|:collateral)?$/.test(t.route)))
    assert.equal(t.look, "own", t.route);
});

test("pooled lending: repay with aTokens runs into Debt from the supply, named over Debt's row, drawn muted when unused", () => {
  const view = pooledView();
  const u = (b) => view.tracks.find((t) => t.select === `route:repay-atokens:${b}`);
  assert.equal(u("core").look, "own");
  assert.ok(u("prime"), "drawn where the wallet never used it");
  assert.equal(u("prime").look, "idle");
  for (const b of ["core", "prime"]) {
    const word = view.texts.find((t) => t.select === `route:repay-atokens:${b}`);
    // Debt's row: where Borrow, which carries it, leaves the wallet.
    const row = view.tracks.find((t) => t.select === `route:borrow:${b}` && t.route.endsWith(":joined")).points[0][1];
    const acc = view.stations.find((x) => x.select === `station:account:${b}`);
    // Over the Debt holding's row, under the wheel's centre's row's top:
    // on the debt side of the loop.
    assert.ok(word.at[1] < row, `${b}: over Debt's row`);
    assert.ok(row - word.at[1] < 80, `${b}: next to Debt's row`);
    assert.ok(word.at[1] > acc.at[1] - RAIL_MAP_GRAMMAR.wheel.r, `${b}: on the debt side of the loop`);
    assert.equal(word.anchor, "end");
  }
});

test("pooled lending: the interest the debt owes and the interest earned are two lines; the reserve factor runs to the treasury", () => {
  const view = pooledView();
  const lane = (id) => view.lanes.find((l) => l.select === `lane:${id}:core`);
  const owed = lane("interest");
  const earned = lane("interest-earned");
  const suppliers = view.stations.find((x) => x.select === "station:suppliers:core");
  const split = view.stations.find((x) => x.select === "station:split:core");
  const acc = view.stations.find((x) => x.select === "station:account:core");
  assert.equal(owed.label, "Interest charged");
  assert.equal(earned.label, "Interest earned");
  assert.ok(owed.thin && earned.thin);
  // Owed: out of the wheel to the split. Earned: from the suppliers into the
  // wheel, on a row over the owed line's, sharing no point with it.
  const inWheel = (p) => Math.hypot(p[0] - acc.at[0], p[1] - acc.at[1]) <= RAIL_MAP_GRAMMAR.wheel.r + 0.5;
  assert.ok(inWheel(owed.points[0]) && owed.points.at(-1).join() === split.at.join());
  assert.ok(earned.points[0].join() === suppliers.at.join() && inWheel(earned.points.at(-1)));
  const key = (p) => p.join();
  assert.ok(!owed.points.some((p) => earned.points.map(key).includes(key(p))), "apart");
  assert.ok(suppliers.at[1] < split.at[1] && suppliers.at[0] === split.at[0], "the suppliers over the split");
  assert.equal(suppliers.label, "Suppliers");
  // The split on up to the suppliers and on to the treasury, the reserve factor.
  const up = lane("to-suppliers");
  assert.deepEqual([up.points[0], up.points.at(-1)], [split.at, suppliers.at]);
  const rf = lane("reserve-factor");
  const treasury = view.stations.find((x) => x.select === "station:trunk:treasury");
  assert.equal(rf.label, "Reserve factor");
  assert.deepEqual(rf.points[0], split.at);
  assert.equal(rf.points.at(-1)[0], treasury.at[0]);
});

test("line words: a band's word names its line, and a line with no word keeps the shape's name", () => {
  const fx = RAIL_SHAPE_FIXTURES.find((f) => f.key === "pooled").facts;
  const s = fx.sections[0];
  const plain = RAIL_SHAPE_TEMPLATES.pooled(s.bands[0], s);
  const lines = {
    "tap:liquidator:supply": "liquidation",
    "tap:liquidator:debt": "liquidation",
    "flow:interest": "borrow interest",
    "route:repay-atokens": "repayWithATokens",
    "rail:borrow:debt": "Borrowed",
    "party:Credit delegate": "Delegatee",
  };
  const worded = RAIL_SHAPE_TEMPLATES.pooled({ ...s.bands[0], lines }, s);
  assert.deepEqual(
    worded.taps.map((t) => t.label),
    ["liquidation", "liquidation"],
  );
  const flow = (tpl, id) => tpl.flows.find((f) => f.id === id).label;
  assert.equal(flow(worded, "interest"), "borrow interest");
  assert.equal(flow(worded, "reserve-factor"), flow(plain, "reserve-factor"));
  assert.equal(worded.routes.find((r) => r.kind === "repay-atokens").label, "repayWithATokens");
  assert.deepEqual(worded.routes.find((r) => r.kind === "borrow").rails, {
    collateral: "Collateral",
    debt: "Borrowed",
  });
  assert.equal(worded.parties[0].label, "Delegatee");
  // Absent words, the template as written.
  assert.deepEqual(
    plain.taps.map((t) => t.label),
    ["Seized", "Repaid"],
  );
  assert.equal(flow(plain, "interest"), "Interest charged");
  // The wheel's one line carries the shared word once.
  const view = railShapeMap({
    ...fx,
    sections: [{ ...s, bands: s.bands.map((b) => ({ ...b, lines })) }],
  });
  const tap = view.lanes.find((l) => l.id.startsWith("tap:liquidator:") && l.group === "core");
  assert.equal(tap.label, "liquidation");
  // A CDP band's word for its offset flow and its service act.
  const cdp = RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts.sections[0];
  const c = RAIL_SHAPE_TEMPLATES.cdp(
    { ...cdp.bands[0], lines: { "flow:offset": "offsets", "service:reserve:act": "gas comp" } },
    cdp,
  );
  assert.equal(flow(c, "offset"), "offsets");
  assert.equal(c.services[0].act.label, "gas comp");
  assert.equal(RAIL_SHAPE_TEMPLATES.cdp(cdp.bands[0], cdp).services[0].act.label, "Gas compensation");
});

test("pooled lending: the liquidation's line comes into the wheel once, from under it, on the collateral's side", () => {
  const view = pooledView();
  const rim = RAIL_MAP_GRAMMAR.wheel.r + 2 * RAIL_MAP_GRAMMAR.station.ring + RAIL_MAP_GRAMMAR.station.r;
  for (const b of ["core", "prime"]) {
    const acc = view.stations.find((x) => x.select === `station:account:${b}`);
    const taps = view.lanes.filter((l) => l.id.startsWith(`tap:liquidator:`) && l.group === b);
    assert.equal(taps.length, 1, `${b}: one line`);
    const pts = taps[0].points;
    const end = pts[0].join() === acc.at.join() ? pts[1] : pts.at(-2);
    assert.ok(end[1] > acc.at[1] + rim, `${b}: from under the rim`);
    // The Borrow route, which carries the collateral, comes in under the
    // centre too.
    const borrow = view.tracks.find((t) => t.route === `borrow:${b}`);
    assert.ok(borrow.points.at(-2)[1] > acc.at[1]);
    assert.equal(taps[0].label, "Seized and repaid");
  }
  // Its name over its row, as every line's.
  const hit = view.lanes.find((l) => l.select === "hit:liquidator:core" && l.id.startsWith("tap:"));
  assert.ok(hit.labelAt[1] < hit.points[1][1]);
});

// ── One centre line per side of a station (Miles, 19 Dec 2026) ──
// The names west of a station (or wheel) stand centred on one upright axis
// and those east of it on another, each inside its line's stretch; a name
// leaves its column only where its stretch is too short to hold it there.
/** Each named line's name in band `band` of `view`, by text: its centre
 *  and anchor. */
function namesIn(view, band) {
  const out = new Map();
  for (const t of view.texts) if (t.group === band && t.near) out.set(t.text, { x: t.at[0], anchor: t.anchor });
  for (const l of view.lanes)
    if (l.group === band && l.label && l.labelNear) out.set(l.label, { x: l.labelAt[0], anchor: l.anchor ?? "start" });
  return out;
}

test("cdp: the Trove's names west of the wheel share one centre, and those east of it another", () => {
  const { view, windows } = railShapeLayout(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts);
  const names = namesIn(view, "weth");
  const west = ["Settings", "Collateral", "Debt", "Delegate", "Batch manager", "Liquidation reserve"];
  for (const t of west) assert.equal(names.get(t)?.anchor, "middle", `${t}: centred`);
  const axis = names.get("Collateral").x;
  for (const t of west) assert.equal(names.get(t).x, axis, `${t}: on the west axis`);
  // Between the rails' bends, west of the wheel.
  const rail = view.tracks.find((t) => t.select === "route:borrow:weth:collateral");
  assert.ok(axis > rail.points[2][0] && axis < rail.points[3][0], "on the rails' straight run");
  const east = ["Redeemed", "Interest", "Liquidations", "Surplus"];
  for (const t of east) assert.equal(names.get(t)?.anchor, "middle", `${t}: centred`);
  const eastAxis = names.get("Interest").x;
  for (const t of east) assert.equal(names.get(t).x, eastAxis, `${t}: on the east axis`);
  assert.ok(eastAxis > axis);
  // The longest stands as near the axis as the window's east edge lets it.
  const win = windows.find((w) => w.band === "weth" && w.stations.some((s) => s.includes("position")));
  const long = names.get("Collateral compensation");
  assert.equal(long.anchor, "middle");
  assert.ok(
    long.x <= eastAxis && railShapeFits(win.box, [long.x, win.box.y + 40], "middle", "Collateral compensation"),
  );
});

test("pooled lending: the position's names west of the wheel share one centre, and those east of it another", () => {
  const { view } = railShapeLayout(RAIL_SHAPE_FIXTURES.find((f) => f.key === "pooled").facts);
  const names = namesIn(view, "prime");
  const west = ["Settings", "Supply", "Collateral", "Debt", "Credit delegate"];
  const east = ["Interest earned", "Interest charged", "Rewards", "Seized and repaid"];
  for (const side of [west, east]) {
    for (const t of side) assert.equal(names.get(t)?.anchor, "middle", `${t}: centred`);
    const axis = names.get(side[0]).x;
    for (const t of side) assert.equal(names.get(t).x, axis, `${t}: on its side's axis`);
  }
  assert.ok(names.get(east[0]).x > names.get(west[0]).x);
});

// ── A joined account's wheel carries no station names (Miles, 21 Dec 2026) ──
test("pooled lending: the account's wheel draws no station names; its holdings keep theirs as titles", () => {
  const { view } = railShapeLayout(RAIL_SHAPE_FIXTURES.find((f) => f.key === "pooled").facts);
  for (const b of ["core", "prime"]) {
    for (const [id, label] of [
      ["supply", "Supply"],
      ["debt", "Debt"],
    ]) {
      const st = view.stations.find((s) => s.select === `station:${id}:${b}`);
      assert.ok(st, `${b}: ${id} stands`);
      assert.equal(st.label, "", `${b}: ${id} draws no name`);
      assert.ok(!st.name, `${b}: ${id} has no name to place`);
      assert.equal(st.title, label, `${b}: ${id} keeps its label as its title`);
    }
    // The lines entering the wheel name its holdings.
    const names = namesIn(view, b);
    assert.ok(names.has("Supply") && names.has("Debt"), `${b}: Supply route and Debt rail named`);
  }
  // A one-holding wheel keeps its name, inside its hoop: the Trove.
  const cdp = railShapeLayout(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts).view;
  assert.ok(cdp.stations.some((s) => s.select === "station:position:weth" && s.label && s.inside));
});

// ── A wheel carries one name, inside its hoop at the centre, and stays on
// (Miles, 21 Dec 2026) ──
/** The middle of a wheel's stops, where the drawing centres its hoop. */
const hubOf = (s) => {
  const pts = s.stops ?? [s.at];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

test("a wheel carries its one name at its centre: Liquity's Trove, an Aave market's Position", () => {
  const cdp = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts);
  const trove = cdp.stations.find((s) => s.select === "station:position:weth");
  assert.ok(trove.wheel && trove.inside, "the Trove's wheel names itself inside");
  assert.equal(trove.label, "Trove");
  assert.equal(trove.name, undefined, "no name outside the hoop");
  assert.deepEqual(trove.at, hubOf(trove), "at the hoop's centre");

  const pooled = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "pooled").facts);
  for (const b of ["core", "prime"]) {
    const acc = pooled.stations.find((s) => s.select === `station:account:${b}`);
    assert.ok(acc.wheel && acc.inside, `${b}: the market's wheel names itself inside`);
    assert.equal(acc.label, "Position", `${b}: in the template's word`);
    assert.deepEqual(acc.at, hubOf(acc), `${b}: at the hoop's centre`);
    // Neither holding draws a name: the lines entering name them.
    for (const id of ["supply", "debt"]) {
      const st = pooled.stations.find((s) => s.select === `station:${id}:${b}`);
      assert.equal(st.label, "", `${b}: ${id} draws no name`);
    }
    const shown = pooled.stations.filter((s) => s.group === b && s.label).map((s) => s.label);
    assert.ok(!shown.includes("Supply") && !shown.includes("Debt"), `${b}: no Supply or Debt station name`);
  }
  // The band's word names it: Aave's from its strings file.
  const f = RAIL_SHAPE_FIXTURES.find((x) => x.key === "pooled").facts;
  const worded = railShapeMap({
    ...f,
    sections: f.sections.map((sec) => ({
      ...sec,
      bands: sec.bands.map((b) => ({ ...b, words: { account: "Holding" } })),
    })),
  });
  assert.equal(worded.stations.find((s) => s.select === "station:account:core").label, "Holding");
  // A joined wheel with no word carries no name: the isolated markets'.
  const iso = railShapeMap(RAIL_SHAPE_FIXTURES.find((x) => x.key === "isolated").facts);
  const acc = iso.stations.find((s) => s.select === "station:account:cusdcv3");
  assert.ok(acc.wheel && !acc.label && !acc.inside);
});

test("a wheel and its name stay at full ink whatever is pressed or hovered", () => {
  // The veil's over copy shows what carries `data-one-keep`, as the open
  // sheet's fade of the words skips it; the wheel's hoop and its name carry it.
  const focus = /const FOCUS =\s*"([^"]*)"/.exec(DRAWING)[1];
  assert.match(focus, /\[data-one-keep\]/);
  assert.match(
    DRAWING,
    /\[data-one-open\] :is\(\[data-one-text\], \[data-one-icon-stop\]\):not\(\[data-on\]\):not\(\[data-one-keep\]\)/,
  );
  assert.match(DRAWING, /data-one-wheel="" data-one-keep=""/);
  assert.match(DRAWING, /data-one-keep=""\s+data-one-text=""\s+data-one-inside=""/);
});

test("a wheel's press is named as the template gives it: the Trove's with its branch, Aave's position with no asset", () => {
  const press = (key, sel) =>
    railShapeMap(RAIL_SHAPE_FIXTURES.find((x) => x.key === key).facts).stations.find((s) => s.select === sel).press;
  assert.equal(press("cdp", "station:position:weth"), "Show the whole WETH Trove");
  assert.equal(press("cdp", "station:position:wsteth"), "Show the whole wstETH Trove");
  assert.equal(press("pooled", "station:account:core"), "Show the whole position");
  // The drawing reads `press` as given, with no band symbol after it.
  assert.match(DRAWING, /s\.press \? tab\(s\.select, s\.press, true\)/);
  assert.match(DRAWING, /"aria-label": nameOf\(view, s, title, whole\)/);
});

test("a part on a band of several reserves is named in the template's words and its market; a single-asset band keeps its symbol", () => {
  // An Aave market: its symbol is its first reserve's, so no part names it;
  // each names its market.
  const facts = structuredClone(RAIL_SHAPE_FIXTURES.find((x) => x.key === "pooled").facts);
  for (const s of facts.sections) for (const b of s.bands) b.multi = `${b.name} market`;
  const pooled = railShapeMap(facts);
  assert.ok(pooled.bands.filter((b) => b.symbol).every((b) => b.multi));
  const title = (sel) => pooled.tracks.find((t) => t.select === sel && t.title)?.title;
  const pooledName = (sel) => nameOf(pooled, sel, title(sel));
  assert.equal(pooledName("route:supply:core"), "Supply, Core market");
  assert.equal(pooledName("route:borrow:core"), "Borrow, Core market");
  assert.equal(pooledName("route:borrow:core:collateral"), "Borrow collateral, Core market");
  assert.equal(pooledName("route:borrow:core:debt"), "Borrow debt, Core market");
  assert.equal(pooledName("route:repay-atokens:core"), "Repay with aTokens, Core market");
  assert.equal(pooledName("lane:rewards:prime"), "Rewards, Prime market");
  assert.equal(nameOf(pooled, "station:split:core", "Interest split"), "Interest split, Core market");
  assert.equal(nameOf(pooled, "station:supply:prime", "Supply"), "Supply, Prime market");
  // A wheel's press keeps the template's words and takes the market.
  const press = pooled.stations.find((s) => s.select === "station:account:prime").press;
  assert.equal(nameOf(pooled, "station:account:prime", press, true), "Show the whole position, Prime market");
  // With no title the select's words stand, the market in place of the key.
  assert.equal(nameOf(pooled, "route:supply:core"), "Supply, Core market");
  // A Liquity branch: one asset, its symbol after the name, its tracks
  // with no title of their own, its wheel's press as given.
  const cdp = railShapeMap(RAIL_SHAPE_FIXTURES.find((x) => x.key === "cdp").facts);
  assert.ok(cdp.bands.every((b) => !b.multi));
  assert.ok(cdp.tracks.every((t) => t.title == null));
  assert.equal(nameOf(cdp, "route:borrow:weth"), "Borrow, WETH");
  assert.equal(nameOf(cdp, "route:borrow:weth:collateral"), "Borrow, WETH, collateral");
  assert.equal(nameOf(cdp, "station:split:weth", "Interest split"), "Interest split, WETH");
  assert.equal(nameOf(cdp, "station:position:weth", "Show the whole WETH Trove", true), "Show the whole WETH Trove");
  // The Aave facts name the market as the page does; the drawing reads a
  // track's title.
  assert.match(AAVE_FACTS_SRC, /name: m\.name,[^]*?multi: `\$\{m\.name\} market`,/);
  assert.match(DRAWING, /hit\(t\.points, t\.select, t\.title\)/);
});

test("on a still what is out of focus fades behind one veil, by one property in one transition", () => {
  const veil = /export const VEIL_CSS = \[([\s\S]*?)\]\.join/.exec(DRAWING)[1];
  // Every rule of the veil sets opacity and nothing else: no recolour of a
  // stroke, fill, colour, border, background or visibility.
  const decls = [...veil.matchAll(/\{ ([^}]*) \}/g)].map((m) => m[1]);
  assert.ok(decls.length >= 4);
  for (const d of decls) assert.match(d, /^opacity: [^;]+;$/);
  // The veil's strength is one custom property, on both canvases.
  assert.match(veil, /opacity: var\(--one-veil\)/);
  assert.match(DRAWING, /\[--one-veil:0\.\d+\] dark:\[--one-veil:0\.\d+\]/);
  // The ease: opacity alone, the same for the veil and every part, and none
  // under reduced motion.
  const ease = /const previewEase = [\s\S]*?\n\};/.exec(DRAWING)[0];
  assert.match(ease, /transition: opacity \$\{PREVIEW_MS\}ms ease;/);
  assert.doesNotMatch(ease, /stroke|fill|border-color|background|visibility|filter|box-shadow/);
  assert.match(ease, /prefers-reduced-motion: reduce\) \{ \$\{on\} \{ transition: none; \}/);
  // Only a still asked to veil (`veil`, a first view's window) draws the
  // over copy; a strip keeps the solid recolour (`MUTE_CSS`), never on a
  // veiled still.
  assert.match(DRAWING, /const veiled = veil === true;/);
  assert.match(DRAWING, /"\[data-one-still\]:not\(\[data-one-veiled\]\)\[data-selecting\] \[data-one-part\]/);
  assert.match(DRAWING, /STILL_CSS = \[[\s\S]*?MUTE_CSS,\s*VEIL_CSS,/);
  assert.match(WINDOW_SRC, /bright=\{\[win\.band\]\}\s*veil\s/);
  // The over copy draws the veil and takes no press.
  assert.match(DRAWING, /aria-hidden="true" inert data-one-over=""/);
  assert.match(DRAWING, /<g data-one-veil="">/);
});

test("on a still the protocol's bar and the wallet's bar press and take Tab", () => {
  assert.match(DRAWING, /part\("protocol"\)/);
  assert.match(DRAWING, /hit: tab\("protocol"/);
  assert.match(DRAWING, /still\s*\?\s*tab\(\s*"holder"/);
});

test("on a still both bars stay at full ink above the veil, at rest and under any press or hover", () => {
  // Each bar is a direct child of the drawing carrying `data-one-keep`, so
  // the over copy shows it at rest and under any press, hover or focus.
  const focus = /const FOCUS =\s*"([^"]*)"/.exec(DRAWING)[1];
  assert.match(focus, /\[data-one-keep\]/);
  assert.match(DRAWING, /data-one-wall=""\s+data-one-keep=""/);
  assert.match(DRAWING, /data-one-hub="" data-one-holder-bar="" data-one-keep=""/);
  // Only a still that selects nothing hides the whole over copy; a bar is
  // never hidden in it otherwise.
  const veil = /export const VEIL_CSS = \[([\s\S]*?)\]\.join/.exec(DRAWING)[1];
  assert.doesNotMatch(veil, /data-one-wall|data-one-holder-bar/);
  // A focused line still draws over the protocol's bar, and the address's
  // bar after the stations.
  const order = (t) => DRAWING.indexOf(t);
  assert.ok(order("{view.wall && (") < order("{/* The stations, as on the Tube map"));
  assert.ok(order("{view.lanes.map((l) => {") < order("{view.wall && ("));
});

test("on a still each part takes one Tab stop: a party's symbol over its line's word, a line over its icons", () => {
  assert.match(
    DRAWING,
    /const once = \(sel: string, other: ReadonlySet<string>\) => \(still && other\.has\(sel\) \? pointer\(sel\) : press\(sel\)\);/,
  );
  assert.match(DRAWING, /\{\.\.\.once\(l\.select, symbolled\)\}/);
  assert.match(DRAWING, /\{\.\.\.once\(i\.select, lined\)\}/);
  // The twin keeps its press for the pointer and is hidden from a screen reader.
  assert.match(
    DRAWING,
    /const pointer = \(sel: string\) => \(\{ "data-one-select": sel, "aria-hidden": "true" as const \}\);/,
  );
});
