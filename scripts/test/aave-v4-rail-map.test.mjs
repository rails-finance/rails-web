// The Aave V4 rail map (ui-jobs 963), on the fixtures built to the answer's
// contract (scripts/fixtures/aave-v4-rail-map/, SYNTHETIC): Aave V3's family
// on Aave V4's deployment, a zone per spoke the address used titled with its
// display name; the adapter on `<spoke>:<reserveId>` ids; reserves named by
// the position page's reads, a twin symbol tagged with its id; accounts
// acting for the position through a position manager, and a native-gateway
// borrow on the owner's route; collateral marks; no Other addresses route;
// the gaps; the fixture gate; the trail link; and the page rendered on the
// server.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { railOneMapEach, railPanelOf } from "./rail-map-panel.mjs";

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
const A = await import("../../lib/aave-v3/rail-map.ts");
const AF = await import("../../lib/aave-v3/rail-map-family.ts");
const V = await import("../../lib/aave-v4/rail-map.ts");
const VF = await import("../../lib/aave-v4/rail-map-family.ts");
const VT = await import("../../lib/aave-v4/rail-map-third.ts");
const FX = await import("../../lib/aave-v4/rail-map-fixture.ts");
const R = await import("../../lib/aave-v4/map-routes.ts");
const B = await import("../../lib/shared/rail-map/build.ts");
const D = await import("../../lib/shared/rail-map/decision.ts");

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/aave-v4-rail-map/${name}.json`, import.meta.url), "utf8"));
const TAKER = "0x6c044c0d3801499bcabfad458b70880bc518e9f7";
const VT_GIVER = "0x17a54b8d6d9c68e7fa1c7112ac998ea1ba51d11e";

/** The page's context for a fixture, as lib/aave-v4/rail-map-page.ts builds it. */
const ctxOf = (name, read = FX.aaveV4FixtureRead(fixture(name))) => {
  const dep = VF.aaveV4RailDeployment(read.markets);
  const parties = VT.aaveV4Parties(read.answer);
  const reserves = AF.aaveRailReserves(
    null,
    A.aaveRailAnswerReserves(read.answer, (x) => read.symbols[x], dep),
    Object.fromEntries(Object.entries(parties).flatMap(([k, p]) => (p.debt.length ? [[k, p.debt]] : []))),
    dep,
  );
  for (const r of reserves) {
    const p = parties[`${r.market}:${r.address}`];
    if (p?.supply.length) Object.assign(r, { supplyParties: p.supply, partyAtMark: p.atMark });
  }
  return {
    read,
    dep,
    ctx: {
      reserves,
      tokens: read.tokens,
      positionHref: (m) => `/ethereum/aave-v4/spoke/${m}/${fixture(name).address}`,
    },
  };
};
const modelOf = (name, opts, read) => {
  const { read: r, ctx } = ctxOf(name, read);
  return V.buildAaveV4RailModel(r.answer, r.markets, ctx, opts);
};

let raw = null;
const RAW = () =>
  (raw ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/aave-v4-rail-map.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ),
  ));
let ssr = null;
const SSR = () => (ssr ??= railOneMapEach(RAW()));

test("fixtures: eight made-up addresses, each synthetic, on Ethereum's spokes and reserve ids", () => {
  const names = Object.entries(FX.AAVE_V4_RAIL_FIXTURE_ADDRESSES);
  assert.equal(names.length, 8);
  for (const [addr, name] of names) {
    assert.match(addr, /^0x963000000000000000000000000000000000000[1-8]$/);
    const json = fixture(name);
    assert.match(json._note, /^SYNTHETIC/, name);
    if (json.address) assert.equal(json.address, addr, name);
  }
  // Every spoke key is one the explorer knows.
  const meta = readFileSync(path.join(REPO, "lib/aave-v4/spoke-meta.ts"), "utf8");
  for (const name of ["borrower", "supplier", "acting", "settings", "twins", "own-swap"])
    for (const m of fixture(name).markets) assert.match(meta, new RegExp(`\\b${m}: "0x[0-9a-f]{40}"`), m);
  assert.deepEqual(fixture("borrower").not_counted, [
    "rewards",
    "as-liquidator",
    "position-manager-approvals",
    "risk-premium",
    "deficit",
    "base",
    "arc",
  ]);
});

test("fixture gate: a preview and next dev read the fixtures, production and real addresses never", () => {
  const cwd = "/repo";
  const a1 = "0x9630000000000000000000000000000000000001";
  const file = (a, env) => FX.aaveV4RailFixturePath(a, env, cwd);
  assert.equal(file(a1, { VERCEL_ENV: "preview" }), "/repo/scripts/fixtures/aave-v4-rail-map/borrower.json");
  assert.equal(file(a1, { NODE_ENV: "development" }), "/repo/scripts/fixtures/aave-v4-rail-map/borrower.json");
  assert.equal(file(a1, { VERCEL_ENV: "production", NODE_ENV: "production" }), null);
  assert.equal(file(a1, { NODE_ENV: "production" }), null);
  assert.equal(file(TAKER, { VERCEL_ENV: "preview" }), null);
  assert.equal(file(TAKER, { NODE_ENV: "development", AAVE_V4_RAIL_FIXTURE: "/x.json" }), "/x.json");
  assert.equal(FX.aaveV4FixtureRead(fixture("error")), null);
  assert.equal(FX.aaveV4FixtureRead({ _http_status: 404 }).answer.status, "unserved");
});

test("adapter: `<spoke>:<reserveId>` ids on the answer's spokes; an address id is not Aave V4's", () => {
  const dep = VF.aaveV4RailDeployment(["lido", "main", "Not a key"]);
  assert.deepEqual(
    dep.markets.map((m) => [m.key, m.name]),
    [
      ["main", "Main"],
      ["lido", "Lido"],
    ],
  );
  assert.deepEqual(
    VF.aaveV4RailDeployment(["usdg_pendle", "ethena_corr"]).markets.map((m) => m.name),
    ["Ethena Correlated", "Stablecoin Correlated"],
  );
  assert.deepEqual(A.aaveRouteRef("borrow:main:7", dep), { kind: "borrow", market: "main", reserve: "main/7" });
  assert.equal(A.aaveRouteRef("borrow:main:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", dep), null);
  assert.equal(A.aaveRouteRef("borrow:bluechip:7", dep), null);
  assert.equal(A.aaveRouteRef("transfers", dep).kind, "transfers");
  // Aave V3's adapter keeps to its addresses.
  assert.equal(A.aaveRouteRef("supply:core:7"), null);
  const a = V.aaveV4RailAnswer(fixture("borrower"));
  assert.match(
    a.eventsNote,
    /^The map reads Rails's Aave V4 event view, whose newest event is at block 24100500; events after it appear once the view is refreshed\.$/,
  );
  // The liquidation's signal on both the collateral and the debt.
  assert.deepEqual(
    a.rows.find((r) => r.signals.length).signals.map((s) => s.reserve),
    ["main/0", "main/7"],
  );
  // A leg names its reserve's id, read on its route's spoke.
  assert.deepEqual(
    a.rows.find((r) => r.routes.some((h) => h.market === "lido")).routes[0].legs.map((l) => l.reserve),
    ["lido/1"],
  );
});

test("names: the position page's reads name each reserve; one none names is Reserve <id>, with no amount", () => {
  const json = fixture("borrower");
  const markets = V.aaveV4AnswerMarkets(json);
  const a = V.aaveV4RailAnswer(json);
  const all = V.aaveV4RailTokens(a, markets, { positions: json._positions });
  assert.deepEqual(all.tokens["main/7"], {
    symbol: "USDC",
    decimals: 6,
    address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  });
  // The timeline names a closed reserve, its flow its decimals; the hubs'
  // credit line a token's decimals where the timeline gives none.
  const some = V.aaveV4RailTokens(a, markets, {
    positions: json._positions.filter((p) => p.spoke === "lido"),
    events: [
      {
        flows: [{ token: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", tokenSymbol: "WETH", tokenDecimals: 18 }],
        context: { data: { spokeName: "Main", reserveId: 0, reserveSymbol: "WETH" } },
      },
      { flows: [], context: { data: { spokeName: "Main", reserveId: 7, reserveSymbol: "USDC" } } },
    ],
    lines: [{ spoke: "main", symbol: "USDC", decimals: 6, underlying: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48" }],
  });
  assert.equal(some.tokens["main/0"].decimals, 18);
  assert.equal(some.tokens["main/7"].decimals, 6);
  const none = V.aaveV4RailTokens(a, markets, {});
  assert.equal(none.symbols["main/7"], "Reserve 7");
  assert.deepEqual(none.tokens, {});
  const m = V.buildAaveV4RailModel(a, markets, {
    reserves: AF.aaveRailReserves(
      null,
      A.aaveRailAnswerReserves(a, (x) => none.symbols[x]),
      {},
      VF.aaveV4RailDeployment(markets),
    ),
    tokens: {},
    positionHref: () => "/",
  });
  assert.equal(m.routes["borrow:main-reserve7"].state, "used");
  assert.deepEqual(
    m.routes["borrow:main-reserve7"].sections.flatMap((s) => s.flows),
    [],
  );
});

test("borrower: a zone per spoke, a liquidation on Main's WETH and USDC, Lido's routes", () => {
  const m = modelOf("borrower");
  assert.equal(m.total, 6);
  const sec = (id) => m.routes[id].sections.map((x) => [x.head, x.n, x.kind]);
  assert.deepEqual(sec("supply:main-weth"), [
    ["Supplied", 1, "to"],
    ["Seized in a liquidation", 1, "dot"],
  ]);
  assert.deepEqual(sec("borrow:main-usdc"), [
    ["Borrowed", 1, "from"],
    ["Repaid", 1, "to"],
    ["Repaid in a liquidation", 1, "dot"],
  ]);
  assert.deepEqual(
    m.routes["borrow:main-usdc"].sections[0].flows.flatMap((f) => f.amounts.map((x) => [x.asset, x.text])),
    [["USDC", "6.0K"]],
  );
  assert.equal(m.lanes["seized:main-weth"].touched, true);
  assert.equal(m.lanes["seized:main-usdc"].touched, true);
  assert.equal(m.routes["borrow:lido-weth"].state, "used");
  assert.equal(
    m.routes["supply:lido-wsteth"].places[0].href,
    "/ethereum/aave-v4/spoke/lido/0x9630000000000000000000000000000000000001",
  );
  assert.equal(m.routes["supply:lido-wsteth"].places[0].label, "Lido position");
  // No Other addresses route, no cover of bad debt, no swap adapter.
  assert.equal(m.routes.transfers, undefined);
  assert.equal(
    Object.keys(m.lanes).some((k) => k.startsWith("umbrella")),
    false,
  );
  assert.equal(m.router, undefined);
  assert.match(m.lanes["to-treasury:main-usdc"].note, /the liquidity fee, goes to the Treasury/);
});

test("supplier: USDT supplied twice and withdrawn once, GHO supplied, no debt", () => {
  const m = modelOf("supplier");
  assert.deepEqual(D.railMarksOf(m.routes["supply:main-usdt"]), [{ kind: "both", n: 3 }]);
  assert.equal(m.routes["borrow:main-usdt"].state, "untouched");
  assert.equal(m.routes["supply:main-gho"].state, "used");
});

test("acting: the Taker's borrows and the Giver's supply off the owner's routes; the native gateway's borrow on them", () => {
  const m = modelOf("acting");
  assert.equal(m.total, 5);
  // The native-token gateway's WETH borrow is the owner's route.
  assert.equal(m.routes["borrow:main-weth"].state, "used");
  // The Taker's USDC borrows are not; they touch the USDC debt's flows.
  assert.equal(m.routes["borrow:main-usdc"].state, "untouched");
  assert.equal(m.lanes["borrowed:main-usdc"].touched, true);
  assert.match(m.lanes["borrowed:main-usdc"].part, /Another account acting for the position moved USDC on its debt\./);
  const taker = m.footpaths.find((f) => f.id === "delegate:main-usdc");
  assert.deepEqual([taker.station, taker.name], ["debt:main-usdc", "Taker position manager, acting for the position"]);
  // Where the funds went is said once, in the section's head.
  assert.equal(taker.words, "The Taker position manager acted for this position on its USDC debt.");
  assert.deepEqual(
    taker.sections.map((s) => [s.head, s.n, s.flows.map((f) => [f.words, f.amounts[0].text])]),
    [
      [
        "Borrowed through the Taker position manager; the funds went to the contract or account that used the Taker",
        2,
        [["debt added", "9.0K"]],
      ],
    ],
  );
  assert.equal(
    taker.sections[0].flows[0].amounts[0].receipt.summary,
    "Borrowed for the position — the USDC moved through the Taker position manager, summed over 2 actions.",
  );
  // Its token's address from the page's reads; a reserve id ("main/7") is none.
  assert.match(taker.sections[0].flows[0].amounts[0].address, /^0x[0-9a-f]{40}$/);
  assert.equal(taker.links, undefined);
  // The Giver's supply hangs from the supply, its own side.
  const giver = m.footpaths.find((f) => f.id === "delegate-supply:main-wsteth");
  assert.deepEqual(
    [giver.station, giver.name, giver.sections[0].head],
    [
      "supply:main-wsteth",
      "Giver position manager, acting for the position",
      "Supplied through the Giver position manager",
    ],
  );
  const k = m.stationMarks.find((x) => x.id === "allowance:main-usdc");
  assert.deepEqual(
    [k.name, k.changes, k.party, k.note],
    ["Acting for the position", 2, "delegate:main-usdc", VT.AAVE_V4_APPROVALS_NOT_COUNTED],
  );
  assert.equal(
    m.stationMarks.find((x) => x.id === "allowance-supply:main-wsteth").party,
    "delegate-supply:main-wsteth",
  );
  // One transaction's map draws the Taker's line only on its borrow.
  const tx = fixture("acting").rows.find((r) => r.footpath?.manager === "taker").tx_hash;
  const one = modelOf("acting", { tx });
  assert.deepEqual(
    one.footpaths.map((f) => [f.id, f.sections[0].n]),
    [["delegate:main-usdc", 1]],
  );
});

test("taker: the funds named where the answer gives an address; an unlisted caller's receipt says moved by", () => {
  const json = structuredClone(fixture("acting"));
  const to = "0x7a3e5c0b91d24f6e8a1c3b5d7f9e0a2c4b6d8e1f";
  const caller = "0x5b1c0000000000000000000000000000000042ab";
  for (const f of json.footpaths) if (f.manager === "taker") Object.assign(f, { value_to: to });
  for (const f of json.footpaths)
    if (f.manager === "giver") Object.assign(f, { delegate: caller, manager: null, action: "supply" });
  const m = modelOf("acting", undefined, FX.aaveV4FixtureRead(json));
  const f = m.footpaths.find((x) => x.id === "delegate:main-usdc");
  assert.equal(f.sections[0].head, "Borrowed through the Taker position manager; the funds went to 0x7a3e…8e1f");
  assert.deepEqual(f.links, [{ text: "0x7a3e…8e1f", address: to }]);
  const g = m.footpaths.find((x) => x.id === "delegate-supply:main-wsteth");
  assert.equal(g.sections[0].head, "Supplied by 0x5b1c…42ab");
  assert.equal(
    g.sections[0].flows[0].amounts[0].receipt.summary,
    "Supplied for the position — the wstETH moved by 0x5b1c…42ab, summed over 1 action.",
  );
  assert.deepEqual(g.links, [{ text: "0x5b1c…42ab", address: caller }]);
});

test("?tx: each side's line only where its footpath is drawn; none from the collateral mark", () => {
  // The acting answer with a Giver supply on USDC too, so the USDC reserve
  // has a party on each side.
  const json = structuredClone(fixture("acting"));
  const giverTx = json.footpaths.find((f) => f.manager === "giver").tx_hashes[0];
  json.footpaths.push({ ...json.footpaths.find((f) => f.manager === "giver"), reserve: "7", amount_raw: "1000000" });
  const read = FX.aaveV4FixtureRead(json);
  const { ctx, dep } = ctxOf("acting", read);
  const fam = AF.aaveRailFamily(ctx.reserves, dep);
  const viewOf = (tx, key) => {
    const m = V.buildAaveV4RailModel(read.answer, read.markets, ctx, tx ? { tx } : {});
    const st = { ...B.railViewStateOf(m, fam.groups, fam.groupRoutes, true), ...B.railFootpathStateOf(m) };
    return fam.view(key, st);
  };
  const lines = (v) => v.footpaths.map((x) => [x.id, x.points[0]]);
  // The whole map: both lines on USDC.
  assert.deepEqual(lines(viewOf(null, "main-usdc")), [
    ["delegate", [540, 364]],
    ["delegate-supply", [470, 116]],
  ]);
  // A Taker borrow's map: the debt's line alone.
  const takerTx = json.footpaths.find((f) => f.manager === "taker").tx_hashes[0];
  const v = viewOf(takerTx, "main-usdc");
  assert.deepEqual(lines(v), [["delegate", [540, 364]]]);
  assert.equal(
    v.stations.some((x) => x.id === "delegate-supply"),
    false,
  );
  // The Giver's supply's map: the supply's line alone.
  assert.deepEqual(lines(viewOf(giverTx, "main-usdc")), [["delegate-supply", [470, 116]]]);
});

test("?tx: a Config switch's line hangs from the collateral mark on the whole map only", () => {
  // The settings answer with a Giver supply on wstETH in one of its
  // transactions, beside the Config manager's switch.
  const json = structuredClone(fixture("settings"));
  const tx = json.rows[1].tx_hash;
  json.rows[1].footpath = { delegate: VT_GIVER, manager: "giver", value_to: null };
  json.footpaths.push({
    market: "main",
    reserve: "1",
    delegate: VT_GIVER,
    action: "supply",
    manager: "giver",
    value_to: null,
    events: 1,
    borrows: 0,
    amount_raw: "1000000000000000000",
    tx_hashes: [tx],
  });
  const read = FX.aaveV4FixtureRead(json);
  const { ctx, dep } = ctxOf("settings", read);
  const fam = AF.aaveRailFamily(ctx.reserves, dep);
  const viewOf = (t) => {
    const m = V.buildAaveV4RailModel(read.answer, read.markets, ctx, t ? { tx: t } : {});
    return fam.view("main-wsteth", {
      ...B.railViewStateOf(m, fam.groups, fam.groupRoutes, true),
      ...B.railFootpathStateOf(m),
    });
  };
  assert.deepEqual(
    viewOf(null).footpaths.map((x) => [x.id, x.points[0]]),
    [["delegate-supply", [389, 119.5]]],
  );
  // That transaction's map draws no marks, so the line rises from the supply.
  assert.deepEqual(
    viewOf(tx).footpaths.map((x) => [x.id, x.points[0]]),
    [["delegate-supply", [470, 116]]],
  );
  // A transaction with no party in it draws no line.
  assert.deepEqual(viewOf(json.rows[0].tx_hash).footpaths, []);
});

test("own swap: a CoW debt swap's Giver repay and Taker borrow are the owner's routes, with no line acting", () => {
  const m = modelOf("own-swap");
  assert.deepEqual(m.footpaths, []);
  assert.equal(
    m.stationMarks.some((x) => x.id.startsWith("allowance")),
    false,
  );
  // The USDC borrow lands on the owner's Borrow route; the WETH repay on its
  // own, both ways in one transaction.
  assert.equal(m.routes["borrow:main-usdc"].state, "used");
  assert.deepEqual(
    m.routes["borrow:main-usdc"].sections.map((s) => [s.kind, s.n]),
    [["from", 1]],
  );
  assert.deepEqual(m.routes["borrow:main-weth"].sections.map((s) => [s.kind, s.n]).sort(), [
    ["from", 1],
    ["to", 1],
  ]);
  const swap = fixture("own-swap").rows.find((r) => r.routes.length === 2).tx_hash;
  const one = modelOf("own-swap", { tx: swap });
  assert.deepEqual(one.footpaths, []);
  assert.equal(one.routes["borrow:main-usdc"].state, "used");
  // 0x963…0003's Giver and Taker, which no own swap pairs, still act.
  assert.deepEqual(
    modelOf("acting").footpaths.map((f) => f.id),
    ["delegate-supply:main-wsteth", "delegate:main-usdc"],
  );
  assert.match(fixture("acting")._note, /No swap of the owner's own/);
});

test("settings: collateral ticks on wstETH (on) and WETH (off), the Config manager's switch acting", () => {
  const m = modelOf("settings");
  const tick = (id) => m.stationMarks.find((x) => x.id === id);
  assert.deepEqual(
    [tick("collateral:main-wsteth").changes, tick("collateral:main-wsteth").stateLine],
    [3, "Collateral now"],
  );
  assert.deepEqual(
    [tick("collateral:main-weth").off, tick("collateral:main-weth").stateLine],
    [true, "Not collateral now"],
  );
  const f = m.footpaths.find((x) => x.id === "delegate-supply:main-wsteth");
  assert.deepEqual(
    [f.name, f.station, f.sections.map((s) => [s.head, s.n, s.kind])],
    [
      "Config position manager, acting for the position",
      "supply:main-wsteth",
      [["Collateral switched through the Config position manager", 1, "dot"]],
    ],
  );
  // No E-Mode on Aave V4.
  assert.equal(
    m.stationMarks.some((x) => x.id.startsWith("emode")),
    false,
  );
});

test("twins: one symbol on two reserves of a spoke, each with its id under its name", () => {
  const { ctx, dep } = ctxOf("twins");
  assert.deepEqual(
    ctx.reserves.map((r) => [r.key, r.address, r.tag]),
    [
      ["bluechip-weth", "bluechip/0", undefined],
      ["bluechip-usdc", "bluechip/4", "reserve 4"],
      ["bluechip-usdc-r7", "bluechip/7", "reserve 7"],
    ],
  );
  const f = AF.aaveRailFamily(ctx.reserves, dep);
  assert.deepEqual(
    f.groups.map((g) => g.heading),
    ["Bluechip · WETH", "Bluechip · USDC · reserve 4", "Bluechip · USDC · reserve 7"],
  );
  const m = modelOf("twins");
  const v = f.view(null, B.railViewStateOf(m, f.groups, f.groupRoutes, true));
  assert.deepEqual(
    v.stations.filter((s) => s.note).map((s) => [s.id, s.note]),
    [
      ["debt:bluechip-usdc", ["reserve 4"]],
      ["debt:bluechip-usdc-r7", ["reserve 7"]],
    ],
  );
  const g = f.view("bluechip-usdc-r7", B.railViewStateOf(m, f.groups, f.groupRoutes, true));
  assert.deepEqual(g.stations.find((s) => s.id === "supply").note, ["reserve 7"]);
});

test("overview: zones titled MAIN and LIDO, the Treasury and its liquidity fee, no Other addresses", () => {
  const { ctx, dep } = ctxOf("borrower");
  const m = modelOf("borrower");
  const f = AF.aaveRailFamily(ctx.reserves, dep);
  assert.equal(f.id, "aave-v4");
  assert.deepEqual(f.protocol, { icon: "aave-v4", name: "Aave V4" });
  const v = f.view(null, B.railViewStateOf(m, f.groups, f.groupRoutes, true));
  assert.deepEqual(
    v.zones.filter((z) => z.title).map((z) => z.title.text),
    ["MAIN", "LIDO"],
  );
  assert.equal(
    v.stations.some((s) => s.id === "transfers"),
    false,
  );
  assert.deepEqual(
    v.stations.filter((s) => ["rewards", "as-liquidator", "flash-loans"].includes(s.id)).map((s) => s.id),
    ["rewards", "as-liquidator"],
  );
  assert.ok(v.lanes.some((l) => l.label === "liquidity fee"));
  assert.equal(v.router, undefined);
  assert.equal(f.words.keyParty.badge, "Person badge: another account acted for this position");
});

test("gaps: too heavy counts nothing and says why; not served says so; the error reads as the index unread", () => {
  const m = modelOf("too-heavy");
  assert.equal(m.gap, "too_heavy");
  for (const r of Object.values(m.routes)) assert.equal(r.state, "not-counted", r.id);
  const h = SSR();
  assert.match(h.tooHeavy, /data-aave-v4-map-gap="too_heavy">This address has too many transactions for one page/);
  assert.match(h.unserved, /data-aave-v4-map-gap="unserved">Rails does not serve this map’s history yet/);
  assert.match(h.unread, /The index did not answer for this address\./);
  assert.doesNotMatch(h.unread, /data-rail-map/);
});

test("rendered: the page under the wallet heading, the banner, the zones, the served block's sentence, what is not counted", () => {
  const h = SSR();
  assert.match(h.borrower, /data-anatomy="O12·aave-v4"/);
  assert.match(h.borrower, /data-aave-v4-map-fixture=""[^>]*>Fixture data: this account is made up/);
  assert.doesNotMatch(h.supplier, /data-aave-v4-map-fixture/);
  assert.deepEqual(
    [...h.borrower.matchAll(/data-rail-zone-title="([^"]+)"[^>]*>([^<]*)/g)].map((m) => [m[1], m[2]]),
    [
      ["zone:main", "MAIN"],
      ["zone:lido", "LIDO"],
    ],
  );
  assert.match(
    h.borrower,
    /data-aave-v4-map-served="24100500">The map reads Rails(&#x27;|')s Aave V4 event view, whose newest event is at block 24100500; events after it appear once the view is refreshed\.</,
  );
  assert.match(h.borrower, /data-anatomy="O12\.1·aave-v4"/);
  assert.match(h.borrower, /<p>The list below names what this map does not count, each with the reason\.<\/p>/);
  assert.match(
    h.borrower,
    /data-not-counted="position-manager-approvals"[^>]*>Rails stores no position manager approvals, so what a manager may still do for this position is not counted\.</,
  );
  assert.match(
    h.borrower,
    /<a href="\/ethereum\/aave-v4\/map\/0x9630000000000000000000000000000000000001\?reserve=main-usdc"/,
  );
  assert.doesNotMatch(h.borrower, /Swap adapter|data-rail-router|Other addresses/);
  const panel = railPanelOf(RAW().reserveMainUsdc);
  const id = panel.match(/<div [^>]*role="dialog"[^>]*aria-labelledby="([^"]+)"/)[1];
  assert.match(panel, new RegExp(`<h2 id="${id}"[^>]*>Main · USDC</h2>`));
  assert.match(h.reserveMainUsdc, />liquidity fee</);
  assert.doesNotMatch(h.reserveMainUsdc, /data-rail-lane="umbrella"|Umbrella/);
  assert.match(h.reserveActingUsdc, /data-rail-footpath="delegate"/);
  assert.match(
    h.reserveActingUsdc,
    /data-rail-station="delegate"[^]*?>Taker position manager, acting for the position</,
  );
  assert.match(h.reserveTwin, /data-rail-note="supply"[^>]*><tspan[^>]*>reserve 7</);
  // A supply's third party is above the zone: the Giver's line from the
  // supply, the Config manager's from the collateral mark.
  assert.match(h.reserveActingWsteth, /data-rail-footpath="delegate-supply"/);
  assert.match(
    h.reserveActingWsteth,
    /data-rail-station="delegate-supply"[^]*?>Giver position manager, acting for the position</,
  );
  assert.doesNotMatch(h.reserveActingWsteth, /data-rail-footpath="delegate"[ >]/);
  assert.match(
    h.reserveSettingsWsteth,
    /data-rail-station="delegate-supply"[^]*?>Config position manager, acting for the position</,
  );
  assert.doesNotMatch(Object.values(RAW()).join(""), /footpath</i, "no footpath in reader copy");
  assert.ok(h.txLiquidation.length > 0);
});

test("routes: the map's path, and the spoke position page's trail links its chain's map", () => {
  assert.equal(
    R.aaveV4MapHref("0xABCDEF0000000000000000000000000000000001"),
    "/ethereum/aave-v4/map/0xabcdef0000000000000000000000000000000001",
  );
  const view = readFileSync(
    path.join(REPO, "app/(app)/ethereum/aave-v4/spoke/[spoke]/[wallet]/position-view.tsx"),
    "utf8",
  );
  assert.match(view, /trail: aaveV4Trail\(wallet, "ethereum"\)/);
  const trail = readFileSync(path.join(REPO, "components/protocol/aave-v4/aave-v4-trail.tsx"), "utf8");
  assert.match(trail, /title: "Aave V4 map",\s+href: aaveV4MapHref\(w, chain\)/);
  const config = readFileSync(path.join(REPO, "next.config.ts"), "utf8");
  assert.match(config, /"\/ethereum\/aave-v4\/map\/\[address\]": \["\.\/scripts\/fixtures\/aave-v4-rail-map\/\*\*"\]/);
});
