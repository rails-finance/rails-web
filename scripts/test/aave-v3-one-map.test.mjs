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

test("bands: a band per reserve used, under its market's heading, then one greyed band for each market's unused reserves", () => {
  const { view } = aave;
  assert.deepEqual(
    view.bands.map((b) => [b.key, b.used]),
    [
      ["core-weth", true],
      ["core-wsteth", true],
      ["core-usdc", true],
      ["other-core", false],
      ["other-prime", false],
      ["other-etherfi", false],
    ],
  );
  assert.deepEqual(
    view.bands.filter((b) => !b.used).map((b) => b.title),
    // "other" only beside a band of the same market.
    ["46 other Core reserves", "9 Prime reserves", "4 EtherFi reserves"],
  );
  assert.match(view.bands.find((b) => b.key === "other-core").names, /^WBTC · DAI · .* · \+39$/);
  // A head only names (decision 0075 point 10): the bonus and the reserve
  // factor are in the reserve's sheets.
  assert.equal(view.bands.find((b) => b.key === "core-weth").note, undefined);
  assert.deepEqual(
    view.texts.filter((t) => t.kind === "caps" && t.after === "market").map((t) => t.text),
    ["CORE", "PRIME", "ETHERFI"],
  );
  // A greyed band's lines and stations are all idle, in the pattern a used
  // band draws them (the way rETH is drawn on Liquity V2's map).
  for (const k of ["other-core", "other-prime", "other-etherfi"]) {
    assert.ok(
      view.lanes.filter((l) => l.group === k).every((l) => l.look === "idle"),
      k,
    );
    assert.ok(
      view.tracks.filter((t) => t.group === k).every((t) => t.look === "idle"),
      k,
    );
    assert.ok(
      view.stations.filter((s) => s.group === k).every((s) => s.idle),
      k,
    );
    assert.equal(view.zones.find((z) => z.id === `band:${k}`).dim, true);
    const used = view.lanes.filter((l) => l.group === "core-weth").map((l) => l.id.split(":")[0]);
    const grey = view.lanes.filter((l) => l.group === k).map((l) => l.id.split(":")[0]);
    const kinds = (l) => [...new Set(l.filter((x) => x !== "cover"))].sort();
    assert.deepEqual(kinds(grey), kinds(used), `${k}: the same pattern`);
  }
});

test("stations: Supply and Debt two nodes each, named before them, collateral and a credit delegate after the name", () => {
  const { view } = aave;
  const st = (id) => view.stations.find((s) => s.select === id);
  for (const id of ["station:supply:core-weth", "station:debt:core-weth"]) {
    assert.equal(st(id).stops.length, 2, id);
    assert.equal(st(id).symbols, "after");
    assert.ok(st(id).name.at[0] < st(id).stops[0][0], `${id}: named before it`);
  }
  const tick = view.rates.find((r) => r.select === "mark:collateral:core-weth");
  assert.deepEqual([tick.glyph, tick.off, tick.own, tick.station], ["tick", undefined, 2, "station:supply:core-weth"]);
  assert.equal(view.rates.find((r) => r.select === "mark:collateral:core-wsteth").off, true);
  const delegate = view.parties.find((p) => p.station === "station:debt:core-weth");
  assert.deepEqual([delegate.role, delegate.n, delegate.sub], ["Credit delegate", 2, "0x51d6…b4c5"]);
});

test("Umbrella: its trunk reaches the reserves it covers alone; SparkLend draws none", () => {
  const { view } = aave;
  const covered = view.lanes.filter((l) => l.id.startsWith("cover:")).map((l) => l.group);
  assert.deepEqual(covered, ["core-weth", "core-usdc", "other-core"]);
  assert.equal(view.lanes.find((l) => l.id === "cover:other-core").label, "covers USDT and GHO");
  assert.deepEqual(
    Object.entries(AL.AAVE_V3_RAIL.covered).map(([m, l]) => [m, l.length]),
    [["core", 4]],
  );
  const trunk = view.lanes.find((l) => l.id === "cover-trunk");
  // A branch leaves the trunk at its second point (the first is its join).
  const low = Math.max(...view.lanes.filter((l) => l.id.startsWith("cover:")).map((l) => l.points[1][1]));
  assert.equal(trunk.points.at(-1)[1], low, "the trunk ends at the lowest band it covers");
  assert.equal(view.stations.find((s) => s.id === "cover").label, "Umbrella");
  assert.ok(!spark.view.lanes.some((l) => /^cover/.test(l.id)));
  assert.ok(!spark.view.stations.some((s) => s.id === "cover"));
});

