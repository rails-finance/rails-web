// Aave V3 on the pooled lending shape: the address's one map state and
// whole rail model read into the shape's facts
// (lib/aave-v3/rail-shape-facts.ts), each fact from the model, and every
// line a timeline event can land on (lib/aave-v3/first-view-lines.ts) a
// select in its market's window.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

// The facts read the strings file's map words: a content .yaml parsed as the
// app's loader parses it (scripts/yaml-loader.cjs).
const hooks = `
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const LOADER = ${JSON.stringify(new URL("../yaml-loader.cjs", import.meta.url).href)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.([cm]?[jt]sx?|yaml)$/.test(specifier) && context.parentURL) {
    for (const tail of [".ts", "/index.ts"]) {
      const url = new URL(specifier + tail, context.parentURL).href;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (url.startsWith("file:") && url.endsWith(".yaml")) {
    const { toModule } = createRequire(LOADER)(fileURLToPath(LOADER));
    return { format: "module", source: toModule(readFileSync(new URL(url), "utf8")), shortCircuit: true };
  }
  return next(url, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const A = await import("../../lib/aave-v3/rail-map.ts");
const AF = await import("../../lib/aave-v3/rail-map-family.ts");
const AL = await import("../../lib/aave-v3/rail-map-layout.ts");
const O = await import("../../lib/aave-v3/rail-one-map.ts");
const F = await import("../../lib/aave-v3/rail-shape-facts.ts");
const EL = await import("../../lib/aave-v3/first-view-lines.ts");
const { railShapeLayout } = await import("../../lib/shared/rail-map/shapes/index.ts");
const { POOLED_FIXTURE } = await import("../../lib/shared/rail-map/shapes/fixtures/pooled.ts");

const read = (dir, name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${dir}/${name}.json`, import.meta.url), "utf8"));

/** The one map's state and whole model for a rail fixture, as the page
 *  builds them (lib/aave-v3/rail-map-page.ts `aaveFamilyOneState`). */
function build(name) {
  const json = read("aave-v3-rail-map", name);
  const dep = AL.AAVE_V3_RAIL;
  const answer = A.aaveRailAnswer(json);
  const delegates = {};
  for (const f of answer.footpaths) (delegates[`${f.market}:${f.reserve}`] ??= []).push(A.aaveShort(f.delegate));
  const reserves = AF.aaveRailReserves(
    json._markets,
    A.aaveRailAnswerReserves(answer, (a) => json._tokens?.[a]?.symbol ?? a, dep),
    delegates,
  );
  const ctx = {
    reserves,
    tokens: json._tokens ?? {},
    emodeLabels: json._markets?.emode,
    positionHref: (m) => `/p/${m}`,
    deployment: dep,
  };
  const models = {
    whole: A.buildAaveRailModel(answer, ctx),
    own: A.buildAaveRailModel(O.aaveOneAnswerOf(answer, "own"), ctx),
    atoken: A.buildAaveRailModel(O.aaveOneAnswerOf(answer, "atoken"), ctx),
    liquidation: A.buildAaveRailModel(O.aaveOneAnswerOf(answer, "liquidation"), ctx),
  };
  const one = O.aaveOneMapState(dep, reserves, answer, models, json.address, (m) => `/p/${m}`);
  return { one, model: models.whole, facts: F.aaveShapeFacts(one, models.whole, { protocol: dep.id }) };
}
const band = (facts, k) => facts.sections[0].bands.find((b) => b.key === k);
const route = (b, kind) => b.routes.find((r) => r.kind === kind);

test("shape facts: one pooled section of every market, the fixture's trunks, the routes the template draws", () => {
  const { facts } = build("sample");
  assert.equal(facts.sections.length, 1);
  assert.equal(facts.sections[0].shape, "pooled");
  assert.deepEqual(
    facts.sections[0].bands.map((b) => [b.key, b.name, b.symbol, b.used]),
    [
      ["core", "Core", "WETH", true],
      ["prime", "Prime", "wstETH", false],
      ["etherfi", "EtherFi", "weETH", false],
    ],
  );
  assert.deepEqual(
    facts.trunks.map((t) => [t.id, t.role, t.dotted ?? false]),
    POOLED_FIXTURE.facts.trunks.map((t) => [t.id, t.role, t.dotted ?? false]),
  );
  for (const b of facts.sections[0].bands)
    assert.deepEqual(
      b.routes.map((r) => r.kind),
      ["supply", "borrow", "repay-atokens"],
    );
  assert.equal(facts.protocol, "aave-v3");
  assert.equal(facts.chainId, 1);
});

