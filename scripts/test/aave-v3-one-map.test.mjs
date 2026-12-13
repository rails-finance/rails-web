// The Aave V3 one map (ui-jobs 998): its band model from the fixtures
// (lib/aave-v3/rail-one-map.ts), SparkLend's on the same code path, as the
// map page builds them (lib/aave-v3/rail-map-page.ts `aaveFamilyOneState`).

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

const A = await import("../../lib/aave-v3/rail-map.ts");
const AF = await import("../../lib/aave-v3/rail-map-family.ts");
const AL = await import("../../lib/aave-v3/rail-map-layout.ts");
const O = await import("../../lib/aave-v3/rail-one-map.ts");
const SP = await import("../../lib/spark/rail-map.ts");
const SF = await import("../../lib/spark/rail-map-family.ts");
const S = await import("../../lib/shared/rail-map/one-map.ts");
const { aaveOneLights } = await import("../../lib/aave-v3/rail-one-lights.ts");

const read = (dir, name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${dir}/${name}.json`, import.meta.url), "utf8"));

/** The one map's state and view for a fixture, as the page builds them. */
function build(json, dep, adapt, reservesOf, positionHref, rosterRead = true) {
  const answer = adapt(json);
  const delegates = {};
  for (const f of answer.footpaths) (delegates[`${f.market}:${f.reserve}`] ??= []).push(A.aaveShort(f.delegate));
  const reserves = reservesOf(
    rosterRead ? json._markets : null,
    A.aaveRailAnswerReserves(answer, (a) => json._tokens?.[a]?.symbol ?? a, dep),
    delegates,
  );
  const ctx = {
    reserves,
    tokens: json._tokens ?? {},
    emodeLabels: rosterRead ? json._markets.emode : undefined,
    positionHref,
    deployment: dep,
  };
  const models = {
    whole: A.buildAaveRailModel(answer, ctx),
    own: A.buildAaveRailModel(O.aaveOneAnswerOf(answer, "own"), ctx),
    atoken: A.buildAaveRailModel(O.aaveOneAnswerOf(answer, "atoken"), ctx),
    liquidation: A.buildAaveRailModel(O.aaveOneAnswerOf(answer, "liquidation"), ctx),
  };
  const state = O.aaveOneMapState(dep, reserves, answer, models, json.address, positionHref, rosterRead);
  return { state, view: O.aaveOneMapView(state), models, dep };
}

const aaveJson = read("aave-v3-rail-map", "sample");
const aave = build(
  aaveJson,
  AL.AAVE_V3_RAIL,
  (j) => A.aaveRailAnswer(j),
  (roster, extra, d) => AF.aaveRailReserves(roster, extra, d),
  (m) => `/ethereum/aave-v3/${aaveJson.address}${m === "core" ? "" : `?market=${m}`}`,
);
const sparkJson = read("spark-rail-map", "borrower");
const spark = build(
  sparkJson,
  SF.SPARK_RAIL,
  (j) => SP.sparkRailAnswer(j),
  (roster, extra, d) => SF.sparkRailReserves(roster, extra, d),
  () => `/ethereum/spark/${sparkJson.address}`,
);

const LIQ = "hit:liquidation:core-weth~core-usdc";

test("markets: one band and one station per market, one Supply and one Debt line each (Miles, 11 Dec 2026)", () => {
  const { view } = aave;
  assert.deepEqual(
    view.bands.map((b) => [b.key, b.used, b.bare]),
    [
      ["core", true, true],
      ["prime", false, true],
      ["etherfi", false, true],
    ],
  );
  // No head: the market's name inside its box at its top left, no word
  // "market" after it (Miles, 11 Dec 2026); its lines' icons its reserves.
  const named = view.texts.filter(
    (t) => t.kind === "caps" && t.group === null && /^(CORE|PRIME|ETHERFI)$/.test(t.text),
  );
  assert.deepEqual(
    named.map((t) => [t.text, t.after]),
    [
      ["CORE", undefined],
      ["PRIME", undefined],
      ["ETHERFI", undefined],
    ],
  );
  for (const t of named) {
    const z = view.zones[named.indexOf(t)].box;
    assert.ok(t.at[0] > z.x && t.at[1] > z.y && t.at[1] < z.y + z.h, `${t.text} inside its box`);
  }
  assert.ok(view.bands.every((b) => b.note === undefined));
  // One box per market, its band on it; a market the address never used
  // greyed.
  assert.deepEqual(
    view.zones.map((z) => [z.id, z.dim ?? false]),
    [
      ["band:core", false],
      ["band:prime", true],
      ["band:etherfi", true],
    ],
  );
  for (const b of view.bands) assert.deepEqual(b.box, view.zones.find((z) => z.id === `band:${b.key}`).box, b.key);
  // Two lines per market, nothing per reserve; the unused lines drawn
  // first, under the used ones (Miles, 12 Dec 2026).
  assert.deepEqual(
    view.tracks.filter((t) => /^(supply|borrow):/.test(t.route)).map((t) => [t.route, t.look]),
    [
      ["supply:prime", "idle"],
      ["borrow:prime", "idle"],
      ["supply:etherfi", "idle"],
      ["borrow:etherfi", "idle"],
      ["supply:core", "own"],
      ["borrow:core", "own"],
    ],
  );
  // A market never used: its lines and stations idle, no icon on them.
  for (const m of ["prime", "etherfi"]) {
    assert.ok(
      view.stations.filter((s) => s.group === m).every((s) => s.idle),
      m,
    );
    assert.ok(!(view.icons ?? []).some((i) => i.group === m), m);
  }
});

test("the market's one station two circles: Supply, the liquidations and the cover into the top; Debt and the interest paid and earned on the bottom (Miles, 11 Dec 2026)", () => {
  const { view } = aave;
  const market = view.stations.find((s) => s.select === "station:market:core");
  // Named "Position", centred over its connector at the level of Supply's
  // name (Miles, 11 Dec 2026).
  const supply = view.stations.find((s) => s.select === "station:supply:core");
  assert.deepEqual(
    [market.label, market.title, market.name.side, market.name.align, market.name.at],
    ["Position", "Core position", "above", "middle", [market.at[0], supply.name.at[1]]],
  );
  // One interchange down one column.
  assert.ok(market.stops.every((p) => p[0] === market.stops[0][0]));
  const ys = market.stops.map((p) => p[1]);
  assert.deepEqual(
    ys,
    [...ys].sort((a, b) => a - b),
  );
  // Every line of the market's blocks ends on one of its circles.
  const on = (p) => market.stops.some((q) => q[0] === p[0] && q[1] === p[1]);
  for (const t of view.tracks.filter((t) => /^(supply|borrow):(core-|other-core)/.test(t.route)))
    assert.ok(on(t.points.at(-1)), t.route);
  assert.ok(on(view.lanes.find((l) => l.id === "liquidated:core").points.at(-1)));
  assert.ok(on(view.lanes.find((l) => l.id === "interest-paid:core").points[0]));
  assert.ok(on(view.lanes.find((l) => l.id === "interest-earned:core").points.at(-1)));
  // Two circles: the liquidations into Supply's; the interest paid out of
  // Debt's, the interest earned into it at 45°.
  const [top, bottom] = ys;
  assert.equal(ys.length, 2);
  const lane = (id) => view.lanes.find((l) => l.id === id);
  assert.equal(lane("liquidated:core").points.at(-1)[1], top);
  assert.equal(view.stations.find((s) => s.select === "station:supply:core").at[1], top);
  assert.equal(view.stations.find((s) => s.select === "station:debt:core").at[1], bottom);
  assert.equal(lane("interest-paid:core").points[0][1], bottom);
  const back = lane("interest-earned:core").points;
  assert.equal(back.at(-1)[1], bottom);
  assert.equal(back.at(-2)[0] - back.at(-1)[0], back.at(-2)[1] - back.at(-1)[1]);
  // Two one-way lines, no loop (Miles, 11 Dec 2026): the interest paid
  // forks to the Suppliers and on to the Treasury, no interchange at the
  // fork; the interest earned starts at the Borrowers. Suppliers and
  // Borrowers are groups: their lines fade at that end, named over it, no
  // station.
  assert.ok(!view.stations.some((s) => s.id.startsWith("split:")));
  // One payment, split: the paid and its two branches light one another.
  const lit = aaveOneLights(view);
  assert.ok(lit("lane:interest-paid:core", "station:suppliers:core"));
  assert.ok(lit("lane:interest-paid:core", "lane:reserve-factor:core"));
  assert.ok(lit("station:suppliers:core", "lane:interest-paid:core"));
  assert.ok(!lit("lane:interest-paid:core", "lane:interest-earned:core"));
  assert.ok(!lit("lane:interest-paid:core", "station:suppliers:prime"));
  const fork = lane("interest-paid:core").points.at(-1);
  assert.ok(Math.abs(lane("reserve-factor:core").points[0][0] - fork[0]) <= 2);
  assert.equal(lane("reserve-factor:core").points[0][1], fork[1]);
  const toSup = lane("to-suppliers:core");
  // Along the paid's line into the fork, then away at 45°.
  assert.deepEqual(toSup.points[1], fork);
  assert.equal(toSup.points[0][1], fork[1]);
  assert.equal(toSup.points[2][0] - fork[0], toSup.points[2][1] - fork[1]);
  assert.deepEqual([toSup.fades, lane("interest-earned:core").fades], ["end", "start"]);
  assert.ok(!view.stations.some((s) => /^station:(suppliers|borrowers):/.test(s.select)));
  const named = (sel) => view.texts.find((t) => t.select === sel);
  assert.deepEqual(
    [named("station:suppliers:core").text, named("station:borrowers:core").text],
    ["Suppliers", "Borrowers"],
  );
  // Each name over its line's faded end.
  assert.equal(named("station:suppliers:core").at[0], toSup.points.at(-1)[0]);
  assert.equal(named("station:borrowers:core").at[0], back[0][0]);
  assert.ok(named("station:suppliers:core").at[1] < toSup.points.at(-1)[1]);
  assert.ok(named("station:borrowers:core").at[1] < back[0][1]);
  assert.equal(lane("interest-earned:core").select, "lane:interest-earned:core");
  // Each line's icons: the paid's in the tokens borrowed, the earned's in
  // those supplied.
  const iconsOn = (sel) => (view.icons ?? []).filter((i) => i.select === sel).map((i) => i.symbol);
  assert.deepEqual(
    iconsOn("lane:interest-paid:core"),
    O.aaveOneInterestIn(aave.state, "core", "paid").map((r) => r.symbol),
  );
  assert.deepEqual(
    iconsOn("lane:interest-earned:core"),
    O.aaveOneInterestIn(aave.state, "core", "earned").map((r) => r.symbol),
  );
  assert.ok(iconsOn("lane:interest-earned:core").includes("wstETH"));
  assert.ok(!iconsOn("lane:interest-paid:core").includes("wstETH"));
  // One pair per market, none per reserve.
  assert.deepEqual(
    view.lanes
      .filter((l) => /^(interest-paid|to-suppliers|interest-earned|reserve-factor|liquidated):/.test(l.id))
      .map((l) => l.id),
    [
      "interest-paid:core",
      "to-suppliers:core",
      "interest-earned:core",
      "interest-paid:prime",
      "to-suppliers:prime",
      "interest-earned:prime",
      "interest-paid:etherfi",
      "to-suppliers:etherfi",
      "interest-earned:etherfi",
      "liquidated:prime",
      "liquidated:etherfi",
      "liquidated:core",
      "reserve-factor:core",
      "reserve-factor:prime",
      "reserve-factor:etherfi",
    ],
  );
  assert.ok(!view.lanes.some((l) => /^(lent-out|seized|repaid):/.test(l.id)));
  // A market never used: its station idle.
  assert.equal(view.stations.find((s) => s.select === "station:market:prime").idle, true);
  assert.equal(market.idle, undefined);
});

test("stations: Supply and Debt each a circle on the market's station, named before it in its line's colour, no collateral tick, a credit delegate a line in from off the map", () => {
  const { view } = aave;
  const st = (id) => view.stations.find((s) => s.select === id);
  const market = st("station:market:core");
  for (const id of ["station:supply:core", "station:debt:core"]) {
    assert.equal(st(id).stops, undefined, id);
    assert.equal(st(id).symbols, "after");
    assert.ok(st(id).name.at[0] < st(id).at[0], `${id}: named before it`);
    assert.ok(
      market.stops.some((p) => p[0] === st(id).at[0] && p[1] === st(id).at[1]),
      `${id} on the market's station`,
    );
    // Drawn under the market's station, which joins its circles.
    assert.ok(view.stations.indexOf(st(id)) < view.stations.indexOf(market));
  }
  // Collateral marked by asset in Supply's sheet, not on the map (Miles,
  // 11 Dec 2026).
  assert.deepEqual(view.rates, []);
  assert.deepEqual(
    ["station:supply:core", "station:debt:core"].map((id) => st(id).nameSide),
    ["collateral", "debt"],
  );
  // A credit delegate: a spur hanging from Core's Debt between the
  // address's lines and the protocol bar (Miles, 12 Dec 2026), fading
  // below, its reserve's icon and count on it, its name up its axis; no
  // symbol after Debt's name.
  assert.equal(view.parties.length, 0);
  const line = view.tracks.find((t) => t.route === "delegate:core-weth");
  assert.equal(line.select, "party:delegate:core-weth");
  assert.equal(line.fades, true);
  assert.deepEqual(
    line.strands.map((s) => s.side),
    ["debt"],
  );
  const debt = view.tracks.find((t) => t.route === "borrow:core");
  const row = debt.points.at(-2)[1];
  const x = view.wall.box.x - 12;
  assert.ok(line.points.every((p) => p[0] === x));
  assert.equal(line.points.at(-1)[1], row);
  assert.ok(line.points[0][1] > row);
  const icon = view.icons.find((i) => i.select === line.select);
  assert.deepEqual([icon.symbol, icon.group], ["WETH", "core"]);
  assert.equal(view.counts.find((c) => c.select === line.select).n, 2);
  const name = view.texts.find((t) => t.select === line.select);
  assert.deepEqual([name.text, name.along], ["Delegate", "axis"]);
  // Every market gets one: the ones no delegate borrowed in, unused.
  for (const m of ["prime", "etherfi"]) {
    const spur = view.tracks.find((t) => t.route === `delegate:${m}`);
    assert.deepEqual([spur.look, spur.points[0][0]], ["idle", x], m);
  }
  // Its line and Core's Debt light each other.
  const lights = aaveOneLights(view);
  assert.ok(lights(line.select, "route:borrow:core"));
  assert.ok(lights("station:debt:core", line.select));
  assert.ok(!lights(line.select, "route:supply:core"));
});

