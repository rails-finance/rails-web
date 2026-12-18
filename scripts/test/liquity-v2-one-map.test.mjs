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
const ST = await import("../../lib/shared/rail-map/one-stretch.ts");
const EL = await import("../../lib/liquity-v2/trove-event-lines.ts");

const CTX = { troveHref: (s, id) => `/t/${s}/${id}`, depositHref: (s) => `/sp/${s}` };
const read = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/liquity-v2-rail-map/${name}.json`, import.meta.url), "utf8"));
const cfg = Q.LIQUITY_V2_RAIL_CONFIG;
const oneJson = read("one-map");
const oneModel = Q.buildLiquityRailModel(Q.liquityRailAnswer(oneJson), CTX);
const oneState = O.liquityOneMapState(cfg, oneModel, oneJson._unserved_parties);
const one = O.liquityOneMapView(cfg, oneState);

test("one map: a band per branch, stacked 248 tall and 24 apart, every branch drawn; the map 1012 × 1027", () => {
  assert.deepEqual(
    one.bands.map((b) => b.key),
    cfg.branches.map((b) => b.key),
  );
  one.bands.forEach((b, i) => {
    assert.equal(b.box.h, O.ONE_BAND.h);
    if (i > 0) assert.equal(b.box.y - one.bands[i - 1].box.y, O.ONE_BAND.h + O.ONE_BAND.gap);
  });
  assert.deepEqual([O.ONE_BAND.h, O.ONE_BAND.gap], [248, 24]);
  assert.deepEqual(one.size, { w: 1012, h: 1027 });
  // Every band to the one mock: "liquidations" left of its line (from the
  // near zoom), "surplus" right of its own and the pool's share left of
  // its own, all on one row; a liquidation's count right of its line;
  // Collateral surplus under the pool's east node, named on its right,
  // surplus bending 45° into it; the Surplus claim ending there.
  const lane = (id) => one.lanes.find((x) => x.id === id);
  for (const b of one.bands) {
    const liq = lane(`liquidations:${b.key}`);
    const sur = lane(`surplus:${b.key}`);
    const pool = lane(`interest-pool:${b.key}`);
    const [ex, T] = liq.points[0];
    assert.equal(liq.labelNear, true);
    assert.deepEqual([liq.anchor, sur.anchor, pool.anchor], ["end", "start", "end"]);
    assert.ok(liq.labelAt[0] < ex && sur.labelAt[0] > sur.points[1][0] && pool.labelAt[0] < pool.points[0][0]);
    assert.equal(new Set([liq.labelAt[1], sur.labelAt[1], pool.labelAt[1]]).size, 1);
    const cs = one.stations.find((s) => s.select === `station:coll-surplus:${b.key}`);
    assert.equal(cs.at[0], ex);
    assert.equal(cs.name.side, "right");
    const [p, q] = sur.points.slice(-2);
    assert.equal(q[0] - p[0], -(q[1] - p[1]));
    assert.deepEqual(q, cs.at);
    assert.deepEqual(one.tracks.find((t) => t.route === `surplus:${b.key}`).points[0], cs.at);
    assert.ok(T < liq.labelAt[1] && liq.labelAt[1] < liq.points[1][1]);
  }
  assert.equal(one.counts.find((c) => c.select === "hit:liquidations:wsteth").side, "right");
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
  // Routes out of Liquity leave left of the address's row.
  for (const id of ["other-addresses", "pools", "dex-swaps"]) {
    assert.equal(t(id).leaves, true);
    assert.ok(t(id).points[0][0] < one.hub.at[0]);
  }
});

test("one map: stations as on the Tube map, a circle on each line, interchanges joined, names outside (ui-jobs 1000)", () => {
  const st = (id) => one.stations.find((s) => s.id === id);
  const xs = (id) => (st(id).stops ?? [st(id).at]).map((p) => p[0]);
  // The Troves and the Stability Pool two nodes each, west and east, the
  // rest one circle. (The bands sit 72 right of where they are drawn, for
  // the hub.)
  const at = (...x) => x.map((v) => v + 72);
  assert.deepEqual(xs("troves:weth"), at(420, 440));
  assert.deepEqual(xs("stability-pool:weth"), at(420, 440));
  for (const id of ["coll-surplus:weth", "staking", "redemptions", "gas-pool", "initiatives", "interest-router:weth"])
    assert.equal(st(id).stops, undefined, id);
  // Borrow and Earn end on the west node; liquidations, the gas deposit,
  // the redemption tap, interest and surplus meet the east.
  const tr = (id) => one.tracks.find((x) => x.route === id).points;
  const ln = (id) => one.lanes.find((x) => x.id === id).points;
  assert.deepEqual(tr("borrow:weth").at(-1)[0], at(420)[0]);
  assert.deepEqual(tr("earn:weth").at(-1)[0], at(420)[0]);
  for (const id of ["liquidations:weth", "gas-deposit:weth", "interest:weth", "surplus:weth"])
    assert.equal(ln(id)[0][0], at(440)[0], id);
  assert.equal(ln("from-redemptions:weth").at(-1)[0], at(440)[0]);
  // Two nodes one inner circle apart, ring to ring: three circles long.
  const { r, ring } = M.RAIL_ONE_STATION;
  assert.equal(xs("troves:weth")[1] - xs("troves:weth")[0] - 2 * (r + ring / 2), 2 * (r - ring / 2));
  assert.equal(one.hub.circles[0].at[0] - one.hub.stem[0], xs("troves:weth")[1] - xs("troves:weth")[0]);
  // Surplus leaves at 45° before turning down.
  const [a, b] = ln("surplus:weth");
  assert.equal(b[0] - a[0], b[1] - a[1]);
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
  // A station's white as wide as the strand pair, its ring half a line
  // outside it.
  assert.equal((M.RAIL_ONE_STATION.r - M.RAIL_ONE_STATION.ring / 2) * 2, L.RAIL_STRAND.w + L.RAIL_STRAND.step);
  // Its connector narrower: a white core one strand wide in the same ring.
  assert.equal(M.RAIL_ONE_STATION.link - 2 * M.RAIL_ONE_STATION.ring, L.RAIL_STRAND.w);
  assert.equal(M.RAIL_ONE_STATION.ring, L.RAIL_STRAND.w / 2);
});

test("one map: a route's count is a pip on a straight stretch of its line, named in words (ui-jobs 1000)", () => {
  const c = (sel) => one.counts.find((x) => x.select === sel);
  for (const x of one.counts.filter((x) => x.tone === "own")) {
    assert.ok(x.words.length > 0, x.select);
    // On its line, on a level stretch (its tick below) or an upright one
    // (its tick to a side).
    const t = one.tracks.find((r) => r.select === x.select);
    const up = x.side === "left" || x.side === "right";
    const on = t.points.slice(1).some((b, i) => {
      const a = t.points[i];
      return up
        ? a[0] === x.at[0] && b[0] === x.at[0] && Math.min(a[1], b[1]) <= x.at[1] && x.at[1] <= Math.max(a[1], b[1])
        : a[1] === x.at[1] && b[1] === x.at[1] && Math.min(a[0], b[0]) <= x.at[0] && x.at[0] <= Math.max(a[0], b[0]);
    });
    assert.ok(on, `${x.select} on its line`);
  }
  assert.match(c("route:borrow:weth").words, /^1 to the WETH Troves, 4 Trove adjustments$/);
});

test("one map: another address's acts dashed on their band", () => {
  const l = (id) => one.lanes.find((x) => x.id === id);
  assert.equal(l("from-redemptions:weth").look, "caution");
  assert.equal(l("from-redemptions:weth").dashed, true);
  // Not redeemed against: cased and dashed in the idle ink, no way marked.
  assert.equal(l("from-redemptions:wsteth").look, "idle");
  assert.equal(l("from-redemptions:wsteth").dashed, true);
  assert.equal(l("from-redemptions:wsteth").chevrons, undefined);
  assert.equal(l("liquidations:wsteth").look, "critical");
  // Not liquidated: cased and dashed in the idle ink, no way marked.
  for (const id of ["liquidations:weth", "liquidations:reth"]) {
    assert.equal(l(id).look, "idle");
    assert.equal(l(id).dashed, true);
    assert.equal(l(id).chevrons, undefined);
  }
  assert.deepEqual(
    one.counts.filter((c) => c.tone !== "own" && c.tone !== "mark").map((c) => [c.select, c.tone, c.n]),
    [
      ["hit:from-redemptions:weth", "caution", 1],
      ["hit:liquidations:wsteth", "critical", 1],
    ],
  );
  // The redemption as one cased, dashed line: down the trunk from
  // Redemptions, round the bend and along the WETH tap, the lowest
  // redeemed through. The trunk below it idle in stretches, no way marked,
  // the first starting where the bend leaves the trunk, drawn under it.
  const red = l("from-redemptions:weth");
  const trunk = one.lanes.filter((x) => x.id.startsWith("red-trunk:"));
  const rx = red.points[0][0];
  const redemptions = one.stations.find((s) => s.id === "redemptions").at;
  assert.deepEqual(red.points[0], redemptions);
  const bend = red.points.findIndex((p, i) => i > 0 && p[0] !== rx) - 1;
  const ty = red.points[bend][1];
  assert.ok(bend > 0 && red.points.slice(0, bend + 1).every((p) => p[0] === rx));
  assert.deepEqual(
    trunk.map((x) => [x.look, x.dashed, x.chevrons, x.head]),
    [
      ["idle", true, undefined, undefined],
      ["idle", true, undefined, undefined],
    ],
  );
  assert.deepEqual(trunk[0].points[0], [rx, ty - M.RAIL_ONE_LANE_BEND]);
  assert.ok(one.lanes.indexOf(trunk[0]) < one.lanes.indexOf(red));
  // The drawing order at the trunks: each branch under the trunk it
  // merges into, each crossing flow over the trunk it bridges, a used line
  // over the idle one it forks from.
  const ix = (id) => one.lanes.findIndex((x) => x.id === id);
  const all = (re) => one.lanes.filter((x) => re.test(x.id)).map((x) => one.lanes.indexOf(x));
  const before = (a, b) => assert.ok(Math.max(...a) < Math.min(...b), `${a} before ${b}`);
  before(all(/^interest-gov:/), [ix("pil-trunk")]);
  before([ix("pil-trunk")], all(/^from-redemptions:/));
  before(all(/^from-redemptions:(wsteth|reth)$/), all(/^red-trunk:/));
  before(all(/^red-trunk:/), [ix("from-redemptions:weth")]);
  before([ix("from-redemptions:weth")], all(/^gas-deposit:/));
  before(all(/^gas-deposit:(weth|reth)$/), [ix("gas-trunk")]);
  before([ix("gas-trunk")], [ix("gas-deposit:wsteth")]);
  // The gas trunk the same way, solid: the service grey from the Gas pool
  // round wstETH's bend, the lowest band used; idle below it, starting
  // where the bend leaves the trunk, drawn under it.
  const gasTrunk = l("gas-trunk");
  const dep = l("gas-deposit:wsteth");
  const gx = gasTrunk.points[0][0];
  assert.deepEqual(dep.points[0], one.stations.find((s) => s.id === "gas-pool").at);
  const gbend = dep.points.findIndex((p, i) => i > 0 && p[0] !== gx) - 1;
  assert.ok(gbend > 0 && dep.points.slice(0, gbend + 1).every((p) => p[0] === gx));
  assert.deepEqual([dep.look, dep.dashed], ["lane", undefined]);
  assert.deepEqual([gasTrunk.look, gasTrunk.dashed, gasTrunk.chevrons], ["idle", undefined, undefined]);
  assert.deepEqual(gasTrunk.points[0], [gx, dep.points[gbend][1] - M.RAIL_ONE_LANE_BEND]);
  assert.ok(one.lanes.indexOf(gasTrunk) < one.lanes.indexOf(dep));
  assert.equal(l("gas-deposit:reth").look, "idle");
  // No shared zone or caption: the bands are the only zones.
  assert.ok(one.zones.every((z) => z.id.startsWith("band:")));
  assert.ok(!one.texts.some((t) => /EVERY BRANCH/.test(t.text)));
});

test("one map: the rate and who sets it as one group after the Troves name; other third parties after it (ui-jobs 1000)", () => {
  // WETH: two changes by the address (a rate change, a batch join), one
  // by its batch manager; wstETH: one by the address, no delegate.
  assert.deepEqual(
    one.rates.map((r) => [r.select, r.station, r.own, r.delegates]),
    [
      ["mark:rate:weth", "station:troves:weth", 2, [{ role: "Batch manager", n: 1 }]],
      ["mark:rate:wsteth", "station:troves:wsteth", 1, []],
    ],
  );
  assert.equal(one.rates[0].label, "Interest rate: set 2 times by this address, 1 time by a batch manager");
  assert.equal(one.rates[1].label, "Interest rate: set 1 time by this address");
  // A party Rails does not count (the add/remove manager) stays off the
  // map.
  assert.deepEqual(one.parties, []);
  const troves = one.stations.find((s) => s.select === "station:troves:weth");
  assert.equal(troves.name.align, "end");
  assert.deepEqual(one.rates[0].at, troves.name.at);
  // No band gap for them: every band 24 below the last.
  const ys = one.bands.map((b) => b.box.y);
  for (let i = 1; i < ys.length; i++) assert.equal(ys[i] - ys[i - 1], O.ONE_BAND.h + O.ONE_BAND.gap);
  // The group and a symbol light their Troves; chosen Troves light both.
  assert.deepEqual([...M.railOneLit(one, "mark:rate:weth")], ["station:troves:weth"]);
  assert.ok(M.railOneLit(one, "station:troves:weth").has("mark:rate:weth"));
  assert.deepEqual(M.railOnePointOf(one, "mark:rate:weth"), one.rates[0].at);
  // The sheet's list: newest first, who made each.
  const m = oneModel.stationMarks.find((x) => x.id === "rate:weth");
  assert.deepEqual(
    m.log.map((x) => [x.by, x.what]),
    [
      ["delegate", "Changed the batch’s rate"],
      ["own", "Joined a batch"],
      ["own", "Changed the rate"],
    ],
  );
  assert.equal(m.setBy, "delegate");
});

test("one map: a batch manager whose rate changes the answer does not serve is a ring with no count", () => {
  const json = structuredClone(oneJson);
  json.rows = json.rows.filter((r) => !r.tx_hash.startsWith("0x6c6c"));
  json.total_rows = json.rows.length;
  json.rate_totals["rate:WETH"] = 2;
  const model = Q.buildLiquityRailModel(Q.liquityRailAnswer(json), CTX);
  const v = O.liquityOneMapView(cfg, O.liquityOneMapState(cfg, model, json._unserved_parties));
  const r = v.rates.find((x) => x.group === "weth");
  assert.deepEqual([r.own, r.delegates], [2, [{ role: "Batch manager" }]]);
  assert.equal(r.label, "Interest rate: set 2 times by this address; a batch manager’s changes aren’t counted yet");
});

test("one map: a counted zero is a disc with no ring; a manager's changes not served, or listed not counted, a ring (ui-jobs 1000)", () => {
  const viewOf = (json) =>
    O.liquityOneMapView(
      cfg,
      O.liquityOneMapState(cfg, Q.buildLiquityRailModel(Q.liquityRailAnswer(json), CTX), json._unserved_parties),
    );
  // The answer serves a batch manager's rate changes (WETH's 0x6c6c…), so
  // wstETH's manager, with none, is a counted zero.
  const zero = structuredClone(oneJson);
  zero.footpaths.push({ kind: "batch_manager", branch: "wstETH", delegate: `0x${"ab".repeat(20)}`, trove_ids: ["1"] });
  const w = viewOf(zero).rates.find((x) => x.group === "wsteth");
  assert.deepEqual(w.delegates, [{ role: "Batch manager", n: 0 }]);
  assert.equal(w.label, "Interest rate: set 1 time by this address; none by a batch manager");
  // Listed in not_counted: not served, whatever the rows carry.
  const listed = structuredClone(oneJson);
  listed.not_counted.push("rate-delegate:batch");
  const r = viewOf(listed).rates.find((x) => x.group === "weth");
  assert.deepEqual(r.delegates, [{ role: "Batch manager" }]);
  assert.match(r.label, /; a batch manager’s changes aren’t counted yet$/);
  // Two managers, not served: counted from a role noun and a count.
  const two = structuredClone(oneJson);
  two.rows = two.rows.filter((x) => !x.tx_hash.startsWith("0x6c6c"));
  two.total_rows = two.rows.length;
  two.rate_totals["rate:WETH"] = 2;
  two.footpaths.push({ kind: "batch_manager", branch: "WETH", delegate: `0x${"cd".repeat(20)}`, trove_ids: ["2"] });
  assert.equal(
    viewOf(two).rates.find((x) => x.group === "weth").label,
    "Interest rate: set 2 times by this address; 2 batch managers’ changes aren’t counted yet",
  );
  // The address never set it: the uncounted clause alone.
  const none = structuredClone(two);
  // Without its two rate rows (the batch join, the rate change).
  none.rows = none.rows.filter((x) => !/^0x(9a9a|1715)/.test(x.tx_hash));
  none.rate_totals["rate:WETH"] = 0;
  none.total_rows = none.rows.length;
  const n = viewOf(none).rates.find((x) => x.group === "weth");
  assert.equal(n.label, "Interest rate: 2 batch managers’ changes aren’t counted yet");
  // Setters not counted, grouped by role with a count, each said once.
  const delegates = structuredClone(two);
  delegates._unserved_parties.push(
    { branch: "WETH", role: "Interest delegate" },
    { branch: "WETH", role: "Interest delegate" },
  );
  assert.equal(
    viewOf(delegates).rates.find((x) => x.group === "weth").label,
    "Interest rate: set 2 times by this address; 2 batch managers’ changes aren’t counted yet; 2 interest delegates’ changes aren’t counted yet",
  );
  assert.deepEqual(
    O.liquityUncountedWhose([
      { role: "Batch manager" },
      { role: "Interest delegate" },
      { role: "Interest delegate" },
      { role: "Batch manager", n: 0 },
    ]),
    ["a batch manager’s", "2 interest delegates’"],
  );
  assert.deepEqual(
    [
      O.liquityRoleWords("Batch manager"),
      O.liquityRoleWords("2 batch managers"),
      O.liquityRoleWords("Interest delegate"),
    ],
    [
      { who: "a batch manager", whose: "a batch manager’s", the: "the batch manager" },
      { who: "2 batch managers", whose: "2 batch managers’", the: "the batch managers" },
      { who: "an interest delegate", whose: "an interest delegate’s", the: "the interest delegate" },
    ],
  );
});

test("one map: on a partial read with the manager's changes served, the address's count is the rows read (ui-jobs 1000)", () => {
  const json = structuredClone(oneJson);
  json.total_rows = 40;
  json.rate_totals["rate:WETH"] = 10;
  const m = Q.buildLiquityRailModel(Q.liquityRailAnswer(json), CTX).stationMarks.find((x) => x.id === "rate:weth");
  assert.deepEqual([m.changes, m.byOwn, m.byDelegate, m.delegateServed], [10, 2, 1, true]);
  // The group's name says its counts are the rows read.
  const model = Q.buildLiquityRailModel(Q.liquityRailAnswer(json), CTX);
  const v = O.liquityOneMapView(cfg, O.liquityOneMapState(cfg, model, json._unserved_parties));
  assert.equal(
    v.rates.find((x) => x.group === "weth").label,
    "Interest rate: set 2 times by this address, 1 time by a batch manager in the newest 16 transactions read",
  );
  // Not served: every change counted is the address's.
  json.rows = json.rows.filter((x) => !x.tx_hash.startsWith("0x6c6c"));
  const n = Q.buildLiquityRailModel(Q.liquityRailAnswer(json), CTX).stationMarks.find((x) => x.id === "rate:weth");
  assert.deepEqual([n.byOwn, n.byDelegate, n.delegateServed], [10, 0, undefined]);
});

test("one map: the trunks for other answers: two bands redeemed, the lowest redeemed or used the last band, none used (ui-jobs 1000)", () => {
  const variant = (edit) => {
    const st = structuredClone(oneState);
    edit(st);
    return O.liquityOneMapView(cfg, st);
  };
  const lane = (v, id) => v.lanes.find((x) => x.id === id);
  const at = (v, id) => v.stations.find((s) => s.id === id).at;
  const press = (v) => v.lanes.filter((x) => x.select === "lane:lowest-rate");
  // Two bands redeemed: one line to wstETH, the lower; WETH's tap a fork
  // off it. The trunk keeps its press over that line, and Redemptions
  // lights both taps and both Troves.
  const two = variant((st) => (st.hits["redeemed:wsteth"] = 2));
  const low = lane(two, "from-redemptions:wsteth");
  assert.deepEqual(low.points[0], at(two, "redemptions"));
  assert.notDeepEqual(lane(two, "from-redemptions:weth").points[0], at(two, "redemptions"));
  const hit = lane(two, "red-trunk-press");
  assert.deepEqual([hit.select, hit.hitOnly, hit.points[0]], ["lane:lowest-rate", true, at(two, "redemptions")]);
  assert.ok(two.lanes.indexOf(low) < two.lanes.indexOf(hit));
  const lit = M.railOneLit(two, "station:redemptions");
  for (const s of [
    "hit:from-redemptions:weth",
    "hit:from-redemptions:wsteth",
    "lane:lowest-rate",
    "station:troves:weth",
    "station:troves:wsteth",
  ])
    assert.ok(lit.has(s), s);
  assert.ok(!lit.has("lane:from-redemptions:reth"));
  // The lowest redeemed band the last: no idle stretch left, the press
  // still on the trunk.
  const last = variant((st) => (st.hits["redeemed:reth"] = 1));
  assert.deepEqual(
    last.lanes.filter((x) => x.id.startsWith("red-trunk:")),
    [],
  );
  assert.deepEqual(
    press(last).map((x) => x.id),
    ["red-trunk-press"],
  );
  assert.deepEqual(lane(last, "from-redemptions:reth").points[0], at(last, "redemptions"));
  // The lowest used band the last: the gas trunk whole in the service
  // grey, each deposit its own branch; the Gas pool lights every used
  // band's deposit and Troves.
  const used = variant((st) => (st.used.reth = true));
  const trunk = lane(used, "gas-trunk");
  assert.deepEqual([trunk.look, trunk.points[0]], ["lane", at(used, "gas-pool")]);
  for (const k of ["weth", "wsteth", "reth"])
    assert.notDeepEqual(lane(used, `gas-deposit:${k}`).points[0], at(used, "gas-pool"), k);
  const gas = M.railOneLit(used, "station:gas-pool");
  for (const k of ["weth", "wsteth", "reth"]) {
    assert.ok(gas.has(`lane:gas-deposit:${k}`), k);
    assert.ok(gas.has(`station:troves:${k}`), k);
  }
  // On the fixture, wstETH the lowest used, WETH's deposit lit too.
  assert.ok(M.railOneLit(one, "station:gas-pool").has("lane:gas-deposit:weth"));
  assert.ok(!M.railOneLit(one, "station:gas-pool").has("lane:gas-deposit:reth"));
  // No band used: the gas trunk idle and whole, no deposit lit.
  const idle = variant((st) => {
    for (const k of Object.keys(st.used)) st.used[k] = false;
  });
  const it = lane(idle, "gas-trunk");
  assert.deepEqual([it.look, it.points[0]], ["idle", at(idle, "gas-pool")]);
  assert.ok(![...M.railOneLit(idle, "station:gas-pool")].some((s) => s.startsWith("lane:gas-deposit:")));
});

test("one map: under a gap the routes Rails cannot see stay dotted; the branch strands stand muted", () => {
  const BLIND = ["surplus", "stake-vote", "pools", "dex-swaps"];
  for (const status of ["too_heavy", "unserved", "incomplete"]) {
    const m = Q.buildLiquityRailModel(Q.liquityRailAnswer({ ...oneJson, status, rows: null }), CTX);
    const v = O.liquityOneMapView(cfg, O.liquityOneMapState(cfg, m));
    assert.ok(m.gap && v.gap, status);
    const kind = (t) => t.route.split(":")[0];
    const dotted = v.tracks.filter((t) => t.dotted);
    assert.deepEqual([...new Set(dotted.map(kind))].sort(), [...BLIND].sort(), status);
    // Every branch's Surplus claim dotted; its Borrow and Earn strands not.
    for (const b of cfg.branches) {
      assert.equal(v.tracks.find((t) => t.route === `surplus:${b.key}`).dotted, true, `${status} ${b.key}`);
      for (const k of ["borrow", "earn"]) {
        const t = v.tracks.find((x) => x.route === `${k}:${b.key}`);
        assert.equal(t.dotted, undefined, `${status} ${k}:${b.key}`);
        assert.equal(t.look, "idle", `${status} ${k}:${b.key}`);
      }
    }
    assert.equal(v.tracks.find((t) => t.route === "other-addresses").dotted, undefined, status);
    // An unused band's words for a screen reader say none is counted.
    assert.ok(
      v.bands.filter((b) => !b.used).every((b) => b.idleWords === ", not counted"),
      status,
    );
  }
});

test("one map: the sample answer without parties draws none dotted", () => {
  const m = Q.buildLiquityRailModel(Q.liquityRailAnswer(read("sample")), CTX);
  const v = O.liquityOneMapView(cfg, O.liquityOneMapState(cfg, m));
  assert.ok(v.parties.every((p) => p.counted));
  // rETH holds a Trove in the sample: its band is used.
  assert.equal(v.bands.find((b) => b.key === "reth").used, true);
});

test("one map: the address a row of touching circles, one per route it sends, in order, nothing crossing (ui-jobs 1000)", () => {
  const h = one.hub;
  const D = 2 * M.RAIL_ONE_STATION.r + M.RAIL_ONE_STATION.ring;
  const fan = one.tracks.filter((t) => /^(redeem|stake-vote|borrow:|earn:|surplus:)/.test(t.route));
  assert.equal(h.circles.length, fan.length);
  assert.equal(fan.length, 3 * cfg.branches.length + 2);
  // Upright, touching, top to bottom.
  h.circles.slice(1).forEach((c, i) => {
    assert.equal(c.at[0], h.circles[i].at[0]);
    assert.equal(c.at[1] - h.circles[i].at[1], D);
  });
  // Each route leaves its own circle, in the order its row lies; an unused
  // one's circle idle.
  const start = (t) => (t.route.startsWith("surplus:") ? t.points.at(-1) : t.points[0]);
  const row = (t) => (t.route.startsWith("surplus:") ? t.points[0][1] : t.points.at(-1)[1]);
  const byCircle = h.circles.map((c) => fan.find((t) => start(t).join(",") === c.at.join(",")));
  assert.ok(byCircle.every(Boolean), "every circle has its route");
  byCircle.slice(1).forEach((t, i) => assert.ok(row(t) > row(byCircle[i]), `${t.route} below ${byCircle[i].route}`));
  h.circles.forEach((c, i) => assert.equal(!!c.idle, byCircle[i].look === "idle", byCircle[i].route));
  // Every stretch level, upright or 45°.
  for (const t of fan)
    t.points.slice(1).forEach((b, k) => {
      const [dx, dy] = [Math.abs(b[0] - t.points[k][0]), Math.abs(b[1] - t.points[k][1])];
      assert.ok(dx === 0 || dy === 0 || dx === dy, `${t.route} stretch ${k}`);
    });
  // The routes out from the stem circle and the small station.
  assert.deepEqual(one.tracks.find((t) => t.route === "other-addresses").points[0], h.stem);
  for (const id of ["pools", "dex-swaps"]) assert.deepEqual(one.tracks.find((t) => t.route === id).points[0], h.annex);
  // No two routes' stretches cross.
  const segs = one.tracks.flatMap((t) => t.points.slice(1).map((b, i) => [t.route, t.points[i], b]));
  const cross = ([, a, b], [, p, q]) => {
    const d = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
    return d(a, b, p) * d(a, b, q) < 0 && d(p, q, a) * d(p, q, b) < 0;
  };
  for (const s of segs) for (const t of segs) if (s[0] < t[0]) assert.ok(!cross(s, t), `${s[0]} crosses ${t[0]}`);
});

test("one map: chevrons only on one-way flows, mid-run, clear of stations and pips; value leaving keeps its arrowhead (ui-jobs 1000)", () => {
  const t = (id) => one.tracks.find((x) => x.route === id);
  const l = (id) => one.lanes.find((x) => x.id === id);
  // A route moves value both ways: none on any.
  for (const x of one.tracks) assert.equal(x.chevrons, undefined, x.route);
  // A one-way flow's chevron in place of its head; a line ending on a
  // station joins it with none (the PIL), and the liquidator's share,
  // ending on no station, keeps its head.
  assert.ok(l("interest:weth").chevrons.length >= 1);
  assert.equal(l("interest:weth").head, undefined);
  assert.equal(l("pil-trunk").head, undefined);
  const ends = new Set(one.stations.filter((s) => s.shape !== "arrow").flatMap((s) => (s.stops ?? [s.at]).map(String)));
  for (const x of [...one.lanes, ...one.tracks])
    if (x.head) assert.ok(!ends.has(String(x.points.at(-1))), x.id ?? x.route);
  // Other addresses in the address's Facehash colour.
  assert.equal(t("other-addresses").holderInk, true);
  assert.equal(l("gas-comp").head, "right");
  // A cased act has neither arrowhead nor chevron.
  for (const id of ["liquidations:wsteth", "from-redemptions:weth"]) {
    assert.equal(l(id).dashed, true);
    assert.equal(l(id).head, undefined, id);
    assert.equal(l(id).chevrons, undefined, id);
  }
  // Clear of a station and of a pip.
  const keep = [...one.stations.flatMap((s) => s.stops ?? [s.at]), ...one.counts.map((c) => c.at)];
  for (const x of [...one.tracks, ...one.lanes])
    for (const c of x.chevrons ?? [])
      for (const k of keep) assert.ok(Math.hypot(c.at[0] - k[0], c.at[1] - k[1]) >= 18, `${x.select} chevron clear`);
  // The geometry: a long stretch takes two, a short one none.
  assert.equal(
    M.railOneChevrons(
      [
        [0, 0],
        [1000, 0],
      ],
      [],
    ).length,
    2,
  );
  assert.equal(
    M.railOneChevrons(
      [
        [0, 0],
        [20, 0],
      ],
      [],
    ).length,
    0,
  );
  assert.equal(
    M.railOneChevrons(
      [
        [0, 0],
        [0, 100],
      ],
      [],
    )[0].angle,
    90,
  );
});

test("strands: touching, offsets one width apart about the centre, and a polyline moved to its right", () => {
  assert.deepEqual(
    L.railStrands(["collateral", "debt"]).map((s) => s.offset),
    [-2, 2],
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

test("cased acts: the border's tone reaches 3:1 on the canvas and on a band, light and dark (ui-jobs 1000)", () => {
  const src =
    readFileSync(new URL("../../components/shared/rail-map/rail-one-map.tsx", import.meta.url), "utf8") +
    readFileSync(new URL("../../components/shared/rail-map/rail-one-drawing.tsx", import.meta.url), "utf8");
  const ink = (v) => {
    const m = src.match(new RegExp(`\\[--${v}:(#[0-9A-Fa-f]{6})\\] dark:\\[--${v}:(#[0-9A-Fa-f]{6})\\]`));
    assert.ok(m, v);
    return { light: m[1], dark: m[2] };
  };
  const band = ink("one-band");
  for (const tone of ["one-caution", "one-critical"]) {
    const t = ink(tone);
    for (const c of [...L.RAIL_CANVAS.light, band.light]) assert.ok(L.railContrast(t.light, c) >= 3, `${tone} on ${c}`);
    for (const c of [...L.RAIL_CANVAS.dark, band.dark]) assert.ok(L.railContrast(t.dark, c) >= 3, `${tone} on ${c}`);
  }
  // A border at least 1.5 at zoom 1, the whole about a line.
  assert.ok(L.RAIL_CASED.map.edge >= 1.5 && L.RAIL_CASED.map.w === 5);
});

