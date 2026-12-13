// The Compound V3 one map (ui-jobs 998): its band model from the fixtures
// (lib/compound-v3/rail-one-map.ts), on Ethereum and Base, as the map page
// builds them (lib/compound-v3/rail-map-page.ts `compoundOneState`).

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

const C = await import("../../lib/compound-v3/rail-map.ts");
const CF = await import("../../lib/compound-v3/rail-map-family.ts");
const FX = await import("../../lib/compound-v3/rail-map-fixture.ts");
const O = await import("../../lib/compound-v3/rail-one-map.ts");
const S = await import("../../lib/shared/rail-map/one-map.ts");
const ST = await import("../../lib/compound-v3/one-map-steps.ts");

const read = (dir, name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${dir}/${name}.json`, import.meta.url), "utf8"));

/** The one map's state and view for a fixture, as the page builds them. */
function build(dir, name, setting = CF.COMPOUND_V3_ETHEREUM_RAIL) {
  const json = read(dir, name);
  const r = FX.compoundV3FixtureRead(json, setting);
  const a = r.answer;
  const groups = C.compoundRailGroups(a, r.tokens, setting);
  const address = json.address;
  const ctx = {
    groups,
    tokens: r.tokens,
    positionHref: (m) => `${setting.explorerPath}/${m}/${address}`,
    ...(setting !== CF.COMPOUND_V3_ETHEREUM_RAIL ? { setting } : {}),
  };
  const opts = { owner: address };
  const models = {
    whole: C.buildCompoundRailModel(a, ctx, opts),
    own: C.buildCompoundRailModel(O.compoundOneAnswerOf(a, "own"), ctx, opts),
    absorb: C.buildCompoundRailModel(O.compoundOneAnswerOf(a, "absorb"), ctx, opts),
  };
  const state = O.compoundOneMapState(setting, groups, a, models, address, r.roster ?? null);
  return { json, answer: a, models, state, view: O.compoundOneMapView(state), address };
}

const one = build("compound-v3-rail-map", "one-map");
const heavy = build("compound-v3-rail-map", "too-heavy");
const base = build("compound-v3-base-rail-map", "borrower", CF.COMPOUND_V3_BASE_RAIL);
const by = (view, sel) => view.stations.find((s) => s.select === sel);

test("bands: a band per Comet used, named alone, then one greyed band for the rest with its names", () => {
  // A head only names (decision 0075 point 10): the reserves against their
  // target are the Reserves sheet's tiles.
  assert.deepEqual(
    one.view.bands.map((b) => [b.key, b.title, b.used, b.note ?? null, b.names ?? null]),
    [
      ["usdc", "cUSDCv3", true, null, null],
      ["weth", "cWETHv3", true, null, null],
      ["other", "1 other market", false, null, "cUSDTv3"],
    ],
  );
  assert.equal(base.view.bands.at(-1).title, "4 other markets");
  // The only band of its chain drops "other".
  assert.equal(heavy.view.bands.length, 1);
  assert.equal(heavy.view.bands[0].title, "3 markets");
});

test("stations: Supply and Debt, a collateral station per asset used, Transferred, Reserves; the foot's Rewards and the Absorbers", () => {
  const names = one.view.stations.filter((s) => s.select.endsWith(":usdc")).map((s) => [s.select, s.label]);
  assert.deepEqual(names, [
    ["station:supply:usdc", "Supply"],
    ["station:debt:usdc", "Debt"],
    ["station:collateral-weth:usdc", "WETH collateral"],
    ["station:collateral-wbtc:usdc", "WBTC collateral"],
    ["station:transferred:usdc", "Transferred"],
    ["station:split:usdc", ""],
    ["station:reserves:usdc", "Reserves"],
  ]);
  // Named, with no line of words under (decision 0075 point 10).
  for (const x of [one, base, heavy]) {
    assert.ok(
      x.view.stations.every((s) => !s.note),
      "no station note",
    );
    assert.ok(!x.view.texts.some((t) => t.select?.startsWith("station:transferred:")), "no caption under Transferred");
    assert.ok(
      x.view.texts.every((t) => !t.after),
      "the chain's heading alone",
    );
  }
  assert.equal(by(one.view, "station:rewards").label, "Rewards");
  assert.ok(by(one.view, "station:absorbers"));
  assert.equal(by(one.view, "route:withdrawn-to").label, "Other addresses");
  // The greyed band holds one generic collateral station.
  assert.equal(by(one.view, "station:collateral:other").label, "Collateral");
});

test("counts: each coloured route's pips, the absorb's △ on its band, and the withdrawal to another address", () => {
  assert.deepEqual(
    one.view.counts.map((c) => [c.select, c.n]),
    [
      ["route:borrow:usdc", 2],
      ["route:collateral-weth:usdc", 2],
      ["route:collateral-wbtc:usdc", 1],
      ["route:transfer:usdc", 3],
      ["hit:absorb:usdc", 1],
      ["route:supply:weth", 4],
      ["route:withdrawn-to", 1],
    ],
  );
});

test("the interest loop: service lines named at near zoom, no percentages; idle on the greyed band", () => {
  const usdc = one.view.lanes.filter((l) => /^(lent-out|interest|supply-rate|spread):usdc$/.test(l.id));
  assert.deepEqual(
    usdc.map((l) => [l.label, l.look]),
    [
      ["lent out", "lane"],
      ["interest", "lane"],
      ["supply rate", "lane"],
      ["spread", "lane"],
    ],
  );
  for (const l of one.view.lanes) assert.doesNotMatch(l.label ?? "", /%/, l.id);
  assert.ok(one.view.lanes.filter((l) => l.id.endsWith(":other")).every((l) => l.look === "idle"));
});

test("absorb: cased lines between Reserves and Debt, each seized collateral and Supply, the △ on them; a thin pink trigger line runs from the trunk through the bolt to Reserves", () => {
  const hot = one.view.lanes
    .filter((l) => l.select === "hit:absorb:usdc")
    .map((l) => [l.id, l.look, l.dashed ?? false, l.thin ?? false]);
  assert.deepEqual(hot, [
    ["absorbed:usdc", "critical", true, false],
    ["seized:collateral-weth:usdc", "critical", true, false],
    ["seized:collateral-wbtc:usdc", "critical", true, false],
    ["surplus:usdc", "critical", true, false],
    ["absorber:usdc", "party", false, true],
    ["abs-trunk:hot", "party", false, true],
  ]);
  // No assets pass to or from the absorber: nothing cased runs east of
  // Reserves, and the link carries no head, chevron or count of its own.
  const res = one.view.stations.find((s) => s.select === "station:reserves:usdc").at;
  for (const l of one.view.lanes.filter((x) => /^(absorbed|seized|surplus):/.test(x.id)))
    assert.ok(Math.max(...l.points.map((p) => p[0])) <= res[0], `${l.id} stops at Reserves`);
  assert.ok(!one.view.lanes.some((l) => l.id.startsWith("to-absorbers:")));
  const link = one.view.lanes.find((l) => l.id === "absorber:usdc");
  assert.equal(link.head, undefined);
  assert.equal(link.chevrons, undefined);
  // The link runs from the trunk to Reserves through the trigger's dot, the
  // bolt over it; the △ sits on the debt's line from Reserves, between Debt's
  // riser and Reserves.
  assert.deepEqual(one.view.triggers, [
    {
      select: "hit:absorb:usdc",
      group: "usdc",
      at: [one.view.triggers[0].at[0], link.points.at(-1)[1]],
      label: "Another address triggered this in cUSDCv3",
    },
  ]);
  const tri = one.view.counts.find((c) => c.select === "hit:absorb:usdc");
  const into = one.view.lanes.find((l) => l.id === "absorbed:usdc");
  assert.equal(tri.at[1], into.points[0][1], "the △ on the line from Reserves");
  assert.ok(
    tri.at[0] > into.points.at(-1)[0] &&
      tri.at[0] < one.view.lanes.find((l) => l.id === "seized:collateral-weth:usdc").points.at(-1)[0],
  );
  assert.equal(tri.side, "below");
  assert.equal(link.points[0][0], one.view.stations.find((s) => s.select === "station:absorbers").at[0]);
  assert.deepEqual(link.points.at(-1), res, "the link reaches Reserves");
  const dotX = one.view.triggers[0].at[0];
  assert.ok(dotX > res[0] && dotX < link.points[0][0], "the dot on the link, east of Reserves");
  // A Comet never absorbed: its link idle, still thin.
  const idle = [one, base].flatMap((x) =>
    x.view.lanes.filter(
      (l) => l.id.startsWith("absorber:") && !x.state.absorbs.some((a) => l.id === `absorber:${a.market}`),
    ),
  );
  assert.ok(idle.length > 0, "a link on every band");
  for (const l of idle) assert.deepEqual([l.look, l.thin, l.select], ["idle", true, `lane:${l.id}`], l.id);
  const trunk = one.view.lanes.filter((l) => l.id.startsWith("abs-trunk"));
  assert.deepEqual(
    trunk.map((l) => [l.id, l.look]),
    [
      ["abs-trunk:idle", "idle"],
      ["abs-trunk:hot", "party"],
    ],
  );
  for (const l of trunk) assert.deepEqual([l.thin, l.dashed], [true, undefined], l.id);
  // The hot trunk reaches the absorbed band's link; the idle one runs on below it.
  // One stroke at the lowest liquidated band: the pink trunk ends where the
  // link's corner starts, on the same x, and the idle trunk goes on from there.
  const hotEnd = trunk[1].points.at(-1);
  assert.deepEqual(link.points[0], [hotEnd[0], hotEnd[1] - 10], "the link turns up along the trunk");
  assert.equal(link.points[1][0], hotEnd[0]);
  assert.equal(hotEnd[1], link.points[1][1] - 10, "the trunk ends where the corner starts");
  assert.deepEqual(trunk[0].points[0], hotEnd, "the idle trunk starts flush");
  assert.ok(trunk[0].points.at(-1)[1] > hotEnd[1]);
  assert.deepEqual(one.state.absorbs[0].seized, ["collateral-weth", "collateral-wbtc"]);
  const sheet = O.compoundOneAbsorbSheet(one.state, one.state.absorbs[0], one.models.absorb);
  assert.equal(
    sheet.lead,
    "Another address triggered this. The market took all of this address’s WETH and WBTC, paid off its 15,000 USDC debt from its reserves, and credited the 210 USDC left over to its supply balance.",
  );
  assert.deepEqual(
    sheet.flows.map((f) => [f.label, f.amounts.map((x) => `${x.text} ${x.asset}`).join()]),
    [
      ["Debt paid off by the market", "15.0K USDC"],
      ["Collateral taken", "10.00 WETH"],
      ["Collateral taken", "0.50 WBTC"],
      ["Left over, credited to this address", "210.00 USDC"],
    ],
  );
  // No surplus, no clause; several absorbs, "N times" and "In all".
  const none = { ...one.models.absorb, routes: { ...one.models.absorb.routes } };
  delete none.routes["supply:usdc"];
  const twice = { ...one.state.absorbs[0], txs: ["0x1", "0x2"] };
  assert.equal(
    O.compoundOneAbsorbSheet(one.state, twice, none).lead,
    "Another address triggered this 2 times. In all, the market took all of this address’s WETH and WBTC and paid off its 15,000 USDC debt from its reserves.",
  );
  assert.doesNotMatch(JSON.stringify(sheet), /absorbed|credited in an absorb/i);
  // No absorb, no hot trunk.
  assert.ok(!heavy.view.lanes.some((l) => l.id === "abs-trunk:hot"));
});

test("absorb's way (Miles, 9 Dec 2026): collateral into Reserves, Reserves to Debt, the surplus to Supply; chevrons on the lit lines only", () => {
  const at = (sel) => one.view.stations.find((s) => s.select === sel);
  const res = at("station:reserves:usdc").at;
  const lane = (id) => one.view.lanes.find((l) => l.id === id);
  const debt = lane("absorbed:usdc");
  assert.deepEqual(debt.points[0], res, "the debt line leaves Reserves");
  assert.deepEqual(debt.points.at(-1), at("station:debt:usdc").stops[1], "and ends on Debt");
  assert.equal(debt.label, "liquidated");
  for (const kind of ["collateral-weth", "collateral-wbtc"]) {
    const l = lane(`seized:${kind}:usdc`);
    assert.deepEqual(l.points[0], at(`station:${kind}:usdc`).stops[1], `${kind} leaves its station`);
    assert.deepEqual(l.points.at(-1), res, `${kind} ends on Reserves`);
    assert.ok(l.points.at(-2)[1] > res[1], `${kind} rises into Reserves from below`);
  }
  // The surplus (Miles, "short line"): Debt up into Supply, between the
  // stations' west nodes, clear of "lent out" on their east ones; no bridge.
  const sur = lane("surplus:usdc");
  const debtStation = at("station:debt:usdc");
  const supplyStation = at("station:supply:usdc");
  assert.deepEqual(sur.points, [debtStation.stops[0], supplyStation.stops[0]]);
  assert.equal(sur.select, "hit:absorb:usdc");
  assert.equal(sur.bridges, undefined);
  assert.ok(!one.view.lanes.some((l) => l.bridges?.length && /^(absorbed|seized|surplus|spread):/.test(l.id)));
  const lent = lane("lent-out:usdc");
  assert.notEqual(sur.points[0][0], lent.points[0][0], "off the lent-out line");
  assert.ok(lent.labelAt[0] > lent.points[0][0], "lent out's caption inside the loop, clear of the surplus");
  const box = one.view.bands.find((b) => b.key === "usdc").box;
  for (const [x, y] of sur.points)
    assert.ok(x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h, `${x},${y} in the band`);
  // The captions stand where they were: "supply rate" right of the split,
  // "spread" centred on its run.
  const sr = lane("supply-rate:usdc");
  assert.ok(sr.labelAt[0] > sr.points[0][0] && sr.anchor === "start");
  const sp = lane("spread:usdc");
  assert.equal(sp.labelAt[0], (sp.points[0][0] + sp.points[1][0]) / 2);
  for (const l of [debt, sur, lane("seized:collateral-weth:usdc")]) {
    assert.equal(l.way, "one", l.id);
    assert.ok(l.chevrons?.length > 0, `${l.id} shows its way`);
  }
  assert.equal(debt.chevrons[0].angle, 180, "the debt's chevron points back toward Debt");
  // Idle absorb lines and Liquity-style dashed acts keep no way.
  for (const l of one.view.lanes.filter((x) => /^(absorbed|seized):/.test(x.id) && x.look === "idle"))
    assert.equal(l.chevrons, undefined, l.id);
  // No surplus, no line.
  const none = { ...one.state, absorbs: one.state.absorbs.map((a) => ({ ...a, surplus: false })) };
  assert.ok(!O.compoundOneMapView(none).lanes.some((l) => l.id.startsWith("surplus:")));
});

test("every coloured line opens its own timeline, filtered by ?box=&by=; rewards and the manager have none", () => {
  const A = one.address;
  for (const [id, r] of Object.entries(one.state.routes)) {
    if (r.state !== "used") {
      assert.equal(r.timeline, null, id);
      continue;
    }
    const m = id === "withdrawn-to" ? "weth" : id.split(":")[1];
    assert.equal(
      r.timeline,
      `/ethereum/compound-v3/${m}/${A}?box=${encodeURIComponent(`route:${id}${id === "withdrawn-to" ? ":weth" : ""}`)}&by=${A}`,
      id,
    );
  }
  assert.equal(one.state.routes.rewards.state, "not-counted");
  assert.equal(one.state.absorbs[0].timeline, `/ethereum/compound-v3/usdc/${A}?box=absorb%3Ausdc&by=${A}`);
  // Base links Base's position pages.
  for (const r of Object.values(base.state.routes))
    if (r.timeline) assert.match(r.timeline, /^\/base\/compound-v3\/[a-z]+\/0x982c/);
});

test("?box=: each line's filter names its transactions as the map counts them", () => {
  const f = (box) => O.compoundOneBoxFilter(one.models, one.state, one.answer, one.address, box);
  const t = f("route:transfer:usdc");
  assert.equal(t.txs.length, 3);
  assert.equal(t.onWords, "where this address moved a balance to or from another address in cUSDCv3");
  assert.equal(t.mapName, "Compound V3 map");
  assert.equal(f("route:supply:weth").txs.length, 4);
  assert.equal(f("route:supply:weth").route, "WETH Supply");
  assert.equal(f("route:collateral-wbtc:usdc").route, "WBTC collateral");
  assert.equal(f("route:withdrawn-to:weth").txs.length, 1);
  assert.equal(
    f("route:withdrawn-to:weth").onWords,
    "where this address withdrew or borrowed from cWETHv3 to another address",
  );
  const a = f("absorb:usdc");
  assert.deepEqual(a.txs, one.state.absorbs[0].txs);
  assert.equal(a.onWords, "where another address absorbed this address in cUSDCv3");
  // A line with no transactions, or no line, filters nothing.
  assert.equal(f("route:borrow:weth"), null);
  assert.equal(f("route:nothing:usdc"), null);
  assert.equal(f(null), null);
});

test("the manager: an uncounted ring after each used Comet's name, its words in the label; the ring points at the band head", () => {
  for (const b of one.view.bands.filter((x) => x.used)) {
    assert.equal(b.party.select, `party:manager:${b.key}`);
    assert.match(
      b.party.label,
      /^Managers in c[A-Z]+v3: Rails does not store manager grants yet, so it cannot say whether this address has one$/,
    );
    assert.deepEqual(S.railOnePointOf(one.view, b.party.select), b.head);
  }
  assert.equal(one.view.bands.find((b) => !b.used).party, undefined);
});

test("rewards: a dotted strand per band to the Rewards station at the foot, uncounted", () => {
  const taps = one.view.tracks.filter((t) => t.select === "route:rewards");
  assert.deepEqual(
    taps.map((t) => [t.route, t.dotted]),
    [
      ["rewards:usdc", true],
      ["rewards:weth", true],
      ["rewards:other", true],
      ["rewards", true],
    ],
  );
  assert.ok(!one.view.counts.some((c) => c.select === "route:rewards"));
});

test("a gap: no strand dotted, no band says its markets were not used, no absorb", () => {
  assert.ok(heavy.state.gap);
  // Dotted is only what Rails cannot see; a gap's lines stand in the
  // unused ink and the key says none is counted (Miles, 13 Dec 2026).
  const strands = heavy.view.tracks.filter((t) => /^(supply|borrow|collateral)[^:]*:/.test(t.route));
  assert.ok(strands.length > 0);
  for (const t of strands) assert.equal(t.dotted, undefined, t.route);
  assert.equal(heavy.view.counts.length, 0);
  assert.deepEqual(heavy.state.absorbs, []);
});

test("focus and card lines: a used Comet centres its band, an unused one the greyed band", () => {
  assert.equal(O.compoundOneFocus(one.state, "usdc"), "usdc");
  assert.equal(O.compoundOneFocus(one.state, "usdt"), "other");
  assert.equal(O.compoundOneFocus(one.state, "nope"), null);
  assert.equal(O.compoundOneCardLine(one.state, "usdc"), "8 transactions");
  assert.equal(O.compoundOneCardLine(one.state, "weth"), "4 transactions");
});

test("the sample fixture: two Comets, one absorb, transfers and a withdrawal to another address", () => {
  assert.deepEqual(one.json.markets, ["usdc", "weth"]);
  assert.equal(one.answer.address ?? one.json.address, "0x963000000000000000000000000000000000c309");
  assert.equal(FX.COMPOUND_V3_RAIL_FIXTURE_ADDRESSES[one.json.address], "one-map");
  assert.match(one.json._note, /^SYNTHETIC/);
});

/** The widest empty run, across and down, between the drawn parts: each
 *  line's segments, and each station, caption, count and band head. */
function widestGutter(view) {
  const iv = { x: [], y: [] };
  const seg = (a, b) => {
    iv.x.push([Math.min(a[0], b[0]), Math.max(a[0], b[0])]);
    iv.y.push([Math.min(a[1], b[1]), Math.max(a[1], b[1])]);
  };
  for (const t of [...view.tracks, ...view.lanes])
    for (let i = 1; i < t.points.length; i++) seg(t.points[i - 1], t.points[i]);
  for (const p of [
    ...view.stations.map((s) => s.at),
    ...view.texts.map((t) => t.at),
    ...view.counts.map((c) => c.at),
    ...view.bands.map((b) => b.head),
  ])
    seg(p, p);
  const widest = (list) => {
    list.sort((a, b) => a[0] - b[0]);
    let end = list[0][1];
    let w = 0;
    for (const [a, b] of list) {
      w = Math.max(w, a - end);
      end = Math.max(end, b);
    }
    return w;
  };
  return { x: widest(iv.x), y: widest(iv.y) };
}

test("decision 0075 point 9: no empty gutter wider than two steps, the trunks a step past the bands", () => {
  for (const x of [one, base, heavy]) {
    const g = widestGutter(x.view);
    assert.ok(g.x <= 2 * S.RAIL_ONE_COMPACT.trunkStep, `across ${g.x}`);
    assert.ok(g.y <= 2 * S.RAIL_ONE_COMPACT.row, `down ${g.y}`);
    // The Absorbers a trunk step past the bands' east edge, its station at
    // the first band's top; Rewards one step further.
    const edge = Math.max(...x.view.bands.map((b) => b.box.x + b.box.w));
    const abs = x.view.stations.find((s) => s.select === "station:absorbers").at;
    const rew = x.view.stations.find((s) => s.select === "station:rewards").at;
    assert.equal(abs[0], edge + S.RAIL_ONE_COMPACT.trunk);
    assert.equal(abs[1], x.view.bands[0].box.y);
    assert.equal(rew[0], abs[0] + S.RAIL_ONE_COMPACT.trunkStep);
    // Bands one step apart.
    for (let i = 1; i < x.view.bands.length; i++) {
      const [a, b] = [x.view.bands[i - 1].box, x.view.bands[i].box];
      assert.equal(b.y - (a.y + a.h), S.RAIL_ONE_COMPACT.bandGap);
    }
  }
});

test("decision 0075 points 9 and 10: the sample's drawing against its size before the compact layout (1112 by 1490)", () => {
  // Then 1116 by 1106, 786 and 430 with point 9; point 10's names-only
  // heads and Rewards' name alone give these.
  assert.deepEqual(one.view.size, { w: 1056, h: 1018 });
  assert.deepEqual(base.view.size, { w: 1056, h: 734 }); // was 1112 by 1106
  assert.deepEqual(heavy.view.size, { w: 1056, h: 430 }); // was 1112 by 656
});

test("card line: a Comet with an absorb and no counted moves reads absorbed, one with neither held", () => {
  const routes = Object.fromEntries(
    Object.entries(one.state.routes).map(([k, r]) => [k, k.endsWith(":usdc") ? { ...r, n: 0 } : r]),
  );
  assert.equal(O.compoundOneCardLine({ ...one.state, routes }, "usdc"), "liquidated");
  assert.equal(O.compoundOneCardLine({ ...one.state, routes, absorbs: [] }, "usdc"), "held");
});

test("the Reserves sheet's statement names the market's base token, and the sheet reads it from the market", () => {
  assert.equal(
    O.compoundOneReservesWords("WETH"),
    "The WETH market’s reserves, in WETH: the spread of borrowers’ interest, less what absorbs pay out. Collateral an absorb takes is held beside them.",
  );
  assert.doesNotMatch(O.compoundOneReservesWords("WETH"), /USDC/);
  const sheet = readFileSync(
    new URL("../../components/protocol/compound/compound-v3-one-map.tsx", import.meta.url),
    "utf8",
  );
  assert.match(sheet, /compoundOneReservesWords\(m\?\.baseSymbol/);
});

test("a position page's line filter: the reserves read neither started nor awaited where not asked", async () => {
  // rail-map-load.ts reads the Comets' reserves through compoundReadBeside,
  // asked by loadCompoundV3Rail's `roster`; the filter passes false.
  let started = 0;
  const never = () => {
    started++;
    return new Promise(() => {});
  };
  const off = ST.compoundReadBeside(false, never);
  assert.equal(started, 0, "not started");
  assert.equal(await off(), null, "answers at once, waiting on nothing");
  // Asked: started at once, beside the answer, and waited on.
  const on = ST.compoundReadBeside(true, never);
  assert.equal(started, 1, "started before the answer is read");
  const late = Symbol("late");
  const first = await Promise.race([on(), new Promise((r) => setTimeout(() => r(late), 20))]);
  assert.equal(first, late, "waits on the read");
  let roster = 0;
  const done = ST.compoundReadBeside(true, async () => ({ usdc: ++roster }));
  assert.deepEqual(await done(), { usdc: 1 });
  assert.deepEqual(await done(), { usdc: 1 }, "one read, however often it is asked for");
});

test("the Ethereum event page drops a line filter's ?box= and ?by= before it calls the position page", async () => {
  const A = one.address;
  const calls = [];
  const position = async (props) => {
    calls.push({ params: props.params, sp: await props.searchParams });
    return "page";
  };
  const params = Promise.resolve({ market: "usdc", wallet: A, eventId: "e1" });
  const out = await ST.compoundEventToPosition(position, {
    params,
    searchParams: Promise.resolve({ box: "route:borrow:usdc", by: A, folders: "1", tx: "0xabc" }),
  });
  assert.equal(out, "page");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].params, params, "the route's params passed on");
  assert.deepEqual(calls[0].sp, { folders: "1", tx: "0xabc" });
});
