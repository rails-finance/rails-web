// The Polaris rail map (ui-jobs 938): the fixed layout table
// (lib/polaris/rail-map-layout.ts), the route counting, the touched-flow rule
// table and the not-counted routes (lib/polaris/rail-map.ts), and the
// account timeline's `?box=route:` filter (lib/polaris/peth-hub.ts).
// Fixtures: 0xc513…acc2's shape-2 answer (polaris-map-hub.fixture.mjs) with
// each row's `zap_splits` from rails-server c0e458ff
// (zap-splits-c0e458ff.json), and 0x38d7's (two CDPs and a Floor Loan).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { railOneMapEach, railOverviewOf, railPanelOf } from "./rail-map-panel.mjs";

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

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const L = await import("../../lib/polaris/rail-map-layout.ts");
const R = await import("../../lib/polaris/rail-map.ts");
const B = await import("../../lib/shared/rail-map/build.ts");
const S = await import("../../lib/shared/rail-map/layout.ts");
const D = await import("../../lib/shared/rail-map/decision.ts");
const { pethBoxTxs, boxFromParam } = await import("../../lib/polaris/peth-hub.ts");

const { CTX, C513, base513, c513, d38 } = await import("./polaris-rail-map.ctx.mjs");

// ── The layout table ────────────────────────────────────────────────────────

test("layout: every route has a track and every lane a rule, on both views", () => {
  const over = L.railView(null);
  const ids = new Set(R.railRouteIds());
  const drawn = new Set();
  for (const t of over.tracks) drawn.add(t.route);
  for (const m of L.RAIL_MARKETS) for (const t of L.railView(m.key).tracks) drawn.add(t.route);
  for (const id of ids) {
    if (id.includes(":")) assert.ok(drawn.has(id), `${id} has a market-map track`);
    else assert.ok(drawn.has(id), `${id} has an overview track`);
  }
  // The overview draws a market's own flows by their market map's ids
  // ("interest-25:usdp"), and a trunk's stubs by its id.
  const laneIds = new Set([...over.lanes, ...L.railView("usdp").lanes].map((l) => l.id.replace(/:(usdp|goldp)$/, "")));
  assert.deepEqual([...laneIds].sort(), Object.keys(R.RAIL_LANE_RULES).sort(), "the rule table names each lane once");
});

test("layout: every point, label, marker and tag sits inside its view's frame", () => {
  for (const key of [null, ...L.RAIL_MARKETS.map((m) => m.key)]) {
    const v = L.railView(key);
    const { w, h } = v.size;
    const inside = (p, what) => {
      assert.ok(p[0] >= 0 && p[0] <= w && p[1] >= 0 && p[1] <= h, `${key ?? "overview"} ${what} ${p} inside ${w}×${h}`);
    };
    for (const t of v.tracks) {
      // The market map's loop is seen from the edge: its junctions sit on an
      // arc that may start left of the frame's edge, never past it.
      t.points.forEach((p) => inside(p, `track ${t.route}`));
      if (t.pill) inside(t.pill, `markers ${t.route}`);
    }
    for (const l of v.lanes) {
      l.points.forEach((p) => inside(p, `lane ${l.id}`));
      inside(l.labelAt, `lane label ${l.id}`);
    }
    for (const s of v.stations) inside(s.at, `station ${s.id}`);
    for (const t of v.tags) {
      inside(t.at, `tag ${t.id}`);
      inside([t.at[0] + t.w, t.at[1] + 22], `tag ${t.id}'s far corner`);
    }
    for (const z of v.zones) inside([z.box.x + z.box.w, z.box.y + z.box.h], `zone ${z.id}`);
  }
});

test("layout: the vePOLAR edge tag sits wholly inside the market map's frame", () => {
  const tag = L.railView("usdp").tags.find((t) => t.id === "to-vepolar");
  assert.ok(tag);
  assert.ok(tag.at[0] + tag.w <= L.RAIL_VIEW_SIZE.market.w - 8);
});

test("layout: the PSM ↔ CDPs lane has no head; the Splitter lane rules name a route", () => {
  const v = L.railView("goldp");
  assert.equal(v.lanes.find((l) => l.id === "psm-cdps").way, "two");
  assert.ok(!v.lanes.some((l) => /safety rate/.test(l.label)), "the safety rate is a note, not a lane");
  const cdps = v.stations.find((s) => s.id === "cdps");
  assert.deepEqual(cdps.note, ["safety rate", "credited back"]);
  assert.equal(cdps.label, "GOLDp CDPs");
});

test("layout: burn & rebuy is a two-way exchange that ends on the Bonding curve station", () => {
  const v = L.railView(null);
  const lane = v.lanes.find((l) => l.id === "burn-rebuy");
  assert.equal(lane.way, "two", "no head at either end");
  const curve = v.stations.find((s) => s.id === "curve");
  const end = lane.points[lane.points.length - 1];
  const gap = Math.hypot(end[0] - curve.at[0], end[1] - curve.at[1]);
  assert.ok(gap <= 9 + 1.5, `ends on the station's ring (${gap.toFixed(1)} from its centre)`);
  const feeRouter = v.stations.find((s) => s.id === "fee-router");
  const start = lane.points[0];
  assert.ok(Math.abs(start[0] - feeRouter.at[0]) <= feeRouter.w / 2 && Math.abs(start[1] - feeRouter.at[1]) <= 15);
  assert.equal(v.lanes.find((l) => l.id === "fees").way, "one", "trade & loan fees keeps its head");
  const ways = new Set(v.lanes.map((l) => l.way));
  assert.deepEqual([...ways].sort(), ["one", "two"]);
});

test("burn & rebuy: still touched by a conversion, and its pop-up says what the router does", () => {
  assert.ok(R.railLaneTouched("burn-rebuy", new Set(["convert"]), null));
  assert.ok(!R.railLaneTouched("burn-rebuy", new Set(["mint-burn"]), null));
  assert.equal(m513.lanes["burn-rebuy"].touched, true);
  assert.match(
    m513.lanes["burn-rebuy"].note,
    /to the curve for WETH at the floor price\. The curve burns the pETH\. The router buys pETH back with that WETH and the WETH loan fees it holds\. It keeps the rebought pETH as rewards for the CDPs and the svpETH vault\.$/,
  );
  assert.match(m513.lanes["burn-rebuy"].note, /WETH loan fees/);
  assert.match(m513.lanes["burn-rebuy"].note, /rewards for the CDPs and the svpETH vault/);
});

test("layout: every route a keyboard can reach: lock and svpETH via the Swap router carry marker places", () => {
  const v = L.railView(null);
  assert.ok(v.tracks.find((t) => t.route === "lock").pill, "lock has a marker place");
  assert.ok(v.tracks.find((t) => t.route === "svpeth:zap").pill, "svpETH through the Swap router");
  for (const id of R.railRouteIds().filter((x) => !x.includes(":")))
    assert.ok(
      v.tracks.some((t) => t.route === id),
      `${id} has a track to focus`,
    );
});

test("layout: one bundle per market, so adding a market is a data change (ui-jobs 948)", () => {
  const over = L.railView(null);
  assert.deepEqual(
    over.bundles.map((b) => b.group),
    L.RAIL_MARKETS.map((m) => m.key),
  );
  // Each market's routes reach its PSM, CDPs and vault, named with it.
  for (const m of L.RAIL_MARKETS) {
    assert.deepEqual(over.routeStations[`peg-swap:${m.key}`], [`psm:${m.key}`]);
    assert.deepEqual(over.routeStations[`borrow:${m.key}`], [`cdps:${m.key}`]);
    assert.deepEqual(over.routeStations[`save-earn:${m.key}`], [`vault:${m.key}`]);
    assert.equal(over.stations.find((s) => s.id === `vault:${m.key}`).label, `${m.vault} vault`);
    const zone = over.zones.find((z) => z.id === `group:${m.key}`).box;
    for (const k of L.RAIL_MARKET_ROUTES) {
      const st = over.stations.find((s) => s.id === over.routeStations[`${k}:${m.key}`][0]);
      assert.ok(st.at[1] > zone.y && st.at[1] < zone.y + zone.h, `${k}:${m.key} inside its zone`);
    }
  }
  for (const m of L.RAIL_MARKETS)
    for (const k of L.RAIL_MARKET_ROUTES) assert.ok(R.railRouteIds().includes(`${k}:${m.key}`));
  assert.equal(L.railMarketFromParam("usdp"), "usdp");
  assert.equal(L.railMarketFromParam("btcp"), null);
  assert.equal(L.railMarketFromParam(null), null);
});

test("layout: the overview's markers do not overlap one another, a junction or a station (ui-jobs 960)", () => {
  // Every route carrying every marker it can, at three digits: the lock is
  // only ever not counted, so it carries none.
  const zappable = new Set(["mint-burn", "splitter", "svpeth", "peg-swap:usdp", "peg-swap:goldp", "convert"]);
  const long = (id) =>
    id === "lock"
      ? []
      : [
          { kind: "from", n: 120 },
          { kind: "both", n: 120 },
          { kind: "to", n: 120 },
          ...(zappable.has(id) ? [{ kind: "router", n: 120, via: "Swap router" }] : []),
        ];
  const v = L.railView(null, {
    gathered: [],
    open: false,
    marks: Object.fromEntries(R.railRouteIds().map((id) => [id, long(id)])),
  });
  const idOf = (t) => (t === "svpeth:zap" ? "svpeth" : t);
  const boxes = v.tracks
    .filter((t) => t.pill && long(idOf(t.route)).length > 0)
    .flatMap((t) => S.railMarkBoxes(long(idOf(t.route)), t.pill).map((b, k) => ({ id: `${t.route} #${k}`, ...b })));
  const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  for (const a of boxes) for (const b of boxes) if (a !== b) assert.ok(!overlap(a, b), `${a.id} and ${b.id}`);
  for (const b of boxes) {
    for (const st of v.stations) {
      const r = st.shape === "pill" ? 14 : 10.5;
      const half = st.shape === "pill" ? (st.w ?? 100) / 2 : r;
      const box = { x0: st.at[0] - half, x1: st.at[0] + half, y0: st.at[1] - r, y1: st.at[1] + r };
      assert.ok(!overlap(b, box), `${b.id} and the ${st.id} station`);
    }
    for (const t of v.tracks.filter((x) => x.junction)) {
      const [x, y] = t.junction;
      assert.ok(!overlap(b, { x0: x - 8, x1: x + 8, y0: y - 8, y1: y + 8 }), `${b.id} and ${t.route}'s junction`);
    }
  }
});

// ── Counting ─────────────────────────────────────────────────────────────────

const m513 = R.buildRailModel(c513, CTX);
const count = (m, id) => m.routes[id].txs.length;