test("strands: each side's ink reaches 3:1 on its canvas", () => {
  // The inks are app/globals.css's vars, light on :root then dark on .dark.
  const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
  for (const [side, v] of Object.entries(L.RAIL_STRAND_INK)) {
    const name = v.match(/^var\((--[a-z-]+)\)$/)[1];
    const [light, dark] = [...css.matchAll(new RegExp(`${name}: (#[0-9a-fA-F]{6});`, "g"))].map((m) => m[1]);
    assert.ok(light && dark, side);
    assert.ok(L.railContrast(light, L.RAIL_CANVAS.light[0]) >= 3, `${side} light`);
    assert.ok(L.railContrast(dark, L.RAIL_CANVAS.dark[0]) >= 3, `${side} dark`);
  }
});

test("one map: a chosen station lights the lines ending on it and the stations at their far ends; the address its routes (ui-jobs 1000)", () => {
  assert.deepEqual([...M.railOneLit(one, "station:stability-pool:weth")].sort(), [
    "holder",
    "lane:interest-pool:weth",
    "lane:liquidations:weth",
    "route:earn:weth",
    "station:interest-router:weth",
    "station:troves:weth",
  ]);
  // The address: every route it has.
  const all = M.railOneLit(one, "holder");
  for (const t of one.tracks) assert.ok(all.has(t.select), t.select);
  // Anything else lights nothing here.
  assert.equal(M.railOneLit(one, "route:borrow:weth").size, 0);
});

