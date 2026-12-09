// The SparkLend rail map (ui-jobs 963), on the fixtures built to the
// answer's contract (scripts/fixtures/spark-rail-map/, SYNTHETIC): Aave V3's
// family on SparkLend's deployment, one zone titled SparkLend; the adapter
// on `spark` route ids; a liquidation with the Spark treasury's fee, a
// withdrawal through the WETH gateway, a delegate's borrow, the collateral
// and E-Mode marks; no Umbrella and no Swap adapter; the gaps; the fixture
// gate; and the page rendered on the server. The shared rules run on the
// family from scripts/test/rail-map.test.mjs's FAMILIES.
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
const SP = await import("../../lib/spark/rail-map.ts");
const SF = await import("../../lib/spark/rail-map-family.ts");
const FX = await import("../../lib/spark/rail-map-fixture.ts");
const R = await import("../../lib/spark/map-routes.ts");
const B = await import("../../lib/shared/rail-map/build.ts");
const D = await import("../../lib/shared/rail-map/decision.ts");

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/spark-rail-map/${name}.json`, import.meta.url), "utf8"));
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const DAI = "0x6b175474e89094c44da98b954eedeac495271d0f";
const USDT = "0xdac17f958d2ee523a2206206994597c13d831ec7";

/** The page's context for a fixture, as lib/spark/rail-map-page.ts builds it. */
const ctxOf = (json, answer = SP.sparkRailAnswer(json)) => ({
  reserves: SF.sparkRailReserves(
    json._markets ?? null,
    SP.sparkRailAnswerReserves(answer, (a) => json._tokens?.[a]?.symbol ?? a.slice(0, 6)),
    Object.fromEntries((answer.footpaths ?? []).map((f) => [`${f.market}:${f.reserve}`, [A.aaveShort(f.delegate)]])),
  ),
  emodeLabels: json._markets?.emode,
  tokens: json._tokens ?? {},
  positionHref: () => `/ethereum/spark/${json.address}`,
});
const modelOf = (name, opts) => {
  const json = fixture(name);
  const a = SP.sparkRailAnswer(json);
  return SP.buildSparkRailModel(a, ctxOf(json, a), opts);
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
        "scripts/test/spark-rail-map.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ),
  ));
let ssr = null;
const SSR = () => (ssr ??= railOneMapEach(RAW()));

test("fixtures: seven made-up addresses, each a synthetic answer on real SparkLend reserves", () => {
  const names = Object.entries(FX.SPARK_RAIL_FIXTURE_ADDRESSES);
  assert.equal(names.length, 7);
  for (const [addr, name] of names) {
    assert.match(addr, /^0x963000000000000000000000000000000000000[1-7]$/);
    const json = fixture(name);
    assert.match(json._note, /^SYNTHETIC/, name);
    if (json.address) assert.equal(json.address, addr, name);
  }
  // Every reserve is a SparkLend reserve, by the catalog's address and symbol.
  const catalog = readFileSync(path.join(REPO, "lib/spark/asset-catalog.ts"), "utf8");
  for (const [addr, t] of Object.entries(fixture("borrower")._tokens))
    assert.match(catalog, new RegExp(`symbol: "${t.symbol}", address: "${addr}"`), t.symbol);
  // The served set of what the answer does not count, with no swap adapter.
  assert.deepEqual(fixture("borrower").not_counted, [
    "rewards",
    "flash-loans",
    "as-liquidator",
    "delegation-allowance",
  ]);
});

test("fixture gate: a preview and next dev read the fixtures, production and real addresses never", () => {
  const cwd = "/repo";
  const a1 = "0x9630000000000000000000000000000000000001";
  const file = (a, env) => FX.sparkRailFixturePath(a, env, cwd);
  assert.equal(file(a1, { VERCEL_ENV: "preview" }), "/repo/scripts/fixtures/spark-rail-map/borrower.json");
  assert.equal(file(a1, { NODE_ENV: "development" }), "/repo/scripts/fixtures/spark-rail-map/borrower.json");
  assert.equal(file(a1, { VERCEL_ENV: "production", NODE_ENV: "production" }), null);
  assert.equal(file(a1, { NODE_ENV: "production" }), null);
  assert.equal(file(WETH, { VERCEL_ENV: "preview" }), null);
  assert.equal(file(WETH, { NODE_ENV: "development", SPARK_RAIL_FIXTURE: "/x.json" }), "/x.json");
  // The error fixture stands for the index not answering.
  assert.equal(FX.sparkFixtureRead(fixture("error")), null);
  assert.equal(FX.sparkFixtureRead({ _http_status: 404 }).answer.status, "unserved");
});

test("adapter: SparkLend's route and signal ids read on `spark`; an Aave market's ids are not SparkLend's", () => {
  const a = SP.sparkRailAnswer(fixture("borrower"));
  assert.equal(a.status, "ok");
  assert.equal(a.rows.length, 6);
  assert.deepEqual(
    a.rows.find((r) => r.signals.length).signals.map((s) => [s.name, s.market]),
    [
      ["liquidated", "spark"],
      ["liquidated", "spark"],
    ],
  );
  assert.equal(A.aaveRouteRef(`supply:spark:${WETH}`, SF.SPARK_RAIL).market, "spark");
  assert.equal(A.aaveRouteRef(`supply:core:${WETH}`, SF.SPARK_RAIL), null);
  // Aave V3's adapter keeps to its markets.
  assert.equal(A.aaveRouteRef(`supply:spark:${WETH}`), null);
});

test("borrower: a liquidation seizes WETH with the Spark treasury's fee, and repays DAI", () => {
  const m = modelOf("borrower");
  assert.equal(m.total, 6);
  const sec = (id) => m.routes[id].sections.map((x) => [x.head, x.n, x.kind]);
  assert.deepEqual(sec("supply:spark-weth"), [
    ["Supplied", 1, "to"],
    ["Seized in a liquidation", 1, "dot"],
  ]);
  assert.deepEqual(sec("borrow:spark-dai"), [
    ["Borrowed", 1, "from"],
    ["Repaid", 1, "to"],
    ["Repaid in a liquidation", 1, "dot"],
  ]);
  // The seizure's legs, the collateral and the treasury's fee, in one WETH
  // figure whose receipt names both.
  const seized = m.routes["supply:spark-weth"].sections[1].flows.flatMap((f) => f.amounts);
  assert.deepEqual(
    seized.map((x) => [x.asset, x.text]),
    [["WETH", "0.84"]],
  );
  assert.match(
    seized[0].receipt.via,
    /^GET \/api\/spark\/rail\/<address> · legs · liquidation_collateral or legs · liquidation_fee$/,
  );
  const t = (k) => m.lanes[k]?.touched;
  assert.equal(t("seized:spark-weth"), true);
  assert.equal(t("fee:spark-dai"), true);
  assert.equal(t("borrowed:spark-usds"), true);
  // SparkLend has no Umbrella: no cover-of-bad-debt flow.
  assert.equal(
    Object.keys(m.lanes).some((k) => k.startsWith("umbrella")),
    false,
  );
  // No swap adapter on SparkLend's map.
  assert.equal(m.router, undefined);
  assert.equal(SF.sparkRailFamily([]).words.router, undefined);
  for (const r of Object.values(m.routes))
    for (const p of r.places) assert.equal(p.href, `/ethereum/spark/${fixture("borrower").address}`);
  assert.equal(m.routes["supply:spark-weth"].places[0].label, "SparkLend position");
});

test("supplier: a withdrawal through the WETH gateway counts as Withdrawn on the WETH supply", () => {
  const m = modelOf("supplier");
  const weth = m.routes["supply:spark-weth"];
  assert.deepEqual(D.railMarksOf(weth), [{ kind: "both", n: 3 }]);
  const out = weth.sections.find((x) => x.head === "Withdrawn");
  assert.equal(out.n, 1);
  assert.deepEqual(
    out.flows.map((f) => [f.way, f.amounts.map((x) => [x.asset, x.text])]),
    [["from", [["WETH", "1.25"]]]],
  );
  assert.equal(m.routes["borrow:spark-weth"].state, "untouched");
});

test("delegate: a delegate's borrows on the USDT debt, an allowance mark and its line on the reserve map", () => {
  const m = modelOf("delegate");
  assert.equal(m.total, 3);
  assert.equal(m.routes["borrow:spark-usdt"].state, "untouched");
  assert.equal(m.lanes["borrowed:spark-usdt"].touched, true);
  const [f] = m.footpaths;
  assert.deepEqual([f.id, f.station, f.name], ["delegate:spark-usdt", "debt:spark-usdt", "Delegate 0x7a3e…8e1f"]);
  assert.deepEqual(
    f.sections[0].flows.map((g) => [g.words, g.amounts[0].text, g.amounts[0].asset]),
    [
      ["debt added", "12.0K", "USDT"],
      ["sent to 0x7a3e…8e1f", "12.0K", "USDT"],
    ],
  );
  assert.equal(f.sections[0].flows[0].amounts[0].receipt.via, "GET /api/spark/rail/<address> · footpaths.amount_raw");
  const k = m.stationMarks.find((x) => x.id === "allowance:spark-usdt");
  assert.deepEqual([k.glyph, k.changes, k.party], ["key", 2, "delegate:spark-usdt"]);
  const h = SSR();
  assert.match(h.reserveSparkUsdt, /data-rail-footpath="delegate"/);
  assert.match(h.reserveSparkUsdt, /data-rail-station="delegate"[^]*?>Delegate 0x7a3e…8e1f</);
  assert.doesNotMatch(h.reserveSparkUsdt + h.delegate, /footpath</i, "no footpath in reader copy");
});

test("settings: collateral ticks on weETH (on) and cbBTC (off), E-Mode at SparkLend's title", () => {
  const m = modelOf("settings");
  const tick = (id) => m.stationMarks.find((x) => x.id === id);
  assert.deepEqual(
    [tick("collateral:spark-weeth").changes, tick("collateral:spark-weeth").stateLine],
    [3, "Collateral now"],
  );
  assert.deepEqual(
    [tick("collateral:spark-cbbtc").off, tick("collateral:spark-cbbtc").stateLine],
    [true, "Not collateral now"],
  );
  const bolt = tick("emode:spark");
  assert.deepEqual(
    [bolt.station, bolt.name, bolt.changes, bolt.stateLine],
    ["zone:spark", "E-Mode in SparkLend", 3, "E-Mode: ETH correlated"],
  );
  assert.equal(bolt.stateReceipts[0].receipt.source.block, "24060000");
  assert.match(SSR().settings, /aria-label="open E-Mode in SparkLend: 3 changes, E-Mode: ETH correlated"/);
});

test("transfers only: Other addresses counted both ways, every reserve route untouched", () => {
  const m = modelOf("transfers");
  assert.deepEqual(D.railMarksOf(m.routes.transfers), [{ kind: "both", n: 2 }]);
  assert.ok(m.routes.transfers.notes.includes("Each is an spToken sent to or received from another address."));
  for (const [id, r] of Object.entries(m.routes))
    if (id.startsWith("supply:") || id.startsWith("borrow:")) assert.equal(r.state, "untouched", id);
});

test("gaps: too heavy counts nothing and says why; the error reads as the index unread", () => {
  const m = modelOf("too-heavy");
  assert.equal(m.gap, "too_heavy");
  for (const r of Object.values(m.routes)) assert.equal(r.state, "not-counted", r.id);
  const h = SSR();
  assert.match(h.pageTooHeavy, /data-aave-map-gap="too_heavy">This address has too many transactions for one page/);
  assert.match(h.pageUnserved, /data-aave-map-gap="unserved">Rails does not serve this map’s history yet/);
  assert.match(h.pageUnread, /The index did not answer for this address\./);
  assert.doesNotMatch(h.pageUnread, /data-one-map/);
});

test("overview: one zone titled SparkLend, its other reserves in one stub, the Treasury, no Swap adapter", () => {
  const json = fixture("borrower");
  const ctx = ctxOf(json);
  const m = modelOf("borrower");
  const f = SF.sparkRailFamily(ctx.reserves);
  assert.equal(f.id, "spark");
  assert.deepEqual(f.protocol, { icon: "spark", name: "SparkLend" });
  const v = f.view(null, B.railViewStateOf(m, f.groups, f.groupRoutes, []));
  assert.deepEqual(
    v.zones.filter((z) => z.title).map((z) => z.title.text),
    ["SPARKLEND"],
  );
  assert.deepEqual(
    v.bundles.map((b) => b.group),
    ["spark-dai", "spark-weth", "spark-wsteth", "spark-usds"],
  );
  assert.deepEqual(
    v.stubs.map((s) => [s.zone, s.count.text]),
    [["spark", "6 reserves"]],
  );
  assert.ok(v.stations.some((s) => s.id === "treasury"));
  assert.equal(v.router, undefined);
  assert.deepEqual(Object.keys(v.markAnchors), ["zone:spark"]);
  assert.equal(f.keySwatches(null).at(-1).name, "Outside SparkLend");
  assert.equal(m.stations.treasury.blurb.startsWith("SparkLend’s Treasury"), true);
});

test("rendered: the page under the wallet heading, the fixture banner, the zone title, a reserve's map", () => {
  const h = SSR();
  assert.match(h.pageSample, /data-anatomy="O12·spark"/);
  assert.match(h.pageSample, /data-one-fixture="[^"]*"[^>]*>Fixture data: this account is made up/);
  assert.doesNotMatch(h.pageSupplier, /data-one-fixture/);
  assert.match(h.sample, /6 transactions; one can travel several routes\. Open a reserve for its full map\./);
  assert.deepEqual(
    [...h.sample.matchAll(/data-rail-zone-title="([^"]+)"[^>]*>([^<]*)/g)].map((m) => [m[1], m[2]]),
    [["zone:spark", "SPARKLEND"]],
  );
  assert.doesNotMatch(h.sample, /Swap adapter|data-rail-router/);
  assert.match(
    h.sample,
    /<a href="\/ethereum\/spark\/map\/0x9630000000000000000000000000000000000001\?reserve=spark-weth"/,
  );
  const panel = railPanelOf(RAW().reserveSparkWeth);
  const id = panel.match(/<div [^>]*role="dialog"[^>]*aria-labelledby="([^"]+)"/)[1];
  assert.match(panel, new RegExp(`<h2 id="${id}"[^>]*>SparkLend · WETH</h2>`));
  const w = h.reserveSparkWeth;
  for (const l of ["lent-out", "borrowed", "interest", "seized", "fee", "to-treasury"])
    assert.match(w, new RegExp(`data-rail-lane="${l}"`), l);
  assert.doesNotMatch(w, /data-rail-lane="umbrella"|Umbrella/);
  assert.match(w, />SparkLend accounts</);
  assert.match(w, />seized, with a 5% bonus</);
  assert.match(w, />reserve factor 5%</);
  assert.doesNotMatch(Object.values(RAW()).join(""), /Aave/, "no Aave in SparkLend's copy");
});

test("?tx: one transaction's map, the liquidation's routes drawn, marks left to the whole map", () => {
  const json = fixture("borrower");
  const tx = json.rows.find((r) => r.signals.length > 0).tx_hash;
  const m = modelOf("borrower", { tx });
  assert.equal(m.tx.hash, tx);
  assert.equal(m.routes["supply:spark-weth"].state, "used");
  assert.equal(m.routes["supply:spark-wsteth"].state, "faded");
  assert.equal(m.whole.routes["supply:spark-wsteth"].state, "used");
  assert.deepEqual(m.stationMarks, []);
});

test("routes: the map's path, and the position page's trail links it", () => {
  assert.equal(
    R.sparkMapHref("0xABCDEF0000000000000000000000000000000001"),
    "/ethereum/spark/map/0xabcdef0000000000000000000000000000000001",
  );
  const view = readFileSync(path.join(REPO, "app/(app)/ethereum/spark/[wallet]/position-view.tsx"), "utf8");
  assert.match(view, /owner=\{\{ wallet, trail: sparkTrail\(wallet\) \}\}/);
  const trail = readFileSync(path.join(REPO, "components/protocol/spark/spark-trail.tsx"), "utf8");
  assert.match(trail, /title: "SparkLend map",\s+href: sparkMapHref\(w\)/);
  // A DAI reserve keeps its catalog symbol on the map.
  assert.ok(ctxOf(fixture("borrower")).reserves.some((r) => r.address === DAI && r.symbol === "DAI"));
  assert.ok(ctxOf(fixture("delegate")).reserves.some((r) => r.address === USDT && r.key === "spark-usdt"));
});