test("c513: each route's count, via Swap router or direct, and the distinct total", () => {
  const want = {
    bootstrap: [1, 0],
    "mint-burn": [6, 6],
    splitter: [3, 3],
    svpeth: [1, 0],
    "peg-swap:usdp": [3, 3],
    "peg-swap:goldp": [1, 1],
    convert: [1, 1],
    pools: [2, 0],
    "other-addresses": [0, 0],
    "floor-loan": [0, 0],
    "dex-swaps": [0, 0],
  };
  for (const [id, [n, zap]] of Object.entries(want)) {
    assert.equal(count(m513, id), n, `${id} count`);
    assert.equal(m513.routes[id].zap, zap, `${id} via Swap router`);
  }
  assert.equal(m513.total, 11);
  assert.equal(m513.routes["mint-burn"].count, "6 transactions, all via Swap router");
  assert.equal(m513.routes.splitter.count, "3 transactions, all via Swap router");
  assert.equal(m513.routes.svpeth.count, "1 transaction");
  assert.equal(m513.routes.bootstrap.count, "1 transaction");
  assert.equal(m513.routes.pools.count, "2 transactions");
  assert.equal(m513.routes["peg-swap:usdp"].count, "3 transactions, all via Swap router");
  // Each transaction by the way its rows moved value (ui-jobs 960), then
  // the router's share.
  // Every one of their transactions went via the router: its marker carries
  // no count (Miles, 3 Dec).
  const via = { kind: "router", via: "Swap router", all: true };
  assert.deepEqual(m513.routes.bootstrap.marks, [{ kind: "from", n: 1 }]);
  assert.deepEqual(m513.routes["mint-burn"].marks, [
    { kind: "to", n: 6 },
    { ...via, n: 6 },
  ]);
  assert.deepEqual(m513.routes.splitter.marks, [
    { kind: "from", n: 1 },
    { kind: "to", n: 2 },
    { ...via, n: 3 },
  ]);
  assert.deepEqual(m513.routes.svpeth.marks, [{ kind: "to", n: 1 }]);
  assert.deepEqual(m513.routes.pools.marks, [{ kind: "to", n: 2 }]);
  assert.deepEqual(m513.routes["peg-swap:usdp"].marks, [
    { kind: "from", n: 2 },
    { kind: "to", n: 1 },
    { ...via, n: 3 },
  ]);
});

test("c513: a transaction counts once on each route it touched", () => {
  const tx = "0x27f53feba2d9e4a5f4e063e422f0e046f5c739d1d333937619adf0cf07652b99";
  for (const id of ["mint-burn", "splitter", "peg-swap:usdp"]) assert.ok(m513.routes[id].txs.includes(tx), id);
  for (const r of Object.values(m513.routes)) assert.equal(new Set(r.txs).size, r.txs.length, `${r.id} once each`);
});

test("c513: the Splitter's three: two splits and one merge, in pETH each way", () => {
  const s = m513.routes.splitter;
  assert.deepEqual(s.txs.map((t) => t.slice(0, 10)).sort(), ["0x27f53feb", "0x9184b990", "0xeb31cded"]);
  const to = s.flows.find((f) => f.words === "to the splitter");
  const from = s.flows.find((f) => f.words === "from the splitter");
  assert.equal(to.amounts[0].raw, (5983515718348291460n + 2661160895414669774n + 1157237569165574465n).toString());
  assert.equal(from.amounts[0].raw, "1763740298406792640");
  assert.ok(to.amounts[0].receipt.summary.includes("2 transactions"));
});

test("count words: all via Swap router, mixed, none, and one; markers by way, then the router's share", () => {
  assert.equal(B.railCountWords(4, 4, "Swap router"), "4 transactions, all via Swap router");
  assert.equal(B.railCountWords(1, 1, "Swap router"), "1 transaction, via Swap router");
  assert.equal(B.railCountWords(4, 1, "Swap router"), "4 transactions, 1 via Swap router");
  assert.equal(B.railCountWords(4, 0, "Swap router"), "4 transactions");
  assert.equal(B.railCountWords(2, 0, null), "2 transactions");
  const ways = new Map([
    ["a", new Set(["to"])],
    ["b", new Set(["from"])],
    ["c", new Set(["to", "from"])],
    ["d", new Set(["to"])],
  ]);
  assert.deepEqual(B.railMarks(["a", "b", "c", "d", "e"], ways, 2, "Swap router"), [
    { kind: "from", n: 1 },
    { kind: "both", n: 1 },
    { kind: "to", n: 2 },
    { kind: "dot", n: 1 },
    { kind: "router", n: 2, via: "Swap router" },
  ]);
  assert.deepEqual(B.railMarks(["a", "b"], ways, 2, "Swap router").at(-1), {
    kind: "router",
    n: 2,
    via: "Swap router",
    all: true,
  });
  assert.deepEqual(B.railMarks(["a"], ways, 1, null), [{ kind: "to", n: 1 }]);
  // A reader hears the share: "2 via Swap router", "all via", or with one
  // transaction "via".
  assert.equal(D.railMarkWords({ kind: "router", n: 2, via: "Swap router" }, "x"), "2 via Swap router");
  assert.equal(D.railMarkWords({ kind: "router", n: 2, via: "Swap router", all: true }, "x"), "all via Swap router");
  assert.equal(D.railMarkWords({ kind: "router", n: 1, via: "Swap router", all: true }, "x"), "via Swap router");
});

test("38d7: a CDP route with pETH collateral moves counts, with its short note", () => {
  const m = R.buildRailModel(d38, CTX);
  assert.equal(count(m, "borrow:usdp"), 1);
  assert.equal(count(m, "borrow:goldp"), 1);
  assert.equal(count(m, "floor-loan"), 1);
  assert.equal(m.routes["borrow:usdp"].state, "used");
  assert.ok(m.routes["borrow:usdp"].notes.some((n) => /can be short/.test(n)));
  assert.ok(m.routes["borrow:usdp"].places.some((p) => p.href.startsWith("/cdp/usdp/")));
});

// ── Route states and the not-counted table ───────────────────────────────────

test("not counted: the table names Save & earn, the lock, Borrow and the Splitter without zap_splits", () => {
  assert.deepEqual(Object.keys(R.RAIL_NOT_COUNTED).sort(), ["borrow", "lock", "save-earn", "splitter"]);
  assert.equal(R.RAIL_NOT_COUNTED.splitter.when, "without-zap-splits");
  const all = { gap: false, one: false, splitsServed: true, zapTx: false };
  const state = (kind, n, splitsServed) => R.railRouteDecision(kind, n, { ...all, splitsServed }).state;
  assert.equal(state("save-earn", 0, true), "not-counted");
  assert.equal(state("lock", 0, true), "not-counted");
  assert.equal(state("borrow", 0, true), "not-counted");
  assert.equal(state("splitter", 0, true), "untouched");
  assert.equal(state("splitter", 0, false), "not-counted");
  assert.equal(state("floor-loan", 0, true), "untouched");
  assert.equal(state("borrow", 2, true), "used");
});

test("c513: routes the ledger cannot see draw as not counted, never as untouched or 0", () => {
  for (const id of ["save-earn:usdp", "save-earn:goldp", "borrow:usdp", "borrow:goldp", "lock"]) {
    const r = m513.routes[id];
    assert.equal(r.state, "not-counted", id);
    assert.equal(r.count, null, `${id} has no count`);
    assert.deepEqual(r.marks, [], `${id} has no marker`);
    assert.ok(r.notes.includes(R.RAIL_NOT_COUNTED_LINE), id);
  }
  assert.equal(m513.routes["floor-loan"].state, "untouched");
  assert.equal(m513.routes["other-addresses"].state, "untouched");
});

test("an answer with no zap_splits on any row: the Splitter is not counted, and says why", () => {
  const m = R.buildRailModel(base513, CTX);
  assert.equal(m.routes.splitter.state, "not-counted");
  assert.equal(m.routes.splitter.count, null);
  assert.deepEqual(m.routes.splitter.marks, []);
  assert.deepEqual(m.routes.splitter.notes, [R.RAIL_NOT_COUNTED_SPLITS_LINE]);
  // The rest is counted as before.
  assert.equal(m.routes["mint-burn"].txs.length, 6);
  assert.equal(m.total, 11);
});

test("an answer still being read: every route and flow not counted, and the pop-ups say why", () => {
  for (const [status, gap] of [
    ["incomplete", "reading"],
    ["too_heavy", "too_heavy"],
  ]) {
    const m = R.buildRailModel({ ...c513, status, rows: null, protocol_rows: [] }, CTX);
    assert.equal(m.gap, gap);
    const line = R.railGapLine(gap);
    assert.ok(
      Object.values(m.routes).every((r) => r.state === "not-counted" && r.count === null && r.marks.length === 0),
    );
    assert.ok(Object.values(m.routes).every((r) => r.notes[0] === line && r.flows.length === 0));
    assert.ok(Object.values(m.lanes).every((l) => l.touched === null && l.part === line && l.amounts.length === 0));
    assert.equal(m.total, 0);
  }
  assert.match(R.railGapLine("reading"), /still being read/);
  assert.match(R.railGapLine("too_heavy"), /too many transactions/);
});

test("a transaction that touches a USDp and a GOLDp CDP counts on each market's Borrow", () => {
  const peth = (rule, dir, amount, place_index, role) => ({
    rule,
    effect: "change_of_place",
    token: "peth",
    direction: dir,
    amount_raw: amount,
    counterparty: "0x0",
    counterparty_role: role,
    counterparty_code_size: null,
    log_index: 1,
    place_index,
  });
  const row = {
    tx_hash: "0x" + "ab".repeat(32),
    block_number: "100",
    block_timestamp: null,
    kind: "cdp_deposit",
    effect: "change_of_place",
    lines: [
      peth("cdp_deposit", "out", "1000", 1, "goldp_cdp_manager"),
      peth("cdp_withdraw", "in", "400", 0, "usdp_cdp_manager"),
    ],
    peth_delta_raw: "-600",
    fpeth_delta_raw: "0",
    vpeth_delta_raw: "0",
    eth_in_raw: "0",
    eth_out_raw: "0",
    curve_fee_raw: "0",
    event_price_raw: null,
    event_price_source: null,
    valuation: null,
    zap: null,
    places: [
      { kind: "cdp", id: "3", market: "usdp" },
      { kind: "cdp", id: "9", market: "goldp" },
    ],
  };
  const got = R.railRowRoutes(row, CTX).routes;
  assert.deepEqual([...got.keys()].sort(), ["borrow:goldp", "borrow:usdp"]);
  assert.deepEqual(got.get("borrow:usdp").places, [{ kind: "cdp", id: "3", market: "usdp" }]);
  assert.deepEqual(got.get("borrow:goldp").places, [{ kind: "cdp", id: "9", market: "goldp" }]);
  assert.equal(got.get("borrow:usdp").legs[0].way, "from");
  assert.equal(got.get("borrow:goldp").legs[0].raw, 1000n);
  const m = R.buildRailModel({ ...d38, rows: [row], protocol_rows: [] }, CTX);
  assert.deepEqual(
    m.routes["borrow:usdp"].places.map((p) => p.label),
    ["CDP #3"],
  );
  assert.deepEqual(
    m.routes["borrow:goldp"].places.map((p) => p.label),
    ["CDP #9"],
  );
});