test("one map: the redemption tap one curve from level to 45°; a flow meeting another at a right angle curves into it (ui-jobs 1000)", () => {
  const l = (id) => one.lanes.find((x) => x.id === id);
  // Level, then 45° straight into the Troves' east node: no upright stub.
  const tap = l("from-redemptions:weth").points;
  const [b, c] = tap.slice(-2);
  assert.equal(Math.abs(c[0] - b[0]), Math.abs(c[1] - b[1]));
  assert.equal(tap[tap.length - 3][1], b[1]);
  // A tap not redeemed through leaves the trunk from upstream, along it
  // for one join.
  const idle = l("from-redemptions:wsteth").points;
  assert.equal(idle[0][0], idle[1][0]);
  assert.equal(idle[1][1] - idle[0][1], M.RAIL_ONE_JOIN);
  // The geometry: a one-way flow ending on a trunk's middle merges down
  // it; a trunk carried straight on is no joint; a flow from a station
  // stays as drawn.
  const lanes = [
    {
      points: [
        [0, 0],
        [0, 100],
      ],
      way: "one",
    },
    {
      points: [
        [-50, 50],
        [0, 50],
      ],
      way: "one",
    },
    {
      points: [
        [0, 100],
        [0, 200],
      ],
      way: "one",
    },
    {
      points: [
        [50, 150],
        [0, 150],
      ],
      way: "two",
    },
    {
      points: [
        [0, 180],
        [-50, 180],
      ],
      way: "one",
    },
  ];
  M.railOneJoinCurves(lanes, [[0, 180]]);
  assert.deepEqual(lanes[1].points.at(-1), [0, 50 + M.RAIL_ONE_JOIN]);
  assert.deepEqual(lanes[0].points, [
    [0, 0],
    [0, 100],
  ]);
  assert.deepEqual(lanes[3].points.at(-1), [0, 150 - M.RAIL_ONE_JOIN]);
  assert.deepEqual(lanes[4].points, [
    [0, 180],
    [-50, 180],
  ]);
});