test("a liquidation: the same △ on both bands it touched, one press for the act, cased in its tone on each branch", () => {
  const { view, state } = aave;
  const hits = view.counts.filter((c) => c.select === LIQ);
  assert.deepEqual(
    hits.map((c) => [c.group, c.n, c.tone]),
    [
      ["core-weth", 1, "critical"],
      ["core-usdc", 1, "critical"],
    ],
  );
  const seized = view.lanes.find((l) => l.id === "seized:core-weth");
  const repaid = view.lanes.find((l) => l.id === "repaid:core-usdc");
  for (const l of [seized, repaid]) {
    assert.equal(l.select, LIQ);
    assert.equal(l.look, "critical");
    assert.equal(l.dashed, true);
    assert.equal(l.head, undefined, "no arrowhead on a cased act");
    assert.equal(l.chevrons, undefined, "no chevron on a cased act");
  }
  // Each △ under its run, inside the band, clear of the run's words and
  // the band's head; the words from the near zoom.
  for (const c of hits) assert.equal(c.side, "below");
  const band = view.bands.find((b) => b.key === "core-weth");
  assert.ok(hits[0].at[0] < band.box.x + band.box.w, "inside the band");
  assert.ok(seized.points[1][1] - band.box.y >= 40, "the seized run under the head's line");
  assert.equal(seized.labelNear, true);
  assert.equal(seized.label, "seized with the bonus");
  assert.equal(repaid.label, "repaid by the liquidator");
  // Seized leaves Supply's east node; repaid enters Debt's.
  const east = (id) => view.stations.find((s) => s.select === id).stops[1];
  assert.deepEqual(
    seized.points.find(
      (p) => p[0] === east("station:supply:core-weth")[0] && p[1] === east("station:supply:core-weth")[1],
    ),
    east("station:supply:core-weth"),
  );
  assert.deepEqual(repaid.points.at(-1), east("station:debt:core-usdc"));
  // The unliquidated branches idle; the trunk in the act's tone down to the
  // lowest liquidated band, idle below.
  assert.equal(view.lanes.find((l) => l.id === "seized:core-usdc").look, "idle");
  const hot = view.lanes.find((l) => l.id === "liq-trunk:hot");
  assert.equal(hot.points.at(-1)[1], repaid.points[1][1]);
  assert.equal(view.lanes.find((l) => l.id === "liq-trunk:idle").look, "idle");
  // The route counts hold the address's own moves: the seized and repaid
  // legs are the liquidator's.
  assert.equal(state.routes["supply:core-weth"].n, 8);
  assert.deepEqual(
    state.liquidations.map((l) => [l.seized, l.repaid, l.txs.length]),
    [["core-weth", "core-usdc", 1]],
  );
});

test("repay with aTokens: its own blue and green pair from Supply to Debt, with its count; the Borrow count leaves it out", () => {
  const { view, state } = aave;
  const t = view.tracks.find((x) => x.route === "atoken:core-usdc");
  assert.deepEqual(t.strands.map((s) => s.side).sort(), ["collateral", "debt"]);
  const st = (id) => view.stations.find((s) => s.select === id).stops[0];
  assert.deepEqual([t.points[0], t.points.at(-1)], [st("station:supply:core-usdc"), st("station:debt:core-usdc")]);
  const c = view.counts.find((x) => x.select === "route:atoken:core-usdc");
  assert.deepEqual([c.n, c.tone], [1, "own"]);
  // Its words and count between Supply's line and Debt's name, left of the
  // pair and clear of the names column.
  const words = view.texts.find((x) => x.text === "repay with aTokens" && x.select === "route:atoken:core-usdc");
  const sy = st("station:supply:core-usdc")[1];
  const dy = st("station:debt:core-usdc")[1];
  assert.ok(words.at[1] > sy + 15 && words.at[1] < dy - 40, "under Supply's line, over Debt's name");
  assert.equal(words.anchor, "end");
  assert.ok(words.at[0] <= t.points[0][0] - 40);
  assert.equal(c.side, "left");
  assert.equal(c.at[1], words.at[1]);
  // USDC's 8 borrow-side rows: one liquidation, one repay with aTokens.
  assert.equal(state.routes["borrow:core-usdc"].n, 6);
  assert.equal(state.routes["supply:core-usdc"].state, "untouched");
  assert.equal(
    spark.view.tracks.some((x) => x.route.startsWith("atoken:")),
    false,
  );
});