test("svpETH: the Swap router splits note only where the deposit's vpETH traces to an earlier Swap router split", () => {
  assert.ok(R.svpethFromZapSplits(c513.rows, m513.routes.svpeth.txs, CTX), "27f5 split and brought vpETH before a4b9");
  // The same deposit with the Swap router's split after it: no note.
  const late = {
    ...c513,
    rows: c513.rows.map((r) => (r.tx_hash.startsWith("0x27f53feb") ? { ...r, block_number: "99999999" } : r)),
  };
  const m = R.buildRailModel(late, CTX);
  assert.ok(!m.routes.svpeth.notes.some((n) => /Swap router’s splits/.test(n)));
  // No zap_splits at all: no note.
  assert.ok(!R.buildRailModel(base513, CTX).routes.svpeth.notes.some((n) => /Swap router’s splits/.test(n)));
});

test("the This address pop-up: head holdings and the curve's price, each with its receipt", () => {
  const words = m513.holder.map((f) => f.words);
  assert.deepEqual(words, [
    "held now",
    "1 pETH at the curve’s spot price now",
    "1 pETH at the curve’s floor price now",
  ]);
  const held = m513.holder[0].amounts;
  for (const a of held) assert.ok(a.receipt, `${a.asset} has a receipt`);
  assert.equal(m513.holder[1].amounts[0].raw, c513.prices.spot_raw);
  assert.equal(m513.holder[2].amounts[0].raw, c513.prices.floor_raw);
});

// ── The touched rule table ───────────────────────────────────────────────────

test("touched rules: the table's rows", () => {
  assert.deepEqual(R.RAIL_LANE_RULES["rewards-svpeth"], [], "a keeper's pull: never touched");
  const s = (...xs) => new Set(xs);
  assert.ok(R.railLaneTouched("fees", s("mint-burn"), null));
  assert.ok(R.railLaneTouched("fees", s("floor-loan"), null));
  assert.equal(R.railLaneTouched("fees", s("pools"), null), false);
  assert.ok(R.railLaneTouched("burn-rebuy", s("convert"), null));
  assert.ok(R.railLaneTouched("triggers-burn", s("convert"), null));
  assert.equal(R.railLaneTouched("rewards-svpeth", s("svpeth", "splitter", "mint-burn"), null), false);
  assert.ok(R.railLaneTouched("rewards-cdps", s("peg-swap:goldp"), null));
  assert.ok(R.railLaneTouched("interest-vepolar", s("borrow:usdp"), null));
  assert.ok(R.railLaneTouched("psm-cdps", s("peg-swap:usdp"), "usdp"));
  // A CDP flow nothing counted touched names Borrow, which Rails can't see
  // whole: not counted (null), never "not touched".
  assert.equal(R.railLaneTouched("psm-cdps", s("peg-swap:usdp"), "goldp"), null);
  assert.equal(R.railLaneTouched("rewards-cdps", s("mint-burn"), null), null);
  assert.equal(R.railLaneBlind("interest-vepolar"), "borrow");
  assert.equal(R.railLaneBlind("fees"), null);
  assert.equal(R.railLaneBlind("liquidations"), null);
  assert.ok(R.railLaneTouched("interest-25", s("borrow:goldp"), "goldp"));
  assert.ok(R.railLaneTouched("liquidations", s("liquidation:usdp"), "usdp"));
  assert.equal(R.railLaneTouched("liquidations", s("peg-swap:usdp", "borrow:usdp"), "usdp"), false);
  assert.notEqual(R.railLaneTouched("psm-cdps", s("peg-swap:usdp"), null), true, "a market lane needs its market");
});

test("c513: the flows its activity touched", () => {
  const t = (id) => m513.lanes[id].touched;
  assert.equal(t("fees"), true);
  assert.equal(t("burn-rebuy"), true);
  assert.equal(t("triggers-burn"), true);
  assert.equal(t("rewards-svpeth"), false);
  assert.equal(t("rewards-cdps"), true);
  assert.equal(t("interest-vepolar"), true);
  for (const m of ["usdp", "goldp"]) {
    for (const l of ["psm-cdps", "reward-peth", "base-interest", "interest-75", "interest-25"])
      assert.equal(t(`${l}:${m}`), true, `${l}:${m}`);
    assert.equal(t(`liquidations:${m}`), false);
  }
  assert.ok(/6 transactions/.test(m513.lanes.fees.part));
  assert.ok(/no Floor Loan/.test(m513.lanes.fees.part));
  assert.ok(/WETH from the curve’s reserve/.test(m513.lanes.fees.note));
});

// ── Pop-up notes ─────────────────────────────────────────────────────────────

test("c513: the pop-up notes the design asks for", () => {
  const peg = m513.routes["peg-swap:usdp"].notes.join(" ");
  assert.match(
    peg,
    /0x27f53feb… redeemed USDp inside a Swap router transaction that bought vpETH, so it also counts on/,
  );
  assert.match(peg, /Splitter/);
  assert.ok(m513.routes.svpeth.notes.includes("vpETH from the Swap router’s splits, deposited directly."));
  assert.deepEqual(m513.routes.bootstrap.notes, []);
  // The map links no explorer (ui-jobs 961): no route's places, no station.
  for (const r of Object.values(m513.routes))
    for (const p of r.places) assert.ok(p.href.startsWith("/"), `${r.id}: ${p.href} is a page here`);
  for (const st of Object.values(m513.stations)) assert.equal("link" in st, false, `${st.id} carries no link`);
  // A station says what it does, in general terms (ui-jobs 961): no address.
  for (const st of Object.values(m513.stations))
    assert.doesNotMatch(st.blurb, /0x[0-9a-f]{6}/i, `${st.id} names no address`);
  assert.match(
    m513.routes.pools.notes.join(" "),
    /The pools are the Curve pETH\/fpETH\/vpETH pool, the Uniswap V2 pETH\/POLAR pair and the Uniswap V2 pETH\/WETH pair\./,
  );
  assert.match(m513.stations.pools.blurb, /^The Curve .* and the Uniswap V2 pETH\/WETH pair\.$/);
  assert.match(m513.lanes["psm-cdps:usdp"].note, /the peg fee stays with the CDPs/);
  assert.match(m513.stations["cdps:usdp"].blurb, /credited back against each CDP’s debt/);
  assert.equal(
    m513.routes["peg-swap:usdp"].timelineHref,
    `/sepolia/polaris/peth/${C513}?box=route%3Apeg-swap%3Ausdp#peth-timeline`,
  );
});

test("c513: a route's amounts each way carry receipts", () => {
  const peg = m513.routes["peg-swap:goldp"];
  const to = peg.flows.find((f) => f.words === "to the GOLDp PSM");
  const from = peg.flows.find((f) => f.words === "from the GOLDp PSM");
  assert.equal(to.amounts[0].asset, "pETH");
  assert.equal(to.amounts[0].raw, "4549544379058599649");
  assert.equal(from.amounts[0].asset, "GOLDp");
  for (const a of [...to.amounts, ...from.amounts]) {
    assert.equal(a.receipt.kind, "chain-derived");
    assert.equal(a.receipt.rows, 1);
  }
});

// ── The account timeline's route filter ──────────────────────────────────────

test("?box=route:<id>: the account page resolves the same transactions the map counts", () => {
  assert.equal(boxFromParam("route:peg-swap:usdp"), "route:peg-swap:usdp");
  assert.equal(boxFromParam("route:splitter"), "route:splitter");
  assert.equal(boxFromParam("route:Bad"), null);
  // The 931 box keys nothing links to any more are gone.
  for (const old of ["zap", "curve", "psm-usdp", "polar", "pool:venue_curve_tripool"]) {
    assert.equal(boxFromParam(old), null, old);
    assert.deepEqual(pethBoxTxs(c513, old, CTX), [], old);
  }
  for (const id of ["splitter", "peg-swap:usdp", "mint-burn", "convert"])
    assert.deepEqual(pethBoxTxs(c513, `route:${id}`, CTX), m513.routes[id].txs, id);
  assert.deepEqual(pethBoxTxs(c513, "route:splitter"), [], "no context, no route");
  assert.equal(R.railBoxKey("peg-swap:usdp"), "route:peg-swap:usdp");
});

// ── Second review round ─────────────────────────────────────────────────────

test("c513: Liquidity pools sum each pool's LP token apart", () => {
  const from = m513.routes.pools.flows.find((f) => f.words === "from the pools");
  const syms = from.amounts.map((a) => a.asset).sort();
  assert.deepEqual(syms, ["pETH/POLAR LP", "pETH/fpETH/vpETH LP"]);
  const tri = from.amounts.find((a) => a.asset === "pETH/fpETH/vpETH LP");
  assert.equal(tri.address, "0x28b6f412904834dee78a4fa464f2089f5264770c");
  assert.ok(!syms.includes("LP"));
});

test("an address with nothing on a CDP flow: the flow is not counted and says Rails can't see it", () => {
  const boot = c513.rows.filter((r) => r.tx_hash.startsWith("0xc96f2196"));
  const m = R.buildRailModel({ ...c513, rows: boot, protocol_rows: [], total_rows: boot.length }, CTX);
  for (const id of ["rewards-cdps", "interest-vepolar", "psm-cdps:usdp", "reward-peth:goldp", "interest-25:usdp"]) {
    assert.equal(m.lanes[id].touched, null, id);
    assert.equal(m.lanes[id].part, R.RAIL_NOT_COUNTED.borrow.lane, id);
  }
  assert.equal(m.lanes.fees.touched, false);
  assert.equal(m.lanes["liquidations:usdp"].touched, false);
  assert.ok(!Object.values(m.lanes).some((l) => /no CDP change/.test(l.part)));
});