test("one map: names only on the surface; the gas trunk named along it, the facts in the sheets", () => {
  // No explainer under Redemptions; the gas deposit's lane carries its name,
  // the docs' "liquidation reserve" (Miles, 17 Dec 2026).
  assert.ok(!one.texts.some((t) => /lowest rate first|for collateral at/.test(t.text)));
  assert.ok(one.lanes.filter((l) => l.id.startsWith("gas-deposit:")).every((l) => l.label === "liquidation reserve"));
  // A band's strand names on one centre column, each word by its strand.
  for (const r of ["borrow:weth", "earn:weth", "surplus:weth"]) {
    const t = one.tracks.find((x) => x.route === r);
    assert.equal(t.name.anchor, "middle");
    for (const n of (t.strandNames ?? []).slice(1)) assert.deepEqual(n.at, t.name.at);
  }
  assert.deepEqual(
    one.tracks.find((x) => x.route === "earn:weth").strandNames.map((n) => n.text),
    ["Deposit", "Collateral gains"],
  );
  // The pip's number, over the line, clear of the column's widest word
  // there.
  const earn = one.tracks.find((x) => x.route === "earn:weth");
  assert.ok(earn.pill[0] + 10 < earn.name.at[0] - 31);
  // Counts stand over their line unless on an upright one.
  assert.ok(one.counts.every((c) => c.side == null || c.side === "left" || c.side === "right"));
  // None on the stakers' votes either: the line's sheet says what they do.
  assert.equal(one.lanes.find((l) => l.id === "votes").label, "");
  assert.ok(!one.texts.some((t) => /votes direct/.test(t.text)));
  assert.match(oneModel.lanes.votes.note, /LQTY staking votes direct where the PIL initiatives’ 25% of interest goes/);
  const gas = one.texts.find((t) => t.text === "Liquidation reserve");
  assert.equal(gas?.along, "up");
  assert.equal(gas.at[0], one.stations.find((s) => s.id === "gas-pool").at[0]);
  assert.match(oneModel.stations["gas-pool"].blurb, /paid back on close/);
  assert.match(oneModel.stations.redemptions.blurb, /collateral at \$1.*lowest interest rate first/);
});

