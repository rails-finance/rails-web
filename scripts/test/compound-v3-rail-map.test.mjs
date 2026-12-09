// The Compound V3 rail map (ui-jobs 963), on the fixtures built to the
// answer's contract (scripts/fixtures/compound-v3-rail-map/, SYNTHETIC): a
// zone per market the address used, titled with its name; the adapter on
// `supply|borrow:<market>:base`, `collateral:<market>:<asset>` and
// `transferred:<market>` ids (rails-server routes/compoundV3Rail.ts); a supply or withdrawal split at zero
// onto both base routes; an absorb on the debt and each collateral, with
// any credit past the debt on the supply and none with bad debt; a row with
// no base_before drawing no base leg; a repay another account funded and a
// Bulker supply another account signed, on the owner's routes naming the
// funder; a withdrawal sent elsewhere on the owner's route and on the arrow
// out, and one to a Bulker with no arrow; transfers inside the market;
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

test("fixtures: nine made-up addresses (the one map's sample, ui-jobs 998, the ninth), each synthetic, on the catalog's markets and Ethereum's tokens", () => {
  const names = Object.entries(FX.COMPOUND_V3_RAIL_FIXTURE_ADDRESSES);
  assert.equal(names.length, 9);
  const tokens = readFileSync(path.join(REPO, "lib/shared/token-addresses.ts"), "utf8");
  for (const [addr, name] of names) {
    assert.match(addr, /^0x963000000000000000000000000000000000c30[1-9]$/);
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
    ["Debt paid off by the market", 1],
  ]);
  assert.deepEqual(heads(m.routes["collateral-weth:usdc"]), [
    ["Supplied", 2],
    ["Collateral taken", 1],
  ]);
  // The absorb's credit past the debt, on the supply.
  assert.deepEqual(heads(m.routes["supply:usdc"]), [["Left over, credited to this address", 1]]);
  for (const s of ["absorbed:usdc", "seized-weth:usdc", "seized-wbtc:usdc"]) assert.ok(m.signals.includes(s), s);
  assert.equal(m.lanes["absorbed:usdc"].touched, true);
  assert.equal(m.lanes["seized-wbtc:usdc"].touched, true);
  assert.equal(m.lanes["to-reserves:usdc"].touched, true);
  assert.equal(m.lanes["absorbed:usdc"].part, "This address had its debt paid off by the market.");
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

test("funded: a repay or supply another account funded is the owner's, its section naming the funder; no third party drawn", () => {
  const a = C.compoundRailAnswer(fixture("funded"));
  const hits = a.rows.flatMap((r) => r.routes).filter((h) => h.fundedBy);
  assert.deepEqual(
    hits.map((h) => [h.kind, h.market, h.way, h.fundedVia]),
    [
      ["supply", "weth", "to", "bulker"],
      ["borrow", "usdc", "to", null],
    ],
  );
  const m = modelOf("funded");
  // The repay by another account, on the owner's Borrow route.
  assert.deepEqual(heads(m.routes["borrow:usdc"]), [
    ["Borrowed", 1],
    ["Repaid by 0x4cdc…130e", 1],
  ]);
  const repaid = m.routes["borrow:usdc"].sections.find((x) => x.head.startsWith("Repaid by"));
  assert.equal(repaid.kind, "to");
  assert.equal(repaid.flows[0].amounts[0].raw, "4000000000");
  // The Bulker supply a smart wallet's signer made: the owner's Supply, the
  // signer named, through the Bulker.
  assert.deepEqual(heads(m.routes["supply:weth"]), [
    ["Supplied", 1],
    ["Supplied by 0xcf84…31b0 through the Bulker", 1],
    ["Withdrawn", 2],
  ]);
  // No acting line, no party station, no mark.
  assert.deepEqual(m.footpaths, []);
  assert.deepEqual(m.stationMarks, []);
  const { ctx } = ctxOf("funded");
  for (const g of ctx.groups) assert.equal("parties" in g, false);
  for (const key of [null, "usdc", "weth"]) {
    const v = CL.compoundRailView(ctx.groups, key, {
      gathered: [],
      open: false,
      marks: {},
      footpaths: ["usdc", "weth"],
    });
    assert.deepEqual(v.footpaths ?? [], [], String(key));
    assert.equal(
      v.stations.some((x) => x.party),
      false,
      String(key),
    );
  }
  assert.equal(
    Object.values(m.stations).some((x) => /party/.test(x.kind ?? "")),
    false,
  );
  assert.deepEqual(
    m.signals.filter((x) => x.startsWith("funded")),
    [],
  );
  // The funder of a leg that is the owner names no one.
  const self = C.compoundRailAct({ kind: "supply", way: "to", fundedBy: null, fundedVia: null });
  assert.equal(self.head, "Supplied");
  // A withdrawal never names a funder.
  assert.equal(
    C.compoundRailAct({ kind: "supply", way: "from", fundedBy: "0x" + "1".repeat(40), fundedVia: null }).head,
    "Withdrawn",
  );
  // A collateral supply another account funded names it too.
  assert.equal(
    C.compoundRailAct({ kind: "collateral", way: "to", fundedBy: "0x" + "1".repeat(40), fundedVia: null }).head,
    "Supplied by 0x1111…1111",
  );
});

test("withdrawn elsewhere: the owner's route and the arrow out naming where it went; to a Bulker, no arrow", () => {
  const m = modelOf("funded");
  const out = m.routes["withdrawn-to"];
  assert.equal(out.state, "used");
  assert.equal(out.txs.length, 1);
  assert.deepEqual(heads(out), [["Withdrawn to another address", 1]]);
  assert.match(out.notes.join(" "), /^The funds went to 0x80c2…722f\.$/);
  assert.deepEqual(
    out.sections[0].flows.flatMap((f) => f.amounts.map((a) => [a.asset, a.raw])),
    [["WETH", "500000000000000000"]],
  );
  // The Bulker withdrawal stays on the owner's route alone.
  const bulker = fixture("funded").rows.find(
    (r) => r.routes[0]?.legs[0].action === "withdraw" && !r.routes[0].legs[0].value_to,
  ).tx_hash;
  assert.ok(m.routes["supply:weth"].txs.includes(bulker));
  assert.ok(!out.txs.includes(bulker));
  // The overview draws it as an arrow: its far end is outside Compound.
  const { ctx } = ctxOf("funded");
  const v = CL.compoundRailView(ctx.groups, null);
  assert.equal(v.stations.find((s) => s.id === "withdrawn-to").shape, "arrow");
  for (const id of ["rewards", "as-absorber"]) assert.notEqual(v.stations.find((s) => s.id === id).shape, "arrow");
  // A withdrawal back to the owner stays on its route.
  const self = C.compoundRailAnswer({
    ...fixture("supplier"),
    rows: fixture("supplier").rows.map((r) => ({
      ...r,
      routes: r.routes.map((h) => ({
        ...h,
        legs: h.legs.map((l) => ({ ...l, value_to: fixture("supplier").address })),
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

test("?tx: one transaction's map, the whole map under it, a funded repay naming its funder", () => {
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
  // A repay another account funded: on the owner's Borrow, naming it.
  const repay = fixture("funded").rows.find(
    (r) => r.routes[0]?.legs[0].funded_by && r.routes[0].id.startsWith("borrow"),
  );
  const a = modelOf("funded", { tx: repay.tx_hash });
  assert.deepEqual(used(a), [["borrow:usdc", 1]]);
  assert.deepEqual(heads(a.routes["borrow:usdc"]), [["Repaid by 0x4cdc…130e", 1]]);
  assert.deepEqual(a.footpaths, []);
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
  assert.match(h.marketTransfers, /data-rail-station="transferred"/);
  // No third party drawn: no party station, line or mark.
  for (const html of [h.funded, h.marketFunded]) {
    assert.doesNotMatch(html, /data-rail-footpath|data-rail-station="party-/);
    assert.match(html, /data-rail-station="supply/);
  }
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
  assert.deepEqual(heads(b.routes["supply:usdc"]), [["Left over, credited to this address", 1]]);
  assert.deepEqual(b.routes["supply:usdc"].txs, [absorb]);
  // c308: the 8 WETH debt cleared, all the wstETH seized, nothing credited.
  const m = modelOf("bad-debt");
  assert.equal(m.gap, null);
  assert.deepEqual(heads(m.routes["borrow:weth"]), [
    ["Borrowed", 1],
    ["Debt paid off by the market", 1],
  ]);
  assert.deepEqual(heads(m.routes["collateral-wsteth:weth"]), [
    ["Supplied", 1],
    ["Collateral taken", 1],
  ]);
  assert.equal(m.routes["supply:weth"].state, "untouched");
  assert.ok(!m.routes["supply:weth"].sections.some((s) => s.head === "Left over, credited to this address"));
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

test("Bulkers: a withdrawal to either Bulker's address has no arrow out", () => {
  assert.deepEqual(C.COMPOUND_V3_BULKERS, [
    "0xa397a8c2086c554b531c02e29f3291c9704b00c7",
    "0x74a81f84268744a40febc48f8b812a1f188d80c3",
  ]);
  const j = fixture("supplier");
  const { ctx } = ctxOf("supplier");
  const withTo = (value_to) =>
    C.buildCompoundRailModel(
      C.compoundRailAnswer({
        ...j,
        rows: j.rows.map((r) => ({
          ...r,
          routes: r.routes.map((h) => ({
            ...h,
            legs: h.legs.map((l) => (l.action === "withdraw" ? { ...l, value_to } : l)),
          })),
        })),
      }),
      ctx,
      { owner: j.address },
    );
  for (const bulker of C.COMPOUND_V3_BULKERS) {
    const m = withTo(bulker);
    assert.equal(m.routes["withdrawn-to"].state, "untouched", bulker);
    assert.deepEqual(heads(m.routes["supply:usdc"]), [
      ["Supplied", 1],
      ["Withdrawn", 1],
    ]);
  }
  assert.equal(withTo("0x" + "2".repeat(40)).routes["withdrawn-to"].state, "used");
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
  const held = modelOf("funded").holder.map((f) => f.amounts[0].receipt.summary);
  assert.match(held[0], /^6\.0K USDC owed as of block 24,020,000 — /);
  assert.match(held[1], /^10\.00 WETH collateral as of block 24,020,000 — /);
  assert.match(
    held[2],
    /^3\.50 WETH supplied as of block 24,060,000 — the balance after this address’s last event in the WETH market/,
  );
  for (const s of held) assert.doesNotMatch(s, /principal|through block/);
  // Without as_of_block the receipt names no block.
  const bare = C.compoundRailAnswer({
    ...fixture("crossing"),
    positions: fixture("crossing").positions.map(({ as_of_block, ...p }) => p),
  });
  assert.equal(bare.positions[0].asOfBlock, null);
});