test("a partial read: unused routes and flows say what the newest rows held, never that the address did not use them", () => {
  const m = R.buildRailModel({ ...c513, total_rows: 600 }, CTX);
  assert.deepEqual(m.partial, { read: 8, total: 600 });
  const r = m.routes["floor-loan"];
  assert.equal(r.state, "untouched");
  assert.deepEqual(r.notes, ["This address did not use this route in the newest 8 transactions read."]);
  assert.equal(r.status, "not in the newest 8 transactions");
  assert.equal(
    m.lanes.fees.part,
    "This address paid trade fees on 6 transactions. It took no Floor Loan in the newest 8 transactions read.",
  );
  assert.equal(
    m.lanes["liquidations:usdp"].part,
    "This address had no USDp CDP liquidated and no Earn Pool gain in the newest 8 transactions read.",
  );
  const all = [...Object.values(m.routes).flatMap((x) => x.notes), ...Object.values(m.lanes).map((l) => l.part)].join(
    " ",
  );
  assert.doesNotMatch(all, /did not use this route\.|made no curve trade\.|converted nothing to POLAR\./);
  // In full, the plain words.
  assert.deepEqual(m513.routes["floor-loan"].notes, ["This address did not use this route."]);
  assert.equal(m513.routes["floor-loan"].status, "not touched");
});

test("the ledger's gap: a missing status with ledger.complete false reads as still being read", () => {
  const m = R.buildRailModel({ ...c513, status: undefined, ledger: { ...c513.ledger, complete: false } }, CTX);
  assert.equal(m.gap, "reading");
  assert.ok(Object.values(m.routes).every((r) => r.state === "not-counted"));
  assert.equal(R.buildRailModel({ ...c513, status: undefined }, CTX).gap, null);
});

test("Floor Loan: the fees flow says the address used a loan, not that it paid fees", () => {
  const m = R.buildRailModel(d38, CTX);
  assert.match(m.lanes.fees.part, /It used a Floor Loan on 1 transaction\./);
  assert.doesNotMatch(m.lanes.fees.part, /paid loan fees/);
});

test("a direct PSM mint with two mint lines states the stablecoin minted once", () => {
  const line = (amount) => ({
    rule: "psm_mint",
    effect: "sale",
    token: "peth",
    direction: "out",
    amount_raw: amount,
    counterparty: "0xbdc1fe97e787ae7f653ffbccd74ec49814fe6aa1",
    counterparty_role: "usdp_cdp_manager",
    counterparty_code_size: null,
    log_index: 1,
  });
  const row = {
    tx_hash: "0x" + "cd".repeat(32),
    block_number: "100",
    block_timestamp: null,
    kind: "psm_mint",
    effect: "sale",
    lines: [line("100"), line("50")],
    peth_delta_raw: "-150",
    fpeth_delta_raw: "0",
    vpeth_delta_raw: "0",
    eth_in_raw: "0",
    eth_out_raw: "0",
    curve_fee_raw: "0",
    event_price_raw: null,
    event_price_source: null,
    valuation: {
      kind: "psm_mint",
      peth_raw: "150",
      basis: "x",
      market: "usdp",
      stables_raw: "999",
      block: "1",
      source: "x",
      price_at_block_filled: true,
      eth_raw: null,
      eth_at_spot_raw: null,
      eth_at_floor_raw: null,
    },
    zap: null,
  };
  const legs = R.railRowRoutes(row, CTX).routes.get("peg-swap:usdp").legs;
  const stables = legs.filter((l) => l.token.symbol === "USDp");
  assert.equal(stables.length, 1);
  assert.equal(stables[0].raw, 999n);
  assert.equal(
    legs.filter((l) => l.token.symbol === "pETH").reduce((a, l) => a + l.raw, 0n),
    150n,
  );
});

// ── The page rendered on the server ─────────────────────────────────────────

const RAW = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/polaris-rail-map.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);
// A group's render draws the overview with the group's map in a panel over
// it (ui-jobs 965); SSR reads the panel's map there (rail-map-panel.mjs).
const SSR = railOneMapEach(RAW);

test("rendered on the server: c513's map page through the page's context", () => {
  const html = SSR.c513;
  assert.match(html, /data-rail-map="" data-rail-view="overview"/);
  for (const id of ["bootstrap", "mint-burn", "splitter", "svpeth", "convert", "pools"])
    assert.match(html, new RegExp(`data-rail-count="${id}"`), id);
  // The lock is never counted: no marker (ui-jobs 947, 960). Its station, vePOLAR,
  // takes the keyboard for it and names it (a stretch takes no press,
  // ui-jobs 957).
  assert.doesNotMatch(html, /data-rail-count="lock"/);
  assert.doesNotMatch(html, />not counted</);
  assert.doesNotMatch(html, /data-rail-track-control/);
  assert.match(html, /data-rail-station="vepolar"[^>]*data-rail-opener="lock"/);
  assert.match(html, /aria-label="open vePOLAR, lock into vePOLAR: not counted"/);
  assert.match(html, /data-rail-holder=""/);
});

test("rendered on the server: no heading or price over the map, the count under it beside the key's button, and no key on the page (ui-jobs 961)", () => {
  const html = SSR.c513;
  assert.doesNotMatch(html, /polaris-map-heading|>Polaris map<\/h2>/);
  assert.doesNotMatch(html, /data-latest-price/);
  const svgEnd = html.indexOf("</svg>", html.indexOf("data-rail-svg"));
  const sub = html.search(
    /data-rail-subtitle="">11 transactions; one can travel several routes\. Open a market for its full map\.</,
  );
  assert.ok(sub > svgEnd, "the subtitle under the map");
  assert.match(
    html.slice(sub),
    /^[^]*?<\/p><button[^>]*aria-label="Open the map’s key" aria-haspopup="dialog"[^>]*data-rail-key-open=""/,
  );
  // The key opens in a modal (rail-map-popup.test.mjs): none on the page.
  assert.doesNotMatch(html, /data-rail-key=""/);
  assert.doesNotMatch(SSR.marketUsdp, /data-rail-subtitle/);
  assert.match(SSR.marketUsdp, /data-rail-key-open=""/);
});

test("rendered on the server: ?market draws the overview with the market's map in a panel over it (ui-jobs 965)", () => {
  for (const [k, key, name] of [
    ["marketUsdp", "usdp", "USDp market"],
    ["gapMarketUsdp", "usdp", "USDp market"],
  ]) {
    const panel = railPanelOf(RAW[k]);
    const overview = railOverviewOf(RAW[k]);
    assert.ok(panel, `${k}: a panel`);
    assert.match(overview, /data-rail-map="" data-rail-view="overview"/, k);
    assert.match(panel, new RegExp(`data-rail-view="${key}"`), k);
    const dialog = panel.match(/<div [^>]*role="dialog"[^>]*>/)[0];
    assert.match(dialog, /aria-modal="true"/, k);
    const id = dialog.match(/aria-labelledby="([^"]+)"/)[1];
    assert.match(panel, new RegExp(`<h2 id="${id}"[^>]*>${name}</h2>`), k);
    assert.match(panel, /aria-label="Close"/, k);
    // The overview's zone opens the panel's URL; on a gap every
    // market is gathered into the stub, with no zone.
    if (k === "marketUsdp")
      assert.match(
        overview,
        new RegExp(`<a href="/sepolia/polaris/map/${C513}\\?market=${key}"[^>]*data-rail-open-market="${key}"`),
      );
    assert.doesNotMatch(RAW[k], /back to overview|data-rail-back/, k);
  }
  for (const k of ["c513", "gap", "txZap", "txBoot"]) assert.equal(railPanelOf(RAW[k]), null, `${k}: no panel`);
});

test("rendered on the server: a not-counted flow says so in its name", () => {
  const html = SSR.c513;
  // c513's CDP flows are touched by its peg swaps; a gap answer's are not counted.
  assert.match(html, /aria-label="open rewards to CDPs, touched"/);
  assert.match(SSR.gap, /aria-label="open rewards to CDPs, not counted"/);
  assert.match(SSR.gap, /aria-label="open trade &amp; loan fees, not counted"/);
});

test("rendered on the server: a gap answer draws, counts nothing and says why", () => {
  const html = SSR.gap;
  assert.match(html, /data-polaris-map-gap="reading"/);
  assert.match(html, /still being read/);
  assert.doesNotMatch(html, /transactions; one can travel several routes/);
  assert.doesNotMatch(html, /data-rail-touched=""/);
  assert.match(html, /data-rail-map=""/);
});

test("rendered on the server: a refused address and an unread answer", () => {
  assert.match(SSR.refused, /data-polaris-map-refused/);
  assert.match(SSR.unread, /The index did not answer for this address/);
});

// ── One transaction on the map (ui-jobs 940) ────────────────────────────────

const ZAP_TX = "0x27f53feba2d9e4a5f4e063e422f0e046f5c739d1d333937619adf0cf07652b99";
const BOOT_TX = "0xc96f2196fd0c2d47a3eb94e9ed550ef81de8172639029bba75a06d738181c649";
const used = (m) =>
  Object.values(m.routes)
    .filter((r) => r.state === "used")
    .map((r) => r.id)
    .sort();
const touchedLanes = (m) =>
  Object.entries(m.lanes)
    .filter(([, l]) => l.touched === true)
    .map(([k]) => k)
    .sort();

