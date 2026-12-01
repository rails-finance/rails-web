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
import { readFileSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
const { pethBoxTxs, boxFromParam } = await import("../../lib/polaris/peth-hub.ts");
const { composeHubAnswer } = await import("./polaris-map-hub.fixture.mjs");

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));

const C513 = "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2";
const splits = fx("zap-splits-c0e458ff");
const splitOf = new Map([...splits.rows, ...(splits.protocol_rows ?? [])].map((r) => [r.tx_hash, r.zap_splits]));
const base513 = composeHubAnswer(
  fx("map-c513.shape2-synthetic"),
  fx("moves-server-1ba3b480"),
  fx("hub-server-f7280c4e"),
  "map-c513",
);
const withSplits = (d) => ({
  ...d,
  rows: d.rows.map((r) => ({ ...r, zap_splits: splitOf.get(r.tx_hash) ?? [] })),
  protocol_rows: (d.protocol_rows ?? []).map((r) => ({ ...r, zap_splits: splitOf.get(r.tx_hash) ?? [] })),
});
const c513 = withSplits(base513);
const d38 = fx("map-38d7.shape2-synthetic");

// The deployment's names, as lib/polaris/peth-map-context.ts reads them from
// the asset catalog (which this test cannot import: it reads `@/`).
const CTX = {
  tokens: {
    peth: { symbol: "pETH", address: "0x07ea2ff889e6228cded329a09f66e370f12c705e" },
    fpeth: { symbol: "fpETH", address: "0x94220c1c340336527c719bcf06067ca7769ac185" },
    vpeth: { symbol: "vpETH", address: "0x43cc4978e11bc1e1d8cfcd8348cb7e7246c49b6e" },
    svpeth: { symbol: "svpETH", address: "0x7b118bd63bbe9023a2a509cecd48bc283d150539" },
    weth: { symbol: "WETH", address: "0xf430240a61e0a5bd7a3637d616e0dab5632fbe89" },
    polar: { symbol: "POLAR", address: "0x5543ca71ed8c88daf217488b1808994e080d925b" },
    stables: {
      usdp: { symbol: "USDp", address: "0x899d225d779f41fa1ab422ab1b8a9408296dd5c6" },
      goldp: { symbol: "GOLDp", address: "0x1068ed496d21bf5357b2f1e9d25f46934f43ca99" },
    },
  },
  contracts: {
    bootstrap: "0x7565d3b95206b7c2c447b781530d49c954100ac6",
    curve: "0x07ea2ff889e6228cded329a09f66e370f12c705e",
    feeRouter: "0x133e695512bf7b11ad5f7c2739971e99ea5b0965",
    zap: "0xd09416d328dfaa07a422a1df233d1d968b80fbf8",
    svpeth: "0x7b118bd63bbe9023a2a509cecd48bc283d150539",
    polar: "0x5543ca71ed8c88daf217488b1808994e080d925b",
    psm: { usdp: "0xa03798ad2d5a51e23d3221e18ce89aacedd9fad1", goldp: "0x0" },
    vault: { usdp: "0x63d01003f67d8807799fdfbdeefb583d3c8f7f73", goldp: "0x0" },
    stabilityPool: {
      usdp: "0xb61eb4712b285d9621af4ccba74a93c8d88502e5",
      goldp: "0x6a506c0738e238784d171c2062ce7dde246e542f",
    },
    cdpManager: {
      usdp: "0xbdc1fe97e787ae7f653ffbccd74ec49814fe6aa1",
      goldp: "0x18f652c41a5d30b4b49a9962800b34a6f1abfe41",
    },
    venues: [
      {
        key: "venue_curve_tripool",
        label: "Curve pETH/fpETH/vpETH pool",
        address: "0x28b6f412904834dee78a4fa464f2089f5264770c",
      },
      {
        key: "venue_univ2_polar_peth",
        label: "Uniswap V2 pETH/POLAR pair",
        address: "0xdce2d72d07760cdb29604baee6271fcb1f3a7565",
      },
      {
        key: "venue_univ2_peth_weth",
        label: "Uniswap V2 pETH/WETH pair",
        address: "0xb3348b1c358aa118b6304a91c48f3ee5a13f06a8",
      },
    ],
  },
  timelineHref: (box) => `/sepolia/polaris/peth/${C513}?box=${encodeURIComponent(box)}#peth-timeline`,
  placeHref: (p) =>
    p.kind === "cdp"
      ? { href: `/cdp/${p.market}/${p.id}`, external: false }
      : p.address
        ? { href: `x/${p.address}`, external: true }
        : null,
  explorerHref: (a) => `https://sepolia.etherscan.io/address/${a}`,
  receipts: {
    held: (token, block) => ({ kind: "chain", summary: `${token} held`, source: { block } }),
    token: (symbol, address, block) => ({ kind: "chain", summary: `${symbol} held`, source: { block } }),
    spot: (block) => ({ kind: "chain", summary: "spot", source: { block } }),
    floor: (block) => ({ kind: "chain", summary: "floor", source: { block } }),
  },
};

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
  const laneIds = new Set([...over.lanes, ...L.railView("usdp").lanes].map((l) => l.id));
  assert.deepEqual([...laneIds].sort(), Object.keys(R.RAIL_LANE_RULES).sort(), "the rule table names each lane once");
});