test("decision 0075 point 8: service lines neutral and with no timeline; every coloured line Rails indexes opens its own", () => {
  for (const { view, state } of [aave, spark]) {
    const SERVICE = /^(lent-out|interest|suppliers|reserve-factor|cover|cover-trunk|treasury-trunk):?/;
    const service = view.lanes.filter((l) => SERVICE.test(l.id));
    assert.ok(service.length > 10);
    for (const l of service) assert.ok(l.look === "lane" || l.look === "idle", `${l.id} neutral`);
    // Coloured: the address's routes and another address's acts.
    const coloured = [
      ...view.tracks.filter((t) => t.look === "own").map((t) => t.select),
      ...view.lanes.filter((l) => l.look === "critical" || l.look === "caution").map((l) => l.select),
    ];
    assert.ok(coloured.length >= 3);
    for (const sel of new Set(coloured)) {
      if (sel === "station:liquidators") continue; // the trunk drawn once, every act on it its own
      // Other addresses never filters: its sheet links each market's
      // timeline (the test at the end).
      if (sel === "route:transfers") continue;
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

test("SparkLend: one market's bands through the same builder, the routes out named for SparkLend", () => {
  const { view } = spark;
  assert.deepEqual(
    view.texts.filter((t) => t.after === "market").map((t) => t.text),
    ["SPARKLEND"],
  );
  assert.deepEqual(
    view.bands.filter((b) => b.used).map((b) => b.key),
    ["spark-dai", "spark-weth", "spark-wsteth", "spark-usds"].filter((k) => view.bands.some((b) => b.key === k)),
  );
  assert.equal(view.bands.filter((b) => !b.used).length, 1);
  assert.match(view.bands.find((b) => !b.used).title, /^\d+ other SparkLend reserves$/);
  assert.ok(view.texts.some((t) => t.text === "OUTSIDE SPARKLEND"));
  assert.ok(view.stations.some((s) => s.id === "transfers" && s.label === "Other addresses" && !s.note));
  assert.equal(view.counts.filter((c) => c.tone === "critical").length, 2, "its liquidation on both bands");
});

test("the foot and the address: rewards dotted to the Rewards controller, the Treasury collecting every reserve factor, a circle per route", () => {
  const { view } = aave;
  const rw = view.tracks.find((t) => t.route === "rewards");
  assert.equal(rw.dotted, true);
  assert.deepEqual(rw.points.at(-1), view.stations.find((s) => s.id === "incentives").at);
  const tre = view.stations.find((s) => s.id === "treasury");
  // The Treasury a trunk step under the lowest reserve factor it collects,
  // the Rewards controller a trunk step under the bands (decision 0075
  // point 9); the map's foot under both and their words.
  const inc = view.stations.find((s) => s.id === "incentives");
  const lowRf = Math.max(...view.lanes.filter((x) => x.id.startsWith("reserve-factor:")).map((x) => x.points[0][1]));
  assert.equal(tre.at[1], lowRf + S.RAIL_ONE_COMPACT.trunk);
  const bottom = Math.max(...view.bands.map((b) => b.box.y + b.box.h));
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
  // The layer order: a trunk over the branches that merge into it.
  const at = (id) => view.lanes.findIndex((l) => l.id === id);
  assert.ok(at("seized:core-wsteth") < at("liq-trunk:idle") && at("liq-trunk:idle") < at("liq-trunk:hot"));
  assert.ok(at("seized:core-weth") < at("liq-trunk:hot"));
  assert.ok(at("reserve-factor:core-weth") < at("treasury-trunk"));
  assert.ok(at("cover:core-weth") < at("cover-trunk"));
});

test("?box=: every coloured line's timeline link names its own transactions, as the position page resolves them", () => {
  for (const [{ view, state, models, dep }, address] of [
    [aave, aaveJson.address],
    [spark, sparkJson.address],
  ]) {
    const lines = [
      ...Object.entries(state.routes)
        .filter(([id, r]) => r.timeline && id !== "rewards")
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
    // A liquidation's △ on either band opens the one filter.
    for (const l of state.liquidations) {
      const counts = view.counts.filter((c) => c.select === `hit:liquidation:${l.id}`);
      assert.ok(counts.length >= 1);
    }
    // A service line names no box.
    assert.equal(O.aaveOneBoxFilter(dep, models, state, "lane:interest:core-weth"), null);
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
  for (const b of g.view.bands) {
    assert.doesNotMatch(b.title, /other/, b.key);
    assert.equal(b.idleWords, ", not counted");
  }
  assert.match(g.view.bands[0].title, /^\d+ Core reserves$/);
  assert.ok(Object.values(g.state.routes).every((r) => r.timeline == null));
  // The address's strands into each band dotted, as not counted; the
  // band's own lines and the trunks as they are. In the sample none is.
  const strands = (v) => v.tracks.filter((t) => /^(supply|borrow|atoken):/.test(t.route) || t.route === "transfers");
  assert.ok(strands(g.view).length >= 6);
  for (const t of strands(g.view)) assert.equal(t.dotted, true, t.route);
  for (const t of strands(aave.view)) assert.equal(t.dotted, undefined, t.route);
  assert.ok(g.view.lanes.every((l) => !l.dotted));
  // The normal case keeps "other … reserves" and the screen reader's words.
  const grey = aave.view.bands.find((b) => b.key === "other-core");
  assert.equal(grey.idleWords, ", not used by this address");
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

test("focus: a used reserve centres its band, an unused one its market's greyed band (an old ?reserve= link)", () => {
  assert.equal(O.aaveOneFocus(aave.state, "core-weth"), "core-weth");
  const unused = aave.state.reserves.find((r) => r.market === "prime" && !aave.state.used[r.key]);
  assert.equal(O.aaveOneFocus(aave.state, unused.key), "other-prime");
  assert.equal(O.aaveOneFocus(aave.state, "other-core"), "other-core");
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

test("decision 0075 point 9: no empty gutter wider than two steps, the trunks from the bands' east edge", () => {
  const C = S.RAIL_ONE_COMPACT;
  for (const x of [aave, heavy, spark]) {
    const v = x.view;
    const g = widestGutter(v);
    assert.ok(g.x <= 2 * C.trunkStep, `across ${g.x}`);
    assert.ok(g.y <= 2 * C.row, `down ${g.y}`);
    const edge = Math.max(...v.bands.map((b) => b.box.x + b.box.w));
    const at = (id) => v.stations.find((s) => s.id === id)?.at;
    const first = v.bands[0].box.y;
    // The Liquidators a trunk step past the east edge, their station at the
    // first band's top, or a step over it where the cover's stands there;
    // the cover's at the top of the first band it covers; the Treasury one
    // step past the last trunk.
    const cover = at("cover");
    const coverBand = v.bands.find((b) => v.lanes.some((l) => l.id === `cover:${b.key}`));
    assert.equal(at("liquidators")[0], edge + C.trunk);
    if (cover) {
      assert.deepEqual(cover, [edge + C.trunk + C.trunkStep, coverBand.box.y]);
      assert.equal(at("liquidators")[1], coverBand.box.y === first ? first - 28 : first);
    } else assert.equal(at("liquidators")[1], first);
    assert.equal(at("treasury")[0], (cover ?? at("liquidators"))[0] + C.trunkStep);
    // Bands one step apart within a market; a market's heading the only
    // further room between markets.
    for (let i = 1; i < v.bands.length; i++) {
      const [a, b] = [v.bands[i - 1].box, v.bands[i].box];
      const gap = b.y - (a.y + a.h);
      assert.ok(gap === C.bandGap || gap === C.bandGap + O.AAVE_ONE_BAND.heading, `${v.bands[i].key}: ${gap}`);
    }
    // A band has rows only for the stations it draws: the cover's row on a
    // band the cover reaches alone, a names line on a greyed band alone.
    for (const b of v.bands) {
      const covered = v.lanes.some((l) => l.id === `cover:${b.key}`);
      const B = O.AAVE_ONE_BAND;
      assert.equal(b.box.h, (covered ? B.cover : B.repaid) + B.foot + (b.names ? B.line : 0), b.key);
    }
  }
});

test("decision 0075 point 9: the maps' drawing against their size before the compact layout", () => {
  // Point 9 gave 1748, 970 and 1332 high; point 10's names-only heads these.
  assert.deepEqual(aave.view.size, { w: 1066, h: 1672 }); // was 1086 by 2386
  assert.deepEqual(heavy.view.size, { w: 1038, h: 954 }); // was 1058 by 1432
  assert.deepEqual(spark.view.size, { w: 1002, h: 1236 }); // was 1032 by 1956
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
    for (const l of v.lanes.filter((l) => /^(suppliers|reserve-factor):/.test(l.id))) assert.equal(l.label, "", l.id);
    for (const t of [...v.lanes.map((l) => l.label), ...v.texts.map((t) => t.text)])
      assert.doesNotMatch(t ?? "", /%|bonus ·|only$|every reserve|any reserve|in or out/, t);
  }
});

test("strip: the still's cull keeps the held reserves' bands, so the strip counts and brightens them (ui-jobs 987)", async () => {
  const ST = await import("../../lib/shared/rail-map/strip.ts");
  const held = ["core-weth", "core-wsteth", "core-usdc"];
  const used = aave.state.reserves.filter((r) => aave.state.used[r.key]).map((r) => r.key);
  for (const k of held) assert.ok(used.includes(k), k);
  const view = ST.railStripView(aave.view);
  const still = ST.railStripCull(view, ST.railStripGroupParts(view, used), used);
  const before = ST.railStripBands(view, held, 1);
  const after = ST.railStripBands(still, held, 1);
  assert.equal(before.more, 2);
  assert.equal(after.more, 2);
  assert.equal(after.shown[0].key, "core-weth");
  for (const k of held)
    assert.ok(
      still.zones.some((z) => z.id === `band:${k}`),
      k,
    );
});