test("decision 0075 point 8: every coloured line opens its own timeline, which its page resolves; every service line is neutral", () => {
  const by = oneJson.address.toLowerCase();
  const answer = Q.liquityRailAnswer(oneJson);
  // The map page's context (lib/liquity-v2/rail-map-page.ts): each line's
  // timeline on its Trove or deposit page, `?box=route:<id>&by=<address>`.
  const ctx = { ...CTX, timelineHref: (id, place) => Q.liquityRouteTimelineHref(place.href, id, by) };
  const model = Q.buildLiquityRailModel(answer, ctx);
  const state = O.liquityOneMapState(cfg, model, oneJson._unserved_parties);
  const view = O.liquityOneMapView(cfg, state);

  // Service lines: gas compensation, the router's interest and its 75% and
  // 25%, the governance trunk, votes, surplus, the gas deposit and the gas
  // trunk. Neutral, and no selection of theirs is a route's or an act's.
  const SERVICE = /^(gas-comp|interest|interest-pool|interest-gov|pil-trunk|votes|surplus|gas-deposit|gas-trunk)(:|$)/;
  const service = view.lanes.filter((l) => SERVICE.test(l.id));
  for (const k of [
    "gas-comp",
    "interest",
    "interest-pool",
    "interest-gov",
    "pil-trunk",
    "votes",
    "surplus",
    "gas-deposit",
    "gas-trunk",
  ])
    assert.ok(
      service.some((l) => l.id.split(":")[0] === k),
      `${k} drawn`,
    );
  for (const l of service) {
    assert.ok(l.look === "lane" || l.look === "idle", `${l.id} neutral`);
    assert.ok(l.select.startsWith("lane:") || l.select.startsWith("station:"), `${l.id} opens no timeline`);
  }

  // Coloured lines: the address's routes and another address's acts drawn
  // in their tone (a press area over a trunk draws nothing).
  const coloured = [
    ...view.tracks.filter((t) => t.look === "own").map((t) => t.select),
    ...view.lanes.filter((l) => (l.look === "critical" || l.look === "caution") && !l.hitOnly).map((l) => l.select),
  ];
  assert.deepEqual(
    new Set(coloured),
    new Set([
      "route:borrow:weth",
      "route:borrow:wsteth",
      "route:earn:wsteth",
      "route:other-addresses",
      "hit:liquidations:wsteth",
      "hit:from-redemptions:weth",
    ]),
  );
  for (const sel of new Set(coloured)) {
    let href, n;
    if (sel.startsWith("route:")) {
      const r = model.routes[sel.slice(6)];
      [href, n] = [r.timelineHref, r.txs.length];
    } else {
      const [, lane, branch] = sel.split(":");
      const hit = model.lanes[`${lane}:${branch}`].hit;
      [href, n] = [hit.popup.timelineHref, hit.n];
    }
    assert.ok(href, `${sel} links its timeline`);
    const u = new URL(href, "https://x");
    assert.equal(u.searchParams.get("by"), by);
    // The page's resolution (`loadLiquityRouteTxs`): the box names a line,
    // and its transactions on that page's Trove (or the deposit's) are the
    // line's own.
    const id = Q.liquityBoxFromParam(u.searchParams.get("box"));
    assert.ok(id, `${sel}: the page reads its box`);
    const trove = /^\/t\/[^/]+\/(\d+)$/.exec(u.pathname)?.[1] ?? null;
    const txs = Q.liquityRouteTxs(answer, id, trove);
    assert.ok(txs.length > 0, `${sel}: its transactions resolve`);
    assert.equal(txs.length, n, `${sel}: the line's count`);
  }
});