test("?tx: a Swap router transaction colours its routes only, with its amounts", () => {
  const m = R.buildRailModel(c513, CTX, { tx: ZAP_TX });
  assert.equal(m.tx.hash, ZAP_TX);
  assert.equal(m.tx.zap, true);
  assert.equal(m.txNotice, null);
  assert.deepEqual(used(m), ["mint-burn", "peg-swap:usdp", "splitter"]);
  for (const r of Object.values(m.routes)) {
    if (r.state === "used") {
      assert.deepEqual(r.txs, [ZAP_TX], r.id);
      assert.equal(r.count, "1 transaction, via Swap router", r.id);
      assert.equal(r.status, "in this transaction, via Swap router", r.id);
      assert.equal(r.timelineHref, null, `${r.id}: no route filter on one transaction's map`);
    } else if (r.kind === "dex-swaps") {
      // The Swap router's pool swaps are not recorded: not counted.
      assert.equal(r.state, "not-counted");
      assert.equal(r.status, R.RAIL_TX_NOT_COUNTED_STATUS);
      assert.deepEqual(r.notes, [R.RAIL_TX_ZAP_POOLS_ROUTE_LINE]);
    } else if (R.RAIL_NOT_COUNTED[r.kind]) {
      // Save & earn, the lock and Borrow: Rails can't see them, so they stay
      // not counted on one transaction's map.
      assert.equal(r.state, "not-counted", `${r.id}: never "not in this transaction"`);
      assert.equal(r.status, "not counted: Rails can’t see whether this transaction used it", r.id);
      assert.deepEqual(r.notes, [R.RAIL_TX_BLIND_LINE], r.id);
      assert.deepEqual(r.flows, []);
    } else {
      assert.equal(r.state, "faded", `${r.id} faded, never untouched`);
      assert.equal(r.count, null);
      assert.equal(r.status, "not in this transaction");
      assert.deepEqual(r.flows, []);
    }
  }
  // Its amounts only: the route's legs from this one row.
  const row = c513.rows.find((r) => r.tx_hash.toLowerCase() === ZAP_TX);
  const own = R.railRowRoutes(row, CTX).routes;
  const peg = m.routes["peg-swap:usdp"];
  const sum = (legs, way, sym) =>
    legs.filter((l) => l.way === way && l.token.symbol === sym).reduce((a, l) => a + l.raw, 0n);
  const flow = (r, words, sym) => r.flows.find((f) => f.words === words)?.amounts.find((a) => a.asset === sym)?.raw;
  assert.equal(flow(peg, "to the USDp PSM", "USDp"), String(sum(own.get("peg-swap:usdp").legs, "to", "USDp")));
  assert.equal(flow(peg, "from the USDp PSM", "pETH"), String(sum(own.get("peg-swap:usdp").legs, "from", "pETH")));
  assert.ok(
    flow(peg, "to the USDp PSM", "USDp") !==
      flow(R.buildRailModel(c513, CTX).routes["peg-swap:usdp"], "to the USDp PSM", "USDp"),
  );
  assert.match(peg.flows[0].amounts[0].receipt.summary, /this transaction moved on this route\.$/);
  assert.deepEqual(peg.notes, ["The Swap router redeemed USDp inside this transaction, which bought vpETH."]);
  // The rule table's flows, from this transaction's routes.
  assert.deepEqual(
    touchedLanes(m),
    [
      "base-interest:usdp",
      "fees",
      "interest-25:usdp",
      "interest-75:usdp",
      "interest-vepolar",
      "psm-cdps:usdp",
      "reward-peth:usdp",
      "rewards-cdps",
    ].sort(),
  );
  for (const [k, l] of Object.entries(m.lanes)) assert.equal(l.faded, l.touched === false, k);
  assert.equal(m.lanes.fees.part, "This transaction made a curve trade, which paid a trade fee.");
  assert.equal(m.lanes["psm-cdps:usdp"].part, "This transaction’s USDp peg swap touched it.");
  // GOLDp's CDP flows name Borrow, which Rails can't see: not counted, never
  // faded, and it says so.
  assert.equal(
    m.lanes["psm-cdps:goldp"].part,
    "Rails’ ledger does not record a CDP change that moves only debt, so the map can’t say whether this transaction touched this flow.",
  );
  assert.equal(m.lanes["psm-cdps:goldp"].touched, null);
  assert.equal(m.lanes["psm-cdps:goldp"].faded, false);
  // A flow whose rule names no blind route is faded.
  assert.equal(m.lanes["burn-rebuy"].touched, false);
  assert.equal(m.lanes["burn-rebuy"].faded, true);
  assert.equal(
    m.lanes["liquidations:goldp"].part,
    "This transaction had no GOLDp CDP liquidated and no Earn Pool gain.",
  );
  // A route it did not use says so; a route Rails can't see says it can't tell.
  assert.deepEqual(m.routes["floor-loan"].notes, [R.RAIL_TX_UNUSED_LINE]);
  assert.deepEqual(m.routes.lock.notes, [R.RAIL_TX_BLIND_LINE]);
  assert.deepEqual(m.routes["borrow:usdp"].notes, [R.RAIL_TX_BLIND_LINE]);
  // The address's holdings stay the head's.
  assert.deepEqual(m.holder, R.buildRailModel(c513, CTX).holder);
  assert.equal(m.total, 11, "the address's count is unchanged");
});

test("?tx: the bootstrap transaction, direct, with no Swap router line", () => {
  const m = R.buildRailModel(c513, CTX, { tx: BOOT_TX.toUpperCase().replace("0X", "0x") });
  assert.equal(m.tx.hash, BOOT_TX, "the hash matches whatever its case");
  assert.equal(m.tx.zap, false);
  assert.deepEqual(used(m), ["bootstrap"]);
  assert.equal(m.routes.bootstrap.count, "1 transaction");
  assert.deepEqual(touchedLanes(m), []);
  for (const [k, l] of Object.entries(m.lanes))
    assert.ok(R.railLaneBlind(l.id) ? l.touched === null && !l.faded : l.faded, k);
  assert.equal(m.lanes.fees.part, "This transaction made no curve trade and took no Floor Loan.");
  // No Swap router: DEX swaps say it did not use them.
  assert.equal(m.routes["dex-swaps"].state, "faded");
  assert.deepEqual(m.routes["dex-swaps"].notes, [R.RAIL_TX_UNUSED_LINE]);
  assert.equal(m.routes["dex-swaps"].status, "not in this transaction");
});

test("?tx: an unknown or a malformed hash draws the whole map with its notice; an empty one none", () => {
  const whole = R.buildRailModel(c513, CTX);
  assert.equal(whole.tx, null);
  assert.equal(whole.txNotice, null);
  for (const [tx, notice] of [
    [
      `0x${"ab".repeat(32)}`,
      "This transaction is not in what Rails read for this address, so the map shows all its transactions.",
    ],
    [
      `0X${"AB".repeat(32)}`,
      "This transaction is not in what Rails read for this address, so the map shows all its transactions.",
    ],
    ["nonsense", "This is not a transaction hash, so the map shows all transactions."],
    ["0x27f53feb", "This is not a transaction hash, so the map shows all transactions."],
    [`${ZAP_TX}00`, "This is not a transaction hash, so the map shows all transactions."],
  ]) {
    const m = R.buildRailModel(c513, CTX, { tx });
    assert.equal(m.tx, null, tx);
    assert.equal(m.txNotice, notice, tx);
    assert.deepEqual(used(m), used(whole), tx);
  }
  assert.equal(R.buildRailModel(c513, CTX, { tx: "  " }).txNotice, null);
  assert.equal(R.railTxFromParam(["0xAB", "0xcd"]), "0xab");
});

test("?tx: on a partial read the notice names the newest N; on a gap answer it stands beside the gap", () => {
  const partial = { ...c513, total_rows: c513.rows.length + 40 };
  const m = R.buildRailModel(partial, CTX, { tx: `0x${"cd".repeat(32)}` });
  assert.equal(
    m.txNotice,
    `This transaction is not in the newest ${c513.rows.length} transactions Rails read for this address, so the map shows all its transactions.`,
  );
  // A transaction among the rows read still draws on a partial read.
  assert.equal(R.buildRailModel(partial, CTX, { tx: ZAP_TX }).tx?.hash, ZAP_TX);
  const gap = R.buildRailModel({ ...c513, status: "incomplete", rows: null, protocol_rows: [] }, CTX, { tx: ZAP_TX });
  assert.equal(gap.tx, null);
  assert.equal(gap.gap, "reading");
  assert.equal(gap.txNotice, "This transaction is not in what Rails read for this address.");
  assert.ok(Object.values(gap.routes).every((r) => r.state === "not-counted"));
});

test("?tx with ?market: the model holds every market's routes, and each link keeps the other", () => {
  const m = R.buildRailModel(c513, CTX, { tx: ZAP_TX });
  // The market map reads its routes and `<lane>:<market>` flows from one model.
  assert.equal(m.routes["peg-swap:usdp"].state, "used");
  assert.equal(m.routes["peg-swap:goldp"].state, "faded");
  assert.equal(m.lanes["interest-75:usdp"].touched, true);
  // GOLDp's interest flows name Borrow, which Rails can't see: not counted.
  assert.equal(m.lanes["interest-75:goldp"].touched, null);
  assert.equal(m.lanes["interest-75:goldp"].faded, false);
  const P = `/sepolia/polaris/map/${C513}`;
  assert.equal(R.railMapQueryHref(P, "usdp", ZAP_TX), `${P}?market=usdp&tx=${ZAP_TX}`);
  assert.equal(R.railMapQueryHref(P, "usdp", null), `${P}?market=usdp`, "all transactions keeps the market");
  assert.equal(R.railMapQueryHref(P, null, ZAP_TX), `${P}?tx=${ZAP_TX}`, "back to overview keeps the transaction");
  assert.equal(R.railMapQueryHref(P, null, null), P);
});

test("?tx: the whole map lists each row's time for its pop-ups' transaction links", () => {
  const m = R.buildRailModel(c513, CTX);
  for (const r of Object.values(m.routes)) for (const tx of r.txs) assert.ok(tx in m.times, `${r.id} ${tx}`);
  assert.equal(typeof m.times[ZAP_TX], "number");
});

test("rendered on the server: ?tx draws the strip, the faded routes and the tx's aria-labels", () => {
  const html = SSR.txZap;
  assert.match(html, new RegExp(`data-rail-tx="${ZAP_TX}"`));
  assert.match(html, /data-anatomy="O13\.5"/);
  assert.match(html, /◂ all transactions/);
  assert.match(html, new RegExp(`href="https://sepolia\\.etherscan\\.io/tx/${ZAP_TX}"`));
  assert.match(html, /data-rail-tx-time="">18 Aug 2026, 04:20 UTC/);
  assert.match(html, new RegExp(`href="/sepolia/polaris/peth/${C513}/event/${ZAP_TX}"`));
  assert.match(html, /data-rail-tx-zap="">Rails’ ledger does not record the Swap router’s pool swaps yet/);
  assert.doesNotMatch(html, /data-rail-subtitle/, "the strip replaces the transactions clause");
  // The curve's pop-up says its mechanism; mint & burn, which this
  // transaction reached through the router, opens from its leg's label
  // (ui-jobs 961).
  assert.match(html, /aria-label="open bonding curve"/);
  assert.match(
    html,
    /aria-label="open mint &amp; burn: in this transaction, via Swap router" data-rail-opener="mint-burn" data-rail-leg-label="mint-burn"/,
  );
  assert.match(html, /aria-label="open trade &amp; loan fees, touched in this transaction"/);
  assert.match(html, /aria-label="open burn &amp; rebuy, not in this transaction"/);
  assert.match(html, /data-rail-route="floor-loan" data-rail-state="faded"/);
  assert.doesNotMatch(html, /data-rail-state="untouched"/);
  // The address's whole map draws under a sheet (ui-jobs 954); its key's
  // entries are tested in the modal (rail-map-popup.test.mjs).
  assert.match(html, /data-rail-sheet=""/);
  // Routes and flows Rails can't see keep the not-counted look and words.
  assert.match(html, /data-rail-route="borrow:usdp" data-rail-state="not-counted"/);
  // Its station, inside the USDp zone, is a drawing on the overview; it
  // opens on the market's map (ui-jobs 965).
  assert.match(
    SSR.txZapMarketUsdp,
    /aria-label="open USDp CDPs, borrow, USDp market: not counted: Rails can’t see whether this transaction used it"/,
  );
  assert.match(html, /aria-label="open rewards to CDPs, touched in this transaction"/);
  assert.doesNotMatch(SSR.txBoot, /data-rail-tx-zap/);
  // Its marker draws above the sheet, its count the route's control there,
  // and none under it (ui-jobs 955, 960, 961).
  const sheetAt = SSR.txBoot.indexOf("data-rail-sheet");
  assert.match(SSR.txBoot.slice(sheetAt), /data-rail-opener="bootstrap"[^>]*data-rail-count="bootstrap"/);
  assert.doesNotMatch(SSR.txBoot.slice(0, sheetAt), /data-rail-count=/);
  // A flow whose rule names Borrow, which this transaction did not touch:
  // not counted, in the transaction’s words, and drawn dotted, never faded.
  assert.match(
    SSR.txBoot,
    /aria-label="open rewards to CDPs, not counted: Rails can’t see whether this transaction touched it"/,
  );
  // Under the sheet too (ui-jobs 954): a flow this transaction's map cannot
  // count stays dotted, whatever the whole map draws.
  assert.match(
    SSR.txBoot,
    /data-rail-lane="rewards-cdps" data-rail-drawn="not-counted"><path[^>]*stroke-dasharray="0.1 5"/,
  );
  assert.match(SSR.txBoot, /data-rail-lane="burn-rebuy" data-rail-faded="" data-rail-drawn="[a-z-]+">/);
});

