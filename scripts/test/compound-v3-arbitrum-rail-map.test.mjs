// The Compound V3 Arbitrum rail map (ui-jobs 963), on fixtures the route
// gave for made-up stored logs (scripts/fixtures/compound-v3-arbitrum-rail-map/,
// SYNTHETIC): the Compound V3 family on Arbitrum's setting, a zone per Comet
// the address used in the Arbitrum catalog's order; the adapter on Arbitrum's
// market keys; a borrower on USDC with WETH and wstETH collateral and an
// absorb; a supplier on USDC.e, USD₮0 and WETH; a repay another account
// funded, a Bulker supply a Safe signed, a WETH withdrawal to the Bulker with
// no arrow and one to another address on the arrow out; a supply and a
// withdraw split at zero, transfers, no position read; an address Rails has
// not read, linked to its positions; the gaps; the fixture gate; the served
// note, confirmed and not; the holdings from the position page's read; the
// colours; the trail; and the page rendered on the server inside Arbitrum's
// chain, its transactions linked to Arbiscan.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { railOneMapEach } from "./rail-map-panel.mjs";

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
const C = await import("../../lib/compound-v3/rail-map.ts");
const CF = await import("../../lib/compound-v3/rail-map-family.ts");
const FX = await import("../../lib/compound-v3/rail-map-fixture.ts");
const R = await import("../../lib/compound-v3/map-routes.ts");

