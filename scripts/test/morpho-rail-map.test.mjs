// The Morpho rail map (ui-jobs 963), on the fixtures built to the answer's
// contract (scripts/fixtures/morpho-rail-map/, SYNTHETIC): the adapter and
// the counts, a zone per market the address used and none for a market it
// only liquidated in, each route's pop-up sections by action, a liquidation
// with bad debt, an authorized account's footpath and its mark, a vault's
// zone from the fixtures alone, the gaps, one transaction's map, Lido Lend's
// slots, and the page rendered on the server. The shared rules run on the
// family from scripts/test/rail-map.test.mjs's FAMILIES.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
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
const M = await import("../../lib/morpho/rail-map.ts");
const MA = await import("../../lib/morpho/rail-map-answer.ts");
const MF = await import("../../lib/morpho/rail-map-family.ts");
const L = await import("../../lib/morpho/rail-map-layout.ts");
const B = await import("../../lib/shared/rail-map/build.ts");
const D = await import("../../lib/shared/rail-map/decision.ts");

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/morpho-rail-map/${name}.json`, import.meta.url), "utf8"));
const json = fixture("borrower");
const M1 = json.markets[0].id;
const M2 = json.markets[1].id;
const ctxOf = (answer, address = json.address) => ({
  groups: M.morphoRailGroups(answer),
  positionHref: (id) => `/ethereum/morpho/${id}-${address}`,
  vaultHref: (v) => `/ethereum/morpho/vaults/${v}/${address}`,
});
const build = (raw, tx) => {
  const a = MA.morphoRailAnswer(raw);
  return M.buildMorphoRailModel(a, ctxOf(a, raw.address), { tx });
};
const model = build(json);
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
        "scripts/test/morpho-rail-map.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ),
  ));
let ssr = null;
const SSR = () => (ssr ??= railOneMapEach(RAW()));

test("adapter: the server's shape, its markets' symbols and LLTV, its routes, signals, footpaths and positions", () => {
  const a = MA.morphoRailAnswer(json);
  assert.equal(a.status, "ok");
  assert.deepEqual(
    a.markets.map((m) => [m.collateralSymbol, m.loanSymbol, m.lltv, m.loanDecimals]),
    [
      ["wstETH", "USDC", 0.86, 6],
      ["WBTC", "USDC", 0.86, 6],
    ],
  );
  assert.deepEqual(MA.morphoRouteRef(`liquidator:${M1}`), { kind: "liquidator", on: M1 });
  assert.equal(MA.morphoRouteRef(`supply:0x1234`), null, "a market id is 32 bytes");
  assert.deepEqual(MA.morphoSignalRef(`bad_debt:${M1}`), { name: "bad_debt", market: M1 });
  assert.deepEqual(
    a.footpaths.map((f) => [f.market, f.route, f.actions, f.raw]),
    [[M2, "borrow", 2, "15000000000"]],
  );
  assert.deepEqual(a.notCounted, ["flash-loans", "authorizations", "vaults"]);
  assert.match(a.footpathNote, /^A footpath is a borrow or withdrawal/);
  // `positions` carries the server's assets; the web does no share math.
  const p = MA.morphoRailAnswer({
    ...json,
    positions: [
      {
        market: M2,
        collateral_raw: "200000000",
        supply_shares_raw: "0",
        borrow_shares_raw: "45000000000000000",
        supply_assets_raw: "0",
        borrow_assets_raw: "45000123456",
        total_supply_assets: "1",
        total_supply_shares: "1",
        total_borrow_assets: "1",
        total_borrow_shares: "1",
        block: "23950021",
      },
    ],
  }).positions;
  assert.deepEqual(p, [
    {
      market: M2,
      collateralRaw: BigInt(200000000),
      supplyAssets: BigInt(0),
      borrowAssets: BigInt(45000123456),
      block: "23950021",
    },
  ]);
});

test("groups: a titled zone per market used, keyed by its symbols and LLTV, its delegate from the debt", () => {
  const groups = M.morphoRailGroups(MA.morphoRailAnswer(json));
  assert.deepEqual(
    groups.map((g) => [g.kind, g.key, g.title]),
    [
      ["market", "wsteth-usdc-86", "wstETH / USDC · 86%"],
      ["market", "wbtc-usdc-86", "WBTC / USDC · 86%"],
    ],
  );
  assert.deepEqual(groups[1].delegates, { names: ["0xde1e…0963"], from: "debt" });
  assert.equal(groups[0].delegates, undefined);
  // Group keys are custom-property names.
  for (const g of groups) assert.match(g.key, /^[a-z0-9-]+$/);
  // A market the address only liquidated in is not drawn.
  const v = MA.morphoRailAnswer(fixture("vault"));
  assert.equal(v.markets.length, 1);
  assert.deepEqual(
    M.morphoRailGroups(v).map((g) => g.key),
    ["vault-steakusdc"],
  );
});

test("counts: each route's transactions and its one marker; a delegate's borrows count in the total", () => {
  assert.equal(model.gap, null);
  // 9 rows of the address's own and 2 by the delegate.
  assert.equal(model.total, 11);
  const r = (id) => model.routes[id];
  assert.equal(r("borrow:wsteth-usdc-86").txs.length, 4);
  assert.equal(r("collateral:wsteth-usdc-86").txs.length, 3);
  assert.equal(r("supply:wsteth-usdc-86").state, "untouched");
  assert.deepEqual(D.railMarksOf(r("borrow:wbtc-usdc-86")), [{ kind: "both", n: 2 }]);
  assert.equal(r("as-liquidator").state, "untouched");
  assert.equal(r("flash-loans").state, "not-counted");
  assert.equal(r("transfers"), undefined, "no vault, no Other addresses");
  for (const [id, n] of Object.entries(json.route_totals)) {
    const ref = MA.morphoRouteRef(id);
    const key = ref.on === M1 ? "wsteth-usdc-86" : "wbtc-usdc-86";
    assert.equal(r(`${ref.kind}:${key}`).txs.length, n, id);
  }
  // No word on any flow says the address left a route it can't see unused.
  for (const l of Object.values(model.lanes)) assert.doesNotMatch(l.part, /did not use/);
});

test("sections: each route's pop-up by action, a liquidation with bad debt, amounts in rows", () => {
  const sec = (id) => model.routes[id].sections.map((x) => [x.head, x.n, x.kind]);
  assert.deepEqual(sec("borrow:wsteth-usdc-86"), [
    ["Borrowed", 2, "from"],
    ["Repaid", 1, "to"],
    ["Bad debt written off", 1, "dot"],
  ]);
  assert.deepEqual(sec("collateral:wsteth-usdc-86"), [
    ["Supplied as collateral", 1, "to"],
    ["Withdrawn", 1, "from"],
    ["Seized in a liquidation", 1, "dot"],
  ]);
  const borrowed = model.routes["borrow:wsteth-usdc-86"].sections[0].flows;
  assert.deepEqual(
    borrowed.map((f) => [f.way, f.amounts.map((a) => [a.asset, a.text])]),
    [["from", [["USDC", "28.0K"]]]],
  );
  // The liquidation's legs carry no way: a plain dot, at the debt.
  const bad = model.routes["borrow:wsteth-usdc-86"].sections[2].flows;
  assert.deepEqual(
    bad.map((f) => [f.way, f.words, f.amounts.map((a) => a.text)]),
    [[undefined, "at the USDC debt in wstETH / USDC · 86%", ["23.0K"]]],
  );
  for (const r of Object.values(model.routes)) for (const p of r.places) assert.doesNotMatch(p.href, /etherscan/);
  assert.deepEqual(model.routes["borrow:wsteth-usdc-86"].places, [
    { label: "wstETH / USDC · 86% position", href: `/ethereum/morpho/${M1}-${json.address}` },
  ]);
});

test("flows: the liquidation lights the seizure, the repayment and bad debt; the delegate's borrow the debt's", () => {
  const t = (k) => model.lanes[k]?.touched;
  assert.equal(t("seized:wsteth-usdc-86"), true);
  assert.equal(t("repaid:wsteth-usdc-86"), true);
  assert.equal(t("bad-debt:wsteth-usdc-86"), true);
  assert.equal(t("lent-out:wsteth-usdc-86"), false);
  assert.equal(t("borrowed:wbtc-usdc-86"), true);
  assert.match(model.lanes["borrowed:wbtc-usdc-86"].part, /A delegate borrowed USDC on this address’s position\./);
  assert.equal(t("seized:wbtc-usdc-86"), false);
  // The bonus from the LLTV: 1 / (0.3 × 0.86 + 0.7) − 1.
  assert.equal(L.morphoPercent(L.morphoLiquidationBonus(0.86)), "4.38%");
  assert.equal(L.morphoPercent(L.morphoLiquidationBonus(0.385)), "15%", "capped at 1.15");
});

test("footpath: the delegate's borrows, an authorization mark with its badge on the debt, a footpath on the market map", () => {
  const [f] = model.footpaths;
  assert.deepEqual(
    [f.id, f.station, f.third, f.name, f.notCounted],
    [
      "delegate:wbtc-usdc-86",
      "debt:wbtc-usdc-86",
      "delegate",
      "Delegate 0xde1e…0963",
      M.MORPHO_AUTHORIZATION_NOT_COUNTED,
    ],
  );
  assert.deepEqual(
    f.sections.map((x) => [x.head, x.n, x.flows.map((g) => [g.words, g.amounts[0].text])]),
    [
      [
        "Borrowed by the delegate",
        2,
        [
          ["debt added", "15.0K"],
          ["sent to 0xde1e…0963", "15.0K"],
        ],
      ],
    ],
  );
  const k = model.stationMarks.find((x) => x.id === "authorization:wbtc-usdc-86");
  assert.deepEqual(
    [k.station, k.glyph, k.place, k.party, k.changes, k.overviewCount],
    ["debt:wbtc-usdc-86", "key", "end", "delegate:wbtc-usdc-86", 2, false],
  );
  const h = SSR();
  const mark = h.borrower.slice(h.borrower.indexOf('data-rail-mark-id="authorization:wbtc-usdc-86"'));
  assert.match(mark.slice(0, 1500), /data-rail-mark-glyph="key"[^]*data-rail-mark-party=""/);
  assert.match(h.marketWbtc, /data-rail-footpath="delegate"/);
  assert.match(h.marketWbtc, /data-rail-station="delegate"[^]*?>Delegate 0xde1e…0963</);
  assert.doesNotMatch(h.marketWsteth, /data-rail-footpath=/, "no delegate on wstETH / USDC");
  // One transaction's map keeps it only where the transaction is the delegate's.
  assert.equal(build(json, liquidation).footpaths.length, 0);
  const dTx = json.rows.find((r) => r.footpath).tx_hash;
  const one = build(json, dTx).footpaths[0].sections[0];
  assert.deepEqual([one.n, one.flows], [1, []]);
  const rc = f.sections[0].flows[0].amounts[0].receipt;
  assert.deepEqual(
    [rc.via, rc.rows, rc.source?.block],
    ["GET /api/morpho/rail/<address> · footpaths.amount_raw", 2, undefined],
  );
});

test("supplier: Supply alone in its two markets, Borrow and Collateral not touched", () => {
  const m = build(fixture("supplier"));
  assert.equal(m.total, 4);
  assert.deepEqual(
    m.routes["supply:wsteth-usdc-86"].sections.map((x) => [x.head, x.n]),
    [
      ["Supplied", 2],
      ["Withdrawn", 1],
    ],
  );
  assert.equal(m.routes["supply:cbbtc-usdc-86"].txs.length, 1);
  for (const id of ["borrow:wsteth-usdc-86", "collateral:cbbtc-usdc-86"]) assert.equal(m.routes[id].state, "untouched");
  assert.equal(m.lanes["lent-out:cbbtc-usdc-86"].touched, true);
  assert.equal(m.footpaths.length, 0);
});

test("vault: a zone of its own from the fixtures, Deposit and Withdraw, Other addresses an arrow; As liquidator counted", () => {
  const v = fixture("vault");
  const m = build(v);
  assert.deepEqual(
    m.routes["deposit:vault-steakusdc"].sections.map((x) => [x.head, x.n, x.kind]),
    [["Deposited", 2, "to"]],
  );
  assert.equal(m.routes["withdraw:vault-steakusdc"].txs.length, 1);
  assert.equal(m.routes.transfers.state, "not-counted");
  assert.deepEqual(
    m.routes["as-liquidator"].sections.map((x) => [x.head, x.n, x.kind]),
    [["Liquidated another account", 1, "dot"]],
  );
  assert.deepEqual(
    m.routes["as-liquidator"].sections[0].flows.map((f) => [f.way, f.amounts.map((a) => [a.asset, a.text])]),
    [
      ["to", [["WETH", "4.00"]]],
      ["from", [["wstETH", "3.53"]]],
    ],
  );
  // The server's answer today: vault routes not counted, with its reason.
  const blind = build({
    ...v,
    not_counted: [...v.not_counted, "vaults"],
    not_counted_reason: { vaults: "not read yet" },
    rows: [],
    route_totals: {},
    total_rows: 0,
  });
  assert.equal(blind.routes["deposit:vault-steakusdc"].state, "not-counted");
  assert.deepEqual(blind.routes["deposit:vault-steakusdc"].notes, ["Not counted: not read yet."]);
  assert.equal(blind.lanes["deposited:vault-steakusdc"].touched, null);
  const h = SSR();
  assert.match(h.vault, /data-rail-zone-title="zone:vault-steakusdc"[^>]*>Steakhouse USDC</);
  assert.match(h.groupVaultSteak, /data-rail-view="vault-steakusdc"/);
  for (const s of ["deposits", "withdrawals", "vault"])
    assert.match(h.groupVaultSteak, new RegExp(`data-rail-station="${s}"`), s);
  assert.match(h.groupVaultSteak, />curated by</);
});

test("live: an answer read from the route draws no vault zone, whatever it lists (manager, 5 Dec 2026)", async () => {
  const live = MA.morphoRailLive(MA.morphoRailAnswer(fixture("vault")));
  assert.deepEqual(live.vaults, []);
  const groups = M.morphoRailGroups(live);
  assert.ok(!groups.some((g) => g.kind === "vault"));
  const f = MF.morphoRailFamily(groups);
  const v = f.view(null);
  assert.ok(!v.zones.some((z) => z.title?.text === "Steakhouse USDC"));
  assert.ok(!v.stations.some((s) => s.id === "transfers"), "no vault, no Other addresses");
  // The not-counted line on the vaults stays in the answer.
  assert.match(live.notCountedReason.vaults ?? "", /^$|vault/);
  // A 200 from the route goes through it.
  const live2 = await MA.morphoRailOfReply(200, async () => fixture("vault"));
  assert.deepEqual(live2.vaults, []);
});

test("gaps: too heavy and not served count nothing and say why; the route failing says the index did not answer", () => {
  for (const [a, gap] of [
    [MA.morphoRailAnswer(fixture("too-heavy")), "too_heavy"],
    [MA.MORPHO_RAIL_UNSERVED, "unserved"],
  ]) {
    const m = M.buildMorphoRailModel(a, ctxOf(a));
    assert.equal(m.gap, gap);
    for (const r of Object.values(m.routes)) assert.equal(r.state, "not-counted", `${gap} ${r.id}`);
  }
  const h = SSR();
  assert.match(h.tooHeavy, /data-morpho-map-gap="too_heavy">This address has too many transactions for one page/);
  assert.match(h.unread, /The index did not answer for this address\./);
  assert.doesNotMatch(h.unread, /data-rail-map/);
  assert.equal(fixture("error")._http_status, 500);
});

test("not deployed: the route's 404 is one line, no map and no error; other failures the index's line", async () => {
  let reads = 0;
  const body = async () => {
    reads++;
    return json;
  };
  // Express answers an unknown route with a 404 and an HTML page: unread.
  assert.equal(await MA.morphoRailOfReply(404, body), MA.MORPHO_RAIL_UNSERVED);
  assert.equal(reads, 0, "the 404's body is not read");
  assert.equal(await MA.morphoRailOfReply(500, body), null);
  assert.equal(await MA.morphoRailOfReply(502, body), null);
  const ok = await MA.morphoRailOfReply(200, body);
  assert.equal(ok.status, "ok");
  const h = RAW().unserved;
  assert.match(
    h,
    /data-morpho-map-gap="unserved">Rails does not serve this map’s history yet, so the map counts none of its routes\.</,
  );
  assert.equal([...h.matchAll(/data-morpho-map-gap=/g)].length, 1, "one line");
  assert.doesNotMatch(h, /data-rail-map=|<svg[^>]*data-rail-svg/, "no map");
  assert.doesNotMatch(h, /did not answer|role="alert"|Reload/, "no error box");
  // The loader reads once and hands the reply over.
  assert.match(
    readFileSync(path.join(REPO, "lib/morpho/rail-map-load.ts"), "utf8"),
    /return morphoRailOfReply\(res\.status, \(\) => res\.json\(\)\);/,
  );
});

test("fixtures: each made-up address in the loader names a fixture file", () => {
  const src = readFileSync(path.join(REPO, "lib/morpho/rail-map-load.ts"), "utf8");
  const pairs = [...src.matchAll(/"(0x[0-9a-f]{40})": "([a-z-]+)"/g)];
  assert.equal(pairs.length, 6);
  for (const [, address, name] of pairs) {
    assert.ok(existsSync(path.join(REPO, "scripts/fixtures/morpho-rail-map", `${name}.json`)), name);
    const j = fixture(name);
    if (j.address) assert.equal(j.address, address, name);
  }
});

test("?tx: one transaction's map, with the whole map under its sheet from the rows or the totals", () => {
  const m = build(json, liquidation);
  assert.equal(m.tx.hash, liquidation);
  assert.equal(m.routes["borrow:wsteth-usdc-86"].state, "used");
  assert.equal(m.routes["borrow:wbtc-usdc-86"].state, "faded");
  assert.equal(m.whole.routes["borrow:wbtc-usdc-86"].state, "used");
  assert.deepEqual(m.stationMarks, [], "settings count the whole history");
  const one = MA.morphoRailAnswer(MA.morphoRailTxJson(json, liquidation));
  const t = M.buildMorphoRailModel(one, ctxOf(MA.morphoRailAnswer(json)), { tx: liquidation });
  assert.equal(t.whole.routes["borrow:wbtc-usdc-86"].state, "used");
  assert.equal(t.whole.lanes["borrowed:wbtc-usdc-86"].touched, true, "the delegate's footpath");
});

test("rendered: the page under the wallet heading, the count line, a zone per market in its symbols' case, a market's map", () => {
  const h = SSR();
  assert.match(h.borrower, /data-anatomy="O12·morpho"/);
  assert.match(
    h.borrower,
    /11 transactions; one can travel several routes\. Open a market or a vault for its full map\./,
  );
  assert.deepEqual(
    [...h.borrower.matchAll(/data-rail-zone-title="([^"]+)"[^>]*>([^<]*)/g)].map((m) => [m[1], m[2]]),
    [
      ["zone:wsteth-usdc-86", "wstETH / USDC · 86%"],
      ["zone:wbtc-usdc-86", "WBTC / USDC · 86%"],
    ],
  );
  assert.equal([...h.borrower.matchAll(/data-rail-stub-zone="/g)].length, 0, "no market gathered");
  assert.match(h.borrower, /<a href="[^"]*\?market=wsteth-usdc-86"[^>]*data-rail-open-market="wsteth-usdc-86"/);
  assert.match(railOverviewOf(RAW().marketWsteth), /data-rail-map="" data-rail-view="overview"/);
  const panel = railPanelOf(RAW().marketWsteth);
  assert.match(panel, /<h2 id="[^"]+"[^>]*>wstETH \/ USDC · 86% market<\/h2>/);
  const w = h.marketWsteth;
  for (const s of ["supply", "debt", "collateral", "market", "liquidators"])
    assert.match(w, new RegExp(`data-rail-station="${s}"`), s);
  for (const l of ["lent-out", "borrowed", "interest", "bad-debt", "seized", "repaid"])
    assert.match(w, new RegExp(`data-rail-lane="${l}"`), l);
  assert.match(w, />seized, with a 4\.38% bonus</);
  assert.match(w, />lenders and borrowers</);
  // A position page's heading links here, as Aave V3's does.
  assert.match(
    readFileSync(path.join(REPO, "app/(app)/ethereum/morpho/[positionId]/position-view.tsx"), "utf8"),
    /trail: morphoTrail\(/,
  );
});

test("Lido Lend's slots: a fixture that turns them on draws the Settle route and the activation, freeze and ban marks", () => {
  const slots = fixture("slots");
  const a = MA.morphoRailAnswer(slots);
  const groups = M.morphoRailGroups(a);
  assert.equal(groups[0].settle, true);
  assert.deepEqual(L.morphoGroupRoutes(groups[0]), ["supply", "borrow", "collateral", "settle"]);
  const m = build(slots);
  assert.deepEqual(
    m.routes["settle:wsteth-usdc-86"].sections.map((x) => [x.head, x.n, x.kind]),
    [["Settled to collateral", 1, "dot"]],
  );
  assert.deepEqual(
    m.stationMarks.map((x) => [x.id, x.station, x.glyph, x.changes, x.stateLine, x.off ?? false]),
    [
      [
        "activation:wsteth-usdc-86",
        "collateral:wsteth-usdc-86",
        "clock",
        1,
        "Activating, unlocks 2026-12-08 12:00 UTC",
        true,
      ],
      ["freeze:wsteth-usdc-86", "zone:wsteth-usdc-86", "pause", 2, "Frozen now", false],
      ["ban", "account", "ban", 2, "Not banned now", true],
    ],
  );
  // The layout: a fourth row ending in a station, and anchors for the
  // market's and the account's marks in both views.
  const f = MF.morphoRailFamily(groups);
  const over = f.view(null, B.railViewStateOf(m, f.groups, f.groupRoutes, false));
  const settle = over.tracks.find((t) => t.route === "settle:wsteth-usdc-86");
  assert.ok(settle && over.stations.some((s) => s.id === "settled:wsteth-usdc-86" && s.shape === "pill"));
  assert.ok(over.markAnchors["zone:wsteth-usdc-86"] && over.markAnchors.account);
  const own = f.view("wsteth-usdc-86", B.railViewStateOf(m, f.groups, f.groupRoutes, false));
  assert.ok(own.stations.some((s) => s.id === "settled"));
  assert.ok(own.markAnchors["zone:wsteth-usdc-86"] && own.markAnchors.account);
  // Rendered: the route, its station and each glyph, on the overview and
  // on the market's map.
  const h = SSR();
  for (const html of [h.slots, h.slotsMarket]) {
    assert.match(html, /data-rail-route="settle:wsteth-usdc-86" data-rail-state="used"/);
    for (const id of ["activation:wsteth-usdc-86", "freeze:wsteth-usdc-86", "ban"])
      assert.match(html, new RegExp(`data-rail-mark-id="${id}"`), id);
  }
  assert.match(h.slotsMarket, /data-rail-station="settled"/);
  assert.match(h.slots, /data-rail-mark-glyph="pause"/);
  assert.match(h.slotsMarket, /data-rail-mark-glyph="pause"/);
  // Morpho's answer carries none: its map draws no slot.
  for (const html of [h.borrower, h.marketWsteth, h.supplier])
    assert.doesNotMatch(html, /data-rail-route="settle:|data-rail-mark-glyph="(clock|pause|ban)"/);
});