test("Umbrella: one branch into each covering market's station, at its top circle; its sheet names the reserves; SparkLend draws none", () => {
  const { view } = aave;
  const covered = view.lanes.filter((l) => l.id.startsWith("cover:"));
  assert.deepEqual(
    covered.map((l) => [l.id, l.group, l.label]),
    [["cover:core", "core", ""]],
  );
  assert.deepEqual(
    Object.entries(AL.AAVE_V3_RAIL.covered).map(([m, l]) => [m, l.length]),
    [["core", 4]],
  );
  assert.deepEqual(covered[0].points.at(-1), view.stations.find((s) => s.select === "station:supply:core").at);
  // One market covered, the first: Umbrella's station on its row, level at
  // the end of its branch, no trunk (Miles, 11 Dec 2026).
  assert.ok(!view.lanes.some((l) => l.id === "cover-trunk"));
  assert.deepEqual(view.stations.find((s) => s.id === "cover").at, covered[0].points[0]);
  assert.equal(covered[0].points[0][1], covered[0].points.at(-1)[1]);
  assert.equal(view.stations.find((s) => s.id === "cover").label, "Umbrella");
  assert.ok(!spark.view.lanes.some((l) => /^cover/.test(l.id)));
  assert.ok(!spark.view.stations.some((s) => s.id === "cover"));
});

