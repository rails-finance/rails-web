// The position map strip's crop (ui-jobs 987, lib/shared/rail-map/strip.ts)
// on the Liquity V2 one map's fixture.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const Q = await import("../../lib/liquity-v2/rail-map.ts");
const O = await import("../../lib/liquity-v2/rail-one-map.ts");

const CTX = { troveHref: (s, id) => `/t/${s}/${id}`, depositHref: (s) => `/sp/${s}` };
const read = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/liquity-v2-rail-map/${name}.json`, import.meta.url), "utf8"));
const cfg = Q.LIQUITY_V2_RAIL_CONFIG;
const oneJson = read("one-map");
const oneModel = Q.buildLiquityRailModel(Q.liquityRailAnswer(oneJson), CTX);
const oneState = O.liquityOneMapState(cfg, oneModel, oneJson._unserved_parties);
const one = O.liquityOneMapView(cfg, oneState);

const S = await import("../../lib/shared/rail-map/strip.ts");

test("strip: the Trove's branch band fills the wide strip, centred; the phone centres the Troves station", () => {
  const { shown, more } = S.railStripBands(one, ["weth"]);
  assert.deepEqual([shown.map((b) => b.key), more], [["weth"], 0]);
  const wide = S.railStripWide(one, shown);
  const b = shown[0].box;
  assert.equal(wide.z, Math.min(S.RAIL_STRIP.wide.zMax, (S.RAIL_STRIP.wide.h - 2 * S.RAIL_STRIP.wide.pad) / b.h));
  assert.equal(wide.at[1], b.y + b.h / 2);
  const phone = S.railStripPhone(one, "station:troves:weth", shown);
  assert.deepEqual(phone.at, one.stations.find((s) => s.select === "station:troves:weth").at);
  // The drawing's box spans the map either side of the point.
  const p = S.railStripPlace(one.size, phone, S.RAIL_STRIP.phone.h);
  assert.ok(p.x >= 0 && p.x + one.size.w * phone.z <= p.w);
  assert.equal(p.x + phone.at[0] * phone.z, p.w / 2);
});

test("strip: a pooled account shows its first band and counts the rest", () => {
  const { shown, more } = S.railStripBands(one, ["reth", "weth", "wsteth"], 1);
  assert.deepEqual([shown.map((b) => b.key), more], [["weth"], 2]);
});

test("strip: the still draws no counts and no numbers on its settings", () => {
  const v = S.railStripView(one);
  assert.equal(v.counts.length, 0);
  assert.ok(v.rates.every((r) => r.own === 0 && r.delegates.every((d) => d.n == null || d.n === 0)));
  assert.ok(v.parties.every((p) => p.n == null));
  assert.ok(one.counts.length > 0);
});

test("strip: a group's parts are its used lines, stations and settings", () => {
  const parts = S.railStripGroupParts(one, ["weth"]);
  assert.ok(
    parts.includes("route:borrow:weth") && parts.includes("station:troves:weth") && parts.includes("mark:rate:weth"),
  );
  assert.ok(!parts.includes("route:earn:weth"));
  assert.ok(!parts.some((p) => p.endsWith(":wsteth")));
});

test("strip: a wide column zooms the map to its width, to 1:1, the band's head at the top", () => {
  const { shown } = S.railStripBands(one, ["weth"]);
  const base = S.railStripWide(one, shown);
  // Unmeasured, or a column the height's zoom already fills: the height's crop.
  assert.deepEqual(S.railStripWideAt(one, shown, null), base);
  assert.deepEqual(S.railStripWideAt(one, shown, Math.floor(one.size.w * base.z)), base);
  const { h, pad, zFill } = S.RAIL_STRIP.wide;
  const mid = S.railStripWideAt(one, shown, 900);
  assert.equal(mid.z, (900 - 2 * pad) / one.size.w);
  assert.ok(mid.z > base.z);
  assert.equal(mid.at[0], one.size.w / 2);
  // The strip's top edge sits `pad` above the band's box.
  assert.equal(mid.at[1] - h / 2 / mid.z, shown[0].box.y - pad / mid.z);
  assert.equal(S.railStripWideAt(one, shown, 4000).z, zFill);
});

test("strip: the junction framing holds the address block under the top edge, a quarter in wide", () => {
  assert.equal(S.RAIL_STRIP_FRAME, "junction");
  const { label } = S.RAIL_STRIP.junction;
  const pad = S.RAIL_STRIP.wide.pad;
  for (const on of ["wide", "phone"]) {
    const c = S.railStripJunction(one, on);
    const h = S.RAIL_STRIP[on].h;
    assert.equal(c.at[0], one.hub.at[0]);
    // The strip's top edge, in map units, sits the block's height and a pad above its top circle.
    const top = c.at[1] - h / 2 / c.z;
    assert.ok(Math.abs((one.hub.label[1] - top) * c.z - (label + pad)) < 1e-9, on);
    // The junction's top circle and the first stretch of its bundle are in frame.
    assert.ok(one.hub.circles[0].at[1] > top && one.hub.at[1] < top + h / c.z, on);
  }
  assert.equal(S.railStripJunction(one, "wide").shift, 0.25);
  assert.equal(S.railStripJunction(one, "phone").shift, undefined);
});

test("strip: the still's view keeps what its crop can show and what the position lights", () => {
  const box = S.railStripJunctionBox(one);
  const still = S.railStripCull(one, []);
  // The hub and the size stay; something is cut on a map this tall.
  assert.deepEqual(still.hub, one.hub);
  assert.deepEqual(still.size, one.size);
  const total = (v) => v.stations.length + v.tracks.length + v.lanes.length + v.texts.length + v.zones.length;
  assert.ok(total(still) < total(one), "cuts parts outside the crop");
  // Every station kept meets the box; every station cut lies outside it.
  const inside = ([x, y]) => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
  for (const s of one.stations) {
    const pts = s.stops ?? [s.at];
    if (pts.some(inside))
      assert.ok(
        still.stations.some((x) => x.select === s.select),
        s.select,
      );
  }
  // A word the strip's top or foot would cut is left to the full map: a
  // station keeps its press and its name for a screen reader (Miles, 13 Dec
  // 2026).
  const rows = ["wide", "phone"].map((on) => {
    const c = S.railStripJunction(one, on);
    const half = S.RAIL_STRIP[on].h / 2 / c.z;
    return [c.at[1] - half, c.at[1] + half];
  });
  const [y0, y1] = [Math.max(...rows.map((r) => r[0])), Math.min(...rows.map((r) => r[1]))];
  for (const s of still.stations.filter((x) => x.label && !x.name)) {
    const y = (s.labelAt ?? s.at)[1];
    assert.ok(y - 9 >= y0 && y + 9 <= y1, s.select);
  }
  for (const s of still.stations.filter((x) => x.label === "")) assert.ok(s.title, s.select);
  for (const t of still.texts.filter((x) => x.along !== "axis"))
    assert.ok(t.at[1] - 9 >= y0 && t.at[1] + 9 <= y1, t.text);
  // A part the position lights stays wherever it is.
  const far = one.stations.find((s) => !(s.stops ?? [s.at]).some(inside) && !still.stations.includes(s));
  assert.ok(far, "a station outside the crop");
  assert.ok(S.railStripCull(one, [far.select]).stations.includes(far));
});

test("strip: a word the crop's top, foot, left or right edge would cut is dropped; an upright word measures along its line", () => {
  // The crop's rows (the tighter of wide and phone) and each framing's
  // columns at its edge width.
  const rows = ["wide", "phone"].map((on) => {
    const c = S.railStripJunction(one, on);
    const half = S.RAIL_STRIP[on].h / 2 / c.z;
    return [c.at[1] - half, c.at[1] + half];
  });
  const [y0, y1] = [Math.max(...rows.map((r) => r[0])), Math.min(...rows.map((r) => r[1]))];
  const cols = ["wide", "phone"].map((on) => {
    const c = S.railStripJunction(one, on);
    const w = S.RAIL_STRIP_EDGE_W[on] / c.z;
    const left = c.at[0] - (0.5 - (c.shift ?? 0)) * w;
    return [left, left + w];
  });
  const [wide, phone] = cols;
  const y = (y0 + y1) / 2;
  const hx = one.hub.at[0];
  const word = (text, at, anchor, along) => ({ text, at, anchor, group: null, ...(along ? { along } : {}) });
  const texts = [
    word("Inside", [hx, y], "start"),
    // Across the phone's right edge.
    word("Across the edge", [phone[1] - 20, y], "start"),
    // Wholly past the phone's right edge, inside the wide strip.
    word("Past", [phone[1] + 20, y], "start"),
    // Across the wide strip's left edge.
    word("Left edge", [wide[0] + 10, y], "end"),
    // Upright, its middle in the rows, its run across the top.
    word("Gas deposit", [hx + 40, y0 + 20], "middle", "up"),
    // Upright and short enough to stand whole.
    word("Gas", [hx + 40, y], "middle", "up"),
  ];
  assert.ok(phone[1] + 20 + 4 * 9 < wide[1], "the past word inside the wide strip");
  const kept = S.railStripCull({ ...one, texts }, []).texts.map((t) => t.text);
  assert.deepEqual(kept, ["Inside", "Past", "Gas"]);
});

test("strip: the cull keeps the position's branch band wherever it sits", () => {
  // The fixture's branches all sit near the hub, so move the last one's
  // band and zone far below the crop, as a later branch on a longer map.
  const last = one.bands[one.bands.length - 1];
  const down = (b) => ({ ...b, y: b.y + 5000 });
  const far = {
    ...one,
    bands: one.bands.map((b) =>
      b.key === last.key ? { ...b, box: down(b.box), head: [b.head[0], b.head[1] + 5000] } : b,
    ),
    zones: one.zones.map((z) => (z.id === `band:${last.key}` ? { ...z, box: down(z.box) } : z)),
  };
  assert.ok(!S.railStripCull(far, []).bands.some((b) => b.key === last.key), "cut without the group");
  const still = S.railStripCull(far, [], [last.key]);
  assert.ok(still.bands.some((b) => b.key === last.key));
  assert.ok(still.zones.some((z) => z.id === `band:${last.key}`));
  assert.deepEqual(
    S.railStripBands(still, [last.key]).shown.map((b) => b.key),
    [last.key],
  );
});