test("shape facts: crossings are the reserves each route moved; collateral rides Borrow's Collateral rail, collateral off Supply", () => {
  const { facts } = build("sample");
  const core = band(facts, "core");
  // Core: WETH collateral now, wstETH switched off since.
  assert.deepEqual(route(core, "supply"), { kind: "supply", used: true, assets: { collateral: ["wstETH"] } });
  assert.deepEqual(route(core, "borrow"), {
    kind: "borrow",
    used: true,
    assets: { collateral: ["WETH"], debt: ["USDC"] },
  });
  assert.deepEqual(route(core, "repay-atokens"), { kind: "repay-atokens", used: true });
  assert.deepEqual(route(band(facts, "prime"), "supply"), { kind: "supply", used: false });
  // Other addresses: the asset the transfers' flows name.
  assert.deepEqual(facts.outside.transfers, { kind: "transfers", used: true, assets: { own: ["WETH"] } });
  assert.equal(facts.outside.uncounted, "Flash loans and liquidating others");
  // The page fixture's Prime: wstETH and the PT supplied as collateral (the
  // answer's switches on), the debts standing on them; nothing on Supply.
  const p = build("position-page").facts;
  assert.deepEqual(route(band(p, "prime"), "supply"), { kind: "supply", used: false });
  assert.deepEqual(route(band(p, "prime"), "borrow").assets, {
    collateral: ["wstETH", "PT-sUSDE-27NOV2025"],
    debt: ["USDC", "cbBTC"],
  });
  assert.equal(route(band(p, "prime"), "repay-atokens").used, false);
  assert.equal(p.outside.transfers.used, false);
});

test("shape facts: a reserve's collateral now is its latest switch; none means never, not counted means unknown", () => {
  const { one, model } = build("position-page");
  assert.equal(F.aaveCollateralNow(one, model, "prime-pt-susde-27nov2025"), true);
  assert.equal(F.aaveCollateralNow(one, model, "prime-wsteth"), true);
  // Borrowed only: no switch, so never collateral.
  assert.equal(F.aaveCollateralNow(one, model, "prime-usdc"), false);
  assert.deepEqual(F.aaveCollateralKeys(one, model), ["prime-wsteth", "prime-pt-susde-27nov2025"]);
  const s = build("sample");
  assert.equal(F.aaveCollateralNow(s.one, s.model, "core-weth"), true);
  assert.equal(F.aaveCollateralNow(s.one, s.model, "core-wsteth"), false);
  // A market whose switches are not counted: unknown, so the reserve stays
  // on Supply, where its supply events put it.
  const blind = {
    ...s.model,
    stationMarks: [{ id: "collateral:core-wbtc", notCounted: "Not counted.", txs: [] }],
  };
  assert.equal(F.aaveCollateralNow(s.one, blind, "core-wbtc"), null);
  // Under a gap nothing is known.
  assert.equal(F.aaveCollateralNow({ ...s.one, gap: { kind: "too-heavy" } }, s.model, "core-weth"), null);
});

test("shape facts: every band with a debt has its Collateral rail lit", () => {
  for (const name of ["sample", "position-page"]) {
    const { facts } = build(name);
    const { view } = railShapeLayout(facts);
    for (const b of facts.sections[0].bands) {
      if (!route(b, "borrow").assets?.debt?.length) continue;
      assert.ok(route(b, "borrow").assets.collateral?.length, `${name} ${b.key}: a debt with no collateral`);
      const rail = view.tracks.find((t) => t.select === `route:borrow:${b.key}:collateral`);
      assert.equal(rail.look, "own", `${name} ${b.key}`);
      assert.ok(view.icons.some((i) => i.select === `route:borrow:${b.key}:collateral`));
    }
  }
});