test("a liquidation: one line from the Liquidators into the market's station on Supply's row, its tokens' icons on it, no △, one press for the act", () => {
  const { view, state } = aave;
  // The line names it (Miles, 11 Dec 2026): no △ count.
  assert.equal(view.counts.filter((c) => c.tone === "critical").length, 0);
  const line = view.lanes.find((l) => l.id === "liquidated:core");
  assert.equal(line.select, LIQ);
  assert.equal(line.look, "critical");
  assert.equal(line.dashed, true);
  assert.equal(line.head, undefined, "no arrowhead on a cased act");
  assert.equal(line.chevrons, undefined, "no chevron on a cased act");
  // Named by its tokens' icons, the collateral seized and the debt repaid
  // (Miles, 11 Dec 2026).
  assert.equal(line.label, "");
  assert.deepEqual(
    view.icons.filter((i) => i.line === line.select).map((i) => i.at[1]),
    view.icons.filter((i) => i.line === line.select).map(() => line.points.at(-2)[1]),
  );
  assert.ok(view.icons.some((i) => i.line === line.select));
  assert.equal(line.via, "station:liquidators");
  // The Liquidators are anyone: no station or trunk, each market's line
  // fading in from past the east edge, named over its fade, the name
  // starting outside the box (Miles, 12 Dec 2026); level, then 45° into
  // the station's top circle.
  assert.equal(
    view.stations.find((s) => s.id === "liquidators"),
    undefined,
  );
  assert.equal(line.fades, "start");
  const name = view.texts.find((t) => t.text === "Liquidators" && t.group === "core");
  assert.equal(name.select, "station:liquidators");
  assert.equal(name.anchor, "end");
  assert.equal(name.at[0], line.points[0][0]);
  const [a, b] = line.points.slice(-2);
  assert.equal(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  assert.deepEqual(b, view.stations.find((s) => s.select === "station:market:core").stops[0]);
  // Its △ inside the market's box, over Supply's line.
  const z = view.zones.find((x) => x.id === "band:core").box;
  // Level on Supply's row (Miles, 11 Dec 2026), inside the market's box.
  const supply = view.tracks.find((t) => t.route === "supply:core");
  assert.equal(line.points.at(-2)[1], supply.points.at(-2)[1]);
  assert.ok(line.points.at(-2)[0] < z.x + z.w);
  // The markets never liquidated idle.
  assert.equal(view.lanes.find((l) => l.id === "liquidated:prime").look, "idle");
  assert.ok(!view.lanes.some((l) => l.id.startsWith("liq-trunk")));
  // The route counts hold the address's own moves: the seized and repaid
  // legs are the liquidator's.
  assert.equal(state.routes["supply:core-weth"].n, 8);
  assert.deepEqual(
    state.liquidations.map((l) => [l.seized, l.repaid, l.txs.length]),
    [["core-weth", "core-usdc", 1]],
  );
});

test("repay with aTokens: its own blue and green pair from Supply to Debt, its reserve's icon on it, its count left, no caption; the Borrow count leaves it out", () => {
  const { view, state } = aave;
  // Blue from Supply to the icon, green from it to Debt (Miles, 11 Dec
  // 2026): one press, two halves meeting at the icon.
  const up = view.tracks.find((x) => x.route === "atoken:core-usdc");
  const down = view.tracks.find((x) => x.route === "atoken:core-usdc:debt");
  assert.deepEqual([up.strands.map((s) => s.side), down.strands.map((s) => s.side)], [["collateral"], ["debt"]]);
  assert.equal(down.select, up.select);
  assert.deepEqual(up.points.at(-1), down.points[0]);
  assert.deepEqual(up.points.at(-1), up.pill);
  const t = { points: [...up.points, ...down.points.slice(1)], pill: up.pill };
  const st = (id) => view.stations.find((s) => s.select === id).at;
  // The lines' level rows, where their names stand.
  const row = (id) => view.stations.find((s) => s.select === id).name.at[1];
  const sy = row("station:supply:core");
  const dy = row("station:debt:core");
  // Between the market's lines, left of its station.
  assert.deepEqual([t.points[0][1], t.points.at(-1)[1]], [sy, dy]);
  assert.ok(t.points[0][0] < st("station:supply:core")[0]);
  const icon = view.icons.find((i) => i.select === "route:atoken:core-usdc");
  assert.deepEqual([icon.symbol, icon.at], ["USDC", t.pill]);
  const c = view.counts.find((x) => x.select === "route:atoken:core-usdc");
  assert.deepEqual([c.n, c.tone, c.side, c.at], [1, "own", "left", t.pill]);
  // Its sheet names it (Miles, 11 Dec 2026).
  assert.ok(!view.texts.some((x) => x.text === "repay with aTokens"));
  // A U (Miles, 11 Dec 2026): level along Supply, round a half circle
  // whose far point carries the icon, level back along Debt.
  assert.equal(t.points[1][1], sy);
  assert.equal(t.points.at(-2)[1], dy);
  assert.equal(Math.max(...t.points.map((p) => p[0])), t.pill[0]);
  assert.equal(t.pill[1], (sy + dy) / 2);
  assert.equal(c.at[1], (sy + dy) / 2);
  // USDC's 8 borrow-side rows: one liquidation, one repay with aTokens.
  assert.equal(state.routes["borrow:core-usdc"].n, 6);
  assert.equal(state.routes["supply:core-usdc"].state, "untouched");
  // The aTokens it spent put no USDC icon on Supply: the pair carries it
  // (Miles, 11 Dec 2026). They light Supply.
  assert.ok(!view.icons.some((i) => i.select === "route:supply:core-usdc"));
  assert.equal(view.tracks.find((x) => x.route === "supply:core").look, "own");
  // SparkLend's address never repaid with aTokens: its market's pair
  // drawn unused (Miles, 12 Dec 2026).
  assert.deepEqual(
    spark.view.tracks.filter((x) => x.route.startsWith("atoken:")).map((x) => [x.route, x.look]),
    [["atoken:spark", "idle"]],
  );
});

test("a market's lines carry their reserves' icons bunched under the line's one count (Miles, 11 Dec 2026)", () => {
  const { view, state } = aave;
  const on = (line) => view.icons.filter((i) => i.line === line).map((i) => i.symbol);
  // WETH 8 and wstETH 2 supplied, USDC 6 borrowed. A reserve the address
  // did not move on a side has no icon there (Miles, 11 Dec 2026): USDC's
  // spent aTokens ride their pair, WETH's debt the delegate's line.
  assert.deepEqual(on("route:supply:core"), ["WETH", "wstETH"]);
  assert.deepEqual(on("route:borrow:core"), ["USDC"]);
  // Each icon opens its line's sheet, which splits the count by asset.
  for (const i of view.icons.filter((i) => /^route:(supply|borrow):/.test(i.line))) assert.equal(i.select, i.line);
  // Bunched along the line from its left, overlapping, on it.
  const line = view.tracks.find((t) => t.route === "supply:core");
  const xs = view.icons.filter((i) => i.line === "route:supply:core").map((i) => i.at);
  assert.ok(xs.every((p) => p[1] === line.points.at(-2)[1]));
  assert.deepEqual(
    xs.slice(1).map((p, i) => p[0] - xs[i][0]),
    [O.AAVE_BUNCH_STEP],
  );
  // One count per line, the market's, each transaction once, over the bunch.
  assert.equal(state.routes["supply:core"].n, 10);
  assert.equal(state.routes["borrow:core"].n, 6);
  const c = view.counts.filter((c) => c.select === "route:supply:core");
  assert.deepEqual(
    c.map((c) => [c.n, c.at]),
    [[10, [(xs[0][0] + xs[1][0]) / 2, xs[0][1]]]],
  );
  assert.ok(!view.counts.some((c) => /^route:(supply|borrow):core-/.test(c.select)));
  // Each icon in its market's group, as its line is.
  for (const x of [aave, spark])
    for (const i of x.view.icons) {
      const t = x.view.tracks.find((t) => t.select === i.line);
      if (t) assert.equal(i.group, t.group, i.select);
    }
});

test("decision 0075 point 8: service lines neutral and with no timeline; every coloured line Rails indexes opens its own", () => {
  for (const { view, state } of [aave, spark]) {
    const SERVICE = /^(interest-paid|to-suppliers|interest-earned|reserve-factor|cover|cover-trunk|treasury-trunk):?/;
    const service = view.lanes.filter((l) => SERVICE.test(l.id));
    assert.ok(service.length >= 4);
    for (const l of service) assert.ok(l.look === "lane" || l.look === "idle", `${l.id} neutral`);
    // Coloured: the address's routes and another address's acts.
    const coloured = [
      ...view.tracks.filter((t) => t.look === "own").map((t) => t.select),
      ...view.lanes.filter((l) => l.look === "critical" || l.look === "caution").map((l) => l.select),
    ];
    assert.ok(coloured.length >= 3);
    for (const sel of new Set(coloured)) {
      // Other addresses never filters: its sheet links each market's
      // timeline (the test at the end).
      if (sel === "route:transfers") continue;
      // A credit delegate's line: its sheet lists its moves.
      if (sel.startsWith("party:")) continue;
      const timeline = sel.startsWith("route:")
        ? state.routes[sel.slice(6)]?.timeline
        : state.liquidations.find((l) => `hit:liquidation:${l.id}` === sel)?.timeline;
      assert.match(timeline ?? "", /\?(market=[a-z]+&)?box=|&box=/, `${sel} opens its timeline`);
    }
    // A service line opens no timeline: its sheet is the lane's words.
    assert.ok(service.every((l) => l.select.startsWith("lane:") || l.select.startsWith("station:")));
  }
  assert.equal(
    aave.state.routes["borrow:core-usdc"].timeline,
    `/ethereum/aave-v3/${aaveJson.address}?box=route%3Aborrow%3Acore-usdc&by=${aaveJson.address}`,
  );
});

test("SparkLend: one market's station through the same builder, the routes out named for SparkLend", () => {
  const { view } = spark;
  assert.deepEqual(
    view.texts.filter((t) => t.kind === "caps" && t.text === "SPARKLEND").map((t) => t.after),
    [undefined],
  );
  assert.deepEqual(
    view.bands.map((b) => [b.key, b.used]),
    [["spark", true]],
  );
  assert.deepEqual(
    view.tracks.filter((t) => /^(supply|borrow):/.test(t.route)).map((t) => t.route),
    ["supply:spark", "borrow:spark"],
  );
  // The protocol bar marks where SparkLend starts; no words for it
  // (Miles, 12 Dec 2026).
  assert.equal(view.wall.protocol, "spark");
  assert.ok(!view.texts.some((t) => /^OUTSIDE/.test(t.text)));
  assert.ok(view.stations.some((s) => s.id === "transfers" && s.label === "Other addresses" && !s.note));
  assert.equal(view.stations.filter((s) => s.select.startsWith("station:market:")).length, 1);
  assert.equal(
    view.lanes.filter((l) => l.select.startsWith("hit:liquidation:")).length,
    1,
    "its liquidation once, on the market's line",
  );
});

test("the foot and the address: rewards dotted to the Rewards controller, the Treasury collecting every reserve factor, a circle per route", () => {
  const { view } = aave;
  const rw = view.tracks.find((t) => t.route === "rewards");
  assert.equal(rw.dotted, true);
  assert.deepEqual(rw.points.at(-1), view.stations.find((s) => s.id === "incentives").at);
  const tre = view.stations.find((s) => s.id === "treasury");
  // The Treasury a trunk step under the lowest reserve factor it collects,
  // the Rewards controller a trunk step under the stations (decision 0075
  // point 9); the map's foot under both and their words.
  const inc = view.stations.find((s) => s.id === "incentives");
  const lowRf = Math.max(...view.lanes.filter((x) => x.id.startsWith("reserve-factor:")).map((x) => x.points[0][1]));
  assert.equal(tre.at[1], lowRf + S.RAIL_ONE_COMPACT.trunk);
  const bottom = Math.max(...view.zones.map((z) => z.box.y + z.box.h));
  assert.equal(inc.at[1], bottom + S.RAIL_ONE_COMPACT.trunk);
  assert.ok(view.size.h - Math.max(tre.at[1], inc.at[1]) >= 48);
  const trunk = view.lanes.find((l) => l.id === "treasury-trunk");
  assert.deepEqual(trunk.points.at(-1), tre.at);
  for (const l of view.lanes.filter((x) => x.id.startsWith("reserve-factor:")))
    assert.equal(l.points.at(-1)[0], trunk.points.at(-1)[0], `${l.id} ends on the Treasury trunk`);
  // No flash loans and no "as liquidator" on the map (decision 0075 point 3).
  assert.ok(!view.tracks.some((t) => /flash|as-liquidator/.test(t.route)));
  const fan = view.tracks.filter((t) => t.route === "rewards" || /^(supply|borrow):/.test(t.route));
  assert.equal(view.hub.circles.length, fan.length);
  // The layer order: a trunk over the lines that merge into it.
  const at = (id) => view.lanes.findIndex((l) => l.id === id);
  assert.ok(at("reserve-factor:core") < at("treasury-trunk"));
  assert.equal(at("cover-trunk"), -1);
});

test("?box=: every coloured line's timeline link names its own transactions, as the position page resolves them", () => {
  for (const [{ view, state, models, dep }, address] of [
    [aave, aaveJson.address],
    [spark, sparkJson.address],
  ]) {
    const lines = [
      ...Object.entries(state.routes)
        // A Supply lit by a repay with aTokens alone links that repay (below).
        .filter(([id, r]) => r.timeline && id !== "rewards" && r.n > 0)
        .map(([id, r]) => [`route:${id}`, r.timeline, r.n]),
      ...state.liquidations.map((l) => [`hit:liquidation:${l.id}`, l.timeline, l.txs.length]),
    ];
    assert.ok(lines.length >= 3);
    for (const [sel, href, n] of lines) {
      const q = new URL(href, "https://x").searchParams;
      assert.equal(q.get("by"), address.toLowerCase());
      const f = O.aaveOneBoxFilter(dep, models, state, q.get("box"));
      assert.ok(f, `${sel} resolves`);
      assert.equal(f.txs.length, n, `${sel}: the map's count`);
      assert.equal(f.mapName, `${dep.name} map`);
    }
    // A liquidation's line opens the one filter.
    for (const l of state.liquidations) assert.ok(view.lanes.some((x) => x.select === `hit:liquidation:${l.id}`));
    for (const [id, r] of Object.entries(state.routes))
      if (r.timeline && r.n === 0) assert.equal(r.timeline, state.routes[id.replace(/^supply:/, "atoken:")].timeline);
    // A service line names no box.
    assert.equal(O.aaveOneBoxFilter(dep, models, state, "lane:interest-paid:core"), null);
    assert.equal(O.aaveOneBoxFilter(dep, models, state, "route:rewards"), null);
  }
  // Each notice names what it filtered: the reserve's route, or the act.
  const named = (box) => {
    const f = O.aaveOneBoxFilter(aave.dep, aave.models, aave.state, box);
    return [f.route, f.onWords ?? null, f.txs.length];
  };
  assert.deepEqual(named("route:supply:core-weth"), ["WETH Supply", null, 8]);
  assert.deepEqual(named("route:borrow:core-usdc")[0], "USDC Borrow");
  assert.deepEqual(named("liquidation:core-weth~core-usdc"), [
    null,
    "where another address liquidated this address, repaying this address’s USDC debt and taking WETH from its supply",
    1,
  ]);
  assert.deepEqual(named("route:atoken:core-usdc"), [null, "where this address repaid USDC debt with aTokens", 1]);
});

test("a gap: every route not counted, no band says its reserves were not used", () => {
  const heavy = read("aave-v3-rail-map", "too-heavy");
  const g = build(
    heavy,
    AL.AAVE_V3_RAIL,
    (j) => A.aaveRailAnswer(j),
    (roster, extra, d) => AF.aaveRailReserves(roster, extra, d),
    () => `/ethereum/aave-v3/${heavy.address}`,
  );
  assert.equal(g.state.gap, "too_heavy");
  assert.ok(g.view.bands.every((b) => !b.used));
  for (const b of g.view.bands) assert.equal(b.idleWords, ", not counted", b.key);
  assert.ok(Object.values(g.state.routes).every((r) => r.timeline == null));
  // The address's strands into each band dotted, as not counted; the
  // band's own lines and the trunks as they are. In the sample none is.
  const strands = (v) => v.tracks.filter((t) => /^(supply|borrow|atoken):/.test(t.route) || t.route === "transfers");
  assert.ok(strands(g.view).length >= 6);
  // Dotted is only what Rails cannot see: a gap's lines stand in the
  // unused ink, the key saying none is counted (Miles, 13 Dec 2026).
  for (const t of strands(g.view)) assert.equal(t.dotted, undefined, t.route);
  for (const t of strands(aave.view)) assert.equal(t.dotted, undefined, t.route);
  assert.ok(g.view.lanes.every((l) => !l.dotted));
  // Each market's delegate spur muted, and no E-Mode mark, its setting
  // unknown (ui-jobs 998 review).
  const spurs = g.view.tracks.filter((t) => t.route.startsWith("delegate:"));
  assert.equal(spurs.length, g.view.zones.length);
  for (const t of spurs) assert.deepEqual([t.look, t.dotted], ["idle", undefined], t.route);
  // Rewards, which Rails does not count, stays dotted.
  assert.equal(g.view.tracks.find((t) => t.route === "rewards").dotted, true);
  assert.ok(!g.view.texts.some((t) => t.mark));
  assert.ok(aave.view.texts.some((t) => t.mark?.off));
  // The normal case: a market never used says so to a screen reader.
  assert.equal(aave.view.bands.find((b) => b.key === "prime").idleWords, ", not used by this address");
});

test("a repay with aTokens is tied to its market: a Core repay beside a Prime aToken repay of the same asset stays the Core repay's own", () => {
  const usdc = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
  const row = {
    hash: "0x1",
    routes: [
      {
        kind: "supply",
        way: "none",
        market: "prime",
        reserve: usdc,
        legs: [{ action: "repay_with_atokens", reserve: usdc }],
      },
      { kind: "borrow", way: "to", market: "prime", reserve: usdc, legs: [] },
      { kind: "borrow", way: "to", market: "core", reserve: usdc, legs: [] },
    ],
  };
  assert.deepEqual(
    row.routes.map((h) => O.aaveOnePartOf(h, row)),
    ["atoken", "atoken", "own"],
  );
});

test("focus: a market centres its band; a reserve's key or an old greyed band's, its market's (links made before)", () => {
  assert.equal(O.aaveOneFocus(aave.state, "core"), "core");
  assert.equal(O.aaveOneFocus(aave.state, "core-weth"), "core");
  const unused = aave.state.reserves.find((r) => r.market === "prime" && !aave.state.used[r.key]);
  assert.equal(O.aaveOneFocus(aave.state, unused.key), "prime");
  assert.equal(O.aaveOneFocus(aave.state, "other-core"), "core");
  assert.equal(O.aaveOneFocus(aave.state, "nope-x"), null);
  assert.equal(O.aaveOneFocus(aave.state, null), null);
});

test("Other addresses never filters: each market listing a token the transfers moved opens its whole timeline", () => {
  const at = (i, reserve) => ({
    tx_hash: `0x${String(i).padStart(64, "e")}`,
    block_number: String(23960000 + i),
    block_timestamp: "2026-11-29T12:00:00.000Z",
    transaction_index: 0,
    routes: [
      {
        id: "transfers",
        way: "to",
        legs: [
          {
            action: "transfer_out",
            reserve,
            amount_raw: reserve === WBTC ? "10000000" : "1000000000000000000",
            dir: "none",
          },
        ],
      },
    ],
    signals: [],
    footpath: null,
  });
  const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
  const WBTC = "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599";
  const NONE = "0x00000000000000000000000000000000000000aa";
  const withRows = (rows, tokens = { [WBTC]: { symbol: "WBTC", decimals: 8 } }, rosterRead = true, roster) => {
    const j = structuredClone(aaveJson);
    roster?.(j._markets);
    j._tokens = { ...j._tokens, ...tokens };
    j.rows = [...rows, ...j.rows.filter((r) => !r.routes.some((h) => h.id === "transfers"))];
    j.route_totals = { ...j.route_totals, transfers: rows.length };
    j.total_rows = j.rows.length;
    return build(
      j,
      AL.AAVE_V3_RAIL,
      (x) => A.aaveRailAnswer(x),
      (roster, extra, d) => AF.aaveRailReserves(roster, extra, d),
      (m) => `/ethereum/aave-v3/${j.address}${m === "core" ? "" : `?market=${m}`}`,
      rosterRead,
    );
  };
  const sheet = (b) => {
    const tr = b.state.routes.transfers;
    assert.equal(tr.timeline, null);
    assert.equal(O.aaveOneBoxFilter(b.dep, b.models, b.state, "route:transfers"), null);
    return [tr.n, (tr.places ?? []).map((p) => [p.label, p.href]), tr.placesWords];
  };
  const base = `/ethereum/aave-v3/${aaveJson.address}`;
  // Mixed: 3 WETH (Core and Prime) and 2 WBTC (Core alone).
  const mixed = withRows([at(1, WETH), at(2, WETH), at(3, WETH), at(4, WBTC), at(5, WBTC)]);
  // Every token moved is listed, each with its amount; no count anywhere.
  const amounts = (b) =>
    b.models.whole.routes.transfers.sections.flatMap((x) =>
      x.flows.flatMap((f) => f.amounts.map((a) => [a.asset, a.text])),
    );
  assert.deepEqual(amounts(mixed), [
    ["WETH", "3.00"],
    ["WBTC", "0.20"],
  ]);
  assert.equal(mixed.state.routes.transfers.words, "");
  assert.ok(!mixed.view.counts.some((c) => c.select === "route:transfers"));
  assert.ok(mixed.view.tracks.some((t) => t.route === "transfers" && t.look === "own"));
  // A token whose decimals did not load: named in a note, never dropped.
  const unread = withRows([at(1, WETH), at(4, WBTC)], { [WBTC]: undefined });
  assert.deepEqual(amounts(unread), [["WETH", "1.00"]]);
  assert.ok(unread.models.whole.routes.transfers.notes.includes("WBTC moved; its amount did not load."));
  assert.deepEqual(sheet(mixed), [
    5,
    [
      ["Core position", base],
      ["Prime position", `${base}?market=prime`],
    ],
    "A transfer names its token but not its market, and WETH is listed in Core and Prime. Each link opens one market’s whole timeline.",
  ]);
  // One market: WBTC alone.
  assert.deepEqual(sheet(withRows([at(1, WBTC), at(2, WBTC), at(3, WBTC)])), [
    3,
    [["Core position", base]],
    "The link opens Core’s whole timeline.",
  ]);
  // A known token beside one the roster does not list: the markets the
  // known token proves keep their links; the other's market is unknown.
  assert.deepEqual(sheet(withRows([at(1, WETH), at(2, NONE)])), [
    2,
    [
      ["Core position", base],
      ["Prime position", `${base}?market=prime`],
    ],
    "A transfer names its token but not its market. WETH is listed in Core and Prime; a token these transfers moved is not among this map’s reserves, so its market is unknown. Each link opens one market’s whole timeline.",
  ]);
  assert.deepEqual(sheet(withRows([at(1, WBTC), at(2, NONE)])), [
    2,
    [["Core position", base]],
    "A transfer names its token but not its market, and a token these transfers moved is not among this map’s reserves, so its market is unknown. The link opens Core’s whole timeline.",
  ]);
  // Two tokens no reserve lists: no link, and one clause for both.
  const NONE2 = "0x00000000000000000000000000000000000000bb";
  assert.deepEqual(sheet(withRows([at(1, NONE), at(2, NONE2)])), [
    2,
    [],
    "A transfer names its token but not its market, and a token these transfers moved is not among this map’s reserves, so its market is unknown.",
  ]);
  // Several markets that share no token: WBTC in Core alone, tETH (taken out
  // of Core's list here) in Prime alone. Each market keeps its link, and no
  // token is named as listed in two.
  const TETH = aaveJson._markets.reserves.prime.find((r) => r.symbol === "tETH").address;
  const apart = withRows([at(1, WBTC), at(2, TETH)], undefined, true, (m) => {
    m.reserves.core = m.reserves.core.filter((r) => r.symbol !== "tETH");
  });
  assert.deepEqual(sheet(apart), [
    2,
    [
      ["Core position", base],
      ["Prime position", `${base}?market=prime`],
    ],
    "A transfer names its token but not its market. Each link opens one market’s whole timeline.",
  ]);
  // Only unknown tokens: no link.
  assert.deepEqual(sheet(withRows([at(1, NONE)])), [
    1,
    [],
    "A transfer names its token but not its market, and a token these transfers moved is not among this map’s reserves, so its market is unknown.",
  ]);
  // SparkLend: one market, the same unfiltered link.
  assert.equal(spark.state.routes.transfers?.timeline ?? null, null);
  // Without the roster, a token the answer names in one market of several
  // does not settle the transfer's: every market linked, with the caveat.
  const coreOnly = withRows([at(1, WETH)], undefined, false);
  assert.ok(!coreOnly.state.reserves.some((r) => r.market === "prime" && r.symbol === "WETH"));
  assert.deepEqual(sheet(coreOnly), [
    1,
    AL.AAVE_V3_RAIL.markets.map((m) => [`${m.name} position`, m.key === "core" ? base : `${base}?market=${m.key}`]),
    "A transfer names its token but not its market, and the list of each market’s reserves did not load. Each link opens one market’s whole timeline.",
  ]);
  // Without the roster, a token moved only by transfer matches nothing the
  // answer names: every market is linked all the same.
  const transferOnly = withRows([at(1, WBTC), at(2, NONE)], undefined, false);
  assert.deepEqual(sheet(transferOnly), [
    2,
    AL.AAVE_V3_RAIL.markets.map((m) => [`${m.name} position`, m.key === "core" ? base : `${base}?market=${m.key}`]),
    "A transfer names its token but not its market, and the list of each market’s reserves did not load. Each link opens one market’s whole timeline.",
  ]);
  // SparkLend without the roster and with a token no reserve lists: its one
  // market is linked all the same.
  const sj = structuredClone(sparkJson);
  sj.rows = [at(1, NONE), ...sj.rows.filter((r) => !r.routes.some((h) => h.id === "transfers"))];
  sj.route_totals = { ...sj.route_totals, transfers: 1 };
  sj.total_rows = sj.rows.length;
  const sparkBase = `/ethereum/spark/${sj.address}`;
  const sparkNone = build(
    sj,
    SF.SPARK_RAIL,
    (j) => SP.sparkRailAnswer(j),
    (roster, extra, d) => SF.sparkRailReserves(roster, extra, d),
    () => sparkBase,
    false,
  );
  assert.deepEqual(sheet(sparkNone), [
    1,
    [["SparkLend position", sparkBase]],
    "The link opens SparkLend’s whole timeline.",
  ]);
});

test("the cover's sheet: the covered reserves by market; without the roster, named as this map's", () => {
  assert.equal(
    O.aaveOneCoverWords(aave.state),
    "Umbrella covers bad debt on Core’s WETH, USDC, USDT and GHO. Bad debt is what a liquidation leaves once an account has no collateral left.",
  );
  const bare = build(
    aaveJson,
    AL.AAVE_V3_RAIL,
    (j) => A.aaveRailAnswer(j),
    (roster, extra, d) => AF.aaveRailReserves(roster, extra, d),
    (m) => `/ethereum/aave-v3/${aaveJson.address}${m === "core" ? "" : `?market=${m}`}`,
    false,
  );
  // The answer names WETH and USDC alone: the sentence says they are the map's.
  assert.equal(
    O.aaveOneCoverWords(bare.state),
    "Of the reserves on this map, Umbrella covers bad debt on Core’s WETH and USDC. Bad debt is what a liquidation leaves once an account has no collateral left.",
  );
});

// ── Decision 0075 point 9: compact by default ──

const heavyJson = read("aave-v3-rail-map", "too-heavy");
const heavy = build(
  heavyJson,
  AL.AAVE_V3_RAIL,
  (j) => A.aaveRailAnswer(j),
  (roster, extra, d) => AF.aaveRailReserves(roster, extra, d),
  () => `/ethereum/aave-v3/${heavyJson.address}`,
);

/** The widest empty run, across and down, between the drawn parts: each
 *  line's segments, and each station, caption, count, mark, party and band
 *  head. */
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
    ...view.rates.map((r) => r.at),
    ...view.parties.map((p) => p.at),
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

test("the market's station compact (Miles, 11 Dec 2026): its circles touching, Supply and Debt bending 45° into theirs", () => {
  for (const x of [aave, spark]) {
    const v = x.view;
    for (const st of v.stations.filter((s) => s.select.startsWith("station:market:"))) {
      const ys = st.stops.map((p) => p[1]);
      const steps = ys.slice(1).map((y, i) => y - ys[i]);
      assert.ok(
        steps.every((d) => d === steps[0]),
        st.select,
      );
      assert.ok(steps[0] <= 20, st.select);
      const m = st.select.split(":")[2];
      for (const id of [`supply:${m}`, `borrow:${m}`]) {
        const t = v.tracks.find((t) => t.route === id);
        const [a, b] = t.points.slice(-2);
        assert.ok(
          st.stops.some((p) => p[0] === b[0] && p[1] === b[1]),
          id,
        );
        assert.equal(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), `${id}: 45°`);
      }
    }
  }
});

