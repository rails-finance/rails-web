// The Aave V4 Base rail map (ui-jobs 982), on the fixtures built to the
// answer's contract (scripts/fixtures/aave-v4-base-rail-map/, SYNTHETIC): the
// Aave V4 family on Base's setting, one zone for the Mag7 spoke; the adapter
// on `mag7:<reserveId>` ids; reserves named by the position page's reads and
// the spoke's reserves; a borrower against a stock token liquidated; a USDC
// supplier; the Giver and the Taker acting in one transaction, with the line
// on position swaps; collateral marks; the gaps; the fixture gate; the
// coverage under the map; the trail link; and the page rendered on the
// server, its transactions linked to Basescan.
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

const BASE = VF.AAVE_V4_BASE_RAIL;
const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/aave-v4-base-rail-map/${name}.json`, import.meta.url), "utf8"));
const TAKER = "0x8481204e528735af2f3391ad98f36e757a56d695";
const GIVER = "0x9e81c2fde4e34cab3ab1667ca3c932dbaed95f08";
const CONFIG = "0xe90f830bee4b190b4910e146908437075b0bdaaf";

/** The page's context for a fixture, as lib/aave-v4/rail-map-page.ts builds it. */
const ctxOf = (name, read = FX.aaveV4FixtureRead(fixture(name), BASE)) => {
  const dep = VF.aaveV4RailDeployment(read.markets, BASE);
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
      positionHref: (m) => `/base/aave-v4/spoke/${m}/${fixture(name).address}`,
    },
  };
};
const modelOf = (name, opts, read) => {
  const { read: r, ctx } = ctxOf(name, read);
  return V.buildAaveV4RailModel(r.answer, r.markets, ctx, opts, BASE);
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
        "scripts/test/aave-v4-base-rail-map.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ),
  ));
let ssr = null;
const SSR = () => (ssr ??= railOneMapEach(RAW()));

/** The Mag7 spoke's reserves the fixtures use, by id (rails-ops
 *  reference/aave-v4-base.md §2, read on chain; rails-server's migrations
 *  seed no Base reserve, its reserve pass reads them into
 *  aave_v4_base_reserve_state). */
const MAG7 = {
  0: ["AAPLc", 8, "0xb200000000000000000000c2e324d24d7eecd1fb"],
  5: ["NVDAc", 8, "0xb20000000000000000000078ee7ce2fe4908108c"],
  7: ["USDC", 6, "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"],
};

test("setting: Base's chain, api root, spoke, explorer root and session; Ethereum's its own", () => {
  assert.deepEqual(
    [BASE.chain, BASE.chainId, BASE.apiRoot, BASE.spokes, BASE.explorerPath, BASE.session],
    ["base", 8453, "/api/aave-v4-base", ["mag7"], "/base/aave-v4", "aave-v4-base"],
  );
  const eth = VF.AAVE_V4_ETHEREUM_RAIL;
  assert.deepEqual(
    [eth.chain, eth.chainId, eth.apiRoot, eth.explorerPath, eth.session],
    ["ethereum", 1, "/api/aave-v4", "/ethereum/aave-v4", "aave-v4"],
  );
  assert.equal(VF.aaveV4RailSetting("base"), BASE);
  assert.equal(VF.aaveV4RailSetting(), eth);
  const dep = VF.aaveV4RailDeployment(["mag7"], BASE);
  assert.deepEqual(
    [dep.via, dep.chainId, dep.markets],
    ["GET /api/aave-v4-base/rail/<address>", 8453, [{ key: "mag7", name: "Mag7" }]],
  );
  // Ethereum's deployment names no chain: the family's default. The chain
  // id alone picks the explorer a transaction links to.
  assert.equal("chainId" in VF.aaveV4RailDeployment(["main"]), false);
  assert.equal(AF.aaveRailFamily([], dep).chainId, 8453);
});

test("fixtures: six made-up addresses, each synthetic, on the Mag7 spoke and its reserve ids", () => {
  const names = Object.entries(FX.AAVE_V4_BASE_RAIL_FIXTURE_ADDRESSES);
  assert.equal(names.length, 6);
  const used = new Set();
  for (const [addr, name] of names) {
    assert.match(addr, /^0x982000000000000000000000000000000000000[1-6]$/);
    const json = fixture(name);
    assert.match(json._note, /^SYNTHETIC/, name);
    if (json.address) assert.equal(json.address, addr, name);
    for (const m of json.markets ?? []) assert.equal(m, "mag7", name);
    for (const p of json._positions ?? []) {
      assert.deepEqual(
        [p.reserveSymbol, p.reserveDecimals, p.reserveAddress],
        MAG7[p.reserveId],
        `${name} ${p.reserveId}`,
      );
      used.add(Number(p.reserveId));
    }
  }
  // The fixtures use these reserves, and these alone.
  assert.deepEqual([...used].sort(), [0, 5, 7]);
  assert.deepEqual(fixture("borrower").not_counted, [
    "rewards",
    "as-liquidator",
    "position-manager-approvals",
    "risk-premium",
    "deficit",
    "ethereum",
    "arc",
    "position-swaps",
  ]);
  assert.equal(
    fixture("borrower").not_counted_reason["position-swaps"],
    "Rails does not yet pair Aave V4 position swaps on Base, so a swap made for this address through the Giver and Taker shows as a position manager acting.",
  );
});

test("fixture gate: a preview and next dev read the Base fixtures, production and real addresses never", () => {
  const cwd = "/repo";
  const a1 = "0x9820000000000000000000000000000000000001";
  const file = (a, env) => FX.aaveV4RailFixturePath(a, env, cwd, BASE);
  assert.equal(file(a1, { VERCEL_ENV: "preview" }), "/repo/scripts/fixtures/aave-v4-base-rail-map/borrower.json");
  assert.equal(file(a1, { NODE_ENV: "development" }), "/repo/scripts/fixtures/aave-v4-base-rail-map/borrower.json");
  assert.equal(file(a1, { VERCEL_ENV: "production", NODE_ENV: "production" }), null);
  assert.equal(file(TAKER, { VERCEL_ENV: "preview" }), null);
  // Each chain's addresses and variable are its own.
  assert.equal(file("0x9630000000000000000000000000000000000001", { NODE_ENV: "development" }), null);
  assert.equal(FX.aaveV4RailFixturePath(a1, { NODE_ENV: "development" }, cwd), null);
  assert.equal(file(TAKER, { NODE_ENV: "development", AAVE_V4_BASE_RAIL_FIXTURE: "/x.json" }), "/x.json");
  assert.equal(file(TAKER, { NODE_ENV: "development", AAVE_V4_RAIL_FIXTURE: "/x.json" }), null);
  assert.equal(FX.aaveV4FixtureRead(fixture("error"), BASE), null);
  const config = readFileSync(path.join(REPO, "next.config.ts"), "utf8");
  assert.match(config, /"\/base\/aave-v4\/map\/\[address\]": \["\.\/scripts\/fixtures\/aave-v4-base-rail-map\/\*\*"\]/);
});

test("adapter: `mag7:<reserveId>` ids; the events note and the coverage from served_thru_block", () => {
  const dep = VF.aaveV4RailDeployment(["mag7"], BASE);
  assert.deepEqual(A.aaveRouteRef("borrow:mag7:7", dep), { kind: "borrow", market: "mag7", reserve: "mag7/7" });
  assert.equal(A.aaveRouteRef("borrow:main:7", dep), null);
  const json = fixture("borrower");
  const a = V.aaveV4RailAnswer(json, BASE);
  assert.equal(a.eventsNote, "The map reads the Mag7 spoke's events on Base through block 54300500.");
  assert.deepEqual(
    a.rows.find((r) => r.signals.length).signals.map((s) => s.reserve),
    ["mag7/0", "mag7/7"],
  );
  const read = FX.aaveV4FixtureRead(json, BASE);
  assert.deepEqual(read.coverage, json.served_thru_block.coverage);
  // Beside served_thru_block too; absent, none; unreadable, null.
  const { coverage, ...rest } = json.served_thru_block;
  assert.deepEqual(V.aaveV4RailCoverage({ ...json, served_thru_block: rest, coverage }), coverage);
  assert.equal(V.aaveV4RailCoverage({ ...json, served_thru_block: rest }), undefined);
  assert.equal(V.aaveV4RailCoverage({ served_thru_block: { coverage: null } }), null);
  assert.equal("coverage" in FX.aaveV4FixtureRead({ ...json, served_thru_block: rest }, BASE), false);
});

test("names: the positions list and the spoke's reserves name each reserve, with its decimals and token", () => {
  const json = fixture("borrower");
  const a = V.aaveV4RailAnswer(json, BASE);
  const markets = V.aaveV4AnswerMarkets(json, BASE);
  const all = V.aaveV4RailTokens(a, markets, { positions: json._positions }, BASE);
  assert.deepEqual(all.tokens["mag7/0"], { symbol: "AAPLc", decimals: 8, address: MAG7[0][2] });
  assert.deepEqual(all.tokens["mag7/7"], { symbol: "USDC", decimals: 6, address: MAG7[7][2] });
  const none = V.aaveV4RailTokens(a, markets, {}, BASE);
  assert.equal(none.symbols["mag7/0"], "Reserve 0");
});

test("borrower: AAPLc collateral and USDC debt on the Mag7 zone, liquidated once", () => {
  const m = modelOf("borrower");
  assert.equal(m.total, 4);
  const sec = (id) => m.routes[id].sections.map((x) => [x.head, x.n, x.kind]);
  assert.deepEqual(sec("supply:mag7-aaplc"), [
    ["Supplied", 1, "to"],
    ["Seized in a liquidation", 1, "dot"],
  ]);
  assert.deepEqual(sec("borrow:mag7-usdc"), [
    ["Borrowed", 1, "from"],
    ["Repaid", 1, "to"],
    ["Repaid in a liquidation", 1, "dot"],
  ]);
  assert.deepEqual(
    m.routes["supply:mag7-aaplc"].sections[0].flows.flatMap((f) => f.amounts.map((x) => [x.asset, x.text])),
    [["AAPLc", "40.00"]],
  );
  assert.equal(m.lanes["seized:mag7-aaplc"].touched, true);
  assert.equal(
    m.routes["supply:mag7-aaplc"].places[0].href,
    "/base/aave-v4/spoke/mag7/0x9820000000000000000000000000000000000001",
  );
  assert.equal(m.routes["supply:mag7-aaplc"].places[0].label, "Mag7 position");
  assert.equal(m.routes.transfers, undefined);
  assert.equal(m.router, undefined);
});

test("supplier: USDC supplied twice and withdrawn once, no debt", () => {
  const m = modelOf("supplier");
  assert.deepEqual(D.railMarksOf(m.routes["supply:mag7-usdc"]), [{ kind: "both", n: 3 }]);
  assert.equal(m.routes["borrow:mag7-usdc"].state, "untouched");
});

test("acting: the Giver's NVDAc supply and the Taker's USDC borrow in one transaction, each acting", () => {
  const m = modelOf("acting");
  assert.equal(m.total, 2);
  assert.equal(m.routes["borrow:mag7-usdc"].state, "untouched");
  assert.equal(m.lanes["borrowed:mag7-usdc"].touched, true);
  const taker = m.footpaths.find((f) => f.id === "delegate:mag7-usdc");
  assert.deepEqual(
    [taker.station, taker.name, taker.words],
    [
      "debt:mag7-usdc",
      "Taker position manager, acting for the position",
      "The Taker position manager acted for this position on its USDC debt.",
    ],
  );
  assert.deepEqual(
    taker.sections.map((s) => [s.head, s.n, s.flows.map((f) => [f.words, f.amounts[0].text])]),
    [
      [
        "Borrowed through the Taker position manager; the funds went to the contract or account that used the Taker",
        1,
        [["debt added", "700.00"]],
      ],
    ],
  );
  const giver = m.footpaths.find((f) => f.id === "delegate-supply:mag7-nvdac");
  assert.deepEqual(
    [giver.station, giver.name, giver.sections[0].head],
    [
      "supply:mag7-nvdac",
      "Giver position manager, acting for the position",
      "Supplied through the Giver position manager",
    ],
  );
  assert.equal(m.stationMarks.find((x) => x.id === "allowance:mag7-usdc").note, VT.AAVE_V4_APPROVALS_NOT_COUNTED);
  // The swap's transaction draws both lines: Rails pairs no swap on Base.
  const tx = fixture("acting").footpaths[0].tx_hashes[0];
  assert.deepEqual(fixture("acting").footpaths[1].tx_hashes, [tx]);
  assert.deepEqual(
    modelOf("acting", { tx })
      .footpaths.map((f) => f.id)
      .sort(),
    ["delegate-supply:mag7-nvdac", "delegate:mag7-usdc"],
  );
  assert.deepEqual(
    fixture("acting").footpaths.map((f) => f.delegate),
    [GIVER, TAKER],
  );
});

test("settings: AAPLc collateral now after a Config switch, NVDAc not collateral now", () => {
  const m = modelOf("settings");
  const tick = (id) => m.stationMarks.find((x) => x.id === id);
  assert.deepEqual(
    [tick("collateral:mag7-aaplc").changes, tick("collateral:mag7-aaplc").stateLine],
    [3, "Collateral now"],
  );
  assert.deepEqual(
    [tick("collateral:mag7-nvdac").off, tick("collateral:mag7-nvdac").stateLine],
    [true, "Not collateral now"],
  );
  const f = m.footpaths.find((x) => x.id === "delegate-supply:mag7-aaplc");
  assert.deepEqual(
    [f.name, f.sections.map((s) => [s.head, s.n, s.kind])],
    [
      "Config position manager, acting for the position",
      [["Collateral switched through the Config position manager", 1, "dot"]],
    ],
  );
  assert.equal(fixture("settings").marks.collateral[0].acting[0].delegate, CONFIG);
});

test("overview: one zone titled MAG7, the Treasury and its liquidity fee, no flash loans", () => {
  const { ctx, dep } = ctxOf("borrower");
  const m = modelOf("borrower");
  const f = AF.aaveRailFamily(ctx.reserves, dep);
  assert.deepEqual([f.id, f.chainId], ["aave-v4", 8453]);
  const v = f.view(null, B.railViewStateOf(m, f.groups, f.groupRoutes, true));
  assert.deepEqual(
    v.zones.filter((z) => z.title).map((z) => z.title.text),
    ["MAG7"],
  );
  assert.deepEqual(
    v.stations.filter((s) => ["rewards", "as-liquidator", "flash-loans", "transfers"].includes(s.id)).map((s) => s.id),
    ["rewards", "as-liquidator"],
  );
  assert.ok(v.lanes.some((l) => l.label === "liquidity fee"));
});

test("gaps: too heavy counts nothing; not served says so; the error reads as the index unread", () => {
  const m = modelOf("too-heavy");
  assert.equal(m.gap, "too_heavy");
  for (const r of Object.values(m.routes)) assert.equal(r.state, "not-counted", r.id);
  const h = SSR();
  assert.match(h.tooHeavy, /data-aave-v4-map-gap="too_heavy">This address has too many transactions for one page/);
  assert.match(h.unserved, /data-aave-v4-map-gap="unserved">Rails does not serve this map’s history yet/);
  assert.match(h.unread, /The index did not answer for this address\./);
  assert.doesNotMatch(h.unread, /data-rail-map/);
});

test("rendered: the Base fixture line, the MAG7 zone, the events note, the coverage, what is not counted", () => {
  const h = SSR();
  assert.match(h.borrower, /data-anatomy="O12·aave-v4-base"/);
  assert.match(h.borrower, /data-anatomy="O12\.1·aave-v4-base"/);
  assert.doesNotMatch(h.borrower, /data-anatomy="O12·aave-v4"/);
  assert.match(
    h.borrower,
    /data-aave-v4-map-fixture=""[^>]*>Fixture data: this account is made up, to show the map before Rails serves Aave V4’s history on Base\.</,
  );
  assert.deepEqual(
    [...h.borrower.matchAll(/data-rail-zone-title="([^"]+)"[^>]*>([^<]*)/g)].map((m) => [m[1], m[2]]),
    [["zone:mag7", "MAG7"]],
  );
  assert.match(
    h.borrower,
    /data-aave-v4-map-served="54300500">The map reads the Mag7 spoke(&#x27;|')s events on Base through block 54300500\.</,
  );
  // The coverage in the map's words (React's text separators out): what
  // Rails holds of the spoke's history, with no account or balance clause.
  const text = (x) => x.replace(/<!-- -->/g, "");
  const cov = (x) => text(x).match(/<p data-aave-v4-map-coverage="">([^<]*)</)?.[1];
  assert.equal(cov(h.borrower), "Rails holds the spoke’s events from its first block.");
  assert.equal(
    cov(h.supplier),
    "Rails is still reading the spoke’s history and has reached block 51,800,000, so this map may miss events between that block and where the live index takes over, block 52,100,000.",
  );
  assert.equal(cov(h.coverageNull), "Rails could not read how complete its record of the spoke is.");
  assert.doesNotMatch(text(Object.values(h).join("")), /data-aave-v4-map-coverage=""[^<]*(account|balance)/);
  // With no coverage in the answer, no line.
  assert.equal(cov(h.coverageNone), undefined);
  assert.match(
    h.acting,
    /data-not-counted="position-swaps"[^>]*>Rails does not yet pair Aave V4 position swaps on Base, so a swap made for this address through the Giver and Taker shows as a position manager acting\.</,
  );
  assert.match(
    h.borrower,
    /data-not-counted="ethereum"[^>]*>This map reads Aave V4 on Base, so the address(&#x27;|')s Aave V4 activity on Ethereum is not counted\.</,
  );
  assert.doesNotMatch(h.borrower, /data-not-counted="base"/);
  assert.match(
    h.borrower,
    /<a href="\/base\/aave-v4\/map\/0x9820000000000000000000000000000000000001\?reserve=mag7-usdc"/,
  );
  const panel = railPanelOf(RAW().reserveUsdc);
  const id = panel.match(/<div [^>]*role="dialog"[^>]*aria-labelledby="([^"]+)"/)[1];
  assert.match(panel, new RegExp(`<h2 id="${id}"[^>]*>Mag7 · USDC</h2>`));
  assert.match(
    h.reserveActingUsdc,
    /data-rail-station="delegate"[^]*?>Taker position manager, acting for the position</,
  );
  assert.match(
    h.reserveActingNvda,
    /data-rail-station="delegate-supply"[^]*?>Giver position manager, acting for the position</,
  );
  assert.match(
    h.reserveSettingsAapl,
    /data-rail-station="delegate-supply"[^]*?>Config position manager, acting for the position</,
  );
  // One transaction's map links Basescan.
  assert.match(h.txLiquidation, /https:\/\/basescan\.org\/tx\/0x[0-9a-f]{64}/);
  assert.doesNotMatch(h.txLiquidation, /etherscan\.io/);
  assert.doesNotMatch(h.acting, /etherscan\.io/);
  assert.doesNotMatch(Object.values(RAW()).join(""), /footpath</i, "no footpath in reader copy");
});

test("routes: the Base map's path, and the spoke position page's trail links it on Base", () => {
  assert.equal(
    R.aaveV4MapHref("0xABCDEF0000000000000000000000000000000001", "base"),
    "/base/aave-v4/map/0xabcdef0000000000000000000000000000000001",
  );
  const view = readFileSync(path.join(REPO, "components/protocol/aave-v4/aave-v4-base-spoke-view.tsx"), "utf8");
  assert.match(view, /trail: aaveV4Trail\(wallet, deployment\.key\)/);
  const page = readFileSync(path.join(REPO, "app/(app)/base/aave-v4/map/[address]/page.tsx"), "utf8");
  assert.match(page, /loadAaveV4Rail\(address, "base"\)/);
  assert.match(page, /chain="base"/);
});