const ARB = CF.COMPOUND_V3_ARBITRUM_RAIL;
const DIR = "compound-v3-arbitrum-rail-map";
const fixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${DIR}/${name}.json`, import.meta.url), "utf8"));
const BULKER = "0xbde8f31d2ddda895264e27dd990fab3dc87b372d";
const OTHER = "0x6b3c00000000000000000000000000000000a101";
const SAFE = "0x6b3c00000000000000000000000000000000a102";
const DEST = "0x6b3c00000000000000000000000000000000a103";

const ctxOf = (name, read = FX.compoundV3FixtureRead(fixture(name), ARB)) => {
  const groups = C.compoundRailGroups(read.answer, read.tokens, ARB);
  return {
    read,
    ctx: {
      groups,
      tokens: read.tokens,
      positionHref: (m) => `/arbitrum/compound-v3/${m}/${fixture(name).address}`,
      setting: ARB,
    },
  };
};
const modelOf = (name, opts = {}) => {
  const { read, ctx } = ctxOf(name);
  return C.buildCompoundRailModel(read.answer, ctx, { owner: fixture(name).address, ...opts });
};
const used = (m) =>
  Object.values(m.routes)
    .filter((r) => r.state === "used")
    .map((r) => [r.id, r.txs.length]);
const heads = (r) => r.sections.map((s) => [s.head, s.n]);
const legsOf = (name) =>
  fixture(name).rows.flatMap((r) => r.routes.flatMap((h) => h.legs.map((l) => ({ row: r, route: h, leg: l }))));

let raw = null;
const RAW = () =>
  (raw ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/compound-v3-arbitrum-rail-map.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ),
  ));
let ssr = null;
const SSR = () => (ssr ??= railOneMapEach(RAW()));

test("setting: Arbitrum's four Comets in the catalog's order, its Bulker, its api root, its session", () => {
  assert.equal(ARB.chain, "arbitrum");
  assert.equal(ARB.chainId, 42161);
  assert.equal(ARB.apiRoot, "/api/compound-v3-arbitrum");
  assert.equal(ARB.session, "compound-v3-arbitrum");
  assert.equal(ARB.explorerPath, "/arbitrum/compound-v3");
  assert.equal(ARB.holdings, "position-read");
  assert.deepEqual(ARB.bulkers, [BULKER]);
  assert.deepEqual(
    ARB.markets.map((m) => [m.key, m.baseSymbol, m.label, m.baseDecimals]),
    [
      ["usdc", "USDC", "cUSDCv3", 6],
      ["usdce", "USDC.e", "cUSDCev3", 6],
      ["usdt", "USD₮0", "cUSDTv3", 6],
      ["weth", "WETH", "cWETHv3", 18],
    ],
  );
  const catalog = readFileSync(path.join(REPO, "lib/compound-arbitrum/asset-catalog.ts"), "utf8");
  const order = [
    ...catalog.matchAll(
      /key: "([a-z]+)",\s+label: "(\w+)",\s+comet: "0x[0-9a-f]{40}",\s+baseSymbol: "[^"]+",\s+baseToken: "(0x[0-9a-f]{40})"/g,
    ),
  ];
  assert.deepEqual(
    order.map((m) => [m[1], m[2], m[3]]),
    ARB.markets.map((m) => [m.key, m.label, m.baseToken]),
  );
  assert.equal(CF.compoundV3RailSetting("arbitrum"), ARB);
  assert.equal(CF.compoundV3RailSetting("base"), CF.COMPOUND_V3_BASE_RAIL);
  assert.equal(CF.compoundV3RailSetting(), CF.COMPOUND_V3_ETHEREUM_RAIL);
});

test("fixtures: eight made-up addresses on 0x963a, each synthetic, on Arbitrum's markets", () => {
  const names = Object.entries(FX.COMPOUND_V3_ARBITRUM_RAIL_FIXTURE_ADDRESSES);
  assert.equal(names.length, 8);
  for (const [addr, name] of names) {
    assert.match(addr, /^0x963a0{35}[1-8]$/);
    const j = fixture(name);
    assert.match(j._note, /^SYNTHETIC: /, name);
    if (name === "error") continue;
    assert.equal(j.address, addr, name);
    for (const m of j.markets)
      assert.ok(
        ARB.markets.some((x) => x.key === m),
        `${name}: ${m}`,
      );
    assert.deepEqual(j.not_counted.slice(0, 7), [
      "rewards",
      "manager-approvals",
      "interest",
      "ethereum",
      "base",
      "optimism",
      "as-absorber",
    ]);
  }
});

test("fixture gate: Arbitrum's folder and variable; production and real addresses never", () => {
  const dev = { NODE_ENV: "development" };
  const a = "0x963a000000000000000000000000000000000001";
  assert.equal(FX.compoundV3RailFixturePath(a, dev, "/r", ARB), `/r/scripts/fixtures/${DIR}/borrower.json`);
  assert.equal(FX.compoundV3RailFixturePath(a, { NODE_ENV: "production" }, "/r", ARB), null);
  assert.equal(FX.compoundV3RailFixturePath(`0x${"1".repeat(40)}`, dev, "/r", ARB), null);
  assert.equal(
    FX.compoundV3RailFixturePath(a, { ...dev, COMPOUND_V3_ARBITRUM_RAIL_FIXTURE: "/x.json" }, "/r", ARB),
    "/x.json",
  );
  // Base's fixtures are not Arbitrum's.
  assert.equal(FX.compoundV3RailFixturePath("0x982c000000000000000000000000000000000001", dev, "/r", ARB), null);
  const config = readFileSync(path.join(REPO, "next.config.ts"), "utf8");
  assert.match(
    config,
    /"\/arbitrum\/compound-v3\/map\/\[address\]": \["\.\/scripts\/fixtures\/compound-v3-arbitrum-rail-map\/\*\*"\]/,
  );
});

test("adapter: Arbitrum's market keys; Base's usdbc is not one; position_block and not_stored are read", () => {
  const a = C.compoundRailAnswer(fixture("borrower"), ARB);
  assert.deepEqual(a.markets, ["usdc"]);
  assert.equal(a.positionBlock, "401600000");
  assert.equal(C.compoundRouteRef("supply:usdce:base", ARB)?.market, "usdce");
  assert.equal(C.compoundRouteRef("supply:usdbc:base", ARB), null);
  assert.equal(C.compoundRailAnswer(fixture("crossing"), ARB).positionBlock, undefined);
  const ns = C.compoundRailAnswer(fixture("not-stored"), ARB);
  assert.equal(ns.status, "not_stored");
  assert.equal(
    ns.notStoredReason,
    "Rails has not read this address's Compound V3 history on Arbitrum yet. Opening its position page reads and stores it.",
  );
});

test("01 borrower: WETH and wstETH collateral on USDC, borrowed and repaid, an absorb with its credit", () => {
  const m = modelOf("borrower");
  assert.equal(m.gap, null);
  assert.equal(m.total, 6);
  assert.deepEqual(used(m), [
    ["supply:usdc", 1],
    ["borrow:usdc", 3],
    ["collateral-weth:usdc", 3],
    ["collateral-wsteth:usdc", 2],
  ]);
  assert.deepEqual(heads(m.routes["borrow:usdc"]), [
    ["Borrowed", 1],
    ["Repaid", 1],
    ["Debt paid off by the market", 1],
  ]);
  assert.deepEqual(heads(m.routes["supply:usdc"]), [["Left over, credited to this address", 1]]);
  for (const s of ["absorbed:usdc", "seized-weth:usdc", "seized-wsteth:usdc"]) assert.ok(m.signals.includes(s), s);
  const borrowed = m.routes["borrow:usdc"].sections[0].flows[0].amounts[0];
  assert.deepEqual(
    [borrowed.asset, borrowed.address, borrowed.decimals],
    ["USDC", "0xaf88d065e77c8cc2239327c5edb3a432268e5831", 6],
  );
  assert.deepEqual(m.routes["borrow:usdc"].places, [
    { label: "USDC market position", href: "/arbitrum/compound-v3/usdc/0x963a000000000000000000000000000000000001" },
  ]);
  assert.match(borrowed.receipt.via, /^GET \/api\/compound-v3-arbitrum\/rail/);
  // The absorb's credit is the 210 USDC its echo names.
  const credit = legsOf("borrower").find((x) => x.leg.action === "absorb_debt" && x.route.id === "supply:usdc:base");
  assert.equal(credit.leg.amount_raw, "210000000");
});

test("holdings: the position page's read at its block, base and collateral alike; without one, the collateral event sums", () => {
  const m = modelOf("borrower");
  assert.deepEqual(
    m.holder.map((f) => [f.words, f.amounts[0].text, f.amounts[0].receipt.summary]),
    [
      [
        "USDC market: USDC supplied",
        "211.00",
        "211.00 USDC supplied as of block 401,600,000, from the USDC market’s balance as Rails read it when this address’s position page was opened.",
      ],
      [
        "USDC market: WETH collateral",
        "2.00",
        "2.00 WETH collateral as of block 401,600,000, from the USDC market’s balance as Rails read it when this address’s position page was opened.",
      ],
    ],
  );
  assert.match(
    m.holder[0].amounts[0].receipt.via,
    /^GET \/api\/compound-v3-arbitrum\/rail\/<address> · positions\.balance_raw$/,
  );
  const c = modelOf("crossing");
  assert.deepEqual(
    c.holder.map((f) => [f.words, f.amounts[0].receipt.summary]),
    [
      [
        "USDC market: WETH collateral",
        "2.00 WETH collateral as of block 401,750,000, the sum of this address’s events on this collateral in the USDC market.",
      ],
    ],
  );
});

test("colours: each of Arbitrum's four markets its own, none the maroon; USDC.e takes USDbC's red, USD₮0 USDT's green", () => {
  const inks = ARB.markets.map((m) => CF.compoundGroupColour({ baseSymbol: m.baseSymbol }).light);
  assert.equal(new Set(inks).size, 4);
  assert.ok(!inks.includes("#823A62"));
  assert.equal(
    CF.compoundGroupColour({ baseSymbol: "USDC.e" }).light,
    CF.compoundGroupColour({ baseSymbol: "USDbC" }).light,
  );
  assert.equal(
    CF.compoundGroupColour({ baseSymbol: "USD₮0" }).light,
    CF.compoundGroupColour({ baseSymbol: "USDT" }).light,
  );
});

test("02 supplier: USDC.e, USD₮0 and WETH, zones in Arbitrum's catalog order; an echo 1 off is all on the supply side", () => {
  const m = modelOf("supplier");
  assert.deepEqual(
    ctxOf("supplier").ctx.groups.map((g) => g.key),
    ["usdce", "usdt", "weth"],
  );
  assert.deepEqual(used(m), [
    ["supply:usdce", 2],
    ["supply:usdt", 2],
    ["supply:weth", 1],
  ]);
  assert.ok(!Object.values(m.routes).some((r) => r.id.startsWith("borrow:") && r.state === "used"));
});

test("03 funded: a repay another account paid, a Bulker supply a Safe signed, a withdrawal to the Bulker with no arrow, one to another address on it", () => {
  const m = modelOf("funded");
  assert.deepEqual(heads(m.routes["borrow:usdc"]), [
    ["Borrowed", 1],
    ["Repaid by 0x6b3c…a101", 1],
  ]);
  assert.deepEqual(heads(m.routes["supply:weth"]), [
    ["Supplied by 0x6b3c…a102 through the Bulker", 1],
    ["Withdrawn", 2],
  ]);
  assert.deepEqual(heads(m.routes["withdrawn-to"]), [["Withdrawn to another address", 1]]);
  const legs = legsOf("funded");
  assert.deepEqual(
    legs.filter((x) => x.leg.action === "withdraw").map((x) => x.leg.value_to ?? null),
    [DEST, null],
  );
  assert.equal(legs.find((x) => x.leg.funded_via === "bulker").leg.funded_by, SAFE);
  assert.equal(legs.find((x) => x.leg.action === "repay").leg.funded_by, OTHER);
  assert.deepEqual(m.footpaths, []);
});

test("04 crossing: one supply repays then deposits, one withdrawal withdraws then borrows; transfers; the dropped-logs line", () => {
  const legs = legsOf("crossing");
  const of = (action) => legs.filter((x) => x.leg.action === action).map((x) => x.leg.amount_raw);
  assert.deepEqual(of("repay"), ["1000000004"]);
  assert.deepEqual(of("supply"), ["499999996"]);
  assert.deepEqual(of("withdraw"), ["497000000"]);
  assert.deepEqual(of("borrow"), ["303000000", "1000000000"]);
  const m = modelOf("crossing");
  assert.deepEqual(heads(m.routes["transfer:usdc"]), [
    ["Sent to another account", 2],
    ["Received from another account", 1],
  ]);
  const j = fixture("crossing");
  assert.equal(j.served_thru_block.position_block, null);
  assert.equal(
    j.not_counted_reason["dropped-logs"],
    "Rails left out 1 log that only Etherscan reported and the chain did not confirm, so its event is not counted.",
  );
});

test("not stored: no map, the answer's line and a link to the address's positions", () => {
  // The page's state (lib/compound-v3/rail-map-page.ts, through `@/`), rendered.
  const h = RAW().notStored;
  assert.match(h, /data-compound-v3-map-not-stored=""/);
  assert.match(h, /Rails has not read this address(&#x27;|')s Compound V3 history on Arbitrum yet\./);
  assert.match(
    h,
    /<a [^>]*href="\/arbitrum\/compound-v3\/0x963a000000000000000000000000000000000005"[^>]*>Open this address’s Compound V3 positions on Arbitrum</,
  );
  assert.doesNotMatch(h, /data-rail-map/);
});

test("06 too heavy counts nothing over Arbitrum's four markets; 07 the error reads as the index unread", () => {
  const j = fixture("too-heavy");
  assert.equal(
    j.reason,
    "the address has more than 20,000 stored Compound V3 Arbitrum logs, so its rail is not stated",
  );
  const m = modelOf("too-heavy");
  assert.equal(m.gap, "too_heavy");
  for (const r of Object.values(m.routes)) assert.equal(r.state, "not-counted", r.id);
  assert.deepEqual(fixture("error").error, "read failed");
  const h = SSR();
  assert.match(h.tooHeavy, /data-compound-v3-map-gap="too_heavy">This address has too many transactions for one page/);
  assert.match(h.unread, /The index did not answer for this address\./);
});

test("rendered: Arbitrum's anatomy, the banner, the served note confirmed and not, the reasons verbatim", () => {
  const h = SSR();
  assert.match(h.borrower, /data-anatomy="O12·compound-v3-arbitrum"/);
  assert.match(h.borrower, /data-anatomy="O12\.1·compound-v3-arbitrum"/);
  assert.match(RAW().notStored, /data-anatomy="O12·compound-v3-arbitrum"/);
  assert.match(
    h.borrower,
    /data-compound-v3-map-fixture=""[^>]*>Fixture data: this account is made up, to show the map before Rails serves Compound V3’s history on Arbitrum\.</,
  );
  assert.match(
    h.borrower,
    /data-compound-v3-map-served="402000000">The map reads Rails(&#x27;|')s stored Compound V3 history of this address on Arbitrum through block 402000000; it is confirmed against the chain through block 401960000\.</,
  );
  assert.match(
    h.unconfirmed,
    /data-compound-v3-map-served="401950000">The map reads Rails(&#x27;|')s stored Compound V3 history of this address on Arbitrum through block 401950000, which the chain has not yet confirmed\.</,
  );
  assert.match(
    h.noNote,
    /data-compound-v3-map-served="402000000">The map reads Rails(&#x27;|')s stored Compound V3 history of this address on Arbitrum through block 402,000,000\.</,
  );
  assert.doesNotMatch(h.borrower, /data-compound-v3-map-coverage/);
  const reasons = fixture("crossing").not_counted_reason;
  for (const id of fixture("crossing").not_counted) {
    const esc = reasons[id].replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "(&#x27;|')");
    assert.match(h.crossing, new RegExp(`data-not-counted="${id}"[^>]*>${esc}<`), id);
  }
  assert.match(
    h.borrower,
    /<a href="\/arbitrum\/compound-v3\/map\/0x963a000000000000000000000000000000000001\?market=usdc"/,
  );
  assert.match(h.marketSupplier, /data-rail-station="comet"/);
  for (const html of [h.funded, h.marketFunded])
    assert.doesNotMatch(html, /data-rail-footpath|data-rail-station="party-/);
  assert.doesNotMatch(Object.values(RAW()).join(""), /footpath</i, "no footpath in reader copy");
});

test("rendered: transactions link to Arbiscan, never Etherscan or Basescan", () => {
  const h = SSR();
  assert.match(h.txAbsorb, /https:\/\/arbiscan\.io\/tx\/0x[0-9a-f]{64}/);
  for (const [k, html] of Object.entries(RAW())) assert.doesNotMatch(html, /etherscan\.io|basescan\.org/, k);
});

test("routes: the Arbitrum map's path; the position page and the wallet overview link it", () => {
  assert.equal(
    R.compoundV3MapHref("0xABCDEF0000000000000000000000000000000001", "arbitrum"),
    "/arbitrum/compound-v3/map/0xabcdef0000000000000000000000000000000001",
  );
  const dep = readFileSync(path.join(REPO, "lib/compound-arbitrum/page-deployment.ts"), "utf8");
  assert.match(dep, /railMap: "arbitrum"/);
  const overview = readFileSync(path.join(REPO, "app/(app)/arbitrum/compound-v3/[market]/wallet-overview.tsx"), "utf8");
  assert.match(overview, /trail: compoundV3Trail\(wallet, "arbitrum"\)/);
  const notFound = readFileSync(path.join(REPO, "app/(map)/arbitrum/compound-v3/map/[address]/not-found.tsx"), "utf8");
  assert.match(notFound, /heading="Not a Compound V3 map on Arbitrum"/);
  const page = readFileSync(path.join(REPO, "app/(map)/arbitrum/compound-v3/map/[address]/page.tsx"), "utf8");
  assert.match(page, /loadCompoundV3Rail\(address, "arbitrum"\)/);
  assert.match(page, /compoundOneState\(address, read, tx, COMPOUND_V3_ARBITRUM_RAIL\)/);
});
