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
  reserves: F.aaveRailReserves(
    json._markets,
    A.aaveRailAnswerReserves(answer, (a) => `T${a.slice(2, 6)}`),
    {
      [`core:${WETH}`]: [A.aaveShort(json.footpaths[0].delegate)],
    },
  ),
  emodeLabels: json._markets.emode,
  tokens: json._tokens,
  positionHref: (m) => `/ethereum/aave-v3/${json.address}?market=${m}`,
});
const sample = A.aaveRailAnswer(json);
const model = A.buildAaveRailModel(sample, ctxOf(sample));
const liquidation = json.rows.find((r) => r.signals.length > 0).tx_hash;

let raw = null;
const RAW = () =>
  (raw ??= JSON.parse(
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
// A reserve's render draws the overview with the reserve's map in a panel
// over it (ui-jobs 965); SSR reads the panel's map there (rail-map-panel.mjs).
let ssr = null;
const SSR = () => (ssr ??= railOneMapEach(RAW()));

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
  // A transfer's leg is neither into nor out of Aave (dir "none"); it takes
  // its action's way, so its row reads sent.
  assert.deepEqual(
    model.routes.transfers.sections[0].flows.map((f) => f.way),
    ["to"],
  );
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
  assert.equal(
    v.zones.find((z) => z.id === "outside"),
    undefined,
    "the routes out of Aave stand without a zone",
  );
  assert.equal(
    v.zones.find((z) => z.id === "treasury"),
    undefined,
    "the Treasury stands without a zone",
  );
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
  const groups = F.aaveRailFamily(ctxOf(sample).reserves).groups;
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
  const list = F.aaveRailReserves(json._markets, [{ market: "etherfi", address: odd, symbol: "ODD" }]);
  const etherfi = list.filter((r) => r.market === "etherfi").map((r) => r.key);
  assert.deepEqual(etherfi.slice(-1), ["etherfi-odd"]);
  assert.equal(
    F.aaveRailReserves(json._markets, [{ market: "core", address: WETH, symbol: "WETH" }]).length,
    F.aaveRailReserves(json._markets).length,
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
  assert.match(h.pageTooHeavy, /data-aave-map-gap="too_heavy">This address has too many transactions for one page/);
  // At every width: in the strip, not the corner shown from md up.
  const strip = h.pageTooHeavy.slice(h.pageTooHeavy.indexOf("data-one-strip"));
  assert.match(strip, /^[^]*?data-aave-map-gap="too_heavy"/);
  assert.doesNotMatch(
    h.pageTooHeavy.slice(h.pageTooHeavy.indexOf("data-one-corner"), h.pageTooHeavy.indexOf("data-one-strip")),
    /data-aave-map-gap/,
  );
  // Nothing says "not used" under a gap: the bands' names and words.
  assert.doesNotMatch(h.pageTooHeavy, /not used/);
  assert.match(h.pageTooHeavy, /data-one-band="core"/);
  // Each market's box named, with no E-Mode mark: its setting is unknown.
  for (const name of ["CORE", "PRIME", "ETHERFI"]) assert.match(h.pageTooHeavy, new RegExp(`>${name}<`), name);
  assert.doesNotMatch(h.pageTooHeavy, /E-Mode off/);
  assert.match(h.pageTooHeavy, /, not counted/);
  assert.match(h.pageUnserved, /data-aave-map-gap="unserved">Rails does not serve this map’s history yet/);
  assert.match(h.pageUnread, /The index did not answer for this address\./);
  assert.doesNotMatch(h.pageUnread, /data-one-map/);
});

test("routes out to the left: Other addresses leaves Aave in an arrow; Rewards, As liquidator and Flash loans end in stations, dotted (ui-jobs 967)", () => {
  const h = SSR();
  const stationOf = (id) => {
    const i = h.sample.indexOf(`data-rail-station="${id}"`);
    assert.ok(i > 0, id);
    const g = h.sample.slice(h.sample.lastIndexOf("<g", i), h.sample.indexOf("</g>", i));
    assert.match(g, /aria-haspopup="dialog"/, id);
    return g;
  };
  const arrow = stationOf("transfers");
  assert.match(arrow, /data-rail-arrow-ring=""/);
  assert.doesNotMatch(arrow, /data-rail-ring=/);
  const head = arrow.match(/<path [^>]*data-rail-arrow=""[^>]*>/)?.[0] ?? "";
  assert.match(head, /stroke="var\(--rail-outside\)" stroke-width="7"/);
  assert.doesNotMatch(head, /stroke-dasharray/);
  for (const id of ["rewards", "as-liquidator", "flash-loans"]) {
    const g = stationOf(id);
    assert.match(g, /data-rail-ring=""/, id);
    assert.doesNotMatch(g, /data-rail-arrow/, id);
    // Its line stays dotted: Rails does not count it.
    const t = h.sample.indexOf(`data-rail-route="${id}"`);
    assert.match(h.sample.slice(t, h.sample.indexOf("</g>", t)), /stroke-dasharray="0\.1 8"/, id);
  }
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
  assert.match(h.pageSample, /data-anatomy="O12·aave-v3"/);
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
  // A reserve's box on the overview is the link to its map (ui-jobs 965).
  assert.match(h.sample, /<a href="[^"]*\?reserve=core-weth"[^>]*data-rail-open-market="core-weth"/);
  // The reserve map in its panel over the overview: the panel's head, its
  // stations and flows.
  const overview = railOverviewOf(RAW().reserveCoreWeth);
  assert.match(overview, /data-rail-map="" data-rail-view="overview"/);
  const panel = railPanelOf(RAW().reserveCoreWeth);
  const dialog = panel.match(/<div [^>]*role="dialog"[^>]*>/)[0];
  const id = dialog.match(/aria-labelledby="([^"]+)"/)[1];
  assert.match(panel, new RegExp(`<h2 id="${id}"[^>]*>Core · WETH</h2>`));
  assert.doesNotMatch(RAW().reserveCoreWeth, /back to overview|data-rail-back/);
  const w = h.reserveCoreWeth;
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

test("no direction: a liquidation's legs draw a plain dot, Direction not recorded, and the route keeps one marker", () => {
  const seized = model.routes["supply:core-weth"].sections.find((x) => x.head === "Seized in a liquidation");
  assert.equal(seized.kind, "dot");
  assert.deepEqual(
    seized.flows.map((f) => [f.way, f.words, f.amounts.map((a) => a.asset)]),
    [[undefined, "at the Core WETH supply", ["WETH"]]],
  );
  const repaid = model.routes["borrow:core-usdc"].sections.find((x) => x.head === "Repaid in a liquidation");
  assert.equal(repaid.flows[0].way, undefined, "no arrow on the debt repaid");
  // Both ways and no way on one route: one marker (ui-jobs 961).
  for (const id of ["supply:core-weth", "borrow:core-usdc"]) {
    assert.equal(D.railMarksOf(model.routes[id]).length, 1, id);
    assert.equal(D.railMarksOf(model.routes[id])[0].kind, "both", id);
  }
});

test("figures: the liquidation bonus and the reserve factor from the markets page's roster, words alone without it", () => {
  const h = SSR();
  assert.match(h.reserveCoreWeth, /data-rail-lane="seized"[^]*?>seized, with a 5% bonus</);
  assert.match(h.reserveCoreWeth, />reserve factor 15%</);
  assert.match(h.reserveCoreUsdc, />seized, with a 4.5% bonus</);
  assert.match(model.lanes["seized:core-weth"].note, /with a 5% bonus on top\./);
  assert.match(model.lanes["to-treasury:core-weth"].note, /the reserve factor \(15%\), goes/);
  // No roster: the answer's reserves alone, words without figures.
  const bare = {
    ...ctxOf(sample),
    reserves: F.aaveRailReserves(
      null,
      A.aaveRailAnswerReserves(sample, () => "WETH"),
    ),
  };
  const f = F.aaveRailFamily(bare.reserves);
  const k = bare.reserves.find((r) => r.address === WETH).key;
  const v = f.view(k, { gathered: [], open: false, marks: {} });
  assert.ok(v.lanes.some((l) => l.label === "seized, with a bonus"));
  assert.ok(v.lanes.some((l) => l.label === "reserve factor"));
  assert.equal(bare.reserves.length, 3, "the answer's three reserves");
});

test("collateral: a tick inside WETH's supply, filled while collateral now, an empty ring on wstETH's, switched off; counts on the reserve map alone", () => {
  const m = model.stationMarks.find((x) => x.id === "collateral:core-weth");
  assert.deepEqual(
    [m.station, m.glyph, m.place, m.off, m.changes, m.stateLine, m.overviewCount, m.sections.map((x) => [x.head, x.n])],
    [
      "supply:core-weth",
      "tick",
      "start",
      undefined,
      2,
      "Collateral now",
      false,
      [
        ["Switched on", 1],
        ["Switched off", 1],
      ],
    ],
  );
  const off = model.stationMarks.find((x) => x.id === "collateral:core-wsteth");
  assert.deepEqual(
    [off.glyph, off.place, off.off, off.changes, off.stateLine],
    ["tick", "start", true, 1, "Not collateral now"],
  );
  const h = SSR();
  // Each opens its pop-up on its reserve's map; on the overview the
  // reserve's box is the one control, the mark a drawing (ui-jobs 965).
  assert.match(h.reserveCoreWeth, /aria-label="open collateral, Core · WETH: 2 changes, collateral now"/);
  assert.match(h.reserveCoreWsteth, /aria-label="open collateral, Core · wstETH: 1 change, not collateral now"/);
  assert.match(h.sample, /aria-hidden="true" style="pointer-events:none" data-rail-mark-id="collateral:core-weth"/);
  assert.doesNotMatch(h.sample, /aria-label="open collateral/);
  // A mark's drawing: from its hook to the next mark's, at most 1,500 on.
  const markOf = (html, id) => {
    const i = html.indexOf(`data-rail-mark-id="${id}"`);
    const next = html.indexOf("data-rail-mark-id=", i + 20);
    return html.slice(i, Math.min(next < 0 ? Infinity : next, i + 1500));
  };
  // Filled with the tick while on; the ring alone, no glyph, while off.
  const on = markOf(h.sample, "collateral:core-weth");
  assert.match(on, /data-rail-mark-glyph="tick"/);
  assert.doesNotMatch(on, /data-rail-mark-off/);
  assert.doesNotMatch(on, /data-rail-mark-pill/, "no pill on the overview");
  const ring = markOf(h.sample, "collateral:core-wsteth");
  assert.match(ring, /data-rail-mark-off=""/);
  assert.doesNotMatch(ring, /data-rail-mark-glyph/, "no tick");
  // Inside its supply's start, 14 in from the capsule's left end.
  const f = F.aaveRailFamily(ctxOf(sample).reserves);
  const v = f.view(null, B.railViewStateOf(model, f.groups, f.groupRoutes, false));
  const st = v.stations.find((x) => x.id === "supply:core-weth");
  const [cx] = on
    .match(/<circle cx="([\d.]+)"/)
    .slice(1)
    .map(Number);
  assert.equal(cx, st.at[0] - st.w / 2 + 14);
  const res = h.reserveCoreWeth.slice(h.reserveCoreWeth.indexOf('data-rail-mark-id="collateral:core-weth"'));
  assert.match(res.slice(0, 1500), /data-rail-mark-pill=""/, "its pill on the reserve map");
  // A market whose collateral the answer cannot count: the not-counted mark on each supply used there.
  const blind = A.aaveRailAnswer({
    ...json,
    not_counted: [...json.not_counted, "collateral:core"],
    not_counted_reason: { ...json.not_counted_reason, "collateral:core": "the market's switches pass 1,000 rows" },
  });
  const bm = A.buildAaveRailModel(blind, ctxOf(blind)).stationMarks.filter((x) => x.glyph === "tick");
  assert.deepEqual(
    bm.map((x) => [x.station, x.place, x.notCounted]),
    ["supply:core-weth", "supply:core-wsteth", "supply:core-usdc"].map((s) => [
      s,
      "start",
      "Not counted: the market's switches pass 1,000 rows.",
    ]),
  );
});

test("receipts on the collateral and E-Mode states (ui-jobs 969): the latest switch's block and tx; an answer without them says the block it is read through", () => {
  const tick = model.stationMarks.find((x) => x.id === "collateral:core-weth");
  assert.deepEqual(
    tick.stateReceipts.map((r) => r.text),
    ["Collateral now"],
  );
  const r0 = tick.stateReceipts[0].receipt;
  assert.equal(r0.source, undefined);
  assert.match(
    r0.summary,
    /^Collateral now — whether this address’s WETH supply counts as collateral, from its latest collateral switch, read through block [\d,]+\.$/,
  );
  assert.equal(r0.via, "ReserveUsedAsCollateralEnabled log · reserve, user");
  const TX = "0x" + "ab".repeat(32);
  const withAt = A.aaveRailAnswer({
    ...json,
    marks: {
      collateral: json.marks.collateral.map((c) => ({ ...c, set_block: "24400000", set_tx: TX })),
      emode: json.marks.emode.map((e) => ({ ...e, set_block: "24300000", set_tx: TX })),
    },
  });
  const m2 = A.buildAaveRailModel(withAt, ctxOf(withAt));
  const r1 = m2.stationMarks.find((x) => x.id === "collateral:core-weth").stateReceipts[0].receipt;
  assert.deepEqual(r1.source, { block: "24400000", txHash: TX });
  assert.match(r1.summary, /from its latest collateral switch\.$/);
  const bolt = m2.stationMarks.find((x) => x.id === "emode:core");
  assert.deepEqual(
    [bolt.stateReceipts[0].text, bolt.stateReceipts[0].receipt.via, bolt.stateReceipts[0].receipt.source],
    ["E-Mode off", "UserEModeSet log · categoryId", { block: "24300000", txHash: TX }],
  );
  // The allowance mark carries none.
  assert.ok(m2.stationMarks.filter((x) => x.glyph === "key").every((x) => x.stateReceipts === undefined));
});

test("E-Mode: a bolt at Core's title, off with 2 switches; Prime's not counted with the answer's reason", () => {
  const core = model.stationMarks.find((x) => x.id === "emode:core");
  assert.deepEqual([core.station, core.glyph, core.changes, core.stateLine], ["zone:core", "bolt", 2, "E-Mode off"]);
  const prime = model.stationMarks.find((x) => x.id === "emode:prime");
  assert.equal(prime.notCounted, "Not counted: the market's eMode switches pass 1,000 rows.");
  assert.equal(
    model.stationMarks.some((x) => x.id === "emode:etherfi"),
    false,
    "no switch, no mark",
  );
  // A category on: its label from the roster, else its number.
  const on = (n) =>
    A.buildAaveRailModel(
      A.aaveRailAnswer({
        ...json,
        marks: { ...json.marks, emode: [{ market: "core", category_now: n, switches: 1 }] },
      }),
      ctxOf(sample),
    ).stationMarks.find((x) => x.id === "emode:core").stateLine;
  assert.equal(on(1), "E-Mode: ETH correlated");
  assert.equal(on(9), "E-Mode: category 9");
  const h = SSR();
  assert.match(h.sample, /aria-label="open E-Mode in Core: 2 changes, E-Mode off"/);
  assert.match(
    h.sample,
    /data-rail-mark-id="emode:prime"[^>]*data-rail-station-mark="setting" data-rail-state="not-counted"/,
  );
  // Marks count the whole history: none on one transaction's map.
  assert.deepEqual(A.buildAaveRailModel(sample, ctxOf(sample), { tx: liquidation }).stationMarks, []);
});

test("footpath: the delegate's borrows on WETH debt, an allowance mark with its badge on the debt, a footpath and pop-up on the reserve map", () => {
  const [f] = model.footpaths;
  assert.deepEqual(
    [f.id, f.station, f.third, f.name, f.words],
    [
      "delegate:core-weth",
      "debt:core-weth",
      "delegate",
      "Delegate 0x51d6…b4c5",
      "This address let 0x51d6…b4c5 borrow WETH against its collateral. The debt is this address’s.",
    ],
  );
  assert.deepEqual(
    f.sections.map((x) => [x.head, x.n, x.flows.map((g) => [g.words, g.amounts[0].text, g.amounts[0].asset])]),
    [["Borrowed by the delegate", 2, [["debt added, sent to 0x51d6…b4c5", "1.10", "WETH"]]]],
  );
  assert.equal(f.notCounted, A.AAVE_ALLOWANCE_NOT_COUNTED);
  // The allowance mark: a key inside the debt's end, the delegate's badge,
  // its borrows counted and the allowance's line.
  const k = model.stationMarks.find((x) => x.id === "allowance:core-weth");
  assert.deepEqual(
    [k.station, k.glyph, k.place, k.party, k.changes, k.overviewCount, k.note, k.notCounted],
    ["debt:core-weth", "key", "end", "delegate:core-weth", 2, false, A.AAVE_ALLOWANCE_NOT_COUNTED, undefined],
  );
  assert.deepEqual(
    k.sections.map((x) => [x.head, x.n]),
    [["Borrowed by the delegate", 2]],
  );
  const h = SSR();
  // On the overview it stands for the footpath's mark.
  assert.doesNotMatch(h.sample, /data-rail-footpath-mark=/);
  const mark = h.sample.slice(h.sample.indexOf('data-rail-mark-id="allowance:core-weth"'));
  assert.match(mark.slice(0, 1500), /data-rail-mark-glyph="key"[^]*data-rail-mark-party=""/);
  assert.doesNotMatch(h.sample, /aria-label="open allowance/, "a drawing inside the reserve's box");
  // The key's badge line names what the party can do, and where its footpath is.
  assert.deepEqual(F.aaveRailFamily([]).words.keyParty, {
    badge: "Person badge: another party borrowed on this address’s credit",
    where: "the delegate’s line is on the reserve map",
  });
  assert.match(
    h.reserveCoreWeth,
    /aria-label="open allowance, Core · WETH: 2 borrows by the delegate; This address let 0x51d6…b4c5 borrow WETH against its collateral\. The debt is this address’s\."/,
  );
  const f0 = F.aaveRailFamily(ctxOf(sample).reserves);
  const v = f0.view(null, B.railViewStateOf(model, f0.groups, f0.groupRoutes, false));
  const debt = v.stations.find((x) => x.id === "debt:core-weth");
  assert.deepEqual(S.railStationMarkAt(debt, "end"), [debt.at[0] + debt.w / 2 - 14, debt.at[1]]);
  // On the reserve map, the mark with its count, the footpath and the delegate.
  const res = h.reserveCoreWeth.slice(h.reserveCoreWeth.indexOf('data-rail-mark-id="allowance:core-weth"'));
  assert.match(res.slice(0, res.indexOf('role="button"')), /data-rail-mark-pill=""/);
  assert.match(h.reserveCoreWeth, /data-rail-footpath="delegate"/);
  assert.match(h.reserveCoreWeth, /data-rail-station="delegate"[^]*?>Delegate 0x51d6…b4c5</);
  assert.doesNotMatch(h.reserveCoreUsdc, /data-rail-footpath=/, "USDC's debt has no delegate");
  // One transaction's map keeps it only where the transaction is the delegate's.
  assert.equal(A.buildAaveRailModel(sample, ctxOf(sample), { tx: liquidation }).footpaths.length, 0);
  const dTx = json.rows.find((r) => r.footpath).tx_hash;
  // On it, one borrow: the row carries no route, so no figure, and the
  // whole history's sum stays off the transaction's map.
  const one = A.buildAaveRailModel(sample, ctxOf(sample), { tx: dTx }).footpaths[0].sections[0];
  assert.deepEqual([one.n, one.flows], [1, []]);
  // Each figure carries its receipt: the answer's footpaths.amount_raw over
  // the delegate's borrows, with no block (the read has no block bound).
  const rc = f.sections[0].flows[0].amounts[0].receipt;
  assert.deepEqual(
    [rc.kind, rc.via, rc.rows, rc.source?.block],
    ["chain-derived", "GET /api/aave-v3/rail/<address> · footpaths.amount_raw", 2, undefined],
  );
  assert.match(rc.summary, /^Borrowed by the delegate — /);
});