test("byte-identical: the view model of each fixture equals the one drawn before ui-jobs 998 moved its machinery into lib/shared/rail-map/one-map.ts", () => {
  // liquity-v2-one-map.views.json: each fixture's `liquityOneMapView`,
  // saved from origin/preview 1105760b0, before the move.
  const saved = JSON.parse(readFileSync(new URL("./liquity-v2-one-map.views.json", import.meta.url), "utf8"));
  for (const name of ["one-map", "sample", "rate-now"]) {
    const j = read(name);
    const m = Q.buildLiquityRailModel(Q.liquityRailAnswer(j), CTX);
    const v = O.liquityOneMapView(cfg, O.liquityOneMapState(cfg, m, j._unserved_parties ?? []));
    assert.deepEqual(JSON.parse(JSON.stringify(v)), saved[name], name);
  }
});

test("the bars' map (ui-jobs 1028): every route leaves the address's bar level with its row and passes under the protocol's; Borrow is two lines, Collateral over Debt, each its asset's icon; no routes out", () => {
  const j = read("trove-page");
  const m = Q.buildLiquityRailModel(Q.liquityRailAnswer(j), CTX);
  const c1 = { ...cfg, branches: cfg.branches.filter((b) => b.key === "weth") };
  const v = O.liquityOneMapView(c1, O.liquityOneMapState(c1, m, j._unserved_parties ?? []), { bar: true, trove: true });
  const bar = v.hub.bar;
  assert.ok(bar && v.wall, "both bars");
  assert.equal(v.hub.annex, undefined, "no small station");
  const right = bar.x + bar.w;
  assert.ok(v.wall.box.x > right, "the protocol's bar right of the address's");
  const fan = v.tracks.filter(
    (t) => t.route === "redeem" || t.route === "stake-vote" || /^(borrow|earn|surplus):/.test(t.route),
  );
  assert.deepEqual(fan.map((t) => t.route).sort(), [
    "borrow:weth:collateral",
    "borrow:weth:debt",
    "earn:weth",
    "redeem",
    "stake-vote",
    "surplus:weth",
  ]);
  for (const t of fan) {
    const end = t.route.startsWith("surplus:") ? t.points.at(-1) : t.points[0];
    assert.equal(end[0], right, `${t.route} leaves the bar's right edge`);
    assert.ok(end[1] > bar.y && end[1] < bar.y + bar.h, `${t.route} on the bar`);
    assert.ok(end[1] > v.wall.box.y && end[1] < v.wall.box.y + v.wall.box.h, `${t.route} under the protocol's bar`);
  }
  const [col, debt] = ["collateral", "debt"].map((s) => v.tracks.find((t) => t.route === `borrow:weth:${s}`));
  assert.ok(col.points[0][1] < debt.points[0][1], "Collateral over Debt");
  assert.deepEqual(col.points.at(-1), debt.points.at(-1), "both into the Trove's node");
  assert.equal(col.select, "route:borrow:weth");
  assert.equal(debt.select, "route:borrow:weth");
  assert.deepEqual(
    v.icons.map((i) => i.symbol),
    ["WETH", "BOLD"],
  );
  for (const id of ["other-addresses", "pools", "dex-swaps"])
    assert.equal(
      v.tracks.find((t) => t.route === id),
      undefined,
      `no ${id} line`,
    );
  assert.equal(v.stations.find((s) => s.id === "troves:weth").label, "Trove");
  assert.ok(v.size.h >= bar.y + bar.h, "the frame holds the bars");
});