test("rendered on the server: an unknown ?tx and one on a gap answer draw the map with the notice", () => {
  for (const html of [SSR.txUnknown, SSR.txGap]) {
    assert.match(html, /data-rail-tx-notice=""/);
    assert.match(html, /This transaction is not in what Rails read for this address/);
    assert.doesNotMatch(html, /data-rail-tx="/);
    assert.match(html, /data-rail-map=""/);
  }
  assert.match(SSR.txUnknown, /11 transactions; one can travel several routes/);
  assert.match(SSR.txGap, /data-polaris-map-gap="reading"/);
});

test("?tx: with no zap_splits on any row the Splitter stays not counted on a transaction that did not use it", () => {
  const bare = {
    ...c513,
    rows: c513.rows.map(({ zap_splits, ...r }) => r),
    protocol_rows: (c513.protocol_rows ?? []).map(({ zap_splits, ...r }) => r),
  };
  const m = R.buildRailModel(bare, CTX, { tx: BOOT_TX });
  assert.equal(m.routes.splitter.state, "not-counted");
  assert.deepEqual(m.routes.splitter.notes, [R.RAIL_TX_BLIND_SPLITS_LINE]);
  assert.equal(m.routes.splitter.status, R.RAIL_TX_NOT_COUNTED_STATUS);
  // With zap_splits served the Splitter is seen, so it is faded.
  assert.equal(R.buildRailModel(c513, CTX, { tx: BOOT_TX }).routes.splitter.state, "faded");
});

// ── Map figures read as the event (ui-jobs 954) ──────────────────────────────

/** Every amount a model draws: route flows, lane amounts and the holder's. */
const allAmounts = (m) => [
  ...Object.values(m.routes).flatMap((r) => r.flows.flatMap((f) => f.amounts)),
  ...Object.values(m.lanes).flatMap((l) => l.amounts.flatMap((f) => f.amounts)),
  ...m.holder.flatMap((f) => f.amounts),
];

test("map figures: every Polaris map amount is the pETH event panel's figure for its raw value", async () => {
  const { pethAmountText } = await import("../../lib/polaris/peth-ledger.ts");
  // The event panel writes 0.0007934 GOLDp and 0.0005567 pETH; the map wrote
  // the compact 0.000793 and 0.000557 before.
  assert.equal(pethAmountText(BigInt("793412000000000")), "0.0007934");
  assert.equal(pethAmountText(BigInt("556712000000000")), "0.0005567");
  for (const m of [m513, R.buildRailModel(c513, CTX, { tx: BOOT_TX }), R.buildRailModel(c513, CTX, { tx: ZAP_TX })]) {
    const amounts = allAmounts(m);
    assert.ok(amounts.length > 0);
    for (const a of amounts) assert.equal(a.text, pethAmountText(BigInt(a.raw)), `${a.asset} ${a.raw}`);
  }
});

// ── The Swap router (ui-jobs 955) ────────────────────────────────────────────

const P = await import("../../lib/shared/rail-map/router.ts");
const BV = await import("../../lib/shared/rail-map/build.ts");
const T = CTX.tokens;
/** A row through the router from the 0x102d7d5f zap, its MultiSwap and PSM
 *  legs replaced: a sale of GOLDp for USDp through both PSMs (as 0xcfc2…),
 *  or a PSM redemption of GOLDp for pETH (as 0xba4a…). */
const routerRow = (tokenOut, psm) => {
  const src = [...c513.rows, ...c513.protocol_rows].find((r) => r.tx_hash.startsWith("0x102d7d5f"));
  return {
    ...src,
    tx_hash: `0x${"c2".repeat(32)}`,
    lines: [],
    places: [],
    zap_curve_reserve_in_raw: "0",
    zap_curve_bc_token_out_raw: "0",
    zap_curve_fee_raw: "0",
    zap_splits: [],
    zap: { token_in: T.stables.goldp.address, token_out: tokenOut, amount_in: "569000000000000", amount_out: "1" },
    zap_psm: psm.map(([market, kind], i) => ({
      log_index: i,
      market,
      kind,
      coll_raw: "556712000000000",
      stables_raw: "793412000000000",
      fee_raw: "0",
    })),
  };
};
const SALE = routerRow(T.stables.usdp.address, [
  ["goldp", "redeemed"],
  ["usdp", "minted"],
]);
const REDEEM = routerRow(T.peth.address, [["goldp", "redeemed"]]);
const withRow = (row) => ({ ...c513, rows: [...c513.rows, row] });

test("router: its count is the address's transactions through it, each route's count sums to at least it", () => {
  const rm = m513.router;
  assert.equal(rm.count, 7);
  for (const { id, n } of rm.routes) assert.equal(n, m513.routes[id].zap, id);
  assert.deepEqual(
    rm.routes.map((x) => x.id),
    ["mint-burn", "splitter", "convert", "peg-swap:usdp", "peg-swap:goldp"],
  );
  assert.ok(rm.routes.reduce((s, x) => s + x.n, 0) >= rm.count, "a transaction through two routes counts on both");
  assert.equal(rm.legs.length, 0, "no legs on the whole map");
  assert.equal(rm.unrouted, 0, "each of c513's reached a recorded route");
  // A MultiSwap with no recorded step reached no route: it counts on the
  // router, on no route, and the pop-up says so.
  const bare = { ...SALE, tx_hash: `0x${"b0".repeat(32)}`, zap_psm: [] };
  const m = R.buildRailModel(withRow(bare), CTX).router;
  assert.equal(m.count, 8);
  assert.equal(m.unrouted, 1);
  const tail = "reached no route on this map; Rails’ ledger does not record the Swap router’s pool swaps yet.";
  assert.equal(R.railRouterUnroutedLine(1, 8), `1 of the 8 ${tail}`);
  assert.equal(R.railRouterUnroutedLine(9, 9), `All 9 ${tail}`);
  assert.equal(R.railRouterUnroutedLine(2, 2), `Both ${tail}`);
  assert.equal(R.railRouterUnroutedLine(1, 1), `It ${tail}`);
  // A transaction counts once, however many of its rows went through the
  // router.
  const twice = R.buildRailModel({ ...withRow(bare), rows: [...withRow(bare).rows, { ...bare }] }, CTX).router;
  assert.equal(twice.count, 8);
  assert.equal(twice.unrouted, 1);
  assert.equal(rm.timelineHref, CTX.timelineHref("route:swap-router"));
  // The timeline's filter resolves the same transactions.
  assert.equal(boxFromParam("route:swap-router"), "route:swap-router");
  assert.equal(pethBoxTxs(c513, "route:swap-router", CTX).length, rm.count);
  assert.equal(R.railBoxRouteName("route:swap-router"), "Swap router");
  assert.equal(R.railBoxOnWords("route:swap-router", "Polaris map"), "through the Polaris map’s Swap router");
  assert.equal(R.railBoxOnWords("route:borrow:usdp", "Polaris map"), undefined);
  // An answer not served counts none, and links nowhere.
  const none = R.buildRailModel({ ...c513, status: "incomplete", rows: null, protocol_rows: [] }, CTX).router;
  assert.equal(none.count, 0);
  assert.equal(none.timelineHref, null);
});

test("router: one transaction's legs are the routes it reached through the router, with what went in or out", () => {
  const zap = R.buildRailModel(c513, CTX, { tx: ZAP_TX });
  assert.equal(zap.router.count, 1);
  assert.equal(zap.router.timelineHref, null);
  assert.deepEqual(zap.router.legs, [
    { route: "mint-burn", words: "WETH in", label: "Mint & burn: WETH in", place: "the bonding curve" },
    { route: "splitter", words: "pETH in", label: "Splitter: pETH in", place: "the splitter" },
    { route: "peg-swap:usdp", words: "USDp in, pETH out", label: "Peg swap: USDp in, pETH out", place: "the USDp PSM" },
  ]);
  for (const l of zap.router.legs) assert.equal(zap.routes[l.route].zap, 1, l.route);
  // The whole map under the sheet keeps the address's count.
  assert.equal(zap.whole.router.count, 7);
  // A direct transaction: no legs, though its routes are used.
  const boot = R.buildRailModel(c513, CTX, { tx: BOOT_TX });
  assert.equal(boot.router.count, 0);
  assert.deepEqual(boot.router.legs, []);
  // A sale through both PSMs: GOLDp in at one, USDp out at the other; the
  // pETH between them stays inside the router.
  const sale = R.buildRailModel(withRow(SALE), CTX, { tx: SALE.tx_hash });
  // In the order the value went: GOLDp in first.
  assert.deepEqual(sale.router.legs, [
    { route: "peg-swap:goldp", words: "GOLDp in", label: "Peg swap: GOLDp in", place: "the GOLDp PSM" },
    { route: "peg-swap:usdp", words: "USDp out", label: "Peg swap: USDp out", place: "the USDp PSM" },
  ]);
  const redeem = R.buildRailModel(withRow(REDEEM), CTX, { tx: REDEEM.tx_hash });
  assert.deepEqual(redeem.router.legs, [
    {
      route: "peg-swap:goldp",
      words: "GOLDp in, pETH out",
      label: "Peg swap: GOLDp in, pETH out",
      place: "the GOLDp PSM",
    },
  ]);
});

/** The overview for a model, as the map draws it. */
const overviewOf = (m) => L.railView(null, BV.railViewStateOf(m, L.RAIL_MARKETS, L.RAIL_MARKET_ROUTES, false));
const boxOfStation = (s) => {
  const [hw, hh] = s.shape === "pill" ? [s.w / 2, 14] : [9, 9];
  return { x0: s.at[0] - hw, x1: s.at[0] + hw, y0: s.at[1] - hh, y1: s.at[1] + hh };
};
const meets = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

test("router on a partial read: its words say they count the newest rows read, as the flows do", () => {
  assert.match(
    SSR.partial,
    /aria-label="Swap router: 7 transactions in the newest 8 transactions read, through [^"]*" data-rail-router="parked"/,
  );
  assert.match(SSR.c513, /aria-label="Swap router: 7 transactions, through /);
});

test("router placement: halfway between its legs' stations, right of the loop, clear of every station, every time the same", () => {
  const v = overviewOf(m513);
  const kinds = ["mint-burn", "splitter", "svpeth", "convert", "peg-swap:usdp", "peg-swap:goldp"];
  let placed = 0;
  for (let mask = 1; mask < 1 << kinds.length; mask++) {
    const legs = kinds.filter((_, i) => mask & (1 << i)).map((route) => ({ route, words: "GOLDp in", place: "x" }));
    const p = P.railRouterPlace(v, legs, "Swap router");
    assert.deepEqual(P.railRouterPlace(v, legs, "Swap router"), p, "deterministic");
    const [x, y] = p.at;
    const cap = { x0: x - p.w / 2, x1: x + p.w / 2, y0: y - 14, y1: y + 14 };
    for (const s of v.stations) assert.ok(!meets(cap, boxOfStation(s)), `${mask}: capsule over ${s.id}`);
    assert.ok(cap.x1 <= v.size.w && cap.y0 >= 0 && cap.y1 <= v.size.h, `${mask}: inside the view`);
    // The trunk leaves the loop at the capsule's height.
    const [jx, jy] = p.trunk.junction;
    assert.equal(jy, y);
    assert.ok(
      Math.abs(Math.hypot(jx - v.loop.c[0], jy - v.loop.c[1]) - v.loop.r) < 0.2,
      `${mask}: junction on the loop`,
    );
    assert.ok(cap.x0 > jx + 40, `${mask}: room for the trunk's marker`);
    assert.ok(Math.abs(y - v.loop.c[1]) <= v.loop.r * 0.85, `${mask}: beside the loop`);
    // One leg per route, each ending where it meets its station.
    assert.deepEqual(
      p.legs.map((l) => l.route),
      legs.map((l) => l.route),
    );
    for (const l of p.legs) assert.deepEqual(l.points.at(-1), v.router.entries[l.route].at, `${mask}: ${l.route}`);
    placed += 1;
  }
  assert.equal(placed, 63);
  // The sale: halfway between the PSMs, moved clear of the USDp bundle's
  // interchange.
  const sale = P.railRouterPlace(
    v,
    [
      { route: "peg-swap:usdp", words: "USDp out", place: "" },
      { route: "peg-swap:goldp", words: "GOLDp in", place: "" },
    ],
    "Swap router",
  );
  const [ys, yg] = [v.router.entries["peg-swap:usdp"].at[1], v.router.entries["peg-swap:goldp"].at[1]];
  assert.ok(sale.at[1] > ys && sale.at[1] < yg, "between the two PSMs");
  assert.deepEqual(
    sale.legs.map((l) => l.label.text),
    ["USDp out", "GOLDp in"],
  );
  // One station: a row above it first.
  const one = P.railRouterPlace(
    v,
    [{ route: "peg-swap:goldp", words: "GOLDp in, pETH out", place: "" }],
    "Swap router",
  );
  assert.ok(one.at[1] < yg - 40, "above the GOLDp PSM's row");
  // A market map: its Peg swap only, the capsule clear of the PSM.
  for (const m of L.RAIL_MARKETS) {
    const mv = L.railView(m.key);
    const p = P.railRouterPlace(mv, [{ route: `peg-swap:${m.key}`, words: "x", place: "" }], "Swap router");
    assert.equal(p.at[1], 110 - 46);
    assert.equal(P.railRouterPlace(mv, [{ route: "mint-burn", words: "x", place: "" }], "Swap router"), null);
  }
});

/** A line of text's box, as the map sets it: `size`px, baseline at `at`. */
const textBox = (text, [x, y], anchor = "start", size = 12) => {
  const w = Math.round(text.length * size * 0.6);
  const x0 = anchor === "end" ? x - w : anchor === "middle" ? x - w / 2 : x;
  return { x0, x1: x0 + w, y0: y - size * 0.8, y1: y + size * 0.25 };
};
/** The longest words each route's leg can carry on the map. */
const LEG_LABEL = {
  "mint-burn": "Mint & burn: WETH in, pETH out",
  splitter: "Splitter: pETH in, fpETH out, vpETH out",
  svpeth: "svpETH vault: vpETH in, svpETH out",
  convert: "Convert to POLAR: pETH in, POLAR out",
  "peg-swap:usdp": "Peg swap: USDp in, pETH out",
  "peg-swap:goldp": "Peg swap: GOLDp in, pETH out",
};

test("router legs' labels: clear of each other, the capsule, every station and its name, and every other text, for every set of routes", () => {
  const check = (v, routes, what) => {
    const legs = routes.map((route) => ({ route, words: "", label: LEG_LABEL[route], place: "" }));
    const p = P.railRouterPlace(v, legs, "Swap router");
    const via = new Set(routes);
    const [x, y] = p.at;
    const others = [
      ["capsule", { x0: x - p.w / 2, x1: x + p.w / 2, y0: y - 14, y1: y + 14 }],
      ["trunk marker", { x0: p.trunk.pill[0] - 12, x1: p.trunk.pill[0] + 12, y0: y - 26, y1: y + 10 }],
      ...v.stations.map((s) => [`station ${s.id}`, boxOfStation(s)]),
      ...v.stations
        .filter((s) => s.labelAt)
        .map((s) => [`${s.id}'s name`, textBox(s.label, s.labelAt, s.anchor ?? "start", 13)]),
      // The names left under the sheet: every route's but the router's legs'.
      ...v.tracks
        .filter((t) => t.name && !via.has(t.route))
        .map((t) => [
          `${t.route}'s name`,
          textBox(t.name.text, t.name.at, t.name.anchor ?? "start", t.name.anchor === "end" ? 12 : 13),
        ]),
      ...v.tracks.filter((t) => t.caption).map((t) => [`${t.route}'s caption`, textBox(t.caption.text, t.caption.at)]),
      ...v.lanes.map((l) => [`flow ${l.id}'s label`, textBox(l.label, l.labelAt, l.anchor ?? "start")]),
    ];
    const labels = p.legs
      .filter((l) => l.label)
      .map((l) => [l.route, textBox(l.label.text, l.label.at, l.label.anchor)]);
    assert.equal(labels.length, routes.length, `${what}: a label on each leg`);
    for (const [i, [route, box]] of labels.entries()) {
      for (const [, other] of labels.slice(i + 1))
        assert.ok(!meets(box, other), `${what}: ${route}'s label over another`);
      for (const [name, other] of others) assert.ok(!meets(box, other), `${what}: ${route}'s label over ${name}`);
      assert.ok(box.x0 >= 0 && box.x1 <= v.size.w, `${what}: ${route}'s label inside the view`);
    }
  };
  const v = overviewOf(m513);
  const kinds = ["mint-burn", "splitter", "svpeth", "convert", "peg-swap:usdp", "peg-swap:goldp"];
  for (let mask = 1; mask < 1 << kinds.length; mask++)
    check(
      v,
      kinds.filter((_, i) => mask & (1 << i)),
      `overview ${mask}`,
    );
  for (const m of L.RAIL_MARKETS) check(L.railView(m.key), [`peg-swap:${m.key}`], `${m.key} market`);
});

test("router parked: in every Polaris view's bottom-left corner, clear of every station, line, label and zone", () => {
  const w = P.railRouterWidth("Swap router", 9999);
  const views = [
    ["overview", overviewOf(m513)],
    ["overview, GOLDp gathered", L.railView(null, { gathered: ["goldp"], open: false, marks: {} })],
    ["overview, both gathered", L.railView(null, { gathered: ["usdp", "goldp"], open: false, marks: {} })],
    ...L.RAIL_MARKETS.map((m) => [m.key, L.railView(m.key)]),
  ];
  for (const [name, v] of views) {
    const [x, y] = v.router.parked;
    const cap = { x0: x - 4, x1: x + w + 4, y0: y - 18, y1: y + 18 };
    assert.ok(cap.x0 >= 0 && cap.x1 < v.size.w / 3 && cap.y1 <= v.size.h, `${name}: in the bottom-left corner`);
    assert.ok(y > v.size.h * 0.8, `${name}: at the bottom`);
    for (const s of v.stations) assert.ok(!meets(cap, boxOfStation(s)), `${name}: over ${s.id}`);
    for (const z of v.zones)
      assert.ok(
        !meets(cap, { x0: z.box.x, x1: z.box.x + z.box.w, y0: z.box.y, y1: z.box.y + z.box.h }),
        `${name}: zone ${z.id}`,
      );
    // No line runs through it: every track and lane point sampled.
    for (const pts of [...v.tracks.map((t) => t.points), ...v.lanes.map((l) => l.points)])
      for (let i = 1; i < pts.length; i++)
        for (let k = 0; k <= 20; k++) {
          const px = pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * k) / 20;
          const py = pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * k) / 20;
          assert.ok(!meets(cap, { x0: px - 4, x1: px + 4, y0: py - 4, y1: py + 4 }), `${name}: a line at ${px},${py}`);
        }
    // Nor the loop.
    const [cx, cy] = v.loop.c;
    const near = Math.hypot(Math.max(cap.x0 - cx, 0, cx - cap.x1), Math.max(cap.y0 - cy, 0, cy - cap.y1));
    assert.ok(near > v.loop.r + 6, `${name}: clear of the loop`);
  }
});