test("decision 0075 point 9: no empty gutter wider than two steps, the trunks from the bands' east edge", () => {
  const C = S.RAIL_ONE_COMPACT;
  for (const x of [aave, heavy, spark]) {
    const v = x.view;
    const g = widestGutter(v);
    assert.ok(g.x <= 2 * C.trunkStep, `across ${g.x}`);
    assert.ok(g.y <= 2 * C.row, `down ${g.y}`);
    const edge = Math.max(...v.zones.map((z) => z.box.x + z.box.w));
    const at = (id) => v.stations.find((s) => s.id === id)?.at;
    const first = v.zones[0].box.y;
    // The cover's trunk on the bands' east edge, the Treasury's beside it
    // or in its column, the Liquidators' lines under the Treasury's line
    // past it (Miles, 12 Dec 2026); the cover at the top of the first
    // market it covers.
    const cover = at("cover");
    const coverZone = v.zones.find((z) =>
      v.lanes.some(
        (l) => l.id.startsWith("cover:") && l.points.at(-1)[1] > z.box.y && l.points.at(-1)[1] < z.box.y + z.box.h,
      ),
    );
    const trunkX = edge + C.trunk / 2;
    const tre = at("treasury")[0];
    if (cover) assert.ok(tre === trunkX || tre === trunkX + C.trunkStep, `treasury ${tre}`);
    else assert.equal(tre, trunkX);
    const liqX = v.lanes.find((l) => l.id.startsWith("liquidated:")).points[0][0];
    assert.equal(liqX, tre + 96);
    const branch = v.lanes.find((l) => l.id.startsWith("cover:"));
    if (cover) {
      assert.deepEqual(cover, [trunkX, cover[1]]);
      assert.ok(cover[1] >= coverZone.box.y && cover[1] < coverZone.box.y + coverZone.box.h);
      assert.ok(branch);
    }
    for (const l of v.lanes.filter((x) => x.id.startsWith("liquidated:")))
      assert.ok(l.points[0][1] >= first + O.AAVE_ONE_BAND.liq, l.id);
    // Markets one step apart, each heading the only further room.
    for (let i = 1; i < v.zones.length; i++) {
      const [a, b] = [v.zones[i - 1].box, v.zones[i].box];
      assert.equal(b.y - (a.y + a.h), C.bandGap + O.AAVE_ONE_BAND.heading, v.zones[i].id);
    }
    // A market's rows: the liquidations' stop, Supply and Debt a row apart.
    const B = O.AAVE_ONE_BAND;
    for (const z of v.zones) {
      const m = z.id.replace(/^band:/, "");
      const at = (id) => v.stations.find((x) => x.select === id).name.at[1];
      assert.equal(at(`station:supply:${m}`) - z.box.y, B.supply, m);
      assert.equal(at(`station:debt:${m}`) - at(`station:supply:${m}`), C.row, m);
    }
  }
});

