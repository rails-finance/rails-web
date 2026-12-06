// The Compound V3 rail map (ui-jobs 963), on the fixtures built to the
// answer's contract (scripts/fixtures/compound-v3-rail-map/, SYNTHETIC): a
// zone per market the address used, titled with its name; the adapter on
// `supply|borrow:<market>:base`, `collateral:<market>:<asset>` and
// `transferred:<market>` ids (rails-server routes/compoundV3Rail.ts); a supply or withdrawal split at zero
// onto both base routes; an absorb on the debt and each collateral, with
// any credit past the debt on the supply and none with bad debt; a row with
// no base_before drawing no base leg; a supply another account funded, and a
// Bulker supply another account signed, drawn acting; a withdrawal sent elsewhere
// on the owner's route and on the arrow out; transfers inside the market;
// what the answer does not count; `?tx=`; the gaps; the fixture gate; the
// trail link; and the page rendered on the server.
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
const C = await import("../../lib/compound-v3/rail-map.ts");
const CF = await import("../../lib/compound-v3/rail-map-family.ts");
const CL = await import("../../lib/compound-v3/rail-map-layout.ts");
const FX = await import("../../lib/compound-v3/rail-map-fixture.ts");
const R = await import("../../lib/compound-v3/map-routes.ts");

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/compound-v3-rail-map/${name}.json`, import.meta.url), "utf8"));
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const WBTC = "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599";
const WSTETH = "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0";

/** The page's context for a fixture, as lib/compound-v3/rail-map-page.ts builds it. */
const ctxOf = (name, read = FX.compoundV3FixtureRead(fixture(name))) => {
  const groups = C.compoundRailGroups(read.answer, read.tokens);
  return {
    read,
    ctx: { groups, tokens: read.tokens, positionHref: (m) => `/ethereum/compound-v3/${m}/${fixture(name).address}` },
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

let raw = null;
const RAW = () =>
  (raw ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/compound-v3-rail-map.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ),
  ));
let ssr = null;
const SSR = () => (ssr ??= railOneMapEach(RAW()));

test("fixtures: eight made-up addresses, each synthetic, on the catalog's markets and Ethereum's tokens", () => {
  const names = Object.entries(FX.COMPOUND_V3_RAIL_FIXTURE_ADDRESSES);
  assert.equal(names.length, 8);
  const tokens = readFileSync(path.join(REPO, "lib/shared/token-addresses.ts"), "utf8");
  for (const [addr, name] of names) {
    assert.match(addr, /^0x963000000000000000000000000000000000c30[1-8]$/);
    const json = fixture(name);
    assert.match(json._note, /^SYNTHETIC/, name);
    if (json.address) assert.equal(json.address, addr, name);
    for (const m of json.markets ?? []) assert.ok(["usdc", "weth", "usdt"].includes(m), m);
    for (const a of Object.keys(json._tokens ?? {})) assert.match(tokens, new RegExp(`"${a}"`), a);
  }
  // The base tokens are the catalog's.
  const catalog = readFileSync(path.join(REPO, "lib/compound/asset-catalog.ts"), "utf8");
  for (const m of C.COMPOUND_V3_RAIL_MARKETS) assert.match(catalog, new RegExp(`baseToken: "${m.baseToken}"`), m.key);
  assert.deepEqual(fixture("borrower").not_counted, [
    "rewards",
    "manager-approvals",
    "interest",
    "base",
    "arbitrum",
    "optimism",
    "as-absorber",
  ]);
});

test("fixture gate: a preview and next dev read the fixtures, production and real addresses never", () => {
  const cwd = "/repo";
  const a1 = "0x963000000000000000000000000000000000c301";
  const file = (a, env) => FX.compoundV3RailFixturePath(a, env, cwd);
  assert.equal(file(a1, { VERCEL_ENV: "preview" }), "/repo/scripts/fixtures/compound-v3-rail-map/borrower.json");
  assert.equal(file(a1, { NODE_ENV: "development" }), "/repo/scripts/fixtures/compound-v3-rail-map/borrower.json");
  assert.equal(file(a1, { VERCEL_ENV: "production", NODE_ENV: "production" }), null);
  assert.equal(file(a1, { NODE_ENV: "production" }), null);
  assert.equal(file(WETH, { VERCEL_ENV: "preview" }), null);
  assert.equal(file(WETH, { NODE_ENV: "development", COMPOUND_V3_RAIL_FIXTURE: "/x.json" }), "/x.json");
  assert.equal(FX.compoundV3FixtureRead(fixture("error")), null);
  assert.equal(FX.compoundV3FixtureRead({ _http_status: 404 }).answer.status, "unserved");
  const shared = readFileSync(path.join(REPO, "lib/shared/rail-map/fixture.ts"), "utf8");
  assert.match(shared, /lib\/compound-v3\/rail-map-fixture\.ts/);
});

test("adapter: base and collateral ids on the catalog's markets; anything else is not drawn", () => {
  assert.deepEqual(C.compoundRouteRef("supply:usdc:base"), { kind: "supply", market: "usdc", asset: "base" });
  assert.deepEqual(C.compoundRouteRef(`collateral:usdc:${WETH.toUpperCase().replace("0X", "0x")}`), {
    kind: "collateral",
    market: "usdc",
    asset: WETH,
  });
  assert.deepEqual(C.compoundRouteRef("transferred:weth"), { kind: "transfer", market: "weth", asset: "" });
  assert.equal(C.compoundRouteRef("transferred:weth:base"), null);
  assert.equal(C.compoundRouteRef("transfer:weth:base"), null);
  assert.equal(C.compoundRouteRef(`supply:usdc:${WETH}`), null);
  assert.equal(C.compoundRouteRef("collateral:usdc:base"), null);
  assert.equal(C.compoundRouteRef("borrow:usdbc:base"), null);
  assert.equal(C.compoundRouteRef("transfers"), null);
  const a = C.compoundRailAnswer(fixture("borrower"));
  assert.match(
    a.eventsNote,
    /^The map reads Rails's Compound V3 event view, whose newest event is at block 24100500; events after it appear once the view is refreshed\.$/,
  );
  assert.equal(a.block, "24100500");
  assert.deepEqual(a.markets, ["usdc"]);
  // The absorb's signals: the debt and each collateral.
  assert.deepEqual(
    a.rows.find((r) => r.signals.length).signals.map((s) => s.asset),
    ["base", WETH, WBTC],
  );
  assert.deepEqual(
    a.positions.map((p) => [p.asset, p.raw]),
    [
      ["base", "210000000"],
      [WETH, "2000000000000000000"],
    ],
  );
});

test("names: a base asset from the catalog, a collateral from the stored names; one none names is short, with no amount", () => {
  const read = FX.compoundV3FixtureRead(fixture("borrower"));
  const groups = C.compoundRailGroups(read.answer, read.tokens);
  assert.deepEqual(
    groups.map((g) => [g.key, g.baseSymbol, g.label, g.collateral.map((c) => [c.kind, c.symbol])]),
    [
      [
        "usdc",
        "USDC",
        "cUSDCv3",
        [
          ["collateral-weth", "WETH"],
          ["collateral-wbtc", "WBTC"],
        ],
      ],
    ],
  );
  // Without the stored names: the address short, and no amounts.
  const bare = C.compoundRailGroups(read.answer, {});
  assert.deepEqual(
    bare[0].collateral.map((c) => c.symbol),
    ["0xc02a…6cc2", "0x2260…c599"],
  );
  const m = C.buildCompoundRailModel(read.answer, { groups: bare, tokens: {}, positionHref: () => "/" });
  const weth = m.routes["collateral-c02aaa:usdc"] ?? m.routes[`${bare[0].collateral[0].kind}:usdc`];
  assert.equal(weth.state, "used");
  assert.deepEqual(weth.flows, []);
  // The base amounts stay: the catalog names them.
  assert.ok(m.routes["borrow:usdc"].flows.length > 0);
});

test("borrower: WETH and WBTC collateral, USDC borrowed and repaid, an absorb on the debt and both collaterals", () => {
  const m = modelOf("borrower");
  assert.equal(m.gap, null);
  assert.equal(m.total, 6);
  assert.deepEqual(used(m), [
    ["supply:usdc", 1],
    ["borrow:usdc", 3],
    ["collateral-weth:usdc", 3],
    ["collateral-wbtc:usdc", 2],
  ]);
  assert.deepEqual(heads(m.routes["borrow:usdc"]), [
    ["Borrowed", 1],
    ["Repaid", 1],
    ["Absorbed by the market", 1],
  ]);
  assert.deepEqual(heads(m.routes["collateral-weth:usdc"]), [
    ["Supplied", 2],
    ["Seized in an absorb", 1],
  ]);
  // The absorb's credit past the debt, on the supply.
  assert.deepEqual(heads(m.routes["supply:usdc"]), [["Credited in an absorb", 1]]);
  for (const s of ["absorbed:usdc", "seized-weth:usdc", "seized-wbtc:usdc"]) assert.ok(m.signals.includes(s), s);
  assert.equal(m.lanes["absorbed:usdc"].touched, true);
  assert.equal(m.lanes["seized-wbtc:usdc"].touched, true);
  assert.equal(m.lanes["to-reserves:usdc"].touched, true);
  assert.equal(m.lanes["absorbed:usdc"].part, "This address had its debt absorbed.");
  // The absorb's marker counts it by its action.
  assert.deepEqual(
    m.routes["borrow:usdc"].marks.find((k) => k.kind === "dot"),
    { kind: "dot", n: 1, words: { one: "absorb", many: "absorbs" } },
  );
  // Amounts in the base's decimals and the collateral's stored ones.
  const borrowed = m.routes["borrow:usdc"].sections[0].flows[0].amounts[0];
  assert.deepEqual([borrowed.asset, borrowed.raw, borrowed.decimals], ["USDC", "20000000000", 6]);
  const wbtc = m.routes["collateral-wbtc:usdc"].sections[0].flows[0].amounts[0];
  assert.deepEqual([wbtc.asset, wbtc.decimals], ["WBTC", 8]);
  assert.deepEqual(m.routes["borrow:usdc"].places, [
    { label: "USDC market position", href: "/ethereum/compound-v3/usdc/0x963000000000000000000000000000000000c301" },
  ]);
  // Holdings now, in tokens, no prices.
  assert.deepEqual(
    m.holder.map((f) => [f.words, f.amounts[0].text]),
    [
      ["USDC market: USDC supplied", "210.00"],
      ["USDC market: WETH collateral", "2.00"],
    ],
  );
  // No marks and no third party.
  assert.deepEqual(m.stationMarks, []);
  assert.deepEqual(m.footpaths, []);
});

test("supplier: USDC supplied and withdrawn, WETH supplied, no debt; a zone per market in the catalog's order", () => {
  const m = modelOf("supplier");
  assert.deepEqual(used(m), [
    ["supply:usdc", 2],
    ["supply:weth", 1],
  ]);
  assert.deepEqual(heads(m.routes["supply:usdc"]), [
    ["Supplied", 1],
    ["Withdrawn", 1],
  ]);
  assert.equal(m.routes["withdrawn-to"].state, "untouched");
  assert.deepEqual(
    m.holder.map((f) => [f.words, f.amounts[0].raw]),
    [
      ["USDC market: USDC supplied", "40000000000"],
      ["WETH market: WETH supplied", "12000000000000000000"],
    ],
  );
  const { ctx } = ctxOf("supplier");
  assert.deepEqual(
    ctx.groups.map((g) => g.key),
    ["usdc", "weth"],
  );
});

test("acting: another account's supply off the owner's routes, drawn acting on the supply and on a collateral", () => {
  const m = modelOf("acting");
  // The owner's routes hold its own withdrawal and its Bulker supply alone.
  assert.deepEqual(heads(m.routes["supply:usdc"]), [["Withdrawn", 1]]);
  assert.deepEqual(heads(m.routes["supply:weth"]), [
    ["Supplied", 1],
    ["Withdrawn", 1],
  ]);
  assert.equal(m.routes["collateral-wsteth:usdc"].state, "untouched");
  assert.deepEqual(
    m.footpaths.map((f) => [f.id, f.station, f.third, f.name]),
    [
      ["acting-supply:usdc", "supply:usdc", "party-supply", "Supplied by 0x4cdc…130e"],
      ["acting-collateral-wsteth:usdc", "collateral-wsteth:usdc", "party-collateral-wsteth", "Supplied by 0x6ce8…74e3"],
      ["acting-supply:weth", "supply:weth", "party-supply", "Supplied by 0xcf84…31b0"],
    ],
  );
  const usdc = m.footpaths[0];
  assert.equal(
    usdc.words,
    "0x4cdc…130e supplied USDC to this address’s supply in the USDC market. The supply is this address’s.",
  );
  assert.deepEqual(
    usdc.sections.map((s) => [s.kind, s.n, s.head, s.flows[0].words, s.flows[0].amounts[0].raw]),
    [["to", 1, "Supplied by 0x4cdc…130e", "added to the supply", "25000000000"]],
  );
  assert.equal(usdc.links[0].text, "0x4cdc…130e");
  assert.match(usdc.links[0].address, /^0x4cdc[0-9a-f]{32}130e$/);
  // Another account's base supply touches the market's supply flows.
  assert.ok(m.signals.includes("funded:usdc"));
  assert.equal(m.lanes["lent-out:usdc"].touched, true);
  // The market map draws each party's station and line, in the party's pink.
  const { ctx } = ctxOf("acting");
  const g = ctx.groups.find((x) => x.key === "usdc");
  assert.deepEqual(g.parties, { supply: "Supplied by 0x4cdc…130e", "collateral-wsteth": "Supplied by 0x6ce8…74e3" });
  const v = CL.compoundRailView(ctx.groups, "usdc", {
    gathered: [],
    open: false,
    marks: {},
    footpaths: ["usdc"],
    footpathIds: m.footpaths.map((f) => f.id),
  });
  assert.deepEqual(
    v.footpaths.map((f) => f.id),
    ["party-supply", "party-collateral-wsteth"],
  );
  const parties = v.stations.filter((s) => s.party);
  assert.deepEqual(
    parties.map((s) => [s.id, s.label]),
    [
      ["party-supply", "Supplied by 0x4cdc…130e"],
      ["party-collateral-wsteth", "Supplied by 0x6ce8…74e3"],
    ],
  );
  // Above the zone for the supply, below it for the collateral.
  const zone = v.zones[0].box;
  assert.ok(parties[0].at[1] < zone.y);
  assert.ok(parties[1].at[1] > zone.y + zone.h);
});

test("withdrawn elsewhere: the owner's route, and the arrow out naming where the value went, the Bulker by name", () => {
  const m = modelOf("acting");
  const out = m.routes["withdrawn-to"];
  assert.equal(out.state, "used");
  assert.equal(out.txs.length, 2);
  assert.deepEqual(heads(out), [["Withdrawn to another address", 2]]);
  assert.match(out.notes.join(" "), /^The funds went to the Bulker and 0x[0-9a-f]{4}…[0-9a-f]{4}\.$/);
  assert.deepEqual(out.sections[0].flows.flatMap((f) => f.amounts.map((a) => a.asset)).sort(), ["USDC", "WETH"]);
  // The overview draws it as an arrow: its far end is outside Compound.
  const { ctx } = ctxOf("acting");
  const v = CL.compoundRailView(ctx.groups, null);
  assert.equal(v.stations.find((s) => s.id === "withdrawn-to").shape, "arrow");
  for (const id of ["rewards", "as-absorber"]) assert.notEqual(v.stations.find((s) => s.id === id).shape, "arrow");
  // A withdrawal back to the owner stays its own.
  const self = C.compoundRailAnswer({
    ...fixture("supplier"),
    rows: fixture("supplier").rows.map((r) => ({
      ...r,
      routes: r.routes.map((h) => ({
        ...h,
        legs: h.legs.map((l) => ({ ...l, value_to: fixture("supplier").address, value_to_name: null })),
      })),
    })),
  });
  const { ctx: sctx } = ctxOf("supplier");
  const sm = C.buildCompoundRailModel(self, sctx, { owner: fixture("supplier").address });
  assert.equal(sm.routes["withdrawn-to"].state, "untouched");
});

test("transfers: base and collateral moved inside the market on Transfer, to a station with no arrow, naming the other accounts", () => {
  const m = modelOf("transfers");
  assert.deepEqual(used(m), [
    ["supply:usdc", 1],
    ["collateral-weth:usdc", 1],
    ["transfer:usdc", 3],
  ]);
  const t = m.routes["transfer:usdc"];
  assert.deepEqual(heads(t), [
    ["Sent to another account", 2],
    ["Received from another account", 1],
  ]);
  assert.match(
    t.notes.join(" "),
    /^The other accounts were 0x[0-9a-f]{4}…[0-9a-f]{4} and 0x[0-9a-f]{4}…[0-9a-f]{4}\.$/,
  );
  assert.deepEqual(t.sections[0].flows.flatMap((f) => f.amounts.map((a) => [a.asset, a.raw])).sort(), [
    ["USDC", "2500000000"],
    ["WETH", "1000000000000000000"],
  ]);
  assert.equal(m.routes["withdrawn-to"].state, "untouched");
  const { ctx } = ctxOf("transfers");
  const over = CL.compoundRailView(ctx.groups, null);
  const st = over.stations.find((s) => s.id === "transferred:usdc");
  assert.equal(st.shape, "pill");
  assert.equal(st.label, "Transferred");
  // Inside the market's zone.
  const z = over.zones.find((x) => x.id === "zone:usdc")?.box ?? over.zones[0].box;
  assert.ok(st.at[1] > z.y && st.at[1] < z.y + z.h);
  const map = CL.compoundRailView(ctx.groups, "usdc");
  assert.deepEqual(map.routeStations["transfer:usdc"], ["transferred"]);
  assert.equal(map.stations.find((s) => s.id === "transferred").shape, "pill");
});

test("zero-crossing: one supply repays then deposits, one withdrawal withdraws then borrows, a leg on each route", () => {
  const m = modelOf("crossing");
  const cross = fixture("crossing").rows.find((r) => r.routes.length === 2 && r.routes[0].way === "to").tx_hash;
  const back = fixture("crossing").rows.find((r) => r.routes.length === 2 && r.routes[0].way === "from").tx_hash;
  assert.ok(m.routes["supply:usdc"].txs.includes(cross) && m.routes["borrow:usdc"].txs.includes(cross));
  assert.ok(m.routes["supply:usdc"].txs.includes(back) && m.routes["borrow:usdc"].txs.includes(back));
  assert.deepEqual(heads(m.routes["borrow:usdc"]), [
    ["Borrowed", 2],
    ["Repaid", 1],
  ]);
  assert.deepEqual(heads(m.routes["supply:usdc"]), [
    ["Supplied", 1],
    ["Withdrawn", 1],
  ]);
  // The crossing transaction's own map: its repay and its deposit.
  const one = modelOf("crossing", { tx: cross });
  const sec = (id) => one.routes[id].sections.map((s) => [s.head, s.flows[0].amounts[0].raw]);
  assert.deepEqual(sec("borrow:usdc"), [["Repaid", "5000000000"]]);
  assert.deepEqual(sec("supply:usdc"), [["Supplied", "3000000000"]]);
  // A flow it did not touch fades on its map.
  assert.equal(one.lanes["absorbed:usdc"].faded, true);
  assert.equal(m.total, 4);
  assert.deepEqual(
    m.holder.map((f) => [f.words, f.amounts[0].raw]),
    [
      ["USDC market: USDC borrowed", "1000000000"],
      ["USDC market: WETH collateral", "10000000000000000000"],
    ],
  );
});

test("?tx: one transaction's map, the whole map under it, a party's line only where it is one of its supplies", () => {
  const absorb = fixture("borrower").rows.find((r) => r.signals.length).tx_hash;
  const m = modelOf("borrower", { tx: absorb });
  assert.equal(m.tx.hash, absorb);
  assert.deepEqual(used(m), [
    ["supply:usdc", 1],
    ["borrow:usdc", 1],
    ["collateral-weth:usdc", 1],
    ["collateral-wbtc:usdc", 1],
  ]);
  assert.equal(m.whole.routes["borrow:usdc"].direct, 3);
  assert.equal(m.lanes["borrowed:usdc"].faded, false);
  assert.equal(m.lanes["seized-weth:usdc"].faded, false);
  assert.equal(m.lanes["absorbed:usdc"].faded, false);
  const funded = fixture("acting").rows.find((r) => r.footpath?.delegate && r.footpath.delegate.startsWith("0x4cdc"));
  const a = modelOf("acting", { tx: funded.tx_hash });
  assert.deepEqual(
    a.footpaths.map((f) => [f.id, f.sections[0].n, f.sections[0].flows.length]),
    [["acting-supply:usdc", 1, 0]],
  );
  assert.ok(a.signals.includes("funded:usdc"));
  const other = modelOf("acting", { tx: fixture("acting").rows.find((r) => r.routes.length).tx_hash });
  assert.deepEqual(other.footpaths, []);
  // A hash the rows do not hold: the address's map and a notice.
  const miss = modelOf("borrower", { tx: `0x${"ab".repeat(32)}` });
  assert.equal(miss.tx, null);
  assert.ok(miss.txNotice);
  assert.equal(
    modelOf("borrower", { tx: "nope" }).txNotice,
    "This is not a transaction hash, so the map shows all transactions.",
  );
});

test("not counted: Rewards and As absorber in every view; the answer's reasons stand verbatim under the map", () => {
  const m = modelOf("supplier");
  for (const id of ["rewards", "as-absorber"]) assert.equal(m.routes[id].state, "not-counted", id);
  const f = CF.compoundRailFamily(ctxOf("supplier").ctx.groups);
  assert.match(f.notCounted["as-absorber"].short, /absorbs of other accounts/);
  const h = SSR();
  const reasons = fixture("supplier").not_counted_reason;
  for (const id of fixture("supplier").not_counted) {
    const esc = reasons[id].replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "(&#x27;|')");
    assert.match(h.supplier, new RegExp(`data-not-counted="${id}"[^>]*>${esc}<`), id);
  }
  assert.match(h.supplier, /<p>The list below names what this map does not count, each with the reason\.<\/p>/);
});

test("gaps: too heavy counts nothing and says why; not served says so; the error reads as the index unread", () => {
  const m = modelOf("too-heavy");
  assert.equal(m.gap, "too_heavy");
  for (const r of Object.values(m.routes)) assert.equal(r.state, "not-counted", r.id);
  // The overview still draws the three markets, nothing counted.
  assert.deepEqual(
    ctxOf("too-heavy").ctx.groups.map((g) => g.key),
    ["usdc", "weth", "usdt"],
  );
  const h = SSR();
  assert.match(h.tooHeavy, /data-compound-v3-map-gap="too_heavy">This address has too many transactions for one page/);
  assert.match(h.unserved, /data-compound-v3-map-gap="unserved">Rails does not serve this map’s history yet/);
  assert.match(h.unread, /The index did not answer for this address\./);
  assert.doesNotMatch(h.unread, /data-rail-map/);
});

test("overview: a zone per market titled with its name, the routes out on the left, no Treasury and no router", () => {
  const { ctx } = ctxOf("supplier");
  const f = CF.compoundRailFamily(ctx.groups);
  assert.equal(f.id, "compound-v3");
  assert.equal(f.chainId, 1);
  assert.equal(f.groupParam, "market");
  assert.deepEqual(
    f.groups.map((g) => [g.key, g.name]),
    [
      ["usdc", "USDC market"],
      ["weth", "WETH market"],
    ],
  );
  const v = f.view(null);
  assert.deepEqual(
    v.zones.filter((z) => z.title).map((z) => z.title.text),
    ["USDC market", "WETH market"],
  );
  assert.equal(v.router, undefined);
  assert.ok(!v.stations.some((s) => s.id === "treasury"));
  // A market map: the Comet, its reserves and its flows.
  const mv = f.view("usdc");
  assert.ok(mv.stations.some((s) => s.id === "comet" && s.label === "cUSDCv3"));
  assert.deepEqual(
    mv.lanes.map((l) => l.id),
    ["lent-out", "borrowed", "interest", "to-reserves", "absorbed"],
  );
  const bf = CF.compoundRailFamily(ctxOf("borrower").ctx.groups);
  assert.deepEqual(bf.groupRoutesOf("usdc"), ["supply", "borrow", "collateral-weth", "collateral-wbtc"]);
  assert.deepEqual(
    bf
      .view("usdc")
      .lanes.filter((l) => l.id.startsWith("seized-"))
      .map((l) => l.id),
    ["seized-weth", "seized-wbtc"],
  );
});

test("rendered: the page under the wallet heading, the banner, the zones, the served block's sentence, the market map", () => {
  const h = SSR();
  assert.match(h.borrower, /data-anatomy="O12·compound-v3"/);
  assert.match(h.borrower, /data-compound-v3-map-fixture=""[^>]*>Fixture data: this account is made up/);
  assert.doesNotMatch(h.supplier, /data-compound-v3-map-fixture/);
  assert.match(
    h.borrower,
    /data-compound-v3-map-served="24100500">The map reads Rails(&#x27;|')s Compound V3 event view, whose newest event is at block 24100500; events after it appear once the view is refreshed\.</,
  );
  assert.match(h.borrower, /data-anatomy="O12\.1·compound-v3"/);
  assert.match(
    h.borrower,
    /<a href="\/ethereum\/compound-v3\/map\/0x963000000000000000000000000000000000c301\?market=usdc"/,
  );
  assert.doesNotMatch(h.borrower, /Swap adapter|data-rail-router|Treasury/);
  const panel = railPanelOf(RAW().marketBorrower);
  const id = panel.match(/<div [^>]*role="dialog"[^>]*aria-labelledby="([^"]+)"/)[1];
  assert.match(panel, new RegExp(`<h2 id="${id}"[^>]*>USDC market</h2>`));
  assert.match(h.marketBorrower, />seized in an absorb</);
  assert.match(h.marketBorrower, />takes on absorbed debt</);
  assert.match(h.marketActing, /data-rail-footpath="party-supply"/);
  assert.match(h.marketActing, /data-rail-station="party-supply"[^]*?>Supplied by 0x4cdc…130e</);
  assert.match(h.marketActing, /data-rail-footpath="party-collateral-wsteth"/);
  assert.match(h.marketTransfers, /data-rail-station="transferred"/);
  assert.match(h.acting, /data-rail-footpath-mark="acting-supply:usdc"/);
  assert.doesNotMatch(Object.values(RAW()).join(""), /footpath</i, "no footpath in reader copy");
  assert.ok(h.txAbsorb.length > 0);
});

test("routes: the map's path, and the Ethereum position page's trail links the map", () => {
  assert.equal(
    R.compoundV3MapHref("0xABCDEF0000000000000000000000000000000001"),
    "/ethereum/compound-v3/map/0xabcdef0000000000000000000000000000000001",
  );
  const view = readFileSync(
    path.join(REPO, "app/(app)/ethereum/compound-v3/[market]/[wallet]/position-view.tsx"),
    "utf8",
  );
  assert.match(view, /trail: compoundV3Trail\(wallet\)/);
  const trail = readFileSync(path.join(REPO, "components/protocol/compound/compound-v3-trail.tsx"), "utf8");
  assert.match(trail, /title: "Compound V3 map",\s+href: compoundV3MapHref\(w\)/);
  const config = readFileSync(path.join(REPO, "next.config.ts"), "utf8");
  assert.match(
    config,
    /"\/ethereum\/compound-v3\/map\/\[address\]": \["\.\/scripts\/fixtures\/compound-v3-rail-map\/\*\*"\]/,
  );
});

test("absorb: credit past the debt on the supply; bad debt clears the debt with no supply leg", () => {
  // c301: 210 USDC credited past the 15,000 cleared.
  const b = modelOf("borrower");
  const absorb = fixture("borrower").rows.find((r) => r.signals.some((x) => x.id === "liquidated:usdc:base")).tx_hash;
  assert.deepEqual(heads(b.routes["supply:usdc"]), [["Credited in an absorb", 1]]);
  assert.deepEqual(b.routes["supply:usdc"].txs, [absorb]);
  // c308: the 8 WETH debt cleared, all the wstETH seized, nothing credited.
  const m = modelOf("bad-debt");
  assert.equal(m.gap, null);
  assert.deepEqual(heads(m.routes["borrow:weth"]), [
    ["Borrowed", 1],
    ["Absorbed by the market", 1],
  ]);
  assert.deepEqual(heads(m.routes["collateral-wsteth:weth"]), [
    ["Supplied", 1],
    ["Seized in an absorb", 1],
  ]);
  assert.equal(m.routes["supply:weth"].state, "untouched");
  assert.ok(!m.routes["supply:weth"].sections.some((s) => s.head === "Credited in an absorb"));
  assert.ok(m.signals.includes("absorbed:weth"));
  assert.ok(m.signals.includes("seized-wsteth:weth"));
  // Nothing held after it: the pop-up has no holdings.
  assert.deepEqual(m.holder, []);
});

test("no base_before: the row draws no base leg on any route", () => {
  const m = modelOf("bad-debt");
  const tx = fixture("bad-debt").rows.find((r) => r.routes.length === 0).tx_hash;
  for (const r of Object.values(m.routes)) assert.ok(!r.txs.includes(tx), r.id);
  assert.equal(m.routes["supply:weth"].state, "untouched");
  // Its supply is not on the borrow either: one borrow, one absorb.
  assert.equal(m.routes["borrow:weth"].txs.length, 2);
});

test("Bulker supply another account signed: drawn acting, the signer the delegate, through the Bulker", () => {
  const a = C.compoundRailAnswer(fixture("acting"));
  const f = a.footpaths.find((x) => x.market === "weth");
  assert.equal(f.manager, "bulker");
  assert.match(f.delegate, /^0xcf84[0-9a-f]{32}31b0$/);
  // The owner's own Bulker supply stays on its Supply route; the smart
  // wallet's goes to the party.
  const m = modelOf("acting");
  assert.deepEqual(heads(m.routes["supply:weth"]), [
    ["Supplied", 1],
    ["Withdrawn", 1],
  ]);
  const weth = m.footpaths.find((x) => x.id === "acting-supply:weth");
  assert.equal(weth.name, "Supplied by 0xcf84…31b0");
  assert.equal(
    weth.words,
    "0xcf84…31b0 supplied WETH through the Bulker to this address’s supply in the WETH market. The supply is this address’s.",
  );
  assert.deepEqual(
    weth.sections.map((s) => [s.kind, s.head, s.flows[0].amounts[0].raw]),
    [["to", "Supplied by 0xcf84…31b0 through the Bulker", "2000000000000000000"]],
  );
  assert.match(weth.sections[0].flows[0].amounts[0].receipt.summary, /^Supplied by 0xcf84…31b0 through the Bulker — /);
  assert.ok(m.signals.includes("funded:weth"));
  // A manager the answer names by a Bulker's address reads the same; any
  // other manager is not the Bulker's.
  const by = (manager) =>
    C.compoundRailAnswer({ ...fixture("acting"), footpaths: [{ ...fixture("acting").footpaths[2], manager }] })
      .footpaths[0].manager;
  assert.equal(by("0x74a81f84268744a40febc48f8b812a1f188d80c3"), "bulker");
  assert.equal(by(null), null);
  assert.equal(by("0x1111111111111111111111111111111111111111"), null);
});

test("v1 Bulker: a withdrawal to either Bulker's address names the Bulker", () => {
  assert.deepEqual(C.COMPOUND_V3_BULKERS, [
    "0xa397a8c2086c554b531c02e29f3291c9704b00c7",
    "0x74a81f84268744a40febc48f8b812a1f188d80c3",
  ]);
  for (const bulker of C.COMPOUND_V3_BULKERS) {
    const j = fixture("supplier");
    const answer = C.compoundRailAnswer({
      ...j,
      rows: j.rows.map((r) => ({
        ...r,
        routes: r.routes.map((h) => ({
          ...h,
          legs: h.legs.map((l) => (l.action === "withdraw" ? { ...l, value_to: bulker, value_to_name: null } : l)),
        })),
      })),
    });
    const { ctx } = ctxOf("supplier");
    const m = C.buildCompoundRailModel(answer, ctx, { owner: j.address });
    assert.equal(m.routes["withdrawn-to"].notes.join(" "), "The funds went to the Bulker.", bulker);
  }
});

test("holdings: in tokens, supplied or owed, as of the block of the address's last event in the market", () => {
  const a = C.compoundRailAnswer(fixture("crossing"));
  assert.deepEqual(
    a.positions.map((p) => [p.asset, p.raw, p.asOfBlock]),
    [
      ["base", "-1000000000", "24050000"],
      [WETH, "10000000000000000000", "24050000"],
    ],
  );
  const owed = modelOf("crossing").holder;
  assert.equal(
    owed[0].amounts[0].receipt.summary,
    "1.0K USDC owed as of block 24,050,000 — the balance after this address’s last event in the USDC market, as Rails’s Compound V3 event view states it.",
  );
  assert.equal(owed[0].amounts[0].receipt.source.block, "24050000");
  assert.equal(owed[0].amounts[0].receipt.via.endsWith("positions.balance_raw"), true);
  const held = modelOf("acting").holder.map((f) => f.amounts[0].receipt.summary);
  assert.match(held[0], /^17\.0K USDC supplied as of block 24,050,000 — /);
  assert.match(held[1], /^3\.00 wstETH collateral as of block 24,021,000 — /);
  assert.match(
    held[2],
    /^6\.00 WETH supplied as of block 24,060,000 — the balance after this address’s last event in the WETH market/,
  );
  for (const s of held) assert.doesNotMatch(s, /principal|through block/);
  // Without as_of_block the receipt names no block.
  const bare = C.compoundRailAnswer({
    ...fixture("crossing"),
    positions: fixture("crossing").positions.map(({ as_of_block, ...p }) => p),
  });
  assert.equal(bare.positions[0].asOfBlock, null);
});
