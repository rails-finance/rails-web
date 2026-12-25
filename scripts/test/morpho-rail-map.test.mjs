// The Morpho rail map (ui-jobs 963), on the fixtures built to the answer's
// contract (scripts/fixtures/morpho-rail-map/, SYNTHETIC): the adapter and
// the counts, a zone per market the address used and none for a market it
// only liquidated in, each route's pop-up sections by action, a liquidation
// with bad debt, an authorized account's footpath and its mark, a zone per
// vault (its family, holding, closed state and counts) and the 24-zone
// bound, the gaps, one transaction's map, Lido Lend's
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
const FX = await import("../../lib/morpho/rail-map-fixture.ts");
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
  assert.match(a.footpathNote, /^A delegate.s action is a borrow or withdrawal/);
  assert.deepEqual(
    a.footpaths.map((f) => [f.delegate, f.signer]),
    [[json.footpaths[0].delegate, json.footpaths[0].signer]],
  );
  // `positions`: the server's assets and its nested totals; the web does no
  // share math, and a null stays null.
  assert.deepEqual(a.positions, [
    {
      market: M1,
      collateralRaw: BigInt(0),
      supplyAssets: BigInt(0),
      borrowAssets: BigInt(0),
      block: "23950021",
      lastUpdate: "1764890000",
    },
    {
      market: M2,
      collateralRaw: BigInt(200000000),
      supplyAssets: BigInt(0),
      borrowAssets: BigInt(45000000000),
      block: "23950021",
      lastUpdate: "1764890000",
    },
  ]);
  const s = MA.morphoRailAnswer(fixture("supplier")).positions;
  assert.deepEqual(s[1], {
    market: s[1].market,
    collateralRaw: BigInt(0),
    supplyAssets: null,
    borrowAssets: null,
    block: null,
    lastUpdate: null,
  });
  // The server's exact shape: the totals nested, `marks` empty.
  assert.deepEqual(Object.keys(json.positions[0].totals).sort(), [
    "block",
    "last_update",
    "total_borrow_assets",
    "total_borrow_shares",
    "total_supply_assets",
    "total_supply_shares",
  ]);
  assert.deepEqual(json.marks, []);
});

