// The rail map shapes (ui-jobs 1072, rails-ops standards/rail-map-shapes.md):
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
// set in stone whatever the wallet did; each window holding its station, the
// lines that meet it and their names.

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
const { railShapeTrunkOrder } = await import("../../lib/shared/rail-map/shapes/frame.ts");
const { RAIL_SHAPE_FIXTURES } = await import("../../lib/shared/rail-map/shapes/fixtures/index.ts");
const { railShapeTimelineBox, railShapeTimelineHref, railShapeTitle } = await import(
  "../../lib/shared/rail-map/shapes/timeline.ts"
);
const { RAIL_MAP_GRAMMAR } = await import("../../lib/shared/rail-map-grammar.ts");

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
        assert.equal(new Set(st.map((x) => (x.stops ?? [x.at])[0][0])).size, 1, `${band.key}: one column`);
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

  test(`${f.key}: every act is met by its actor's line on the station it took from`, () => {
    for (const s of f.facts.sections)
      for (const band of s.bands)
        for (const a of band.acts ?? []) {
          const sel = `hit:${a.actor}:${band.key}`;
          const tpl = RAIL_SHAPE_TEMPLATES[s.shape](band, s);
          const trunk = tpl.actors[a.actor];
          const tx = view.stations.find((x) => x.select === `station:trunk:${trunk}`).at[0];
          const st = view.stations.find((x) => x.select === `station:${a.station}:${band.key}`);
          const nodes = new Set((st.stops ?? [st.at]).map((p) => p.join(",")));
          const taps = view.lanes.filter((l) => l.select === sel && l.id.startsWith("tap:"));
          assert.ok(
            taps.some((l) => l.points.some((p) => p[0] === tx) && l.points.some((p) => nodes.has(p.join(",")))),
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
          assert.deepEqual(l.points[l.points.length - 1], (st.stops ?? [st.at])[0], `${sel}: into the station`);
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
  const ics = view.icons.filter((i) => i.select === "route:supply:core");
  assert.deepEqual(
    ics.map((i) => i.symbol || `+${i.more}`),
    ["WETH", "wstETH", "+2"],
  );
  assert.match(ics[2].words, /USDC, WBTC/);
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
  const flush = both.find((t) => t.points.at(-1).join(",") === node.join(","));
  const joined = both.find((t) => t !== flush);
  assert.equal(node[0] - flush.points[0][0], S.flush, "a short stretch out of the station");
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
  // A redeemer's take, on its line to Redemptions.
  const red = icon(cdp, "hit:redeemer:weth", "WETH");
  const redX = cdp.stations.find((s) => s.select === "station:trunk:redemptions").at[0];
  assert.ok(red && !red.small && red.at[0] < redX && redX - red.at[0] < 40);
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
  const acc = view.stations.find((x) => x.select === "station:account:core");
  assert.deepEqual(acc.stops, [(sup.stops ?? [sup.at])[0], (debt.stops ?? [debt.at])[0]]);
  const borrow = view.tracks.find((t) => t.route === "borrow:core");
  assert.deepEqual(
    borrow.strands.map((s) => s.side),
    ["collateral", "debt"],
  );
  assert.equal(borrow.points[borrow.points.length - 1][1], debt.at[1]);
  assert.ok(view.parties.some((p) => p.station === "station:debt:core" && p.role === "Credit delegate"));
});

test("isolated markets: collateral between Supply and Debt, joined to Debt; Supply alone", () => {
  const view = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "isolated").facts);
  const y = (id) => view.stations.find((x) => x.select === `station:${id}:cusdcv3`).at[1];
  assert.ok(y("supply") < y("coll-weth") && y("coll-weth") < y("coll-wsteth") && y("coll-wsteth") < y("debt"));
  const acc = view.stations.find((x) => x.select === "station:account:cusdcv3");
  assert.equal(acc.stops.length, 3);
  assert.ok(!acc.stops.some((p) => p[1] === y("supply")));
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

test("CDP: a third party is a symbol after the position's name; the rate rides the settings line", () => {
  const view = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts);
  const p = view.parties.find((x) => x.station === "station:position:weth");
  assert.equal(p.role, "Rate delegate");
  assert.equal(p.n, undefined);
  assert.ok(view.lanes.some((l) => l.select === "setting:position:weth"));
  const st = view.stations.find((x) => x.select === "station:position:weth");
  assert.equal(st.symbols, "after");
  assert.equal(st.name.align, "end");
  // The unused branch is greyed, every mechanic drawn muted.
  const reth = view.bands.find((b) => b.key === "reth");
  assert.equal(reth.used, false);
  assert.ok(view.lanes.filter((l) => l.group === "reth").every((l) => l.look === "idle"));
});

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

  test(`${f.key}: a window per position, each with its own pills a set gap apart`, () => {
    const want = f.facts.sections.flatMap((s) =>
      s.bands.flatMap((b) => (RAIL_SHAPE_TEMPLATES[s.shape](b, s).positions ?? []).map((p) => `${p.id}:${b.key}`)),
    );
    assert.deepEqual(
      windows.map((w) => w.id),
      want,
    );
    const W = RAIL_MAP_GRAMMAR.window;
    for (const w of windows) {
      assert.ok(
        wallet.pills.some((p) => p.window === w.id && p.y === w.box.y && p.h === w.box.h),
        `${w.id}: a wallet pill`,
      );
      assert.ok(
        view.wall.segments.some((g) => g.y === w.box.y && g.h === w.box.h && g.chain && !g.bare),
        `${w.id}: a protocol pill, its mark and the chain's`,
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

  test(`${f.key}: each window holds its stations, the bars and the lines that meet them`, () => {
    const inside = (b, p) => p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h;
    const barE = view.hub.bar.x + view.hub.bar.w;
    for (const w of windows) {
      const b = w.box;
      assert.ok(b.x <= view.hub.bar.x && b.x + b.w >= view.wall.box.x + view.wall.box.w, `${w.id}: both bars`);
      const st = w.stations.map((sel) => view.stations.find((x) => x.select === sel));
      const nodes = st.flatMap((x) => x.stops ?? [x.at]);
      for (const p of nodes) assert.ok(inside(b, p), `${w.id}: its station at ${p}`);
      const keys = new Set(nodes.map((p) => p.join(",")));
      // The mechanics side: east of its stations' last node.
      const M = Math.max(...nodes.map((p) => p[0])) + RAIL_MAP_GRAMMAR.station.r;
      const lines = [...view.tracks.map((t) => ({ ...t, track: true })), ...view.lanes].filter(
        (l) => l.group === w.band && w.lines.includes(l.select),
      );
      assert.ok(lines.length > 0, `${w.id}: some line`);
      for (const l of lines) {
        const pts = l.points;
        const a = keys.has(pts[0].join(","));
        const z = keys.has(pts.at(-1).join(","));
        const fromBar = pts[0][0] === barE || pts.at(-1)[0] === barE;
        if (!a && !z && !fromBar && !l.track) continue; // another station's line under a shared select
        if (a !== z) {
          // From its station until it passes to the mechanics side.
          for (const p of a ? pts : [...pts].reverse()) {
            if (p[0] > M) break;
            assert.ok(inside(b, p), `${w.id}: ${l.select} at ${p}`);
          }
          continue;
        }
        for (const p of pts) assert.ok(inside(b, p), `${w.id}: ${l.select} at ${p}`);
      }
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

const { railShapeFits } = await import("../../lib/shared/rail-map/shapes/frame.ts");

for (const f of RAIL_SHAPE_FIXTURES) {
  const { view, windows } = railShapeLayout(f.facts);

  test(`${f.key}: each window names every line it holds, inside it, and its band's first holds the band's name`, () => {
    // The lines a shape leaves unnamed: flows and actors' lines with no
    // label in the template.
    const unnamed = new Set();
    for (const s of f.facts.sections)
      for (const band of s.bands) {
        const tpl = RAIL_SHAPE_TEMPLATES[s.shape](band, s);
        for (const fl of tpl.flows) if (!fl.label) unnamed.add(`${fl.id}:${band.key}`);
        for (const t of tpl.taps) if (!t.label) unnamed.add(`tap:${t.actor}:${t.slot}:${band.key}`);
      }
    const named = (select) => view.texts.filter((t) => t.select === select);
    const seenBand = new Set();
    for (const w of windows) {
      const st = w.stations.map((sel) => view.stations.find((x) => x.select === sel));
      const keys = new Set(st.flatMap((x) => x.stops ?? [x.at]).map((p) => p.join(",")));
      const meets = (l) => keys.has(l.points[0].join(",")) || keys.has(l.points.at(-1).join(","));
      // Each flow meeting its stations: its caption, or a name the window
      // placed, wholly inside.
      for (const l of view.lanes) {
        if (l.group !== w.band || !meets(l) || unnamed.has(l.id)) continue;
        const ok =
          (l.label && railShapeFits(w.box, l.labelAt, l.anchor ?? "start", l.label)) ||
          named(l.select).some((t) => railShapeFits(w.box, t.at, t.anchor, t.text));
        assert.ok(ok, `${w.id}: ${l.id} named inside`);
      }
      // Each route the window holds: every name it carries, wholly inside.
      for (const t of view.tracks) {
        if (t.group !== w.band || !w.lines.includes(t.select)) continue;
        for (const x of named(t.select))
          assert.ok(railShapeFits(w.box, x.at, x.anchor, x.text), `${w.id}: "${x.text}" inside`);
      }
      // The band's name in its first window: its icon and name.
      if (!seenBand.has(w.band)) {
        seenBand.add(w.band);
        const b = view.bands.find((x) => x.key === w.band);
        const name = b.title ?? b.symbol;
        assert.ok(railShapeFits(w.box, [b.head[0], b.head[1] + 8], "start", `MM ${name}`), `${w.id}: ${name}`);
      }
    }
  });
}
