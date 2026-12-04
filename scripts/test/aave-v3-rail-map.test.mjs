// The Aave V3 rail map (ui-jobs 963), on the fixtures built to the answer's
// contract (scripts/fixtures/aave-v3-rail-map/, SYNTHETIC): the adapter and
// the counts, each route's pop-up sections by action, the flows a delegate's
// borrow and a liquidation touch, one stub per market under a titled zone,
// the Swap adapter not counted, the gaps, and the page rendered on the
// server. The shared rules (contrast, collisions, the one route-state rule)
// run on the family from scripts/test/rail-map.test.mjs's FAMILIES.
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
const A = await import("../../lib/aave-v3/rail-map.ts");
const F = await import("../../lib/aave-v3/rail-map-family.ts");
const B = await import("../../lib/shared/rail-map/build.ts");
const S = await import("../../lib/shared/rail-map/layout.ts");
const D = await import("../../lib/shared/rail-map/decision.ts");
const { LIQUITY_V2_RAIL_CONFIG } = await import("../../lib/liquity-v2/rail-map.ts");

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/aave-v3-rail-map/${name}.json`, import.meta.url), "utf8"));
const json = fixture("sample");
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const ctxOf = (answer) => ({
  reserves: F.aaveRailReserves(A.aaveRailAnswerReserves(answer, (a) => `T${a.slice(2, 6)}`)),
  tokens: json._tokens,
  positionHref: (m) => `/ethereum/aave-v3/${json.address}?market=${m}`,
});
const sample = A.aaveRailAnswer(json);
const model = A.buildAaveRailModel(sample, ctxOf(sample));
const liquidation = json.rows.find((r) => r.signals.length > 0).tx_hash;

let ssr = null;
const SSR = () =>
  (ssr ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/aave-v3-rail-map.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ),
  ));

test("counts: the mock's sample, each route's transactions and its one marker", () => {
  assert.equal(model.gap, null);
  assert.equal(model.partial, null);
  // 21 rows: the delegate's two borrows count as the address's transactions.
  assert.equal(model.total, 21);
  const r = (id) => model.routes[id];
  assert.equal(r("supply:core-weth").txs.length, 9);
  assert.deepEqual(D.railMarksOf(r("supply:core-weth")), [{ kind: "both", n: 9 }]);
  assert.equal(r("borrow:core-usdc").txs.length, 8);
  assert.deepEqual(D.railMarksOf(r("borrow:core-usdc")), [{ kind: "both", n: 8 }]);
  assert.deepEqual(D.railMarksOf(r("supply:core-wsteth")), [{ kind: "to", n: 2 }]);
  assert.deepEqual(D.railMarksOf(r("transfers")), [{ kind: "to", n: 1 }]);
  // The owner's WETH Borrow stays untouched: the delegate borrowed on its debt.
  assert.equal(r("borrow:core-weth").state, "untouched");
  // Prime and EtherFi unused; the table's routes not counted.
  assert.equal(r("supply:prime-weth").state, "untouched");
  for (const k of ["rewards", "as-liquidator", "flash-loans"]) assert.equal(r(k).state, "not-counted", k);
  // The answer's route ids agree with its totals and ways.
  for (const [id, n] of Object.entries(json.route_totals)) {
    const ref = A.aaveRouteRef(id);
    const key =
      ref.kind === "transfers"
        ? "transfers"
        : `${ref.kind}:${ref.market}-${ref.reserve === WETH ? "weth" : ref.reserve === USDC ? "usdc" : "wsteth"}`;
    assert.equal(r(key).txs.length, n, id);
  }
});

test("sections: each route's pop-up by action, amounts in rows, no explorer link", () => {
  const sec = (id) => model.routes[id].sections.map((x) => [x.head, x.n, x.kind]);
  assert.deepEqual(sec("supply:core-weth"), [
    ["Supplied", 5, "to"],
    ["Withdrawn", 3, "from"],
    ["Seized in a liquidation", 1, "dot"],
  ]);
  assert.deepEqual(sec("borrow:core-usdc"), [
    ["Borrowed", 4, "from"],
    ["Repaid", 3, "to"],
    ["Repaid in a liquidation", 1, "dot"],
  ]);
  assert.deepEqual(sec("transfers"), [["Sent to another address", 1, "to"]]);
  // A repay with aTokens: the USDC supply's value went to its debt.
  assert.deepEqual(sec("supply:core-usdc"), [["Used to repay", 1, "dot"]]);
  // Supplied's amounts: 12 WETH sent, in the panel's compact figures.
  const supplied = model.routes["supply:core-weth"].sections[0].flows;
  assert.deepEqual(
    supplied.map((f) => [f.way, f.amounts.map((a) => [a.asset, a.text])]),
    [["to", [["WETH", "12.00"]]]],
  );
  // Borrowed's USDC, at its 6 decimals.
  assert.equal(model.routes["borrow:core-usdc"].sections[0].flows[0].amounts[0].text, "7.0K");
  for (const r of Object.values(model.routes)) for (const p of r.places) assert.doesNotMatch(p.href, /etherscan/);
  // The marker's words name the liquidation it holds with no way.
  assert.deepEqual(D.railRouteMarkWords(model.routes["supply:core-weth"].marks, "the WETH supply"), [
    "8 to and from the WETH supply",
    "1 liquidation",
  ]);
});

test("sections: a repay with aTokens, bad debt written off, and the order whatever comes first", () => {
  const act = (kind, way, action) =>
    A.aaveRailAct({ kind, way, legs: [{ action, reserve: WETH, raw: "1", dir: "none" }] });
  assert.equal(act("supply", "none", "repay_with_atokens").head, "Used to repay");
  assert.equal(act("supply", "none", "liquidation_collateral").head, "Seized in a liquidation");
  assert.equal(act("borrow", "none", "bad_debt").head, "Bad debt written off");
  assert.equal(act("borrow", "none", "liquidation_repay").head, "Repaid in a liquidation");
  // Used to repay sits after Withdrawn and before Seized.
  const rows = [
    { id: "s", hash: `0x${"a1".repeat(32)}`, action: "liquidation_collateral" },
    { id: "r", hash: `0x${"a2".repeat(32)}`, action: "repay_with_atokens" },
  ].map((x, i) => ({
    tx_hash: x.hash,
    block_number: String(100 - i),
    block_timestamp: "2026-11-01T00:00:00Z",
    transaction_index: 0,
    routes: [
      {
        id: `supply:core:${WETH}`,
        way: "none",
        legs: [{ action: x.action, reserve: WETH, amount_raw: "1000000000000000000", dir: "none" }],
      },
    ],
    signals: [],
    footpath: null,
  }));
  const a = A.aaveRailAnswer({ ...json, footpaths: [], total_rows: 2, rows });
  const m = A.buildAaveRailModel(a, ctxOf(a));
  assert.deepEqual(
    m.routes["supply:core-weth"].sections.map((x) => x.head),
    ["Used to repay", "Seized in a liquidation"],
  );
});

test("flows: a delegate's borrow lights the debt's flows, a liquidation the seizure and fee", () => {
  const t = (k) => model.lanes[k]?.touched;
  assert.ok(model.signals.includes("debt:core-weth"));
  assert.equal(t("borrowed:core-weth"), true);
  assert.equal(t("to-treasury:core-weth"), true);
  assert.equal(t("reserve-factor:core-weth"), true);
  assert.equal(t("reserve-factor"), true);
  assert.match(model.lanes["borrowed:core-weth"].part, /A delegate borrowed WETH on this address’s debt\./);
  assert.equal(t("lent-out:core-weth"), true);
  assert.equal(t("interest:core-weth"), true);
  assert.equal(t("seized:core-weth"), true);
  assert.equal(t("fee:core-usdc"), true);
  assert.equal(t("umbrella:core-weth"), false);
  // The repay with aTokens used the USDC supply.
  assert.equal(t("lent-out:core-usdc"), true);
  assert.equal(t("seized:core-wsteth"), false);
  assert.equal(t("borrowed:core-wsteth"), false);
  // No word on any flow says the address left a route it can't see unused.
  for (const l of Object.values(model.lanes)) assert.doesNotMatch(l.part, /did not use/);
});

test("overview: one stub per market under its titled zone, the Treasury, the Swap adapter parked and not counted", () => {
  const f = F.aaveRailFamily(ctxOf(sample).reserves);
  const v = f.view(null, B.railViewStateOf(model, f.groups, f.groupRoutes, []));
  assert.deepEqual(
    v.bundles.map((b) => b.group),
    ["core-weth", "core-wsteth", "core-usdc"],
  );
  assert.deepEqual(
    v.stubs.map((s) => [s.zone, s.count.text, s.text.split(" and ")[1]]),
    [
      ["core", "46 reserves", "44 others"],
      ["prime", "9 reserves", "7 others"],
      ["etherfi", "4 reserves", "2 others"],
    ],
  );
  assert.equal(v.stubs[0].text, "WBTC, DAI and 44 others");
  assert.deepEqual(
    v.zones.filter((z) => z.title).map((z) => z.title.text),
    ["CORE", "PRIME", "ETHERFI"],
  );
  assert.equal(v.zones.find((z) => z.id === "outside").title, undefined, "Outside Aave untitled");
  assert.equal(v.zones.find((z) => z.id === "treasury").title, undefined, "the Treasury's zone untitled");
  // Each market's title point anchors phase 2's market-wide mark.
  assert.deepEqual(Object.keys(v.markAnchors), ["zone:core", "zone:prime", "zone:etherfi"]);
  // Opening Prime's stub opens Prime alone.
  const o = f.view(null, B.railViewStateOf(model, f.groups, f.groupRoutes, ["prime"]));
  assert.equal(o.bundles.length, 3 + 9);
  assert.deepEqual(
    o.stubs.map((s) => [s.zone, s.open]),
    [
      ["core", false],
      ["prime", true],
      ["etherfi", false],
    ],
  );
  // The reserve factor runs from each drawn debt to the Treasury.
  assert.deepEqual(
    v.lanes.map((l) => l.id).filter((id) => id.startsWith("reserve-factor:")),
    ["reserve-factor:core-weth", "reserve-factor:core-wsteth", "reserve-factor:core-usdc"],
  );
  assert.ok(v.stations.some((s) => s.id === "treasury"));
  // The Swap adapter: parked bottom-left, with no count and its reason.
  assert.ok(v.router && v.router.parked[1] > v.size.h - 40);
  assert.deepEqual([model.router.count, model.router.notCounted], [0, F.AAVE_SWAP_ADAPTER_NOT_COUNTED]);
});

test("colours: a reserve's colour is its asset's in every market, Liquity V2's where it set one", () => {
  const groups = F.AAVE_V3_RAIL.groups;
  const g = (k) => groups.find((x) => x.key === k).colour;
  assert.deepEqual(g("prime-weth"), g("core-weth"));
  assert.deepEqual(g("prime-wsteth"), g("core-wsteth"));
  const lq = Object.fromEntries(LIQUITY_V2_RAIL_CONFIG.branches.map((b) => [b.key, b.colour.light]));
  assert.equal(g("core-weth").light, lq.weth);
  assert.equal(g("core-wsteth").light, lq.wsteth);
  assert.equal(g("core-reth").light, lq.reth);
  assert.equal(g("core-usdc").light, "#6950A1");
  // Group keys are custom-property names.
  for (const x of groups) assert.match(x.key, /^(core|prime|etherfi)-[a-z0-9-]+$/, x.key);
  assert.equal(new Set(groups.map((x) => x.key)).size, groups.length, "keys apart");
});

test("reserves: a reserve the answer names that the seed does not hold joins its market", () => {
  const odd = "0x1111111111111111111111111111111111111111";
  const list = F.aaveRailReserves([{ market: "etherfi", address: odd, symbol: "ODD" }]);
  const etherfi = list.filter((r) => r.market === "etherfi").map((r) => r.key);
  assert.deepEqual(etherfi.slice(-1), ["etherfi-odd"]);
  assert.equal(
    F.aaveRailReserves([{ market: "core", address: WETH, symbol: "WETH" }]).length,
    F.aaveRailReserves().length,
  );
});

test("gaps: too heavy and not served count nothing and say why; the index unread says so", () => {
  for (const [a, gap] of [
    [A.aaveRailAnswer(fixture("too-heavy")), "too_heavy"],
    [A.AAVE_RAIL_UNSERVED, "unserved"],
  ]) {
    const m = A.buildAaveRailModel(a, ctxOf(a));
    assert.equal(m.gap, gap);
    for (const r of Object.values(m.routes)) assert.equal(r.state, "not-counted", `${gap} ${r.id}`);
    for (const l of Object.values(m.lanes)) assert.equal(l.touched, null);
  }
  const h = SSR();
  assert.match(h.tooHeavy, /data-aave-map-gap="too_heavy">This address has too many transactions for one page/);
  assert.match(h.unserved, /data-aave-map-gap="unserved">Rails does not serve this map’s history yet/);
  assert.match(h.unread, /The index did not answer for this address\./);
  assert.doesNotMatch(h.unread, /data-rail-map/);
});

test("?tx: one transaction's map, with the whole map under its sheet from the rows or the totals", () => {
  const m = A.buildAaveRailModel(sample, ctxOf(sample), { tx: liquidation });
  assert.equal(m.tx.hash, liquidation);
  assert.equal(m.routes["supply:core-weth"].state, "used");
  assert.equal(m.routes["supply:core-wsteth"].state, "faded");
  assert.equal(m.whole.routes["supply:core-wsteth"].state, "used");
  // The route's own `?tx=` answer: the whole map from its totals.
  const one = A.aaveRailAnswer(A.aaveRailTxJson(json, liquidation));
  const t = A.buildAaveRailModel(one, ctxOf(one), { tx: liquidation });
  assert.equal(t.whole.routes["supply:core-wsteth"].state, "used");
  assert.equal(t.whole.lanes["borrowed:core-weth"].touched, true, "the delegate's footpath");
  // A delegate's transaction touches the WETH debt's flows alone.
  const dTx = json.rows.find((r) => r.footpath).tx_hash;
  const d = A.buildAaveRailModel(sample, ctxOf(sample), { tx: dTx });
  assert.equal(d.lanes["borrowed:core-weth"].touched, true);
  assert.equal(d.lanes["borrowed:core-usdc"].touched, false);
});

test("rendered: the page under the wallet heading, the count line, the zone titles, a reserve's map", () => {
  const h = SSR();
  assert.match(h.sample, /data-anatomy="O12·aave-v3"/);
  assert.match(h.sample, /21 transactions; one can travel several routes\. Open a reserve for its full map\./);
  assert.deepEqual(
    [...h.sample.matchAll(/data-rail-zone-title="([^"]+)"[^>]*>([^<]*)/g)].map((m) => [m[1], m[2]]),
    [
      ["zone:core", "CORE"],
      ["zone:prime", "PRIME"],
      ["zone:etherfi", "ETHERFI"],
    ],
  );
  assert.equal([...h.sample.matchAll(/data-rail-stub-zone="/g)].length, 3, "one stub per market");
  assert.match(h.sample, /aria-label="open Core, 46 reserves: WBTC, DAI, /);
  assert.match(h.sample, /aria-label="Swap adapter: not counted"/);
  assert.match(h.sample, /data-rail-router-count="0"/);
  // The reserve map: its heading, back link, stations and flows.
  const w = h.reserveCoreWeth;
  assert.match(w, /<h3[^>]*>Core · WETH<\/h3>/);
  assert.match(w, /◂ back to overview/);
  for (const s of ["supply", "debt", "reserve", "liquidators"])
    assert.match(w, new RegExp(`data-rail-station="${s}"`), s);
  assert.match(w, />shared by all</);
  assert.match(w, />Core accounts</);
  for (const l of ["lent-out", "borrowed", "interest", "seized", "fee", "to-treasury", "umbrella"])
    assert.match(w, new RegExp(`data-rail-lane="${l}"`), l);
  assert.match(w, />Treasury ▸</);
  assert.match(w, />◂ Umbrella</);
  // The Borrow route untouched; its debt's borrowed flow touched by the delegate.
  assert.match(w, /data-rail-route="borrow:core-weth" data-rail-state="untouched"/);
  assert.match(w, /data-rail-lane="borrowed" data-rail-touched=""/);
});