test("decision 0075 point 9: the maps' drawing against their size before the compact layout", () => {
  // Point 9 gave 1748, 970 and 1332 high; point 10's names-only heads
  // 1672, 954 and 1236; a market as one station (11 Dec 2026) 1510, 1090
  // and 998; one Supply and one Debt line per market 922, 922 and 424; the
  // station compact, its lines bending in (11 Dec 2026) 1078, 1078 and
  // 1028 wide; the interest's loop room for its tokens' icons 1080 wide;
  // the liquidations on Supply's row (11 Dec 2026) 730 high; Umbrella on
  // its market's row, the Treasury in its column (11 Dec 2026) 1030 wide;
  // each market's name inside its box (11 Dec 2026) 652 high; the interest
  // as two lines, to Suppliers and from Borrowers, each fading at that end
  // (11 Dec 2026) 1110 wide; Suppliers leaving the split at 45° 1130, 1088
  // and 1118 wide; the Liquidators fading in from past the east edge 1170,
  // 1128 and 1158 wide and 772 and 372 high; the Liquidators under the
  // Treasury's line, the protocol bar, each market's name at its foot, the
  // supply icons capped and the interest drawn tighter (12 Dec 2026) 933
  // and 724; the address as a bar, Other addresses a spur off its foot
  // (13 Dec 2026) 873 and 732; a market's Supply and Debt leaving it as a
  // pair, the protocol's bar a fixed gap past it (13 Dec 2026) these.
  assert.deepEqual(aave.view.size, { w: 891, h: 732 }); // was 1086 by 2386
  assert.deepEqual(heavy.view.size, { w: 874, h: 732 }); // was 1058 by 1432
  assert.deepEqual(spark.view.size, { w: 886, h: 324 }); // was 1032 by 1956
});

