// The Liquity V2 one map (ui-jobs 997): its layout from the fixtures
// (lib/liquity-v2/rail-one-map.ts) and the strands on the shared track
// (lib/shared/rail-map/layout.ts `railStrands`, `railStrandPoints`).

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
const L = await import("../../lib/shared/rail-map/layout.ts");
const M = await import("../../lib/shared/rail-map/one-map.ts");

const CTX = { troveHref: (s, id) => `/t/${s}/${id}`, depositHref: (s) => `/sp/${s}` };
const read = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/liquity-v2-rail-map/${name}.json`, import.meta.url), "utf8"));
const cfg = Q.LIQUITY_V2_RAIL_CONFIG;
const oneJson = read("one-map");
const oneModel = Q.buildLiquityRailModel(Q.liquityRailAnswer(oneJson), CTX);
const oneState = O.liquityOneMapState(cfg, oneModel, oneJson._unserved_parties);
const one = O.liquityOneMapView(cfg, oneState);

test("one map: a band per branch, stacked 270 tall and 32 apart, every branch drawn", () => {
  assert.deepEqual(
    one.bands.map((b) => b.key),
    cfg.branches.map((b) => b.key),
  );
  one.bands.forEach((b, i) => {
    assert.equal(b.box.h, O.ONE_BAND.h);
    if (i > 0) assert.equal(b.box.y - one.bands[i - 1].box.y, O.ONE_BAND.h + O.ONE_BAND.gap);
  });
  // The fixture leaves rETH unused: greyed, its zone dimmed, its stations idle.
  assert.deepEqual(
    one.bands.map((b) => b.used),
    [true, true, false],
  );
  assert.equal(one.zones.find((z) => z.id === "band:reth")?.dim, true);
  assert.ok(one.stations.filter((s) => s.group === "reth" && s.shape === "pill").every((s) => s.idle));
  // Each band carries its three stations, named without the symbol.
  for (const b of cfg.branches)
    assert.deepEqual(
      one.stations.filter((s) => s.group === b.key && s.shape === "pill").map((s) => s.label),
      ["Troves", "Stability Pool", "Collateral surplus"],
    );
});

test("one map: drawn once, Redemptions, the Gas pool, staking and the initiatives", () => {
  for (const id of ["redemptions", "gas-pool", "staking", "initiatives"])
    assert.equal(one.stations.filter((s) => s.id === id).length, 1, id);
  // Each band's tap and gas deposit; a line crossing a trunk takes a bridge.
  for (const b of cfg.branches) {
    assert.ok(one.lanes.some((l) => l.id === `from-redemptions:${b.key}`));
    const gas = one.lanes.find((l) => l.id === `gas-deposit:${b.key}`);
    assert.ok(gas.bridges?.length >= 1, `${b.key} gas deposit bridges a trunk`);
  }
  // The liquidator's arrow leaves the protocol.
  assert.equal(one.lanes.find((l) => l.id === "gas-comp")?.head, "right");
});

test("one map: strands by side, idle where the route is untouched, one count per used route", () => {
  const t = (id) => one.tracks.find((x) => x.route === id);
  assert.deepEqual(
    t("borrow:weth").strands.map((s) => s.side),
    ["collateral", "debt"],
  );
  assert.deepEqual(
    t("earn:wsteth").strands.map((s) => s.side),
    ["collateral", "paid-in"],
  );
  assert.deepEqual(
    t("surplus:weth").strands.map((s) => s.side),
    ["collateral"],
  );
  assert.equal(t("surplus:weth").dotted, true);
  assert.equal(t("borrow:weth").look, "own");
  assert.equal(t("earn:weth").look, "idle");
  assert.equal(t("borrow:reth").look, "idle");
  const counts = one.counts.filter((c) => c.tone === "own").map((c) => [c.select, c.n]);
  assert.deepEqual(counts.sort(), [
    ["route:borrow:weth", 5],
    ["route:borrow:wsteth", 1],
    ["route:earn:wsteth", 3],
    ["route:other-addresses", 1],
  ]);
  // Routes out of Liquity leave the capsule's left side.
  for (const id of ["other-addresses", "pools", "dex-swaps"]) {
    assert.equal(t(id).leaves, true);
    assert.ok(t(id).points[1][0] < one.capsule.x);
  }
});

test("one map: stations as on the Tube map, a circle on each line, interchanges joined, names outside (ui-jobs 1000)", () => {
  const st = (id) => one.stations.find((s) => s.id === id);
  const xs = (id) => (st(id).stops ?? [st(id).at]).map((p) => p[0]);
  // The Troves an interchange: Borrow in, liquidations, the gas deposit,
  // the redemption tap, interest out and surplus down.
  // (The bands sit 112 right of where they are drawn, for the fan.)
  const at = (...x) => x.map((v) => v + 112);
  assert.deepEqual(xs("troves:weth"), at(360, 440, 500, 540, 600));
  assert.deepEqual(xs("stability-pool:weth"), at(390, 440, 570));
  assert.deepEqual(xs("coll-surplus:weth"), at(360, 600));
  assert.deepEqual(xs("staking"), at(360, 420));
  // One line, or lines through one point: one circle.
  for (const id of ["redemptions", "gas-pool", "initiatives", "interest-router:weth"])
    assert.equal(st(id).stops, undefined, id);
  // Every line meeting a station ends on one of its circles.
  const circle = new Set(
    one.stations.filter((s) => s.shape !== "arrow").flatMap((s) => (s.stops ?? [s.at]).map((p) => p.join(","))),
  );
  const T = st("troves:weth").at[1];
  for (const id of [
    "liquidations:weth",
    "surplus:weth",
    "gas-deposit:weth",
    "from-redemptions:weth",
    "interest:weth",
  ]) {
    const l = one.lanes.find((x) => x.id === id);
    assert.ok(
      circle.has(l.points[0].join(",")) || circle.has(l.points[l.points.length - 1].join(",")),
      `${id} meets a circle`,
    );
  }
  // Connectors level: an interchange's circles share a row.
  for (const s of one.stations.filter((x) => x.stops))
    assert.ok(
      s.stops.every((p) => p[1] === s.stops[0][1]),
      s.id,
    );
  // Names outside, hung from a circle's or connector's point.
  for (const s of one.stations.filter((x) => x.shape === "pill")) assert.ok(s.name, s.id);
  assert.equal(st("troves:weth").name.at[1], T);
  // The parties' taps land on the connector, between Borrow's circle and the liquidations'.
  for (const p of one.parties.filter((x) => x.group === "weth")) {
    assert.equal(p.points[0][1], T);
    assert.ok(p.points[0][0] > 472 && p.points[0][0] < 552);
  }
  assert.ok(M.RAIL_ONE_STATION.r > 0);
});

test("one map: a route's count is its marker, the arrow's way from the route's marks, named in words (ui-jobs 1000)", () => {
  const c = (sel) => one.counts.find((x) => x.select === sel);
  for (const x of one.counts.filter((x) => x.tone === "own")) {
    assert.ok(["to", "from", "both", "dot"].includes(x.way), x.select);
    assert.ok(["right", "down"].includes(x.toward));
    assert.ok(x.words.length > 0);
  }
  // Out of Liquity, the way toward its station is left; into it, right.
  assert.equal(c("route:other-addresses").toward, "down");
  assert.equal(c("route:borrow:weth").toward, "right");
  // Borrow on WETH: an open and adjustments, so the arrow toward the Troves.
  assert.equal(c("route:borrow:weth").way, "to");
  assert.match(c("route:borrow:weth").words, /^1 to the WETH Troves, 4 Trove adjustments$/);
  // Earn on wstETH both ways: the two-arrow mark.
  assert.equal(c("route:earn:wsteth").way, "both");
});

test("one map: another address's acts dashed on their band, third parties above the Troves", () => {
  const l = (id) => one.lanes.find((x) => x.id === id);
  assert.equal(l("from-redemptions:weth").look, "caution");
  assert.equal(l("from-redemptions:weth").dashed, true);
  assert.equal(l("from-redemptions:wsteth").look, "lane");
  assert.equal(l("liquidations:wsteth").look, "critical");
  assert.equal(l("liquidations:weth").look, "lane");
  assert.deepEqual(
    one.counts.filter((c) => c.tone !== "own" && c.tone !== "mark").map((c) => [c.select, c.tone, c.n]),
    [
      ["hit:from-redemptions:weth", "caution", 1],
      ["hit:liquidations:wsteth", "critical", 1],
    ],
  );
  // The trunk dashes down to the lowest band redeemed against, then not.
  const trunk = one.lanes.filter((x) => x.id.startsWith("red-trunk:"));
  assert.deepEqual(
    trunk.map((x) => x.look),
    ["caution", "lane", "lane"],
  );
  // The batch manager counted and solid; the two not served dotted.
  assert.deepEqual(
    one.parties.map((p) => [p.role, p.counted]),
    [
      ["Batch manager", true],
      ["Interest delegate", false],
      ["Add/remove manager", false],
    ],
  );
  const weth = one.bands.find((b) => b.key === "weth");
  for (const p of one.parties) assert.ok(p.at[1] < weth.box.y, `${p.role} above the band`);
});

test("one map: the sample answer without parties draws none dotted", () => {
  const m = Q.buildLiquityRailModel(Q.liquityRailAnswer(read("sample")), CTX);
  const v = O.liquityOneMapView(cfg, O.liquityOneMapState(cfg, m));
  assert.ok(v.parties.every((p) => p.counted));
  // rETH holds a Trove in the sample: its band is used.
  assert.equal(v.bands.find((b) => b.key === "reth").used, true);
});

test("one map: the address one station, its routes fanned in without crossing, the routes out leaving its far side (ui-jobs 1000)", () => {
  for (const shape of ["oblong", "circle"]) {
    const v = O.liquityOneMapView(cfg, oneState, shape);
    const c = v.capsule;
    if (shape === "circle") assert.equal(c.w, c.h);
    else assert.ok(c.h > c.w && c.h < 300, "a short upright oblong");
    const fan = v.tracks.filter((t) => /^(redeem|stake-vote|borrow:|earn:|surplus:)/.test(t.route));
    assert.equal(fan.length, 3 * cfg.branches.length + 2);
    // Each lands on its right side at a height of its own, 15 apart.
    const land = fan.map((t) => (t.route.startsWith("surplus:") ? t.points[t.points.length - 1] : t.points[0]));
    const ys = land.map((p) => p[1]).sort((a, b) => a - b);
    ys.slice(1).forEach((y, i) => assert.equal(y - ys[i], 15));
    for (const p of land) assert.ok(p[0] > c.x + c.w / 2 && p[0] <= c.x + c.w + 3, `${shape} lands on its right side`);
    // No two routes' stretches cross.
    const segs = fan.flatMap((t) => t.points.slice(1).map((b, i) => [t.route, t.points[i], b]));
    const cross = ([, a, b], [, p, q]) => {
      const d = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
      return d(a, b, p) * d(a, b, q) < 0 && d(p, q, a) * d(p, q, b) < 0;
    };
    for (const s of segs)
      for (const t of segs) if (s[0] < t[0]) assert.ok(!cross(s, t), `${shape}: ${s[0]} crosses ${t[0]}`);
    // The routes out leave its left side and end below it, arrows down.
    for (const id of ["other-addresses", "pools", "dex-swaps"]) {
      const t = v.tracks.find((x) => x.route === id);
      assert.ok(t.points[0][0] < c.x + c.w / 2);
      assert.ok(t.points[t.points.length - 1][1] > c.y + c.h);
    }
  }
});

test("strands: offsets 6 apart about the centre, and a polyline moved to its right", () => {
  assert.deepEqual(
    L.railStrands(["collateral", "debt"]).map((s) => s.offset),
    [-3, 3],
  );
  assert.deepEqual(
    L.railStrands(["collateral"]).map((s) => s.offset),
    [0],
  );
  // Rightwards: the right side is down in SVG.
  assert.deepEqual(
    L.railStrandPoints(
      [
        [0, 0],
        [10, 0],
      ],
      3,
    ),
    [
      [0, 3],
      [10, 3],
    ],
  );
  // A right-angle corner sits on the mitre.
  assert.deepEqual(
    L.railStrandPoints(
      [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      2,
    ),
    [
      [0, 2],
      [8, 2],
      [8, 10],
    ],
  );
});

test("strands: each side's ink reaches 3:1 on its canvas", () => {
  for (const [side, ink] of Object.entries(L.RAIL_STRAND_INK)) {
    assert.ok(L.railContrast(ink.light, L.RAIL_CANVAS.light[0]) >= 3, `${side} light`);
    assert.ok(L.railContrast(ink.dark, L.RAIL_CANVAS.dark[0]) >= 3, `${side} dark`);
  }
});
