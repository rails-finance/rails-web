// The Compound V3 Base rail map (ui-jobs 963), on the fixtures built to the
// answer's contract (scripts/fixtures/compound-v3-base-rail-map/, SYNTHETIC):
// the Compound V3 family on Base's setting, a zone per Comet the address used
// in the Base catalog's order; the adapter on Base's market keys; a borrower
// on USDC with WETH and cbETH collateral and an absorb; a supplier on USDbC
// and AERO; a repay another account funded, a Bulker supply a smart wallet's
// signer made, a WETH withdrawal to the Bulker with no arrow and one to
// another address on the arrow out; a supply crossing zero with the
// unread-balance line; transfers; the gaps; the fixture gate; the served
// block with state_block, the coverage under the map and the not-counted
// list in the server's words; the trail link; and the page rendered on the
// server inside Base's chain, its transactions linked to Basescan.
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
const CL = await import("../../lib/compound-v3/rail-map-layout.ts");
const FX = await import("../../lib/compound-v3/rail-map-fixture.ts");
const R = await import("../../lib/compound-v3/map-routes.ts");
const COV = await import("../../lib/shared/rail-map/coverage.ts");

const BASE = CF.COMPOUND_V3_BASE_RAIL;
const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/compound-v3-base-rail-map/${name}.json`, import.meta.url), "utf8"));
const WETH = "0x4200000000000000000000000000000000000006";
const CBETH = "0x2ae3f1ec7f1f5012cfeab0185bfc7aa3cf0dec22";
const BULKER = "0x78d0677032a35c63d142a48a2037048871212a8c";
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The page's context for a fixture, as lib/compound-v3/rail-map-page.ts builds it. */
const ctxOf = (name, read = FX.compoundV3FixtureRead(fixture(name), BASE)) => {
  const groups = C.compoundRailGroups(read.answer, read.tokens, BASE);
  return {
    read,
    ctx: {
      groups,
      tokens: read.tokens,
      positionHref: (m) => `/base/compound-v3/${m}/${fixture(name).address}`,
      setting: BASE,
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
const legOf = (name, pred) =>
  fixture(name)
    .rows.flatMap((r) => r.routes.flatMap((h) => h.legs.map((l) => ({ row: r, route: h, leg: l }))))
    .find(pred);

let raw = null;
const RAW = () =>
  (raw ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/compound-v3-base-rail-map.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ),
  ));
let ssr = null;
const SSR = () => (ssr ??= railOneMapEach(RAW()));

test("setting: Base's five Comets in the catalog's order, its Bulker, its api root, Basescan's chain", () => {
  assert.equal(BASE.chain, "base");
  assert.equal(BASE.chainId, 8453);
  assert.equal(BASE.apiRoot, "/api/compound-base");
  assert.equal(BASE.session, "compound-base");
  assert.equal(BASE.explorerPath, "/base/compound-v3");
  assert.deepEqual(BASE.bulkers, [BULKER]);
  assert.deepEqual(
    BASE.markets.map((m) => [m.key, m.baseSymbol, m.label, m.baseDecimals]),
    [
      ["usdc", "USDC", "cUSDCv3", 6],
      ["weth", "WETH", "cWETHv3", 18],
      ["usds", "USDS", "cUSDSv3", 18],
      ["aero", "AERO", "cAEROv3", 18],
      ["usdbc", "USDbC", "cUSDbCv3", 6],
    ],
  );
  // Each market is the Base catalog's, in its order; the Bulker is lib/compound/bulkers.ts's.
  const catalog = readFileSync(path.join(REPO, "lib/compound-base/asset-catalog.ts"), "utf8");
  const order = [...catalog.matchAll(/key: "([a-z]+)",\s+label: "(\w+)",[\s\S]*?baseToken: "(0x[0-9a-f]{40})"/g)];
  assert.deepEqual(
    order.map((m) => [m[1], m[2], m[3]]),
    BASE.markets.map((m) => [m.key, m.label, m.baseToken]),
  );
  assert.match(readFileSync(path.join(REPO, "lib/compound/bulkers.ts"), "utf8"), new RegExp(`"${BULKER}"`));
  assert.equal(CF.compoundV3RailSetting("base"), BASE);
  assert.equal(CF.compoundV3RailSetting(), CF.COMPOUND_V3_ETHEREUM_RAIL);
});

test("fixtures: seven made-up addresses on 0x982c, each synthetic, on Base's markets and Base's tokens", () => {
  const names = Object.entries(FX.COMPOUND_V3_BASE_RAIL_FIXTURE_ADDRESSES);
  assert.equal(names.length, 7);
  const tokens = readFileSync(path.join(REPO, "lib/morpho/supply-tokens.ts"), "utf8");
  const base8453 = tokens.slice(tokens.indexOf("8453:"));
  for (const [addr, name] of names) {
    assert.match(addr, /^0x982c0{34}0[1-7]$/);
    const json = fixture(name);
    assert.match(json._note, /^SYNTHETIC/, name);
    if (json.address) assert.equal(json.address, addr, name);
    for (const m of json.markets ?? [])
      assert.ok(
        BASE.markets.some((x) => x.key === m),
        m,
      );
    for (const a of Object.keys(json._tokens ?? {})) assert.match(base8453, new RegExp(`"${a}"`), a);
    assert.doesNotMatch(JSON.stringify(json), /0x963/, name);
  }
  assert.deepEqual(fixture("borrower").not_counted, [
    "rewards",
    "manager-approvals",
    "interest",
    "ethereum",
    "arbitrum",
    "optimism",
    "as-absorber",
  ]);
  assert.deepEqual(fixture("crossing").not_counted.slice(-1), ["unread-balance"]);
});

test("fixture gate: Base's folder and variable; production and real addresses never", () => {
  const cwd = "/repo";
  const a1 = "0x982c000000000000000000000000000000000001";
  const file = (a, env, s = BASE) => FX.compoundV3RailFixturePath(a, env, cwd, s);
  assert.equal(file(a1, { VERCEL_ENV: "preview" }), "/repo/scripts/fixtures/compound-v3-base-rail-map/borrower.json");
  assert.equal(file(a1, { NODE_ENV: "development" }), "/repo/scripts/fixtures/compound-v3-base-rail-map/borrower.json");
  assert.equal(file(a1, { VERCEL_ENV: "production", NODE_ENV: "production" }), null);
  // Base's addresses are not Ethereum's fixtures, nor Ethereum's Base's.
  assert.equal(file(a1, { NODE_ENV: "development" }, CF.COMPOUND_V3_ETHEREUM_RAIL), null);
  assert.equal(file("0x963000000000000000000000000000000000c301", { NODE_ENV: "development" }), null);
  assert.equal(file(WETH, { NODE_ENV: "development", COMPOUND_V3_BASE_RAIL_FIXTURE: "/x.json" }), "/x.json");
  assert.equal(file(WETH, { NODE_ENV: "development", COMPOUND_V3_RAIL_FIXTURE: "/x.json" }), null);
  assert.equal(FX.compoundV3FixtureRead(fixture("error"), BASE), null);
  const shared = readFileSync(path.join(REPO, "lib/shared/rail-map/fixture.ts"), "utf8");
  assert.match(shared, /lib\/compound-v3\/rail-map-fixture\.ts on Ethereum, Base and Arbitrum/);
  const config = readFileSync(path.join(REPO, "next.config.ts"), "utf8");
  assert.match(
    config,
    /"\/base\/compound-v3\/map\/\[address\]": \["\.\/scripts\/fixtures\/compound-v3-base-rail-map\/\*\*"\]/,
  );
});

test("adapter: Base's market keys; Ethereum's usdt is not a Base market, nor Base's usdbc an Ethereum one", () => {
  assert.deepEqual(C.compoundRouteRef("supply:usdbc:base", BASE), { kind: "supply", market: "usdbc", asset: "base" });
  assert.deepEqual(C.compoundRouteRef("transferred:aero", BASE), { kind: "transfer", market: "aero", asset: "" });
  assert.deepEqual(C.compoundRouteRef(`collateral:usdc:${CBETH}`, BASE), {
    kind: "collateral",
    market: "usdc",
    asset: CBETH,
  });
  assert.equal(C.compoundRouteRef("supply:usdt:base", BASE), null);
  assert.equal(C.compoundRouteRef("supply:usdbc:base"), null);
  const a = C.compoundRailAnswer(fixture("borrower"), BASE);
  assert.equal(a.block, "54100500");
  assert.equal(a.stateBlock, "54100100");
  assert.equal(
    a.eventsNote,
    "The map reads the Comets' events on Base through block 54100500; balances are read through block 54100100.",
  );
  assert.deepEqual(a.markets, ["usdc"]);
  // The absorb's routes and signals sorted by id, as the server sorts them.
  const absorb = fixture("borrower").rows.find((r) => r.signals.length);
  assert.deepEqual(
    absorb.routes.map((h) => h.id),
    [...absorb.routes.map((h) => h.id)].sort(),
  );
  assert.deepEqual(
    a.rows.find((r) => r.signals.length).signals.map((s) => s.asset),
    [CBETH, WETH, "base"],
  );
  // Read on Ethereum's setting, nothing of Base's markets is drawn.
  const eth = C.compoundRailAnswer(fixture("supplier"));
  assert.deepEqual(eth.markets, []);
  assert.deepEqual(
    eth.rows.flatMap((r) => r.routes),
    [],
  );
  // No state_block, no stateBlock.
  const { state_block, ...served } = fixture("borrower").served_thru_block;
  assert.equal(
    "stateBlock" in C.compoundRailAnswer({ ...fixture("borrower"), served_thru_block: served }, BASE),
    false,
  );
});

test("coverage: read from served_thru_block; null where it could not tell; absent where the answer carries none", () => {
  const read = FX.compoundV3FixtureRead(fixture("borrower"), BASE);
  assert.equal(read.coverage.historyComplete, true);
  assert.equal(read.coverage.deployBlock, 2197607);
  assert.equal(FX.compoundV3FixtureRead(fixture("crossing"), BASE).coverage.historyComplete, false);
  assert.equal(FX.compoundV3FixtureRead(fixture("transfers"), BASE).coverage, null);
  const { coverage, ...rest } = fixture("borrower").served_thru_block;
  assert.equal(
    "coverage" in FX.compoundV3FixtureRead({ ...fixture("borrower"), served_thru_block: rest }, BASE),
    false,
  );
  assert.equal(COV.railLaneCoverage({ served_thru_block: { coverage: null } }), null);
  // Ethereum's answers carry none.
  assert.equal(
    "coverage" in
      FX.compoundV3FixtureRead(
        JSON.parse(readFileSync(path.join(REPO, "scripts/fixtures/compound-v3-rail-map/borrower.json"), "utf8")),
      ),
    false,
  );
});

test("01 borrower: WETH and cbETH collateral on USDC, borrowed and repaid, an absorb on the debt and both collaterals", () => {
  const m = modelOf("borrower");
  assert.equal(m.gap, null);
  assert.equal(m.total, 6);
  assert.deepEqual(used(m), [
    ["supply:usdc", 1],
    ["borrow:usdc", 3],
    ["collateral-weth:usdc", 3],
    ["collateral-cbeth:usdc", 2],
  ]);
  assert.deepEqual(heads(m.routes["borrow:usdc"]), [
    ["Borrowed", 1],
    ["Repaid", 1],
    ["Debt paid off by the market", 1],
  ]);
  assert.deepEqual(heads(m.routes["collateral-cbeth:usdc"]), [
    ["Supplied", 1],
    ["Collateral taken", 1],
  ]);
  assert.deepEqual(heads(m.routes["supply:usdc"]), [["Left over, returned to this address", 1]]);
  for (const s of ["absorbed:usdc", "seized-weth:usdc", "seized-cbeth:usdc"]) assert.ok(m.signals.includes(s), s);
  // Base's USDC, in its decimals, and cbETH's stored ones.
  const borrowed = m.routes["borrow:usdc"].sections[0].flows[0].amounts[0];
  assert.deepEqual(
    [borrowed.asset, borrowed.address, borrowed.decimals],
    ["USDC", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", 6],
  );
  const cb = m.routes["collateral-cbeth:usdc"].sections[0].flows[0].amounts[0];
  assert.deepEqual([cb.asset, cb.decimals], ["cbETH", 18]);
  assert.deepEqual(m.routes["borrow:usdc"].places, [
    { label: "USDC market position", href: "/base/compound-v3/usdc/0x982c000000000000000000000000000000000001" },
  ]);
  // The receipts name Base's route and Base's copy of the events.
  assert.match(m.routes["borrow:usdc"].sections[0].flows[0].amounts[0].receipt.via, /^GET \/api\/compound-base\/rail/);
  assert.deepEqual(
    m.holder.map((f) => [f.words, f.amounts[0].text]),
    [
      ["USDC market: USDC supplied", "210.00"],
      ["USDC market: WETH collateral", "2.00"],
    ],
  );
  // A base balance is the block state's; a collateral the sum of its events.
  assert.equal(
    m.holder[0].amounts[0].receipt.summary,
    "210.00 USDC supplied as of block 54,080,000, from the balance Rails read at that block.",
  );
  assert.equal(
    m.holder[1].amounts[0].receipt.summary,
    "2.00 WETH collateral as of block 54,080,000, the sum of this address’s events on this collateral in the USDC market.",
  );
  assert.match(
    m.holder[0].amounts[0].receipt.via,
    /^GET \/api\/compound-base\/rail\/<address> · positions\.balance_raw$/,
  );
  assert.deepEqual(m.footpaths, []);
});

test("colours: each of Base's five markets its own; none takes the maroon every other asset shares", () => {
  const groups = BASE.markets.map((m) => ({ baseSymbol: m.baseSymbol }));
  const inks = groups.map((g) => CF.compoundGroupColour(g).light);
  assert.equal(new Set(inks).size, 5);
  assert.ok(!inks.includes("#823A62"));
  // Ethereum's three keep the shared table's.
  assert.deepEqual(
    CF.COMPOUND_V3_ETHEREUM_RAIL.markets.map((m) => CF.compoundGroupColour(m).light),
    ["#6950A1", "#003688", "#00782A"],
  );
});

test("02 supplier: USDbC and AERO markets, zones in Base's catalog order", () => {
  const m = modelOf("supplier");
  assert.deepEqual(used(m), [
    ["supply:aero", 1],
    ["supply:usdbc", 2],
  ]);
  assert.deepEqual(heads(m.routes["supply:usdbc"]), [
    ["Supplied", 1],
    ["Withdrawn", 1],
  ]);
  assert.deepEqual(
    m.holder.map((f) => [f.words, f.amounts[0].text]),
    [
      ["AERO market: AERO supplied", "12.0K"],
      ["USDbC market: USDbC supplied", "40.0K"],
    ],
  );
  const f = CF.compoundRailFamily(ctxOf("supplier").ctx.groups, BASE);
  assert.equal(f.chainId, 8453);
  assert.deepEqual(
    f.groups.map((g) => [g.key, g.name]),
    [
      ["aero", "AERO market"],
      ["usdbc", "USDbC market"],
    ],
  );
  assert.deepEqual(
    f
      .view(null)
      .zones.filter((z) => z.title)
      .map((z) => z.title.text),
    ["AERO market", "USDbC market"],
  );
  assert.ok(f.view("usdbc").stations.some((s) => s.id === "comet" && s.label === "cUSDbCv3"));
});

test("03 funded: a repay by another account and a Bulker supply a smart wallet's signer made, on the owner's routes", () => {
  const repay = legOf("funded", (x) => x.leg.action === "repay").leg.funded_by;
  const signer = legOf("funded", (x) => x.leg.funded_via === "bulker").leg.funded_by;
  const m = modelOf("funded");
  assert.deepEqual(heads(m.routes["borrow:usdc"]), [
    ["Borrowed", 1],
    [`Repaid by ${short(repay)}`, 1],
  ]);
  assert.deepEqual(heads(m.routes["supply:weth"]), [
    ["Supplied", 1],
    [`Supplied by ${short(signer)} through the Bulker`, 1],
    ["Withdrawn", 2],
  ]);
  assert.deepEqual(m.footpaths, []);
  assert.deepEqual(m.stationMarks, []);
});

test("03 funded: a WETH withdrawal to the Bulker has no arrow; one to another address is on the arrow out", () => {
  const m = modelOf("funded");
  const out = m.routes["withdrawn-to"];
  const to = legOf("funded", (x) => x.leg.value_to).leg.value_to;
  assert.equal(out.state, "used");
  assert.equal(out.txs.length, 1);
  assert.match(out.notes.join(" "), new RegExp(`^The funds went to ${short(to)}\\.$`));
  assert.deepEqual(
    out.sections[0].flows.flatMap((f) => f.amounts.map((a) => [a.asset, a.address, a.raw])),
    [["WETH", WETH, "500000000000000000"]],
  );
  const bulkerTx = legOf("funded", (x) => x.leg.action === "withdraw" && !x.leg.value_to).row.tx_hash;
  assert.ok(m.routes["supply:weth"].txs.includes(bulkerTx));
  assert.ok(!out.txs.includes(bulkerTx));
  // Were the answer to name Base's Bulker, the withdrawal would stay the owner's.
  const j = fixture("funded");
  const named = C.compoundRailAnswer(
    {
      ...j,
      rows: j.rows.map((r) =>
        r.tx_hash === bulkerTx
          ? { ...r, routes: r.routes.map((h) => ({ ...h, legs: h.legs.map((l) => ({ ...l, value_to: BULKER })) })) }
          : r,
      ),
    },
    BASE,
  );
  const nm = C.buildCompoundRailModel(named, ctxOf("funded").ctx, { owner: j.address });
  assert.equal(nm.routes["withdrawn-to"].txs.length, 1);
  // Ethereum's Bulker is not Base's: to it, the arrow out.
  const eth = C.compoundRailAnswer(
    {
      ...j,
      rows: j.rows.map((r) =>
        r.tx_hash === bulkerTx
          ? {
              ...r,
              routes: r.routes.map((h) => ({
                ...h,
                legs: h.legs.map((l) => ({ ...l, value_to: "0xa397a8c2086c554b531c02e29f3291c9704b00c7" })),
              })),
            }
          : r,
      ),
    },
    BASE,
  );
  assert.equal(
    C.buildCompoundRailModel(eth, ctxOf("funded").ctx, { owner: j.address }).routes["withdrawn-to"].txs.length,
    2,
  );
});

test("04 crossing: one supply repays then deposits, one withdrawal withdraws then borrows; the unread-balance line", () => {
  const m = modelOf("crossing");
  assert.deepEqual(heads(m.routes["borrow:usdc"]), [
    ["Borrowed", 2],
    ["Repaid", 1],
  ]);
  assert.deepEqual(heads(m.routes["supply:usdc"]), [
    ["Supplied", 1],
    ["Withdrawn", 1],
  ]);
  const cross = fixture("crossing").rows.find((r) => r.routes.length === 2 && r.routes[0].way === "to").tx_hash;
  const one = modelOf("crossing", { tx: cross });
  const sec = (id) => one.routes[id].sections.map((s) => [s.head, s.flows[0].amounts[0].raw]);
  assert.deepEqual(sec("borrow:usdc"), [["Repaid", "5000000000"]]);
  assert.deepEqual(sec("supply:usdc"), [["Supplied", "3000000000"]]);
  assert.equal(m.holder[0].words, "USDC market: USDC borrowed");
  // With unread-balance listed, the base balance may be carried from an earlier read.
  assert.deepEqual(
    m.holder.map((f) => f.amounts[0].receipt.summary),
    [
      "1.0K USDC owed as of block 54,050,000, from the balance Rails read at that block, which may be carried from an earlier read.",
      "10.00 WETH collateral as of block 54,010,000, the sum of this address’s events on this collateral in the USDC market.",
    ],
  );
  const h = SSR();
  assert.match(
    h.crossing,
    /data-not-counted="unread-balance">Rails has not read the balance at 2 of the address(&#x27;|')s events, so their balances, and how each splits between repaying, supplying, withdrawing and borrowing, carry the last balance Rails read plus the amounts since\.</,
  );
  assert.doesNotMatch(h.borrower, /data-not-counted="unread-balance"/);
});

test("unread-balance at one event: the server's singular sentence, verbatim", () => {
  const ONE =
    "Rails has not read the balance at 1 of the address's events, so its balance, and how it splits between repaying, supplying, withdrawing and borrowing, carries the last balance Rails read plus the amounts since.";
  const j = fixture("crossing");
  const read = FX.compoundV3FixtureRead(
    {
      ...j,
      served_thru_block: { ...j.served_thru_block, unread_balance_rows: 1 },
      not_counted_reason: { ...j.not_counted_reason, "unread-balance": ONE },
    },
    BASE,
  );
  assert.equal(read.answer.notCountedReason["unread-balance"], ONE);
});

test("balances-unavailable: the server's line verbatim; a base balance worked from the amounts", () => {
  const h = SSR();
  assert.match(
    h.unavailable,
    /data-not-counted="balances-unavailable">Rails could not read the balances right now, so how each base event splits between repaying, supplying, withdrawing and borrowing is worked from the amounts alone\.</,
  );
  assert.doesNotMatch(h.unavailable, /data-not-counted="unread-balance"/);
  // The served line drops the balances clause: the server's note, and the web's own without one.
  for (const html of [h.unavailable, h.unavailableNoNote])
    assert.match(
      html,
      /data-compound-v3-map-served="54100500" data-compound-v3-map-state-block="54100100">The map reads the Comets(&#x27;|') events on Base through block (54100500|54,100,500)\.</,
    );
  assert.match(h.unavailableNoNote, />The map reads the Comets(&#x27;|') events on Base through block 54,100,500\.</);
  assert.match(h.unavailable, />The map reads the Comets(&#x27;|') events on Base through block 54100500\.</);
  const j = fixture("crossing");
  const a = C.compoundRailAnswer({ ...j, not_counted: ["rewards", "balances-unavailable"] }, BASE);
  const m = C.buildCompoundRailModel(a, ctxOf("crossing").ctx, { owner: j.address });
  assert.equal(
    m.holder[0].amounts[0].receipt.summary,
    "1.0K USDC owed as of block 54,050,000, worked from the amounts of this address’s events in the USDC market, as Rails could not read the balances right now.",
  );
});

test("05 transfers: base and collateral moved inside the USDC market, naming the other accounts", () => {
  const m = modelOf("transfers");
  assert.deepEqual(used(m), [
    ["supply:usdc", 1],
    ["collateral-weth:usdc", 1],
    ["transfer:usdc", 3],
  ]);
  assert.deepEqual(heads(m.routes["transfer:usdc"]), [
    ["Sent to another account", 2],
    ["Received from another account", 1],
  ]);
  assert.equal(m.routes["withdrawn-to"].state, "untouched");
  const v = CL.compoundRailView(ctxOf("transfers").ctx.groups, "usdc");
  assert.deepEqual(v.routeStations["transfer:usdc"], ["transferred"]);
});

test("06 too heavy counts nothing over Base's five markets; 07 the error reads as the index unread", () => {
  const j = fixture("too-heavy");
  assert.equal(j.reason, "the address has more than 20,000 stored Compound V3 Base rows, so its rail is not stated");
  assert.equal(j.marks, null);
  assert.equal(j.served_thru_block.unread_balance_rows, null);
  assert.deepEqual(fixture("error").error, "read failed");
  const m = modelOf("too-heavy");
  assert.equal(m.gap, "too_heavy");
  for (const r of Object.values(m.routes)) assert.equal(r.state, "not-counted", r.id);
  assert.deepEqual(
    ctxOf("too-heavy").ctx.groups.map((g) => g.key),
    ["usdc", "weth", "usds", "aero", "usdbc"],
  );
  const h = SSR();
  assert.match(h.tooHeavy, /data-compound-v3-map-gap="too_heavy">This address has too many transactions for one page/);
  // ?tx= past the gate: too heavy, no rows, the tx echoed; the map states the gap.
  const tx = fixture("borrower").rows[0].tx_hash;
  const one = C.buildCompoundRailModel(C.compoundRailAnswer({ ...j, tx }, BASE), ctxOf("too-heavy").ctx, {
    owner: j.address,
    tx,
  });
  assert.equal(one.gap, "too_heavy");
  assert.equal(one.tx, null);
  assert.match(
    h.tooHeavyTx,
    /data-compound-v3-map-gap="too_heavy">This address has too many transactions for one page/,
  );
  assert.match(h.unserved, /data-compound-v3-map-gap="unserved">Rails does not serve this map’s history yet/);
  assert.match(h.unread, /The index did not answer for this address\./);
  assert.doesNotMatch(h.unread, /data-rail-map/);
});

test("rendered: Base's anatomy, the banner naming Base, the served block with state_block, the coverage line, the reasons verbatim", () => {
  const h = SSR();
  assert.match(h.borrower, /data-anatomy="O12·compound-v3-base"/);
  assert.match(h.borrower, /data-anatomy="O12\.1·compound-v3-base"/);
  assert.doesNotMatch(h.borrower, /data-anatomy="O12(\.1)?·compound-v3"/);
  assert.match(
    h.borrower,
    /data-compound-v3-map-fixture=""[^>]*>Fixture data: this account is made up, to show the map before Rails serves Compound V3’s history on Base\.</,
  );
  assert.match(
    h.borrower,
    /data-compound-v3-map-served="54100500" data-compound-v3-map-state-block="54100100">The map reads the Comets(&#x27;|') events on Base through block 54100500; balances are read through block 54100100\.</,
  );
  assert.match(
    h.borrower,
    /data-compound-v3-map-coverage="">Rails holds the Comets’ events from their first blocks\.</,
  );
  assert.match(
    h.crossing,
    /data-compound-v3-map-coverage="">Rails is still reading the Comets’ history and has reached block 21,480,000, so this map may miss events between that block and where the live index takes over, block 34,000,000\.</,
  );
  assert.match(
    h.transfers,
    /data-compound-v3-map-coverage="">Rails could not read how complete its record of the Comets is\.</,
  );
  assert.doesNotMatch(h.coverageNone, /data-compound-v3-map-coverage/);
  const reasons = fixture("supplier").not_counted_reason;
  for (const id of fixture("supplier").not_counted) {
    const esc = reasons[id].replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "(&#x27;|')");
    assert.match(h.supplier, new RegExp(`data-not-counted="${id}"[^>]*>${esc}<`), id);
  }
  assert.match(
    h.borrower,
    /<a href="\/base\/compound-v3\/map\/0x982c000000000000000000000000000000000001\?market=usdc"/,
  );
  assert.match(h.marketSupplier, /data-rail-station="comet"/);
  for (const html of [h.funded, h.marketFunded])
    assert.doesNotMatch(html, /data-rail-footpath|data-rail-station="party-/);
  assert.doesNotMatch(Object.values(RAW()).join(""), /footpath</i, "no footpath in reader copy");
});

test("rendered: transactions link to Basescan, never Etherscan", () => {
  const h = SSR();
  assert.match(h.txAbsorb, /https:\/\/basescan\.org\/tx\/0x[0-9a-f]{64}/);
  for (const [k, html] of Object.entries(RAW())) assert.doesNotMatch(html, /etherscan\.io/, k);
});

test("served line: where the answer carries no events_note, the web's sentence in the server's words", async () => {
  const { events_note, ...served } = fixture("borrower").served_thru_block;
  const json = { ...fixture("borrower"), served_thru_block: served };
  const read = FX.compoundV3FixtureRead(json, BASE);
  const view = readFileSync(path.join(REPO, "components/protocol/compound/compound-one-map-page.tsx"), "utf8");
  assert.match(view, /`The map reads the Comets' events on Base through block \$\{block\}/);
  assert.match(view, /; balances are read through block \$\{state\}/);
  assert.equal(read.answer.eventsNote, undefined);
  assert.equal(read.answer.stateBlock, "54100100");
});