test("decision 0075 point 10: the map names things; parameters and how the protocol works are in the sheets", () => {
  for (const x of [aave, heavy, spark]) {
    const v = x.view;
    assert.ok(
      v.bands.every((b) => b.note === undefined),
      "no band note",
    );
    assert.ok(
      v.stations.every((s) => !s.note),
      "no station note",
    );
    // No rate on a line: the suppliers' share and the reserve factor.
    for (const l of v.lanes.filter((l) => /^(interest-paid|to-suppliers|interest-earned|reserve-factor):/.test(l.id)))
      assert.equal(l.label, "", l.id);
    for (const t of [...v.lanes.map((l) => l.label), ...v.texts.map((t) => t.text)])
      assert.doesNotMatch(t ?? "", /%|bonus ·|only$|every reserve|any reserve|in or out/, t);
  }
});

test("strip: the still's cull keeps each market's band, its lines and its reserves' icons, so the strip counts and brightens them (ui-jobs 987)", async () => {
  const ST = await import("../../lib/shared/rail-map/strip.ts");
  const markets = aave.state.deployment.markets.map((m) => m.key);
  const view = ST.railStripView(aave.view);
  const lit = ST.railStripGroupParts(view, ["core"]);
  // The market's lines, stations, settings and icons.
  for (const sel of ["route:supply:core", "route:borrow:core", "station:supply:core", "route:atoken:core-usdc"])
    assert.ok(lit.includes(sel), sel);
  const still = ST.railStripCull(view, lit, markets);
  const shown = ST.railStripBands(still, ["core"], 1);
  assert.deepEqual([shown.shown[0].key, shown.more], ["core", 0]);
  assert.ok(still.zones.some((z) => z.id === "band:core"));
  for (const [sel, symbol] of [
    ["route:supply:core", "WETH"],
    ["route:borrow:core", "USDC"],
  ])
    assert.ok(
      still.icons.some((i) => i.select === sel && i.symbol === symbol),
      sel,
    );
});

