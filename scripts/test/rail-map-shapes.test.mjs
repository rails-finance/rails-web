// The rail map shapes (ui-jobs 1072, rails-ops standards/rail-map-shapes.md):
// each fixture's facts through its shape layout, checked for the standard's
// invariants: no coordinate in the facts, each band's stations in slot
// order, the trunks in rule 9's east order, every act met by its actor's
// trunk on the station it took from, holdings checked together joined,
// Borrow one route of two strands, no count anywhere on the map, each used
// route's assets on its strands just east of the protocol bar, each line's
// sheet leading to the filtered timeline.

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

const { railShapeMap, RAIL_SHAPE_TEMPLATES } = await import("../../lib/shared/rail-map/shapes/index.ts");
const { railShapeTrunkOrder } = await import("../../lib/shared/rail-map/shapes/frame.ts");
const { RAIL_SHAPE_FIXTURES } = await import("../../lib/shared/rail-map/shapes/fixtures/index.ts");
const { railShapeTimelineBox, railShapeTimelineHref } = await import("../../lib/shared/rail-map/shapes/timeline.ts");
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

  test(`${f.key}: the wallet is a column of circles with the protocol bar between it and the bands`, () => {
    const routes = view.tracks.filter((t) => t.pill || t.route === "transfers");
    assert.ok(view.hub.circles.length >= routes.length - 1);
    const west = Math.min(...view.bands.map((b) => b.box.x));
    assert.ok(view.wall && view.wall.box.x + view.wall.box.w < west && view.wall.box.x > view.hub.at[0]);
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
      for (const band of s.bands)
        for (const r of band.routes) {
          const sel = `route:${r.kind}:${band.key}`;
          const ics = (view.icons ?? []).filter((i) => i.select === sel);
          const want = Object.values(r.assets ?? {}).flat();
          if (!r.used || !want.length) {
            assert.equal(ics.length, 0, sel);
            continue;
          }
          const t = view.tracks.find((x) => x.select === sel);
          const y = t.points.find((p) => p[0] > wallEast)[1];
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
  });

  test(`${f.key}: a used line's sheet links to the filtered timeline; an unused one to none`, () => {
    for (const s of f.facts.sections)
      for (const band of s.bands)
        for (const r of band.routes) {
          const box = railShapeTimelineBox(f.facts, `route:${r.kind}:${band.key}`);
          assert.equal(box, r.used ? `${r.kind}:${band.key}` : null);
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

test("CDP: Borrow carries the collateral on its blue strand and BOLD on its green one", () => {
  const view = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts);
  const ics = view.icons.filter((i) => i.select === "route:borrow:weth");
  assert.deepEqual(
    ics.map((i) => i.symbol),
    ["WETH", "BOLD"],
  );
  assert.ok(ics[0].at[1] < ics[1].at[1], "collateral's strand above debt's");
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

test("CDP: a third party is a symbol after the position's name, in its setting's group", () => {
  const view = railShapeMap(RAIL_SHAPE_FIXTURES.find((f) => f.key === "cdp").facts);
  const rate = view.rates.find((r) => r.station === "station:position:weth");
  assert.deepEqual(rate.delegates, [{ role: "Rate delegate", n: 0 }]);
  const st = view.stations.find((x) => x.select === "station:position:weth");
  assert.equal(st.symbols, "after");
  assert.equal(st.name.align, "end");
  // The unused branch is greyed, every mechanic drawn muted.
  const reth = view.bands.find((b) => b.key === "reth");
  assert.equal(reth.used, false);
  assert.ok(view.lanes.filter((l) => l.group === "reth").every((l) => l.look === "idle"));
});