test("shape facts: the liquidation, the settings the model counts, the credit delegate", () => {
  const { facts } = build("sample");
  const core = band(facts, "core");
  assert.deepEqual(core.acts, [{ actor: "liquidator", station: "supply", assets: ["WETH"] }]);
  // E-Mode switched and off now in Core; Prime's switches pass the answer's
  // rows, not counted: left out.
  assert.deepEqual(core.marks, [
    { setting: "E-Mode", station: "supply", on: false },
    { setting: "Collateral switch", station: "supply", on: true, asset: "WETH" },
    { setting: "Collateral switch", station: "supply", on: false, asset: "wstETH" },
  ]);
  assert.equal(band(facts, "prime").marks, undefined);
  assert.deepEqual(
    core.parties.map((x) => [x.role, x.station, x.counted]),
    [["Credit delegate", "debt", true]],
  );
  assert.equal(band(facts, "prime").parties, undefined);
  assert.equal(band(facts, "prime").acts, undefined);
});

test("shape facts: under a gap no route is known unused, and nothing draws dotted but what Rails cannot see", () => {
  for (const name of ["too-heavy", "golden"]) {
    const { facts } = build(name);
    for (const b of facts.sections[0].bands) {
      assert.equal(b.used, false);
      for (const r of b.routes) assert.deepEqual(r, { kind: r.kind, used: false, counted: "gap" }, `${name} ${r.kind}`);
    }
    assert.equal(facts.outside.transfers.counted, "gap", name);
    const { view } = railShapeLayout(facts);
    const dotted = [...view.tracks, ...view.lanes].filter((l) => l.dotted).map((l) => l.select);
    assert.ok(
      dotted.every((s) => /^(lane:rewards:|station:trunk:rewards$)/.test(s)),
      `${name}: ${dotted.join(" ")}`,
    );
  }
});

test("shape facts: the map draws them, the liquidator's act and the credit delegate's line used in Core", () => {
  const { view } = railShapeLayout(build("sample").facts);
  const lane = (sel) => view.lanes.find((l) => l.select === sel);
  assert.ok(lane("hit:liquidator:core"));
  assert.equal(lane("party:credit-delegate:core").look, "lane");
  assert.equal(lane("party:credit-delegate:core").dotted, undefined);
  assert.equal(lane("party:credit-delegate:prime").look, "idle");
  assert.equal(lane("setting:supply:core").look, "lane");
  assert.equal(lane("setting:supply:prime").look, "idle");
});

test("shape facts: the liquidation and the borrow interest carry Aave's words from the strings file", () => {
  const { view } = railShapeLayout(build("sample").facts);
  for (const b of ["core", "prime"]) {
    const tap = view.lanes.find((l) => l.id.startsWith("tap:liquidator:") && l.group === b);
    assert.equal(tap.label, "liquidation", b);
  }
  const interest = view.lanes.find((l) => l.id.startsWith("interest:") && l.group === "core");
  assert.equal(interest?.label, "borrow interest");
  // The lines Aave names as the shape does keep the shape's names.
  const rf = view.lanes.find((l) => l.id.startsWith("reserve-factor:") && l.group === "core");
  assert.equal(rf.label, "reserve factor");
});

/** Every event kind the lines map, in each form it takes. */
const EVENTS = [
  ...EL.AAVE_EVENT_LINE_KINDS.map((eventType) => ({ eventType })),
  { eventType: "repay", useATokens: true },
  { eventType: "supply", reserve: "0xc0" },
  { eventType: "withdraw", reserve: "0xc0" },
  { eventType: "borrow", txFrom: "0xd", poolCaller: "0xd" },
  ...["collateral_swap", "debt_swap", "repay_with_collateral", "withdraw_and_swap", "supply_from_swap"].map((kind) => ({
    eventType: "swap",
    swap: { kind },
  })),
];
const OWNER = "0xabc";

test("each event's lines: every line any event can carry is a select in its market's window, liquidated or not", () => {
  for (const name of ["sample", "position-page", "too-heavy"]) {
    const { facts } = build(name);
    const layout = railShapeLayout(facts);
    const selects = new Set([
      ...layout.view.tracks.map((t) => t.select),
      ...layout.view.lanes.map((l) => l.select),
      ...layout.view.stations.map((s) => s.select),
      ...(layout.view.hub ? ["holder"] : []),
    ]);
    for (const b of facts.sections[0].bands) {
      const win = layout.windows.find((w) => w.id === `account:${b.key}`);
      assert.ok(win, `${name}: ${b.key} window`);
      const inWin = new Set([...win.lines, ...win.stations, "holder"]);
      for (const e of EVENTS) {
        const lines = EL.aaveEventLines(e, b.key, OWNER, new Set(["0xc0"]));
        if (e.eventType === "swap" && !e.swap) {
          assert.deepEqual(lines, []);
          continue;
        }
        assert.ok(lines.length, JSON.stringify(e));
        // A liquidation names its `hit:` and `lane:` selects; the map draws
        // one of them, in the window.
        const acted = lines.filter((l) => /^(hit|lane:tap):/.test(l));
        for (const l of lines.filter((l) => !acted.includes(l)))
          assert.ok(selects.has(l) && inWin.has(l), `${name}: ${e.eventType} ${l} in the ${b.key} window`);
        if (acted.length)
          assert.ok(
            acted.some((l) => selects.has(l) && inWin.has(l)),
            `${name}: ${e.eventType} ${acted.join("|")} in the ${b.key} window`,
          );
        for (const l of lines) assert.ok(EL.aaveLineName(l), `${l} named`);
      }
    }
  }
});