test("groups: a titled zone per market used, keyed by its symbols and LLTV, its delegate from the debt", () => {
  const groups = M.morphoRailGroups(MA.morphoRailAnswer(json));
  assert.deepEqual(
    groups.map((g) => [g.kind, g.key, g.title]),
    [
      ["market", "usdc-wsteth-86", "USDC / wstETH · 86%"],
      ["market", "usdc-wbtc-86", "USDC / WBTC · 86%"],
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
    ["vault-steakusdc", "vault-sweth", "vault-susdt"],
  );
});

test("counts: each route's transactions and its one marker; a delegate's borrows count in the total", () => {
  assert.equal(model.gap, null);
  // 9 rows of the address's own and 2 by the delegate.
  assert.equal(model.total, 11);
  const r = (id) => model.routes[id];
  assert.equal(r("borrow:usdc-wsteth-86").txs.length, 4);
  assert.equal(r("collateral:usdc-wsteth-86").txs.length, 3);
  assert.equal(r("supply:usdc-wsteth-86").state, "untouched");
  assert.deepEqual(D.railMarksOf(r("borrow:usdc-wbtc-86")), [{ kind: "both", n: 2 }]);
  assert.equal(r("as-liquidator").state, "untouched");
  assert.equal(r("flash-loans").state, "not-counted");
  assert.equal(r("transfers"), undefined, "no vault, no Other addresses");
  for (const [id, n] of Object.entries(json.route_totals)) {
    const ref = MA.morphoRouteRef(id);
    const key = ref.on === M1 ? "usdc-wsteth-86" : "usdc-wbtc-86";
    assert.equal(r(`${ref.kind}:${key}`).txs.length, n, id);
  }
  // No word on any flow says the address left a route it can't see unused.
  for (const l of Object.values(model.lanes)) assert.doesNotMatch(l.part, /did not use/);
});

test("sections: each route's pop-up by action, a liquidation with bad debt, amounts in rows", () => {
  const sec = (id) => model.routes[id].sections.map((x) => [x.head, x.n, x.kind]);
  assert.deepEqual(sec("borrow:usdc-wsteth-86"), [
    ["Borrowed", 2, "from"],
    ["Repaid", 1, "to"],
    ["Repaid in a liquidation", 1, "dot"],
    ["Bad debt written off", 1, "dot"],
  ]);
  assert.deepEqual(sec("collateral:usdc-wsteth-86"), [
    ["Supplied as collateral", 1, "to"],
    ["Withdrawn", 1, "from"],
    ["Seized in a liquidation", 1, "dot"],
  ]);
  const borrowed = model.routes["borrow:usdc-wsteth-86"].sections[0].flows;
  assert.deepEqual(
    borrowed.map((f) => [f.way, f.amounts.map((a) => [a.asset, a.text])]),
    [["from", [["USDC", "28.0K"]]]],
  );
  // The liquidation's two borrow legs arrive in one no-way entry: the debt
  // repaid and the debt written off, each a plain dot at the debt.
  const [, , repaid, bad] = model.routes["borrow:usdc-wsteth-86"].sections;
  assert.deepEqual(
    repaid.flows.map((f) => [f.way, f.words, f.amounts.map((a) => a.text)]),
    [[undefined, "at the USDC debt in USDC / wstETH · 86%", ["21.8K"]]],
  );
  assert.deepEqual(
    bad.flows.map((f) => [f.way, f.words, f.amounts.map((a) => a.text)]),
    [[undefined, "at the USDC debt in USDC / wstETH · 86%", ["1.2K"]]],
  );
  for (const r of Object.values(model.routes)) for (const p of r.places) assert.doesNotMatch(p.href, /etherscan/);
  assert.deepEqual(model.routes["borrow:usdc-wsteth-86"].places, [
    { label: "USDC / wstETH · 86% position", href: `/ethereum/morpho/${M1}-${json.address}` },
  ]);
});

test("flows: the liquidation lights the seizure, the repayment and bad debt; the delegate's borrow the debt's", () => {
  const t = (k) => model.lanes[k]?.touched;
  assert.equal(t("seized:usdc-wsteth-86"), true);
  assert.equal(t("repaid:usdc-wsteth-86"), true);
  assert.equal(t("bad-debt:usdc-wsteth-86"), true);
  assert.equal(t("lent-out:usdc-wsteth-86"), false);
  assert.equal(t("borrowed:usdc-wbtc-86"), true);
  assert.match(model.lanes["borrowed:usdc-wbtc-86"].part, /A delegate borrowed USDC on this address’s position\./);
  assert.equal(t("seized:usdc-wbtc-86"), false);
  // The bonus from the LLTV: 1 / (0.3 × 0.86 + 0.7) − 1.
  assert.equal(L.morphoPercent(L.morphoLiquidationBonus(0.86)), "4.38%");
  assert.equal(L.morphoPercent(L.morphoLiquidationBonus(0.385)), "15%", "capped at 1.15");
});

test("footpath: the delegate's borrows, an authorization mark with its badge on the debt, a footpath on the market map", () => {
  const [f] = model.footpaths;
  assert.deepEqual(
    [f.id, f.station, f.third, f.name, f.notCounted],
    [
      "delegate:usdc-wbtc-86",
      "debt:usdc-wbtc-86",
      "delegate",
      "Delegate 0xde1e…0963",
      `${M.MORPHO_AUTHORIZATION_NOT_COUNTED} ${json.footpath_note}`,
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
  const k = model.stationMarks.find((x) => x.id === "authorization:usdc-wbtc-86");
  assert.deepEqual(
    [k.station, k.glyph, k.place, k.party, k.changes, k.overviewCount],
    ["debt:usdc-wbtc-86", "key", "end", "delegate:usdc-wbtc-86", 2, false],
  );
  // The delegate acted on the position: the caller may be the owner through
  // a bundler Rails does not know, so nothing says the address authorized
  // it, and the answer's note on how a footpath is read closes both.
  assert.match(f.words, /^The delegate acted on this address’s USDC \/ WBTC · 86% position;/);
  assert.doesNotMatch(`${f.words} ${f.notCounted} ${k.note}`, /authorized/);
  assert.equal(k.note, f.notCounted);
  assert.equal(M.MORPHO_AUTHORIZATION_NOT_COUNTED, "Rails does not record Morpho authorizations yet.");
  const h = SSR();
  const mark = h.borrower.slice(h.borrower.indexOf('data-rail-mark-id="authorization:usdc-wbtc-86"'));
  assert.match(mark.slice(0, 1500), /data-rail-mark-glyph="key"[^]*data-rail-mark-party=""/);
  assert.match(h.marketWbtc, /data-rail-footpath="delegate"/);
  assert.match(h.marketWbtc, /data-rail-station="delegate"[^]*?>Delegate 0xde1e…0963</);
  assert.doesNotMatch(h.marketWsteth, /data-rail-footpath=/, "no delegate on USDC / wstETH");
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
    m.routes["supply:usdc-wsteth-86"].sections.map((x) => [x.head, x.n]),
    [
      ["Supplied", 2],
      ["Withdrawn", 1],
    ],
  );
  assert.equal(m.routes["supply:usdc-cbbtc-86"].txs.length, 1);
  for (const id of ["borrow:usdc-wsteth-86", "collateral:usdc-cbbtc-86"]) assert.equal(m.routes[id].state, "untouched");
  assert.equal(m.lanes["lent-out:usdc-cbbtc-86"].touched, true);
  assert.equal(m.footpaths.length, 0);
});

test("vault: a zone of its own, Deposit and Withdraw, Other addresses an arrow; As liquidator counted", () => {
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
  const h = SSR();
  assert.match(h.vault, /data-rail-zone-title="zone:vault-steakusdc"[^>]*>Steakhouse USDC · MetaMorpho V1</);
  assert.match(h.groupVaultSteak, /data-rail-view="vault-steakusdc"/);
  for (const s of ["deposits", "withdrawals", "vault"])
    assert.match(h.groupVaultSteak, new RegExp(`data-rail-station="${s}"`), s);
  assert.match(h.groupVaultSteak, />curated by</);
});

test("adapter: a vault's family, holding, share, census and counts; older answers still read", () => {
  const a = MA.morphoRailAnswer(fixture("vault"));
  assert.deepEqual(
    a.vaults.map((v) => [v.name, v.family, v.sharePpm, v.live, v.counted, v.deposits, v.withdraws]),
    [
      ["Steakhouse USDC", "metamorpho", 4200, true, true, 2, 1],
      ["Sample WETH", "vault-v2", 40, true, false, null, null],
      ["Sample USDT", "metamorpho", null, false, true, 1, 1],
    ],
  );
  assert.equal(a.vaults[0].shares, BigInt("96512345678901234567890"));
  assert.equal(a.vaults[0].shareDecimals, 18);
  assert.equal(a.vaults[0].censusBlock, "23950021");
  assert.equal(a.vaults[0].transferCount, 0);
  assert.equal(a.vaults[1].transferCount, null, "not stored");
  // A row holding vault routes alone may carry no transaction index.
  assert.ok(a.rows.some((r) => r.routes.some((x) => x.on === a.vaults[2].address)));
  // An older answer's vault: no family, live, counted.
  const old = MA.morphoRailAnswer({
    ...json,
    vaults: [
      { ...fixture("vault").vaults[0], family: undefined, live: undefined, counts: undefined, share_ppm: undefined },
    ],
  });
  assert.deepEqual(
    [old.vaults[0].family, old.vaults[0].live, old.vaults[0].counted, old.vaults[0].sharePpm],
    [null, true, true, null],
  );
  // No name: the symbol, then the address short. No asset decimals: no
  // amount, the shares included.
  const bare = MA.morphoRailAnswer({
    ...json,
    vaults: [
      { ...fixture("vault").vaults[0], name: null, asset: null, asset_decimals: null },
      { ...fixture("vault").vaults[0], address: `0x963${"0".repeat(33)}beef`, name: null, symbol: "" },
    ],
  });
  assert.deepEqual(
    bare.vaults.map((v) => [v.name, v.asset, v.assetDecimals]),
    [
      ["steakUSDC", "", null],
      ["0x9630…beef", fixture("vault").vaults[0].asset, 6],
    ],
  );
  assert.equal(M.morphoVaultHolding(bare.vaults[0]), "0.42% of the vault");
  // No share symbol: the shares go, so no figure stands without its unit.
  assert.equal(M.morphoVaultHolding(bare.vaults[1]), "0.42% of the vault");
  // A vault with no asset decimals sets no scale for its asset: its legs
  // draw no amount.
  const v = fixture("vault");
  const unscaled = build({ ...v, vaults: v.vaults.map((x, i) => (i === 0 ? { ...x, asset_decimals: null } : x)) });
  assert.equal(unscaled.routes["deposit:vault-steakusdc"].txs.length, 2);
  assert.deepEqual(
    unscaled.routes["deposit:vault-steakusdc"].sections.flatMap((x) => x.flows.flatMap((f) => f.amounts)),
    [],
  );
  // No census block: null, and the zone draws as with one.
  const withCensus = MA.morphoRailAnswer(fixture("vault"));
  const noCensus = MA.morphoRailAnswer({
    ...fixture("vault"),
    vaults: fixture("vault").vaults.map((x) => ({ ...x, census_block: null })),
  });
  assert.deepEqual(
    noCensus.vaults.map((x) => x.censusBlock),
    [null, null, null],
  );
  const zones = (ans) =>
    MF.morphoRailFamily(M.morphoRailGroups(ans))
      .view(null)
      .zones.map((z) => [z.id, z.title?.text, z.note?.lines]);
  assert.deepEqual(zones(noCensus), zones(withCensus));
});

test("vault zones: a holding whose census is over two days old gives its date, listed vaults too", () => {
  const dated = (at) =>
    MA.morphoRailAnswer({ ...json, vaults: fixture("vault").vaults.map((x) => ({ ...x, census_at: at })) });
  const now = Date.parse("2026-12-25T13:00:00Z");
  const asOf = (at) =>
    M.morphoRailGroups(dated(at), now)
      .filter((g) => g.kind === "vault")
      .map((g) => g.asOf);
  assert.deepEqual(asOf("2026-12-14T15:20:00.000Z"), ["as of 14 Dec", "as of 14 Dec", "as of 14 Dec"]);
  assert.deepEqual(asOf("2026-12-24T15:20:00.000Z"), [null, null, null]);
  assert.deepEqual(asOf(undefined), [null, null, null], "an answer without the date");
  const notes = MF.morphoRailFamily(M.morphoRailGroups(dated("2026-12-14T15:20:00.000Z"), now))
    .view(null)
    .zones.flatMap((z) => z.note?.lines.filter((l) => l.startsWith("as of")) ?? []);
  assert.deepEqual(notes, ["as of 14 Dec", "as of 14 Dec", "as of 14 Dec"]);
  const one = dated("2026-12-14T15:20:00.000Z");
  const many = { ...one, vaults: Array.from({ length: 40 }, () => one.vaults[0]) };
  assert.equal(M.morphoMoreVaults(many, now)[0].asOf, "as of 14 Dec");
});

test("vault zones: the title names the family, the line under it the holding; a closed one dims and reads Closed", () => {
  const groups = M.morphoRailGroups(MA.morphoRailAnswer(fixture("vault")));
  assert.deepEqual(
    groups.map((g) => [g.title, g.holding, g.closed]),
    [
      ["Steakhouse USDC · MetaMorpho V1", "96.5K steakUSDC · 0.42% of the vault", false],
      ["Sample WETH · Vault V2", "2.50 sWETH · under 0.01% of the vault", false],
      ["Sample USDT · MetaMorpho V1", "Closed", true],
    ],
  );
  const v = MF.morphoRailFamily(groups).view(null);
  const zone = (k) => v.zones.find((z) => z.id === `zone:${k}`);
  assert.deepEqual(zone("vault-steakusdc").note.lines, ["96.5K steakUSDC · 0.42% of the vault"]);
  assert.deepEqual(zone("vault-sweth").note.lines, [
    "2.50 sWETH · under 0.01% of the vault",
    "Deposits and withdrawals not stored",
  ]);
  assert.equal(zone("vault-steakusdc").dim, undefined);
  assert.equal(zone("vault-susdt").dim, true);
  assert.equal(v.zones.find((z) => z.id === "group:vault-susdt").dim, true);
  // The title and its note fit inside the zone.
  for (const z of v.zones.filter((x) => x.title))
    assert.ok(z.box.w >= Math.round(z.title.text.length * (10.5 * 0.6 + 0.9)) + 24, z.id);
  // The share in words.
  assert.deepEqual([null, 0, 50, 100, 4200, 9999, 125000, 999999, 1000000].map(M.morphoVaultShare), [
    null,
    "under 0.01%",
    "under 0.01%",
    "0.01%",
    "0.42%",
    "0.99%",
    "12.5%",
    "99.9%",
    "100%",
  ]);
  const h = SSR();
  assert.match(
    h.vault,
    /data-rail-zone-note="zone:vault-steakusdc"[^>]*><tspan[^>]*>96\.5K steakUSDC · 0\.42% of the vault</,
  );
  assert.match(h.vault, /data-rail-zone-note="zone:vault-susdt"[^>]*><tspan[^>]*>Closed</);
  assert.match(h.vault, /opacity="0\.5" data-rail-zone="zone:vault-susdt" data-rail-zone-dim=""/);
  // A closed vault's lines and markers dim with its zone; an open one's do not.
  for (const id of ["deposit:vault-susdt", "withdraw:vault-susdt"]) {
    assert.match(h.vault, new RegExp(`<g data-rail-route="${id}"[^>]*opacity="0\\.5"`), id);
    assert.match(h.vault, new RegExp(`<g data-rail-marks="${id}" opacity="0\\.5"`), id);
  }
  assert.doesNotMatch(h.vault, /<g data-rail-route="deposit:vault-steakusdc"[^>]*opacity=/);
  assert.match(h.vault, /data-rail-zone-title="zone:vault-sweth"[^>]*>Sample WETH · Vault V2</);
});

test("vault routes: stored ones counted; a not-stored one has none, its zone says so; no link for Vault V2", () => {
  const v = fixture("vault");
  const m = build(v);
  // Stored: the closed vault's routes are counted.
  assert.equal(m.routes["deposit:vault-susdt"].state, "used");
  assert.equal(m.routes["withdraw:vault-susdt"].txs.length, 1);
  // Not stored: no Deposit or Withdraw, no flows, no stations, no map of its own.
  const groups = M.morphoRailGroups(MA.morphoRailAnswer(v));
  for (const id of ["deposit:vault-sweth", "withdraw:vault-sweth"]) assert.equal(m.routes[id], undefined, id);
  assert.equal(m.lanes["deposited:vault-sweth"], undefined);
  assert.equal(m.stations["vault:vault-sweth"], undefined);
  assert.equal(m.lanes["deposited:vault-steakusdc"].touched, true);
  const f = MF.morphoRailFamily(groups);
  assert.ok(!f.groups.some((g) => g.key === "vault-sweth"), "not a group with a map");
  assert.ok(
    f.view(null).zones.some((z) => z.id === "zone:vault-sweth"),
    "a zone all the same",
  );
  assert.ok(!f.view(null).zones.some((z) => z.id === "group:vault-sweth"));
  assert.equal(f.view("vault-sweth").zones[0].id.startsWith("zone:"), true, "its key opens the overview");
  const h = SSR();
  assert.doesNotMatch(h.vault, /data-rail-route="(deposit|withdraw):vault-sweth"/);
  assert.equal([...h.vault.matchAll(/data-rail-stub-zone="/g)].length, 0, "no vault gathered");
  // The answer's reason, under the map, once.
  assert.match(
    h.vault,
    /data-morpho-map-vault-history="">Rails stores the deposits and withdrawals of some vault holdings only\. A vault zone that reads &quot;Deposits and withdrawals not stored&quot; has no deposit or withdraw routes\.</,
  );
  // The reason quotes the zone's line word for word.
  assert.ok(v.not_counted_reason["vault-history"].includes(`"${L.MORPHO_VAULT_NOT_STORED}"`));
  assert.match(
    h.vault,
    new RegExp(`data-rail-zone-note="zone:vault-sweth"[^>]*>.*<tspan[^>]*>${L.MORPHO_VAULT_NOT_STORED}</tspan>`),
  );
  assert.doesNotMatch(h.borrower, /data-morpho-map-vault-history/);
  // The link to the vault's page: none for Vault V2.
  assert.deepEqual(
    m.routes["deposit:vault-steakusdc"].places.map((p) => p.href),
    [`/ethereum/morpho/vaults/${v.vaults[0].address}/${v.address}`],
  );
  const v2 = { ...v, vaults: v.vaults.map((x) => (x.family === "vault-v2" ? { ...x, counts: "stored" } : x)) };
  const rowsV2 = [
    ...v.rows,
    {
      ...v.rows[1],
      tx_hash: `0x0017${"0".repeat(60)}`,
      routes: [{ ...v.rows[1].routes[0], id: `withdraw:${v.vaults[1].address}` }],
    },
  ];
  const m2 = build({ ...v2, rows: rowsV2, total_rows: rowsV2.length });
  assert.equal(m2.routes["withdraw:vault-sweth"].state, "used");
  assert.deepEqual(m2.routes["withdraw:vault-sweth"].places, [], "Vault V2 has no page");
});

test("Lido Lend's vault: no family, the name alone as its title, the context's vault link", () => {
  const v = fixture("vault");
  const lido = { ...v, vaults: [{ ...v.vaults[0], family: undefined }], rows: v.rows.slice(0, 4) };
  const a = MA.morphoRailAnswer(lido);
  const groups = M.morphoRailGroups(a);
  assert.equal(groups[0].title, "Steakhouse USDC");
  assert.equal(
    MF.morphoRailFamily(groups)
      .view(null)
      .zones.find((z) => z.id === "zone:vault-steakusdc").title.text,
    "Steakhouse USDC",
  );
  const m = M.buildMorphoRailModel(a, ctxOf(a, lido.address));
  assert.equal(m.routes["deposit:vault-steakusdc"].state, "used");
  // No family: the context's vault page (Lido Lend's position page).
  assert.deepEqual(
    m.routes["deposit:vault-steakusdc"].places.map((p) => p.href),
    [`/ethereum/morpho/vaults/${v.vaults[0].address}/${lido.address}`],
  );
  // Morpho's words for a vault with no family: an older answer's, MetaMorpho's.
  assert.match(m.stations["vault:vault-steakusdc"].blurb, /^A MetaMorpho vault: /);
});

test("bound: 24 vault zones in the server's order, the rest in the N more vaults list under the map", () => {
  assert.equal(L.MORPHO_VAULT_ZONES, 24);
  const l = fixture("liquidator");
  const a = MA.morphoRailAnswer(l);
  const groups = M.morphoRailGroups(a);
  assert.equal(groups.length, 24);
  assert.deepEqual(
    groups.map((g) => g.address),
    l.vaults.slice(0, 24).map((v) => v.address),
  );
  assert.deepEqual(
    groups.filter((g) => g.closed).map((g) => g.name),
    [],
  );
  assert.deepEqual(
    M.morphoMoreVaults(a).map((v) => [v.name, v.share, v.live]),
    [
      ["Sample USDC 25", "0.07%", true],
      ["Sample WETH 26", null, false],
      ["Sample USDC 27", null, false],
      ["Sample WETH 28", null, false],
    ],
  );
  assert.deepEqual(M.morphoMoreVaults(MA.morphoRailAnswer(fixture("vault"))), []);
  const h = SSR().liquidator;
  assert.equal([...h.matchAll(/data-rail-zone-title="zone:vault-/g)].length, 24);
  assert.match(
    h,
    /data-morpho-map-more-vaults=""[^>]*><h3[^>]*>4 more vaults<\/h3><p>The map draws the first 24 vaults\. The list below names the rest\.<\/p>/,
  );
  assert.doesNotMatch(h, /\bLive\b/);
  assert.equal([...h.matchAll(/data-morpho-map-more-vault="/g)].length, 4);
  // A MetaMorpho V1 vault's name links its page; a Vault V2's does not.
  const item = (addr) => h.slice(h.indexOf(`data-morpho-map-more-vault="${addr}"`)).split("</li>")[0];
  assert.match(
    item(l.vaults[24].address),
    new RegExp(`href="/ethereum/morpho/vaults/${l.vaults[24].address}/${l.address}"`),
  );
  assert.doesNotMatch(item(l.vaults[26].address), /href=/);
  assert.match(item(l.vaults[24].address), />Open · 0\.07% of the vault</);
  assert.match(item(l.vaults[25].address), />Closed</);
  assert.doesNotMatch(SSR().vault, /data-morpho-map-more-vaults/);
});

test("bound, ?tx: a transaction into a vault past the bound counts in the total and names the list", () => {
  const l = fixture("liquidator");
  const row = (n, vault) => ({
    tx_hash: `0x00${n}${"0".repeat(62 - String(n).length)}`,
    block_number: "23005000",
    block_timestamp: "2026-11-01T00:00:00.000Z",
    transaction_index: null,
    routes: [
      {
        id: `deposit:${vault}`,
        way: "to",
        legs: [{ action: "deposit", token: l.vaults[0].asset, amount_raw: "1000000", dir: "in" }],
      },
    ],
    signals: [],
    footpath: null,
  });
  const past = row(91, l.vaults[24].address);
  const drawn = row(92, l.vaults[0].address);
  const raw = { ...l, rows: [...l.rows, past, drawn], total_rows: l.rows.length + 2 };
  // The total counts it.
  assert.equal(build(raw).total, 3);
  const one = build(raw, past.tx_hash);
  assert.equal(one.tx.hash, past.tx_hash);
  assert.equal(one.txNotice, "This transaction moved value in a vault listed under the map.");
  assert.equal(one.txNotice, M.MORPHO_TX_PAST_BOUND);
  assert.equal(build(raw, drawn.tx_hash).txNotice, null);
  assert.equal(build(raw, l.rows[0].tx_hash).txNotice, null);
});

test("live: an answer read from the route draws its vault zones", async () => {
  const live = await MA.morphoRailOfReply(200, async () => fixture("vault"));
  const groups = M.morphoRailGroups(live);
  assert.equal(groups.filter((g) => g.kind === "vault").length, 3);
  const v = MF.morphoRailFamily(groups).view(null);
  assert.ok(v.zones.some((z) => z.title?.text === "Steakhouse USDC · MetaMorpho V1"));
  assert.ok(
    v.stations.some((s) => s.id === "transfers"),
    "a vault, so Other addresses",
  );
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

test("twins: markets with one pair and LLTV take their ids' first 4 bytes in title, key and market station", () => {
  const twin = {
    ...json.markets[0],
    id: `0x1a2b3c4d${"0".repeat(56)}`,
    oracle: "0x9630000000000000000000000000000000000b22",
  };
  const raw = {
    ...json,
    markets: [...json.markets, twin],
    route_totals: { ...json.route_totals, [`supply:${twin.id}`]: 1 },
  };
  const groups = M.morphoRailGroups(MA.morphoRailAnswer(raw));
  assert.deepEqual(
    groups.map((g) => [g.key, g.title, g.tag]),
    [
      ["usdc-wsteth-86", `USDC / wstETH · 86% · ${M1.slice(0, 10)}`, M1.slice(0, 10)],
      ["usdc-wbtc-86", "USDC / WBTC · 86%", null],
      ["usdc-wsteth-86-1a2b3c4d", "USDC / wstETH · 86% · 0x1a2b3c4d", "0x1a2b3c4d"],
    ],
  );
  const f = MF.morphoRailFamily(groups);
  const names = f.groups.map((g) => g.name);
  assert.equal(new Set(names).size, names.length, "distinct names");
  const labels = groups
    .filter((g) => g.kind === "market")
    .map((g) => f.view(g.key).stations.find((x) => x.id === "market").label);
  assert.deepEqual(labels, ["USDC / wstETH 0x963a963a", "USDC / WBTC market", "USDC / wstETH 0x1a2b3c4d"]);
  const a = MA.morphoRailAnswer(raw);
  const m = M.buildMorphoRailModel(a, ctxOf(a));
  assert.deepEqual(
    [groups[0].key, groups[2].key].map((k) => m.stations[`market:${k}`].name),
    [`USDC / wstETH · 86% · ${M1.slice(0, 10)} market`, "USDC / wstETH · 86% · 0x1a2b3c4d market"],
  );
});

test("twins: the first twin's key stays bare when a twin appears; only the later twin takes the suffix", () => {
  const twin = {
    ...json.markets[0],
    id: `0x1a2b3c4d${"0".repeat(56)}`,
    oracle: "0x9630000000000000000000000000000000000b22",
  };
  const before = M.morphoRailGroups(MA.morphoRailAnswer(json)).map((g) => g.key);
  const after = M.morphoRailGroups(
    MA.morphoRailAnswer({
      ...json,
      markets: [...json.markets, twin],
      route_totals: { ...json.route_totals, [`supply:${twin.id}`]: 1 },
    }),
  ).map((g) => g.key);
  assert.equal(before[0], "usdc-wsteth-86");
  assert.equal(after[0], before[0]);
  assert.equal(after[2], "usdc-wsteth-86-1a2b3c4d");
});

test("idle market: a zero collateral token reads USDC (idle) in title, key, stations and pill", () => {
  const idleMarket = {
    ...json.markets[0],
    id: `0x1d1e${"0".repeat(60)}`,
    collateral_token: `0x${"0".repeat(40)}`,
    collateral_symbol: null,
    lltv: "0",
  };
  const raw = {
    ...json,
    markets: [...json.markets, idleMarket],
    route_totals: { ...json.route_totals, [`supply:${idleMarket.id}`]: 1 },
  };
  const a = MA.morphoRailAnswer(raw);
  const groups = M.morphoRailGroups(a);
  const g = groups.find((x) => x.id === idleMarket.id);
  assert.equal(g.title, "USDC (idle)");
  assert.equal(g.key, "usdc-idle");
  const m = M.buildMorphoRailModel(a, ctxOf(a));
  assert.equal(m.stations[`market:${g.key}`].name, "USDC (idle) market");
  const f = MF.morphoRailFamily(groups);
  assert.equal(f.view(g.key).stations.find((x) => x.id === "market").label, "USDC (idle) market");
  assert.ok(f.groups.some((x) => x.name === "USDC (idle)"));
});

test("liquidator only: no market drawn, As liquidator used, and no line saying the address has no Morpho market", () => {
  // The fixture's vaults set aside: the liquidation alone.
  const l = { ...fixture("liquidator"), vaults: [] };
  const a = MA.morphoRailAnswer(l);
  assert.deepEqual(M.morphoRailGroups(a), []);
  const m = build(l);
  assert.equal(m.routes["as-liquidator"].state, "used");
  const h = SSR();
  assert.match(h.liquidatorOnly, /data-rail-route="as-liquidator" data-rail-state="used"/);
  assert.doesNotMatch(h.liquidatorOnly, /data-morpho-map-empty/);
  assert.match(h.liquidator, /data-rail-route="as-liquidator" data-rail-state="used"/);
  // An address with nothing at all says so.
  assert.match(
    RAW().nothing,
    /data-morpho-map-empty="">This address has no Morpho market or vault on Ethereum in Rails’ index\./,
  );
});

test("gaps, one rule: unserved, too heavy and still reading, with no market to draw, are the line alone", () => {
  const h = RAW();
  for (const [name, gap] of [
    ["unserved", "unserved"],
    ["tooHeavy", "too_heavy"],
    ["reading", "reading"],
  ]) {
    assert.equal([...h[name].matchAll(/data-morpho-map-gap=/g)].length, 1, `${name}: one line`);
    assert.match(h[name], new RegExp(`data-morpho-map-gap="${gap}"`));
    assert.doesNotMatch(h[name], /data-rail-map=|data-rail-svg/, `${name}: no map`);
  }
});

test("fixtures: each made-up address in the loader names a fixture file", () => {
  const src = readFileSync(path.join(REPO, "lib/morpho/rail-map-fixture.ts"), "utf8");
  const pairs = [...src.matchAll(/"(0x[0-9a-f]{40})": "([a-z-]+)"/g)];
  assert.equal(pairs.length, 7);
  for (const [, address, name] of pairs) {
    assert.ok(existsSync(path.join(REPO, "scripts/fixtures/morpho-rail-map", `${name}.json`)), name);
    const j = fixture(name);
    if (j.address) assert.equal(j.address, address, name);
  }
});

test("?tx: one transaction's map, with the whole map under its sheet from the rows or the totals", () => {
  const m = build(json, liquidation);
  assert.equal(m.tx.hash, liquidation);
  assert.equal(m.routes["borrow:usdc-wsteth-86"].state, "used");
  assert.equal(m.routes["borrow:usdc-wbtc-86"].state, "faded");
  assert.equal(m.whole.routes["borrow:usdc-wbtc-86"].state, "used");
  assert.deepEqual(m.stationMarks, [], "settings count the whole history");
  const one = MA.morphoRailAnswer(MA.morphoRailTxJson(json, liquidation));
  const t = M.buildMorphoRailModel(one, ctxOf(MA.morphoRailAnswer(json)), { tx: liquidation });
  assert.equal(t.whole.routes["borrow:usdc-wbtc-86"].state, "used");
  assert.equal(t.whole.lanes["borrowed:usdc-wbtc-86"].touched, true, "the delegate's footpath");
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
      ["zone:usdc-wsteth-86", "USDC / wstETH · 86%"],
      ["zone:usdc-wbtc-86", "USDC / WBTC · 86%"],
    ],
  );
  assert.equal([...h.borrower.matchAll(/data-rail-stub-zone="/g)].length, 0, "no market gathered");
  assert.match(h.borrower, /<a href="[^"]*\?market=usdc-wsteth-86"[^>]*data-rail-open-market="usdc-wsteth-86"/);
  assert.match(railOverviewOf(RAW().marketWsteth), /data-rail-map="" data-rail-view="overview"/);
  const panel = railPanelOf(RAW().marketWsteth);
  assert.match(panel, /<h2 id="[^"]+"[^>]*>USDC \/ wstETH · 86% market<\/h2>/);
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
    m.routes["settle:usdc-wsteth-86"].sections.map((x) => [x.head, x.n, x.kind]),
    [["Settled to collateral", 1, "dot"]],
  );
  assert.deepEqual(
    m.stationMarks.map((x) => [x.id, x.station, x.glyph, x.changes, x.stateLine, x.off ?? false]),
    [
      [
        "activation:usdc-wsteth-86",
        "collateral:usdc-wsteth-86",
        "clock",
        1,
        "Activating, can activate from 8 Dec 2026, 12:00 UTC",
        true,
      ],
      ["freeze:usdc-wsteth-86", "zone:usdc-wsteth-86", "pause", 2, "Frozen now", false],
      ["ban", "account", "ban", 2, "Not banned now", true],
    ],
  );
  // The layout: a fourth row ending in a station, and anchors for the
  // market's and the account's marks in both views.
  const f = MF.morphoRailFamily(groups);
  const over = f.view(null, B.railViewStateOf(m, f.groups, f.groupRoutes, false));
  const settle = over.tracks.find((t) => t.route === "settle:usdc-wsteth-86");
  assert.ok(settle && over.stations.some((s) => s.id === "settled:usdc-wsteth-86" && s.shape === "pill"));
  assert.ok(over.markAnchors["zone:usdc-wsteth-86"] && over.markAnchors.account);
  const own = f.view("usdc-wsteth-86", B.railViewStateOf(m, f.groups, f.groupRoutes, false));
  assert.ok(own.stations.some((s) => s.id === "settled"));
  assert.ok(own.markAnchors["zone:usdc-wsteth-86"] && own.markAnchors.account);
  // Rendered: the route, its station and each glyph, on the overview and
  // on the market's map.
  const h = SSR();
  for (const html of [h.slots, h.slotsMarket]) {
    assert.match(html, /data-rail-route="settle:usdc-wsteth-86" data-rail-state="used"/);
    for (const id of ["activation:usdc-wsteth-86", "freeze:usdc-wsteth-86", "ban"])
      assert.match(html, new RegExp(`data-rail-mark-id="${id}"`), id);
  }
  assert.match(h.slotsMarket, /data-rail-station="settled"/);
  assert.match(h.slots, /data-rail-mark-glyph="pause"/);
  assert.match(h.slotsMarket, /data-rail-mark-glyph="pause"/);
  // Morpho's answer carries none: its map draws no slot.
  for (const html of [h.borrower, h.marketWsteth, h.supplier])
    assert.doesNotMatch(html, /data-rail-route="settle:|data-rail-mark-glyph="(clock|pause|ban)"/);
});

test("fixtures: only on a preview or in local dev; production reads the route for every address", () => {
  const fx = "0x9630000000000000000000000000000000000001";
  const real = "0x1111111111111111111111111111111111111111";
  const cwd = "/app";
  const file = (a, env) => FX.morphoRailFixturePath(a, env, cwd);
  // Production: no fixture for any address, whatever NODE_ENV says.
  assert.equal(file(fx, { VERCEL_ENV: "production", NODE_ENV: "production" }), null);
  assert.equal(
    file(fx, { NODE_ENV: "production" }),
    null,
    "no VERCEL_ENV, NODE_ENV production: next build / next start",
  );
  assert.equal(file(fx, {}), null, "nothing set");
  assert.equal(file(fx, { NODE_ENV: "test" }), null);
  assert.equal(file(fx, { VERCEL_ENV: "production", MORPHO_RAIL_FIXTURE: "/x.json" }), null);
  // Preview (a production build): all seven made-up addresses read theirs.
  const pre = { VERCEL_ENV: "preview", NODE_ENV: "production" };
  assert.equal(file(fx, pre), "/app/scripts/fixtures/morpho-rail-map/borrower.json");
  assert.equal(Object.keys(FX.MORPHO_RAIL_FIXTURE_ADDRESSES).length, 7);
  for (const [addr, name] of Object.entries(FX.MORPHO_RAIL_FIXTURE_ADDRESSES))
    assert.ok(existsSync(file(addr, { ...pre }).replace("/app", REPO)), name);
  // Local dev.
  assert.ok(file(fx, { NODE_ENV: "development" }));
  // A real address reads the route, so a 404 draws the not-served line.
  assert.equal(file(real, pre), null);
  assert.match(RAW().unserved, /data-morpho-map-gap="unserved"/);
  assert.doesNotMatch(RAW().unserved, /data-morpho-map-fixture/);
});

test("fixtures: a fixture render carries the Fixture data banner, a live one does not", () => {
  assert.match(
    RAW().fixtureBanner,
    /data-morpho-map-fixture="">Fixture data: this account is made up, to show the map before Rails serves Morpho’s history\./,
  );
  assert.doesNotMatch(RAW().fixtureOff, /data-morpho-map-fixture/);
});

test("fixtures: a fixture file that cannot be read falls to the live route, with no throw", async () => {
  assert.equal(
    await FX.tryReadMorphoFixture(path.join(REPO, "scripts/fixtures/morpho-rail-map/missing.json")),
    undefined,
  );
  const ok = await FX.tryReadMorphoFixture(path.join(REPO, "scripts/fixtures/morpho-rail-map/borrower.json"));
  assert.ok(ok && ok.markets.length > 0);
});

test("twin keys: a twin's suffixed key falls back to the bare key on a view that holds the twin alone", async () => {
  const FAM = await import("../../lib/shared/rail-map/family.ts");
  const f = { groups: [{ key: "usdc-wsteth-86" }, { key: "usdc-wbtc-86" }] };
  assert.equal(FAM.railGroupFromParam(f, "usdc-wsteth-86"), "usdc-wsteth-86");
  assert.equal(FAM.railGroupFromParam(f, "usdc-wsteth-86-1a2b3c4d"), "usdc-wsteth-86");
  assert.equal(FAM.railGroupFromParam(f, "usdc-dai-86-1a2b3c4d"), null);
  const both = { groups: [...f.groups, { key: "usdc-wsteth-86-1a2b3c4d" }] };
  assert.equal(FAM.railGroupFromParam(both, "usdc-wsteth-86-1a2b3c4d"), "usdc-wsteth-86-1a2b3c4d");
});