test("router, rendered: parked on the whole map, diverted onto a router transaction's path, parked under the sheet otherwise", () => {
  const routers = (h) => [...h.matchAll(/data-rail-router="([a-z]+)"/g)].map((m) => m[1]);
  // The whole map: parked, with its count and its words.
  assert.deepEqual(routers(SSR.c513), ["parked"]);
  assert.match(SSR.c513, /data-rail-router="parked" data-rail-router-count="7" data-anatomy="O13.10"/);
  assert.match(
    SSR.c513,
    /aria-label="Swap router: 7 transactions, through Mint &amp; burn, Splitter, Convert to POLAR, Peg swap on USDp, Peg swap on GOLDp"/,
  );
  // Its count in a pill after its name (ui-jobs 961).
  assert.match(
    SSR.c513,
    />Swap router<\/text><g style="--rail-pill-ink:var\(--background\)" data-rail-pill="">.*?>7<\/text>/,
  );
  assert.doesNotMatch(SSR.c513, /Swap router · /);
  assert.match(SSR.marketUsdp, /data-rail-router="parked" data-rail-router-count="7"/);
  // An answer not served counts none: parked, idle, its name alone.
  assert.match(SSR.gap, /data-rail-router="parked" data-rail-router-count="0"/);
  assert.match(SSR.gap, /aria-label="Swap router: no transaction of this address went through it"/);
  // A router transaction: diverted, the corner empty.
  const zap = SSR.txZap;
  assert.deepEqual(routers(zap), ["diverted"]);
  assert.match(
    zap,
    /aria-label="This transaction went through the Swap router: WETH in at the bonding curve, pETH in at the splitter, USDp in, pETH out at the USDp PSM"/,
  );
  const over = zap.slice(zap.indexOf('data-rail-over=""'));
  for (const id of ["mint-burn", "splitter", "peg-swap:usdp"])
    assert.match(over, new RegExp(`data-rail-over-router-leg="${id}"`), id);
  assert.match(over, /data-rail-over-router-trunk=""/);
  assert.match(over, /data-rail-mark="router"/);
  assert.match(over, /data-rail-trunk-count=""><g [^>]*data-rail-pill="">.*?data-rail-pill-text="">1</);
  // Each leg carries a marker with its way (ui-jobs 960).
  const legMarks = [
    ...over.matchAll(
      /data-rail-over-router-leg="([^"]+)">(?:(?!data-rail-over-router-leg)[\s\S])*?data-rail-mark="(to|from|both|dot)"/g,
    ),
  ];
  assert.deepEqual(
    legMarks.map((m) => m[1]),
    ["mint-burn", "splitter", "peg-swap:usdp"],
  );
  assert.doesNotMatch(zap.slice(zap.indexOf("<svg"), zap.lastIndexOf("</svg>")), /\d tx\b/, "no tx on the map");
  // Its routes' lines stay under the sheet, and their markers with them.
  for (const id of ["mint-burn", "splitter", "peg-swap:usdp"]) {
    assert.doesNotMatch(over, new RegExp(`data-rail-over-route="${id}"`), id);
    assert.doesNotMatch(over, new RegExp(`data-rail-over-count="${id}"`), id);
    assert.match(zap, new RegExp(`data-rail-route="${id}" data-rail-state="used"[^>]*data-rail-via-router=""`), id);
  }
  // Their stations rise above it.
  for (const id of ["curve", "splitter", "psm:usdp"])
    assert.match(over, new RegExp(`data-rail-over-station="${id}"`), id);
  // A direct transaction: parked, under the sheet, with nothing above.
  const boot = SSR.txBoot;
  assert.deepEqual(routers(boot), ["parked"]);
  assert.ok(boot.indexOf('data-rail-router="parked"') < boot.indexOf('data-rail-sheet=""'), "under the sheet");
  assert.doesNotMatch(boot, /data-rail-over-router/);
  assert.match(boot, /aria-label="Swap router: this transaction did not go through it"/);
});