test("each event's lines: the page fixture's events map; Borrow's shared stretch takes the Debt rail's", () => {
  const page = read("aave-v3-position-page", "sample");
  for (const e of page.timeline.events)
    assert.ok(EL.aaveEventLines(e.context.data, page.market, page.wallet).length, e.context.data.eventType);
  assert.deepEqual(EL.aaveEventLines({ eventType: "bad_debt_written_off" }, "core", OWNER), []);
  assert.deepEqual(EL.aaveEventLines({ eventType: "repay" }, "Core", OWNER), ["route:borrow:core:debt"]);
  assert.deepEqual(EL.aaveEventLines({ eventType: "repay", useATokens: true }, "core", OWNER), [
    "route:repay-atokens:core",
  ]);
  // The owner's borrow, routed through a gateway or not: Debt alone.
  assert.deepEqual(EL.aaveEventLines({ eventType: "borrow", txFrom: OWNER, poolCaller: "0xg" }, "core", OWNER), [
    "route:borrow:core:debt",
  ]);
  assert.deepEqual(EL.aaveEventLines({ eventType: "borrow", txFrom: "0xd", poolCaller: "0xd" }, "core", OWNER), [
    "route:borrow:core:debt",
    "party:credit-delegate:core",
  ]);
  assert.deepEqual(EL.aaveEventLines({ eventType: "liquidation" }, "core", OWNER), [
    "hit:liquidator:core",
    "lane:tap:liquidator:account:core",
  ]);
  // A supply of a reserve that backs borrowing moves on Borrow's Collateral
  // rail; one with collateral off on Supply.
  const coll = new Set(["0xc0"]);
  assert.deepEqual(EL.aaveEventLines({ eventType: "supply", reserve: "0xC0" }, "core", OWNER, coll), [
    "route:borrow:core:collateral",
  ]);
  assert.deepEqual(EL.aaveEventLines({ eventType: "withdraw", reserve: "0xd0" }, "core", OWNER, coll), [
    "route:supply:core",
  ]);
  assert.deepEqual(EL.aaveEventLines({ eventType: "supply", reserve: "0xc0" }, "core", OWNER), ["route:supply:core"]);
  assert.deepEqual(
    EL.aaveEventLines(
      { eventType: "swap", reserve: "0xc0", swap: { kind: "repay_with_collateral" } },
      "core",
      OWNER,
      coll,
    ),
    ["route:borrow:core:collateral", "route:borrow:core:debt"],
  );
  assert.ok(EL.aaveLineHas(["route:borrow:core:collateral"], "route:borrow:core"));
  assert.equal(EL.aaveLineName("route:borrow:core:collateral"), "Collateral");
  // The page fixture's supplies all land on Prime's Collateral rail.
  const strip = build("position-page");
  const backing = new Set(
    strip.one.reserves
      .filter((r) => F.aaveCollateralKeys(strip.one, strip.model).includes(r.key))
      .map((r) => r.address),
  );
  for (const e of page.timeline.events.filter((x) => ["supply", "withdraw"].includes(x.context.data.eventType)))
    assert.deepEqual(EL.aaveEventLines(e.context.data, page.market, page.wallet, backing), [
      "route:borrow:prime:collateral",
    ]);
  assert.ok(EL.aaveLineHas(["route:borrow:core:debt"], "route:borrow:core"));
  assert.ok(!EL.aaveLineHas(["route:borrow:core:debt"], "route:borrow:core:collateral"));
  assert.equal(EL.aaveLineName("route:borrow:core"), "Borrow");
  assert.equal(EL.aaveLineName("lane:interest:core"), null);
});