test("routes: the Base map's path; the Base position page's trail links it", () => {
  assert.equal(
    R.compoundV3MapHref("0xABCDEF0000000000000000000000000000000001", "base"),
    "/base/compound-v3/map/0xabcdef0000000000000000000000000000000001",
  );
  assert.equal(
    R.compoundV3MapHref("0xABCDEF0000000000000000000000000000000001"),
    "/ethereum/compound-v3/map/0xabcdef0000000000000000000000000000000001",
  );
  const trail = readFileSync(path.join(REPO, "components/protocol/compound/compound-v3-trail.tsx"), "utf8");
  assert.match(trail, /chain === "ethereum" \? map : \{ \.\.\.map, href: compoundV3MapHref\(w, chain\) \}/);
  const dep = readFileSync(path.join(REPO, "lib/compound-base/page-deployment.ts"), "utf8");
  assert.match(dep, /railMap: "base"/);
  const page = readFileSync(path.join(REPO, "components/protocol/compound/compound-wallet-page.tsx"), "utf8");
  assert.match(page, /trail: compoundV3Trail\(wallet, d\.railMap\)/);
  const notFound = readFileSync(path.join(REPO, "app/(map)/base/compound-v3/map/[address]/not-found.tsx"), "utf8");
  assert.match(notFound, /heading="Not a Compound V3 map on Base"/);
  const base = readFileSync(path.join(REPO, "app/(map)/base/compound-v3/map/[address]/page.tsx"), "utf8");
  assert.match(base, /loadCompoundV3Rail\(address, "base"\)/);
  assert.match(base, /compoundOneState\(address, read, tx, COMPOUND_V3_BASE_RAIL\)/);
});