test("?tx=: a supply or borrow lights its market's line, and every mark names a part the map draws (ui-jobs 998 review)", () => {
  const { view, state, models } = aave;
  const drawn = new Set([
    ...view.tracks.map((t) => t.select),
    ...view.lanes.map((l) => l.select),
    ...view.stations.map((s) => s.select),
  ]);
  for (const [route, line] of [
    ["supply:core-weth", "route:supply:core"],
    ["borrow:core-usdc", "route:borrow:core"],
  ]) {
    const hash = models.own.routes[route].txs[0];
    const { marked, focus } = O.aaveOneTxMarks(hash, state.reserves, models, state);
    assert.ok(marked.includes(line), `${route} lights ${line}`);
    assert.ok(focus);
    for (const m of marked) assert.ok(drawn.has(m), `${m} drawn`);
  }
});

// ── One market, the others as stubs; the map for no address (ui-jobs 1027) ──

test("a one-market map draws its market alone and the markets used elsewhere as linked stubs", () => {
  const href = (m) => `/p/${m}`;
  for (const market of ["core", "prime"]) {
    const one = O.aaveOneMarketState(aave.state, market);
    assert.deepEqual(
      one.deployment.markets.map((m) => m.key),
      [market],
    );
    assert.ok(one.reserves.every((r) => r.market === market));
    const stubs = O.aaveOneStubs(aave.state, market, href);
    assert.ok(stubs.every((s) => s.key !== market));
    // Only the markets the address used, each linked to its position.
    assert.deepEqual(
      stubs.map((s) => s.key),
      aave.state.deployment.markets
        .filter(
          (m) => m.key !== market && aave.state.reserves.some((r) => r.market === m.key && aave.state.used[r.key]),
        )
        .map((m) => m.key),
    );
    for (const s of stubs) assert.equal(s.href, href(s.key), s.key);
    const view = O.aaveOneMapView(one, { stubs });
    assert.deepEqual(
      view.bands.map((b) => b.key),
      [market],
    );
    const drawn = view.tracks.filter((t) => t.route.startsWith("stub:"));
    assert.deepEqual(
      drawn.map((t) => t.route),
      stubs.map((s) => `stub:${s.key}`),
    );
    // A stub opens nothing; it fades at its far end, past the bar.
    for (const t of drawn) {
      assert.equal(t.inert, true);
      assert.equal(t.fades, true);
      assert.ok(t.points[0][0] > view.wall.box.x + view.wall.box.w);
    }
    // Rewards, with no claim counted, a dotted stub with no controller;
    // one bar.
    assert.notEqual(aave.state.routes.rewards?.state, "used");
    const rw = view.tracks.find((t) => t.route === "rewards");
    assert.equal(rw?.dotted, true);
    assert.equal(rw.points.at(-1)[0] - rw.points[0][0] > 0, true);
    assert.ok(!view.stations.some((x) => x.id === "incentives"));
    assert.equal(view.wall.segments, undefined);
    assert.ok(view.hub.bar);
    const linked = view.texts.filter((t) => t.link).map((t) => t.link.href);
    assert.deepEqual(
      linked,
      stubs.filter((s) => s.href).map((s) => s.href),
    );
  }
});