test("the Trove page's frame (ui-jobs 1028): the bars, Collateral and Debt into the Trove, the Trove's lines leaving the frame; the address's other routes left to the full map", () => {
  const j = read("trove-page");
  const m = Q.buildLiquityRailModel(Q.liquityRailAnswer(j), CTX);
  const c1 = { ...cfg, branches: cfg.branches.filter((b) => b.key === "weth") };
  const whole = O.liquityOneMapView(c1, O.liquityOneMapState(c1, m, j._unserved_parties ?? []), {
    bar: true,
    trove: true,
  });
  const { view: v, box } = O.liquityTroveFrame(whole, "weth");
  assert.deepEqual(v.tracks.map((t) => t.route).sort(), ["borrow:weth:collateral", "borrow:weth:debt"]);
  assert.equal(v.hub.circles.length, 2);
  const inBox = ([x, y]) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
  for (const b of [v.hub.bar, v.wall.box]) {
    assert.ok(b.y > box.y && b.y + b.h < box.y + box.h, "the bars inside the frame, top and foot");
    assert.ok(b.x >= box.x && b.x + b.w < box.x + box.w);
  }
  assert.ok(v.stations.some((s) => s.id === "troves:weth"));
  for (const gone of ["stability-pool:weth", "coll-surplus:weth", "staking", "initiatives", "redemptions"])
    assert.equal(
      v.stations.find((s) => s.id === gone),
      undefined,
      `${gone} left to the full map`,
    );
  // Each of the Trove's lines runs past the frame's edge: a stub.
  for (const id of ["liquidations:weth", "surplus:weth"]) {
    const l = v.lanes.find((x) => x.id === id);
    assert.ok(l, id);
    assert.ok(
      l.points.some((p) => !inBox(p)),
      `${id} leaves the frame`,
    );
  }
  for (const s of v.stations) assert.ok((s.stops ?? [s.at]).some(inBox), `${s.id} in the frame`);
  assert.ok(box.w / box.h > 2, "wider than twice its height");
});

test("the Trove frame spread taller (railOneStretch, Miles 14 Dec 2026): places move from the frame's top, sizes and x stay; 1 leaves the view", () => {
  const j = read("trove-page");
  const m = Q.buildLiquityRailModel(Q.liquityRailAnswer(j), CTX);
  const c1 = { ...cfg, branches: cfg.branches.filter((b) => b.key === "weth") };
  const whole = O.liquityOneMapView(c1, O.liquityOneMapState(c1, m, j._unserved_parties ?? []), {
    bar: true,
    trove: true,
  });
  const { view: v, box } = O.liquityTroveFrame(whole, "weth");
  assert.equal(ST.railOneStretch(v, box.y, 1), v);
  const k = 1.25;
  const s = ST.railOneStretch(v, box.y, k);
  const y = (n) => box.y + (n - box.y) * k;
  assert.equal(s.hub.bar.y, y(v.hub.bar.y));
  assert.equal(s.hub.bar.h, v.hub.bar.h * k);
  assert.equal(s.hub.bar.w, v.hub.bar.w);
  assert.equal(s.wall.box.h, v.wall.box.h * k);
  for (const [a, b] of v.tracks.map((t, i) => [t, s.tracks[i]]))
    assert.deepEqual(
      b.points,
      a.points.map(([px, py]) => [px, y(py)]),
    );
  const t0 = v.stations.find((x) => x.id === "troves:weth");
  const t1 = s.stations.find((x) => x.id === "troves:weth");
  assert.deepEqual(t1.at, [t0.at[0], y(t0.at[1])]);
  for (const [a, b] of v.icons.map((c, i) => [c, s.icons[i]])) assert.equal(b.at[1], y(a.at[1]));
  // A level chevron keeps its angle; a slanted one turns steeper.
  for (const [a, b] of v.lanes.flatMap((l, i) => (l.chevrons ?? []).map((c, n) => [c, s.lanes[i].chevrons[n]]))) {
    if (a.angle % 180 === 0) assert.equal(b.angle, a.angle);
    else if (a.angle % 90 !== 0) assert.notEqual(b.angle, a.angle);
  }
});