test("router, rendered: one router in the accessible tree, its copy above the sheet hidden and hookless", () => {
  for (const [name, h] of Object.entries(SSR)) {
    if (!h.includes("data-rail-map")) continue;
    assert.equal(h.split("data-rail-router=").length - 1, 1, `${name}: one router control`);
    assert.equal(h.split('data-anatomy="O13.10"').length - 1, 1, name);
    const at = h.indexOf("data-rail-over-router=");
    if (at < 0) continue;
    const layer = h.indexOf('aria-hidden="true" pointer-events="none" data-rail-over=""');
    assert.ok(layer > 0 && layer < at && at < h.lastIndexOf("</svg>"), `${name}: the copy is in the hidden layer`);
  }
});

test("sections: to, from and no way, each with its own transactions' legs; a both-ways transaction counts in To and From, each its own legs (ui-jobs 960, 961)", () => {
  const leg = (way, symbol, raw) => ({ way, token: { symbol }, raw: BigInt(raw), field: "Transfer · value" });
  const hits = {
    txs: ["a", "b", "c", "d"],
    zapTxs: new Set(["a", "c"]),
    ways: new Map([
      ["a", new Set(["to"])],
      ["b", new Set(["from"])],
      ["c", new Set(["to", "from"])],
    ]),
    legs: [
      { tx: "a", leg: leg("to", "pETH", 5) },
      { tx: "a", leg: leg("from", "USDp", 7) },
      { tx: "b", leg: leg("to", "USDp", 3) },
      { tx: "b", leg: leg("from", "pETH", 2) },
      { tx: "c", leg: leg("to", "pETH", 1) },
      { tx: "c", leg: leg("from", "WETH", 4) },
    ],
  };
  const seen = [];
  const flows = (h) => {
    seen.push([h.txs, [...h.zapTxs], h.legs.map((l) => `${l.tx}:${l.leg.way}:${l.leg.token.symbol}`)]);
    return [];
  };
  const s = B.railSections(hits, "the PSM", flows, { to: "Swaps that minted USDp" });
  assert.deepEqual(
    s.map((x) => [x.kind, x.n, x.head]),
    [
      ["to", 2, "Swaps that minted USDp"],
      ["from", 2, "From the PSM"],
      ["dot", 1, "Direction not recorded"],
    ],
  );
  assert.deepEqual(seen, [
    [
      ["a", "c"],
      ["a", "c"],
      ["a:to:pETH", "a:from:USDp", "c:to:pETH"],
    ],
    [["b", "c"], ["c"], ["b:to:USDp", "b:from:pETH", "c:from:WETH"]],
    [["d"], [], []],
  ]);
  // The marker reads the route: c stays a both-ways mark.
  assert.deepEqual(
    B.railMarks(hits.txs, hits.ways, 0, null).map((m) => [m.kind, m.n]),
    [
      ["from", 1],
      ["both", 1],
      ["to", 1],
      ["dot", 1],
    ],
  );
});

test("c513: a Peg swap's sections hold each swap's two legs, minted and redeemed (ui-jobs 960)", () => {
  const r = m513.routes["peg-swap:usdp"];
  assert.deepEqual(
    r.sections.map((x) => [x.head, x.n, x.flows.map((f) => [f.way, f.amounts.map((a) => a.asset)])]),
    [
      [
        "Swaps that minted USDp",
        1,
        [
          ["to", ["pETH"]],
          ["from", ["USDp"]],
        ],
      ],
      [
        "Swaps that redeemed USDp",
        2,
        [
          ["to", ["USDp"]],
          ["from", ["pETH"]],
        ],
      ],
    ],
  );
  assert.deepEqual(
    m513.routes.splitter.sections.map((x) => x.head),
    ["Splits", "Merges"],
  );
  // Sections take the action's name where a route exchanges (ui-jobs 961).
  assert.equal(m513.routes["mint-burn"].sections[0].head, "Mints");
  assert.equal(m513.routes.bootstrap.sections[0].head, "Claims");
});

test("one action per transaction (ui-jobs 961): a curve buy and sale go whole under the row's action, and a Peg swap's mint and redeem through the router under one head, so the sections add up to the count", () => {
  const line = (rule, dir, amount) => ({
    rule,
    effect: "change_of_place",
    token: "peth",
    direction: dir,
    amount_raw: amount,
    counterparty: "0x0",
    counterparty_role: null,
    counterparty_code_size: null,
    log_index: 1,
    place_index: null,
  });
  const tx = "0x" + "cd".repeat(32);
  const row = {
    tx_hash: tx,
    block_number: "100",
    block_timestamp: null,
    kind: "curve_buy",
    effect: "change_of_place",
    lines: [line("curve_buy", "in", "500"), line("curve_sell", "out", "200")],
    peth_delta_raw: "300",
    fpeth_delta_raw: "0",
    vpeth_delta_raw: "0",
    eth_in_raw: "70",
    eth_out_raw: "30",
    curve_fee_raw: "0",
    event_price_raw: null,
    event_price_source: null,
    valuation: null,
    zap: null,
    zap_psm: [
      { kind: "minted", market: "usdp", coll_raw: "11", stables_raw: "1100" },
      { kind: "redeemed", market: "usdp", coll_raw: "4", stables_raw: "400" },
    ],
    places: [],
  };
  const hitsOf = (id, kind = "curve_buy") => {
    const got = R.railRowRoutes({ ...row, kind }, CTX).routes;
    const h = got.get(id);
    return {
      txs: [tx],
      zapTxs: new Set(h.zap ? [tx] : []),
      ways: new Map([[tx, h.ways]]),
      legs: h.legs.map((leg) => ({ leg, tx })),
    };
  };
  const by = (id, heads, kind) =>
    B.railSections(
      hitsOf(id, kind),
      "the far end",
      (h) => [h.legs.map((l) => `${l.leg.way}:${l.leg.token.symbol}:${l.leg.raw}`)],
      heads,
    ).map((s) => [s.head, s.n, s.flows[0]]);
  const curve = { to: "Mints", from: "Burns" };
  // A buy row: every leg under Mints, counted once.
  assert.deepEqual(by("mint-burn", curve, "curve_buy"), [
    ["Mints", 1, ["from:pETH:500", "to:pETH:200", "to:WETH:70", "from:WETH:30"]],
  ]);
  // The same transaction read as a sale row: every leg under Burns.
  assert.deepEqual(by("mint-burn", curve, "curve_sell"), [
    ["Burns", 1, ["from:pETH:500", "to:pETH:200", "to:WETH:70", "from:WETH:30"]],
  ]);
  // Its marker counts one way.
  assert.deepEqual([...hitsOf("mint-burn").ways.get(tx)], ["to"]);
  // The router's mint and redeem carry no ledger rule: the action most of
  // their legs carry, "to" on a tie, so one section.
  const heads = { to: "Swaps that minted USDp", from: "Swaps that redeemed USDp" };
  assert.deepEqual(by("peg-swap:usdp", heads), [
    ["Swaps that minted USDp", 1, ["to:pETH:11", "from:USDp:1100", "from:pETH:4", "to:USDp:400"]],
  ]);
});

test("svpETH through the Swap router (ui-jobs 961): its section lists the svpETH received and nothing of what went into the router", () => {
  // A router buy of svpETH with WETH: the answer's MultiSwap names both
  // ends, and the route's legs carry only the svpETH end.
  const row = {
    ...routerRow(CTX.contracts.svpeth, []),
    zap: { token_in: T.weth.address, token_out: CTX.contracts.svpeth, amount_in: "700", amount_out: "500" },
  };
  const h = R.railRowRoutes(row, CTX).routes.get("svpeth");
  assert.deepEqual(
    h.legs.map((l) => `${l.way}:${l.token.symbol}:${l.raw}`),
    ["from:svpETH:500"],
  );
});