test("the map drawn for no address names its hub and dots nothing", () => {
  const view = O.aaveOneMapView(aave.state, { anyone: true });
  assert.equal(view.hub.name, "Any address");
  assert.equal(O.aaveOneMapView(aave.state).hub.name, undefined);
  assert.ok(view.tracks.every((t) => !t.dotted));
  // The protocol's bar a segment per market and one for Rewards at the
  // foot; the address's bar whole.
  assert.equal(view.wall.segments.length, view.bands.length + 1);
  assert.ok(view.tracks.some((t) => t.route === "rewards"));
  assert.equal(view.hub.bar.h, view.wall.box.h);
  assert.ok(view.stations.some((x) => x.id === "incentives"));
});

test("the models drawn for no address word no address's part", () => {
  const ctx = {
    reserves: aave.state.reserves.map((r) => ({ ...r })),
    tokens: {},
    positionHref: () => "",
    deployment: aave.dep,
    anyone: true,
  };
  const m = A.buildAaveRailModel(A.aaveRailAnswer({ status: "ok", rows: [] }), ctx);
  const words = [
    ...Object.values(m.lanes).map((l) => l.part),
    ...Object.values(m.routes).flatMap((r) => [r.status, ...r.notes]),
    ...Object.values(m.stations).map((x) => x.blurb),
  ];
  assert.ok(words.length > 0);
  for (const w of words) assert.doesNotMatch(w, /this address/i, w);
});