test("the protocol map (ui-jobs 1028): drawn for no address, every branch and line unused, the bar 'Any address', nothing counted", () => {
  const m = Q.buildLiquityRailModel(Q.liquityRailAnswer({ status: "ok", rows: [] }), CTX);
  const v = O.liquityOneMapView(cfg, O.liquityOneMapState(cfg, m, []), { bar: true, anyone: true });
  assert.deepEqual(
    v.bands.map((b) => b.key),
    cfg.branches.map((b) => b.key),
  );
  for (const b of v.bands) {
    assert.equal(b.used, false, b.key);
    assert.equal(b.idleWords, undefined, `${b.key} says nothing of an address`);
    // The lines carry the assets' icons: the head is the branch's name alone.
    assert.equal(b.plain, true, b.key);
    assert.equal(b.title, `${b.symbol} branch`);
  }
  assert.equal(v.hub.name, "Any address");
  assert.ok(v.hub.bar && v.wall, "both bars");
  assert.equal(v.counts.filter((c) => c.n > 0).length, 0, "no count");
  for (const t of v.tracks) assert.notEqual(t.look, "own", `${t.route} unused`);
  // Every route the address map draws is on it.
  const withRows = O.liquityOneMapView(cfg, O.liquityOneMapState(cfg, oneModel, []), { bar: true });
  assert.deepEqual(
    [...new Set(v.tracks.map((t) => t.route))].sort(),
    [...new Set(withRows.tracks.map((t) => t.route))].sort(),
  );
});

test("a Trove's expanded view (ui-jobs 1028): its branch drawn, the other branches as stubs off the address's bar, fading, each named and linked", () => {
  const j = read("trove-page");
  const m = Q.buildLiquityRailModel(Q.liquityRailAnswer(j), CTX);
  const c1 = { ...cfg, branches: cfg.branches.filter((b) => b.key === "weth") };
  const stubs = ["wsteth", "reth"].map((key) => ({
    key,
    name: `${key} branch`,
    href: `/m?focus=${key}`,
    linkText: "View on the map",
  }));
  const plain = O.liquityOneMapView(c1, O.liquityOneMapState(c1, m, []), { bar: true });
  const v = O.liquityOneMapView(c1, O.liquityOneMapState(c1, m, []), { bar: true, stubs });
  const st = v.tracks.filter((t) => t.route.startsWith("stub:"));
  assert.deepEqual(
    st.map((t) => t.route),
    ["stub:wsteth", "stub:reth"],
  );
  for (const t of st) {
    assert.equal(t.inert, true);
    assert.equal(t.fades, true);
    assert.equal(t.look, "idle");
    // From the far end to the address's bar's right edge.
    assert.ok(t.points[0][0] > t.points[t.points.length - 1][0], "reversed: fades at its far end");
    assert.equal(t.points[t.points.length - 1][0], v.hub.circles[0].at[0]);
  }
  for (const s of stubs) assert.ok(v.texts.some((t) => t.text === s.name && t.link?.href === s.href));
  // The stubs push Stake & vote down, and without them the map is as it was.
  const gy = (x) => x.tracks.find((t) => t.route === "stake-vote").points[0][1];
  assert.ok(gy(v) > gy(plain));
  assert.equal(plain.tracks.filter((t) => t.route.startsWith("stub:")).length, 0);
});

test("each Trove event's lines (ui-jobs 1028): every event in both Trove fixtures lands on parts of its Trove's segment, Collateral and Debt each their own; every operation is mapped; the segment draws no counts", () => {
  for (const [trove, map] of [
    ["sample", "trove-page"],
    ["sample2", "trove-page-2"],
  ]) {
    const t = JSON.parse(
      readFileSync(new URL(`../fixtures/liquity-v2-trove-page/${trove}.json`, import.meta.url), "utf8"),
    );
    const k = t.collateralType.toLowerCase();
    const j = read(map);
    const m = Q.buildLiquityRailModel(Q.liquityRailAnswer(j), CTX);
    const c1 = { ...cfg, branches: cfg.branches.filter((b) => b.key === k) };
    const { view: framed } = O.liquityTroveFrame(
      O.liquityOneMapView(c1, O.liquityOneMapState(c1, m, j._unserved_parties ?? []), { bar: true, trove: true }),
      k,
    );
    const v = EL.liquityTroveSegment(framed, k);
    assert.deepEqual(v.counts, []);
    assert.ok(v.rates.every((r) => r.own === 0));
    // Collateral and Debt each their own press, each icon on its line.
    for (const side of ["collateral", "debt"]) {
      const sel = EL.liquityTroveSide(k, side);
      assert.equal(v.tracks.filter((x) => x.select === sel).length, 1, sel);
      assert.equal(v.icons.filter((x) => x.select === sel && x.line === sel).length, 1, sel);
    }
    assert.equal(v.tracks.filter((x) => x.select === `route:borrow:${k}`).length, 0);
    const parts = new Set([
      "holder",
      ...v.tracks.map((x) => x.select),
      ...v.rates.map((x) => x.select),
      ...v.lanes.map((x) => x.select),
    ]);
    for (const e of t.timeline.events) {
      const lines = EL.liquityEventLines(e.context.data.operation, k);
      assert.ok(lines.length, `${trove}: ${e.context.data.operation} mapped`);
      // A redemption or liquidation names its line's `hit:` and `lane:`
      // selects; the segment draws one of them.
      const twin = (l) => l.replace(/^(hit|lane):/, (_, p) => (p === "hit" ? "lane:" : "hit:"));
      for (const line of lines) assert.ok(parts.has(line) || parts.has(twin(line)), `${trove}: ${line} on the segment`);
    }
  }
  for (const op of [
    "openTrove",
    "closeTrove",
    "adjustTrove",
    "adjustTroveInterestRate",
    "applyPendingDebt",
    "liquidate",
    "redeemCollateral",
    "openTroveAndJoinBatch",
    "setInterestBatchManager",
    "removeFromBatch",
    "transferTrove",
    "setBatchManagerAnnualInterestRate",
    "adjustZombieTrove",
    "adjustUnredeemableZombieTrove",
  ])
    assert.ok(EL.LIQUITY_EVENT_LINE_OPS.includes(op), op);
  assert.deepEqual(EL.liquityEventLines("somethingNew", "weth"), []);
  // A redemption filters under the line's select redeemed or not.
  assert.deepEqual(EL.liquityEventLines("redeemCollateral", "WETH"), [
    "hit:from-redemptions:weth",
    "lane:from-redemptions:weth",
  ]);
  assert.equal(EL.liquityLineName("hit:from-redemptions:weth"), "Redemption");
  // Opening and closing move the liquidation reserve on its lane.
  assert.ok(EL.liquityEventLines("openTrove", "weth").includes("lane:gas-deposit:weth"));
  assert.ok(EL.liquityEventLines("closeTrove", "weth", { debt: true }).includes("lane:gas-deposit:weth"));
  assert.ok(!EL.liquityEventLines("adjustTrove", "weth").includes("lane:gas-deposit:weth"));
  // An adjust lands on the sides it moved; one that names neither, on both.
  assert.deepEqual(EL.liquityEventLines("adjustTrove", "WETH", { debt: true }), ["route:borrow:weth:debt"]);
  assert.deepEqual(EL.liquityEventLines("adjustTrove", "weth"), [
    "route:borrow:weth:collateral",
    "route:borrow:weth:debt",
  ]);
});