test("layout: every point, label, pill and tag sits inside its view's frame", () => {
  for (const key of [null, ...L.RAIL_MARKETS.map((m) => m.key)]) {
    const v = L.railView(key);
    const { w, h } = L.RAIL_VIEW_SIZE[key ? "market" : "overview"];
    const inside = (p, what) => {
      assert.ok(p[0] >= 0 && p[0] <= w && p[1] >= 0 && p[1] <= h, `${key ?? "overview"} ${what} ${p} inside ${w}×${h}`);
    };
    for (const t of v.tracks) {
      // The market map's loop is seen from the edge: its junctions sit on an
      // arc that may start left of the frame's edge, never past it.
      t.points.forEach((p) => inside(p, `track ${t.route}`));
      if (t.pill) inside(t.pill, `pill ${t.route}`);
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
    for (const c of v.cards) inside([c.x + c.w, c.y + c.h], `card ${c.market}`);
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

test("layout: every route a keyboard can reach: lock and svpETH via the Zap router carry pill places", () => {
  const v = L.railView(null);
  assert.ok(v.tracks.find((t) => t.route === "lock").pill, "lock shows not counted");
  assert.ok(v.tracks.find((t) => t.route === "svpeth:zap").pill, "svpETH through the Zap router");
  for (const id of R.railRouteIds().filter((x) => !x.includes(":")))
    assert.ok(
      v.tracks.some((t) => t.route === id),
      `${id} has a track to focus`,
    );
});

test("layout: a market card's used pills fit along its top border, its other chips on one row inside (ui-jobs 944)", () => {
  for (const c of L.railView(null).cards) {
    // c513's: the used Peg swap on the border.
    assert.deepEqual(L.railBorderPlaces(["Peg swap · 3 tx · via Zap router"], c.w), [18]);
    // Every route used, at a two-digit count through the Zap router: those
    // the border has room for, in order; the rest inside, on the card's rows.
    const pills = ["Peg swap · 12 tx · 3 via Zap router", "Borrow · 12 tx", "Save & earn · 12 tx"];
    const at = L.railBorderPlaces(pills, c.w);
    assert.ok(at[0] != null, "the first rests on the border");
    pills.forEach((t, i) => {
      if (at[i] != null) assert.ok(at[i] + L.railPillWidth(t) <= c.w - 16, `${c.market}: ${t} before the corner`);
    });
    const rest = pills.filter((_, i) => at[i] == null);
    for (const p of L.railChipPlaces(rest, c.w - 34))
      assert.ok(L.RAIL_CHIP_TOP + p.row * L.RAIL_CHIP_STEP + 20 <= c.h - 6, `${c.market}: ${rest} inside the card`);
    // None used: the names inside, clear of the map button (34 wide).
    const places = L.railChipPlaces(["Peg swap", "Borrow", "Save & earn"], c.w - 34);
    for (const p of places) {
      assert.equal(p.row, 0, `${c.market}: one row`);
      assert.ok(p.x + p.w <= c.w - 34 - L.RAIL_CHIP_INSET);
    }
    assert.ok(L.RAIL_CHIP_TOP + 20 <= c.h - 6, "the row sits inside the card");
  }
});

test("layout: one card per market, so adding a market is a data change", () => {
  const over = L.railView(null);
  assert.equal(over.cards.length, L.RAIL_MARKETS.length);
  assert.equal(over.tracks.filter((t) => t.route.startsWith("markets:")).length, L.RAIL_MARKETS.length);
  const markets = over.zones.find((z) => z.id === "markets").box;
  for (const c of over.cards) assert.ok(c.y + c.h <= markets.y + markets.h, `${c.market} card inside the zone`);
  for (const m of L.RAIL_MARKETS)
    for (const k of L.RAIL_MARKET_ROUTES) assert.ok(R.railRouteIds().includes(`${k}:${m.key}`));
  assert.equal(L.railMarketFromParam("usdp"), "usdp");
  assert.equal(L.railMarketFromParam("btcp"), null);
  assert.equal(L.railMarketFromParam(null), null);
});

test("layout: the overview's pills do not overlap one another or a station", () => {
  const v = L.railView(null);
  const boxes = v.tracks
    .filter((t) => t.pill)
    .map((t) => {
      // The longest a pill runs: the lock is only ever "not counted".
      const w = L.railPillWidth(t.route === "lock" ? "not counted" : "10 tx · 10 via Zap router");
      return { id: t.route, x0: t.pill[0] - w / 2, x1: t.pill[0] + w / 2, y0: t.pill[1] - 11, y1: t.pill[1] + 11 };
    });
  for (const a of boxes)
    for (const b of boxes) {
      if (a === b) continue;
      const overlap = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
      assert.ok(!overlap, `${a.id} and ${b.id}`);
    }
  // A pill at a two-digit count clears every station ring.
  const zappable = new Set(["mint-burn", "splitter", "svpeth", "svpeth:zap", "convert"]);
  for (const t of v.tracks.filter((x) => x.pill)) {
    const text = t.route === "lock" ? "not counted" : zappable.has(t.route) ? "12 tx · via Zap router" : "12 tx";
    const w = L.railPillWidth(text);
    for (const st of v.stations) {
      const r = st.shape === "dot" ? 10.5 : 14;
      const half = st.shape === "dot" ? r : (st.w ?? 100) / 2;
      const clear =
        t.pill[0] + w / 2 <= st.at[0] - half ||
        t.pill[0] - w / 2 >= st.at[0] + half ||
        t.pill[1] + 11 <= st.at[1] - r ||
        t.pill[1] - 11 >= st.at[1] + r;
      assert.ok(clear, `${t.route}'s pill and the ${st.id} station`);
    }
  }
});

test("railPathD rounds a corner and keeps straight runs straight", () => {
  assert.equal(
    L.railPathD([
      [0, 0],
      [10, 0],
    ]),
    "M 0 0 L 10 0",
  );
  const d = L.railPathD(
    [
      [0, 100],
      [0, 0],
      [100, 0],
    ],
    14,
  );
  assert.match(d, /^M 0 100 L 0 14 Q 0 0 14 0 L 100 0$/);
});

// ── Counting ─────────────────────────────────────────────────────────────────

const m513 = R.buildRailModel(c513, CTX);
const count = (m, id) => m.routes[id].txs.length;

test("c513: each route's count, via Zap router or direct, and the distinct total", () => {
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
    assert.equal(m513.routes[id].zap, zap, `${id} via Zap router`);
  }
  assert.equal(m513.total, 11);
  assert.equal(m513.routes["mint-burn"].pill, "6 tx · via Zap router");
  assert.equal(m513.routes.splitter.pill, "3 tx · via Zap router");
  assert.equal(m513.routes.svpeth.pill, "1 tx · direct");
  assert.equal(m513.routes.bootstrap.pill, "1 tx");
  assert.equal(m513.routes.pools.pill, "2 tx");
  assert.equal(m513.routes["peg-swap:usdp"].pill, "3 tx · via Zap router");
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

test("pill text: via Zap router, direct, mixed, and no suffix where the Zap router cannot serve", () => {
  assert.equal(R.railPillText("mint-burn", 4, 4), "4 tx · via Zap router");
  assert.equal(R.railPillText("mint-burn", 4, 0), "4 tx · direct");
  assert.equal(R.railPillText("mint-burn", 4, 1), "4 tx · 1 via Zap router");
  assert.equal(R.railPillText("pools", 2, 0), "2 tx");
  assert.equal(R.railPillText("bootstrap", 1, 0), "1 tx");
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
    assert.equal(r.pill, null, `${id} has no count`);
    assert.ok(r.notes.includes(R.RAIL_NOT_COUNTED_LINE), id);
  }
  assert.equal(m513.routes["floor-loan"].state, "untouched");
  assert.equal(m513.routes["other-addresses"].state, "untouched");
});

test("an answer with no zap_splits on any row: the Splitter is not counted, and says why", () => {
  const m = R.buildRailModel(base513, CTX);
  assert.equal(m.routes.splitter.state, "not-counted");
  assert.equal(m.routes.splitter.pill, null);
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
    assert.ok(Object.values(m.routes).every((r) => r.state === "not-counted" && r.pill === null));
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

test("svpETH: the Zap router splits note only where the deposit's vpETH traces to an earlier Zap router split", () => {
  assert.ok(R.svpethFromZapSplits(c513.rows, m513.routes.svpeth.txs, CTX), "27f5 split and brought vpETH before a4b9");
  // The same deposit with the Zap router's split after it: no note.
  const late = {
    ...c513,
    rows: c513.rows.map((r) => (r.tx_hash.startsWith("0x27f53feb") ? { ...r, block_number: "99999999" } : r)),
  };
  const m = R.buildRailModel(late, CTX);
  assert.ok(!m.routes.svpeth.notes.some((n) => /Zap router’s splits/.test(n)));
  // No zap_splits at all: no note.
  assert.ok(!R.buildRailModel(base513, CTX).routes.svpeth.notes.some((n) => /Zap router’s splits/.test(n)));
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
    /0x27f53feb… redeemed USDp inside a Zap router transaction that bought vpETH, so it also counts on/,
  );
  assert.match(peg, /Splitter/);
  assert.ok(m513.routes.svpeth.notes.includes("vpETH from the Zap router’s splits, deposited directly."));
  assert.deepEqual(m513.routes.bootstrap.notes, [], "the station's blurb names the contract once");
  assert.ok(m513.routes.bootstrap.places[0].href.endsWith("0x7565d3b95206b7c2c447b781530d49c954100ac6"));
  assert.match(m513.stations.bootstrap.blurb, /0x7565d3b95206b7c2c447b781530d49c954100ac6/);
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

const SSR = JSON.parse(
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

test("rendered on the server: c513's map page through the page's context", () => {
  const html = SSR.c513;
  assert.match(html, /data-rail-map="" data-rail-view="overview"/);
  for (const id of ["bootstrap", "mint-burn", "splitter", "svpeth", "convert", "pools", "lock"])
    assert.match(html, new RegExp(`data-rail-pill="${id}"`), id);
  assert.match(html, /11 transactions; one can travel several routes\. Open a market for its full map\./);
  assert.match(html, /data-rail-holder=""/);
  assert.match(html, /Not counted: Rails can’t see this route/);
});

test("rendered on the server: a not-counted flow has its key entry and says so in its name", () => {
  const html = SSR.c513;
  assert.match(html, /data-rail-key-flow-not-counted=""/);
  assert.match(html, /Flow not counted: Rails can’t see whether this address touched it/);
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

test("?tx: a Zap router transaction colours its routes only, with its amounts", () => {
  const m = R.buildRailModel(c513, CTX, { tx: ZAP_TX });
  assert.equal(m.tx.hash, ZAP_TX);
  assert.equal(m.tx.zap, true);
  assert.equal(m.txNotice, null);
  assert.deepEqual(used(m), ["mint-burn", "peg-swap:usdp", "splitter"]);
  for (const r of Object.values(m.routes)) {
    if (r.state === "used") {
      assert.deepEqual(r.txs, [ZAP_TX], r.id);
      assert.equal(r.pill, "1 tx · via Zap router", r.id);
      assert.equal(r.status, "1 tx · via Zap router, in this transaction", r.id);
      assert.equal(r.timelineHref, null, `${r.id}: no route filter on one transaction's map`);
    } else if (r.kind === "dex-swaps") {
      // The Zap router's pool swaps are not recorded: not counted.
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
      assert.equal(r.pill, null);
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
  assert.deepEqual(peg.notes, ["The Zap router redeemed USDp inside this transaction, which bought vpETH."]);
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

test("?tx: the bootstrap transaction, direct, with no Zap router line", () => {
  const m = R.buildRailModel(c513, CTX, { tx: BOOT_TX.toUpperCase().replace("0X", "0x") });
  assert.equal(m.tx.hash, BOOT_TX, "the hash matches whatever its case");
  assert.equal(m.tx.zap, false);
  assert.deepEqual(used(m), ["bootstrap"]);
  assert.equal(m.routes.bootstrap.pill, "1 tx");
  assert.deepEqual(touchedLanes(m), []);
  for (const [k, l] of Object.entries(m.lanes))
    assert.ok(R.railLaneBlind(l.id) ? l.touched === null && !l.faded : l.faded, k);
  assert.equal(m.lanes.fees.part, "This transaction made no curve trade and took no Floor Loan.");
  // No Zap router: DEX swaps say it did not use them.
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
  assert.match(html, /data-rail-tx-zap="">Rails’ ledger does not record the Zap router’s pool swaps yet/);
  assert.doesNotMatch(html, /data-rail-subtitle/, "the strip replaces the transactions clause");
  assert.match(html, /aria-label="open mint &amp; burn: 1 tx · via Zap router, in this transaction"/);
  assert.match(html, /aria-label="open trade &amp; loan fees, touched in this transaction"/);
  assert.match(html, /aria-label="open burn &amp; rebuy, not in this transaction"/);
  assert.match(html, /data-rail-route="floor-loan" data-rail-state="faded"/);
  assert.doesNotMatch(html, /data-rail-state="untouched"/);
  assert.match(html, /data-rail-key-faded=""/);
  assert.match(html, /data-rail-key-not-counted=""/);
  assert.match(html, /Flow not counted: Rails can’t see whether this transaction touched it/);
  assert.doesNotMatch(html, /Not touched</);
  // Routes and flows Rails can't see keep the not-counted look and words.
  assert.match(html, /data-rail-chip="borrow:usdp" data-rail-state="not-counted"/);
  assert.match(
    html,
    /aria-label="open borrow, USDp market: not counted: Rails can’t see whether this transaction used it"/,
  );
  assert.match(html, /aria-label="open rewards to CDPs, touched in this transaction"/);
  assert.doesNotMatch(SSR.txBoot, /data-rail-tx-zap/);
  assert.match(SSR.txBoot, /data-rail-pill="bootstrap"/);
  // A flow whose rule names Borrow, which this transaction did not touch:
  // not counted, in the transaction's words, and drawn dashed, never faded.
  assert.match(
    SSR.txBoot,
    /aria-label="open rewards to CDPs, not counted: Rails can’t see whether this transaction touched it"/,
  );
  assert.match(SSR.txBoot, /data-rail-lane="rewards-cdps"><path[^>]*stroke-dasharray="6 5"/);
  assert.match(SSR.txBoot, /data-rail-lane="burn-rebuy" data-rail-faded="">/);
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

test("railMapTxs: the account timeline links the rows the map draws, and none on a gap answer", () => {
  const txs = R.railMapTxs(c513);
  assert.equal(txs.size, 11);
  assert.ok(txs.has(ZAP_TX) && txs.has(BOOT_TX));
  assert.equal(R.railMapTxs({ ...c513, status: "incomplete", ledger: { ...c513.ledger, complete: false } }).size, 0);
  assert.equal(R.railMapTxs({ ...c513, status: "too_heavy" }).size, 0);
  assert.equal(R.railMapTxs(null).size, 0);
});

// ── One route-state rule for every view (ui-jobs 944) ────────────────────────

/** The words that say a route was left unused: none of them may be said of a
 *  route Rails can't see. */
const UNUSED_WORDS = /did not use|not touched|not in this transaction|not in the newest/i;

test("one rule: no route on the not-counted table is ever said to be unused, in any view", () => {
  const ALWAYS = Object.entries(R.RAIL_NOT_COUNTED)
    .filter(([, r]) => r.when === "always")
    .map(([k]) => k);
  const partial = { ...c513, total_rows: c513.rows.length + 40 };
  const gapAnswer = { ...c513, status: "incomplete", rows: null, protocol_rows: [] };
  const cases = [
    ["overview, zap_splits served", c513, null, ALWAYS],
    ["without zap_splits: the Splitter is blind", base513, null, [...ALWAYS, "splitter"]],
    ["a partial read", partial, null, ALWAYS],
    ["a gap answer: every route", gapAnswer, null, null],
    ["?tx, a Zap router transaction: DEX swaps blind too", c513, ZAP_TX, [...ALWAYS, "dex-swaps"]],
    ["?tx, a direct transaction", c513, BOOT_TX, ALWAYS],
    ["?tx, a Zap router transaction without zap_splits", base513, ZAP_TX, [...ALWAYS, "splitter", "dex-swaps"]],
    ["?tx on a partial read", partial, BOOT_TX, ALWAYS],
  ];
  let checked = 0;
  for (const [label, answer, tx, kinds] of cases) {
    const m = R.buildRailModel(answer, CTX, { tx });
    if (tx) assert.equal(m.tx?.hash, tx, `${label}: the transaction is drawn`);
    if (label.includes("Zap router")) assert.equal(m.tx?.zap, true, label);
    if (label.includes("direct")) assert.equal(m.tx?.zap, false, label);
    const blind = (r) => kinds == null || kinds.includes(r.kind);
    // Every view the model serves: the overview, then each market's map.
    for (const view of [null, ...L.RAIL_MARKETS.map((x) => x.key)]) {
      const v = L.railView(view);
      const drawn = new Set([
        ...v.tracks.map((t) => (t.route === "svpeth:zap" ? "svpeth" : t.route)),
        ...v.cards.flatMap((c) => L.RAIL_MARKET_ROUTES.map((k) => `${k}:${c.market}`)),
        ...(view ? L.RAIL_MARKET_ROUTES.map((k) => `${k}:${view}`) : []),
      ]);
      for (const id of drawn) {
        const r = m.routes[id];
        if (!r || !blind(r)) continue;
        const where = `${label}, ${view ?? "overview"}, ${id}`;
        assert.ok(r.state === "used" || r.state === "not-counted", `${where}: ${r.state}`);
        assert.equal(r.blind != null, r.state === "not-counted", `${where}: blind is the decision's`);
        assert.deepEqual(
          R.railRouteDecision(r.kind, r.txs.length, {
            gap: m.gap != null,
            one: m.tx != null,
            splitsServed: answer.rows?.some((x) => x.zap_splits !== undefined) ?? false,
            zapTx: m.tx?.zap === true,
          }),
          { state: r.state, blind: r.blind },
          `${where}: the model holds the one rule's answer`,
        );
        assert.doesNotMatch(r.status, UNUSED_WORDS, `${where}: status`);
        for (const n of r.notes) assert.doesNotMatch(n, UNUSED_WORDS, `${where}: pop-up line`);
        assert.ok(R.railPillOrChip(r) != null, `${where}: its pill or chip says so`);
        assert.doesNotMatch(R.railPillOrChip(r), UNUSED_WORDS, `${where}: pill`);
        checked++;
      }
      // Each drawn stretch of such a route.
      for (const t of v.tracks) {
        const id = t.route === "svpeth:zap" ? "svpeth" : t.route;
        const r = m.routes[id];
        if (!r || !blind(r) || t.route.startsWith("markets:")) continue;
        const s = R.railTrackState(m, t.route, L.RAIL_MARKET_ROUTES);
        assert.ok(s === "used" || s === "not-counted", `${label}, ${view ?? "overview"}, stretch ${t.route}: ${s}`);
      }
    }
  }
  assert.ok(checked > 80, `checked ${checked}`);
});

test("one rule, rendered: the not-counted routes' stretches, pills and chips on the overview, a market, a gap and ?tx", () => {
  const ALWAYS = Object.entries(R.RAIL_NOT_COUNTED)
    .filter(([, r]) => r.when === "always")
    .map(([k]) => k);
  const EVERY = [...new Set(R.railRouteIds().map((id) => id.split(":")[0]))];
  assert.match(SSR.marketUsdp, /data-rail-view="usdp"/, "the market's map");
  for (const [name, kinds] of [
    ["c513", ALWAYS],
    ["marketUsdp", ALWAYS],
    ["gap", EVERY],
    ["gapMarketUsdp", EVERY],
    ["txZap", [...ALWAYS, "dex-swaps"]],
    ["txBoot", ALWAYS],
  ]) {
    const html = SSR[name];
    let drawn = 0;
    for (const m of html.matchAll(/data-rail-(?:route|chip)="([^"]+)" data-rail-state="([^"]+)"/g)) {
      const kind = m[1].split(":")[0];
      if (!kinds.includes(kind)) continue;
      assert.ok(m[2] === "used" || m[2] === "not-counted", `${name}: ${m[1]} drawn ${m[2]}`);
      drawn++;
    }
    // Each table route the view draws: all of them on the overview; on a
    // market's map, its Borrow and Save & earn (every route on a gap).
    assert.ok(drawn >= (name.toLowerCase().includes("market") ? 2 : kinds.length), `${name}: ${drawn} drawn`);
    for (const m of html.matchAll(/aria-label="open ([^"]+)"/g)) {
      if (!name.startsWith("gap") && !/^(save &amp; earn|lock into vepolar|borrow)/.test(m[1])) continue;
      assert.doesNotMatch(m[1], UNUSED_WORDS, `${name}: ${m[1]}`);
    }
  }
});

// ── Contrast of the line colours (ui-jobs 944) ───────────────────────────────

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const LINES = [...Object.entries(L.RAIL_LINE_COLOURS), ...L.RAIL_MARKETS.map((m) => [`market:${m.key}`, m.colour])];

test("contrast: every line's text shade reads at 4.5:1 on the light and dark canvases", () => {
  for (const [name, c] of LINES) {
    for (const bg of L.RAIL_CANVAS.light) {
      const r = contrast(c.ink ?? c.light, bg);
      assert.ok(r >= 4.5, `${name} ink ${c.ink ?? c.light} on ${bg}: ${r.toFixed(2)}`);
    }
    for (const bg of L.RAIL_CANVAS.dark) {
      const r = contrast(c.dark, bg);
      assert.ok(r >= 4.5, `${name} ${c.dark} on ${bg}: ${r.toFixed(2)}`);
    }
  }
});

test("contrast: a used line reaches 3:1 in both themes, a pale one through its casing", () => {
  for (const [name, c] of LINES) {
    for (const bg of L.RAIL_CANVAS.light) {
      const line = contrast(c.light, bg);
      const casing = c.cased ? contrast(c.ink ?? c.light, bg) : 0;
      assert.ok(Math.max(line, casing) >= 3, `${name} on ${bg}: line ${line.toFixed(2)}, casing ${casing.toFixed(2)}`);
      if (line < 3) assert.ok(c.cased && c.ink, `${name}: a pale line carries a casing`);
    }
    for (const bg of L.RAIL_CANVAS.dark) assert.ok(contrast(c.dark, bg) >= 3, `${name} ${c.dark} on ${bg}`);
  }
  // A used Outside line reads apart from the idle grey on the light canvas.
  assert.ok(contrast(L.RAIL_LINE_COLOURS.outside.light, "#a3abb8") >= 1.5, "Outside apart from idle");
});
