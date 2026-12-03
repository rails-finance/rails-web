// What a hover or keyboard focus traces on the rail map (ui-jobs 958,
// lib/shared/rail-map/trace.ts), in both families' views: a route's pill or
// name lights its line, its bundle stretch and its stations; a station every
// route and flow ending there; a flow's label the flow end to end; the
// parked router the routes it carried. One transaction's map traces nothing.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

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

const B = await import("../../lib/shared/rail-map/build.ts");
const { railTraceOf } = await import("../../lib/shared/rail-map/trace.ts");

/** A view and the trace's arguments as rail-map.tsx gives them. */
function setup(family, model, group = null) {
  const st = B.railViewStateOf(model, family.groups, family.groupRoutes, false);
  const view = family.view(group, st);
  const prefix = family.groupTrackPrefix;
  const routeIdOf = (t) => family.trackRouteId?.(t) ?? t;
  const args = {
    sheet: model.tx != null && model.whole != null,
    tracks: view.tracks,
    lanes: view.lanes,
    stations: view.stations,
    tags: view.tags,
    routeStations: view.routeStations,
    routeOf: (t) => (t.startsWith(prefix) ? null : routeIdOf(t)),
    groupOf: (t) => (t.startsWith(prefix) ? t.slice(prefix.length) : (model.routes[routeIdOf(t)]?.market ?? null)),
    routerRoutes: model.router?.routes.map((r) => r.id) ?? [],
  };
  return { view, trace: (key) => railTraceOf(key, args) };
}
const sorted = (s) => [...s].sort();

const P = await import("../../lib/polaris/rail-map.ts");
const { POLARIS_RAIL } = await import("../../lib/polaris/rail-map-family.ts");
const { CTX, c513 } = await import("./polaris-rail-map.ctx.mjs");
const polaris = P.buildRailModel(c513, CTX, { tx: null });

const Q = await import("../../lib/liquity-v2/rail-map.ts");
const json = JSON.parse(readFileSync(new URL("../fixtures/liquity-v2-rail-map/sample.json", import.meta.url), "utf8"));
const LQ_CTX = { troveHref: (s, id) => `/t/${s}/${id}`, depositHref: (s) => `/sp/${s}/x` };
const liquity = Q.buildLiquityRailModel(Q.liquityRailAnswer(json), LQ_CTX, { tx: null });

const BOOT_TX = "0xc96f2196fd0c2d47a3eb94e9ed550ef81de8172639029bba75a06d738181c649";
const earnTx = json.rows.find((r) => r.routes.some((x) => x.route === "earn:wstETH")).tx_hash;

/** A trace's sets, sorted. */
const of = (t) => ({
  routes: sorted(t.routes),
  tracks: sorted(t.tracks),
  lanes: sorted(t.lanes),
  stations: sorted(t.stations),
  tags: sorted(t.tags),
  router: t.router,
});
const none = { routes: [], tracks: [], lanes: [], tags: [], router: false };

test("Polaris overview: route, station, flow and router each trace their set", () => {
  const { trace } = setup(POLARIS_RAIL, polaris);
  // Bootstrap's pill or name: its line and its station.
  assert.deepEqual(of(trace("route:bootstrap")), {
    ...none,
    routes: ["bootstrap"],
    tracks: ["bootstrap"],
    stations: ["bootstrap"],
  });
  // The Bonding curve's station: Mint & burn, and the two flows ending there
  // with the Fee router at their far end.
  assert.deepEqual(of(trace("station:curve")), {
    ...none,
    routes: ["mint-burn"],
    tracks: ["mint-burn"],
    lanes: ["burn-rebuy", "fees"],
    stations: ["curve", "fee-router"],
  });
  // "rewards to CDPs": the trunk with each market's stub, from the Fee
  // router to every market's CDPs.
  assert.deepEqual(of(trace("lane:rewards-cdps")), {
    ...none,
    lanes: ["reward-peth:goldp", "reward-peth:usdp", "rewards-cdps"],
    stations: ["cdps:goldp", "cdps:usdp", "fee-router"],
  });
  // A market's CDPs: its Borrow, its stub of the rewards with the trunk it
  // hangs off, and its 25% of interest out.
  assert.deepEqual(of(trace("station:cdps:usdp")), {
    ...none,
    routes: ["borrow:usdp"],
    tracks: ["borrow:usdp"],
    lanes: ["interest-25:usdp", "reward-peth:usdp", "rewards-cdps"],
    stations: ["cdps:usdp", "fee-router"],
  });
  // The parked Swap router: the routes it carried 0xc513's transactions to.
  assert.deepEqual(
    polaris.router.routes.map((r) => r.id),
    ["mint-burn", "splitter", "convert", "peg-swap:usdp", "peg-swap:goldp"],
  );
  assert.deepEqual(of(trace("router")), {
    ...none,
    routes: ["convert", "mint-burn", "peg-swap:goldp", "peg-swap:usdp", "splitter"],
    tracks: ["convert", "mint-burn", "peg-swap:goldp", "peg-swap:usdp", "splitter"],
    stations: ["curve", "polar", "psm:goldp", "psm:usdp", "splitter"],
    router: true,
  });
  // svpETH's two stretches, the direct one and the one through the router.
  assert.deepEqual(of(trace("route:svpeth")).tracks, ["svpeth", "svpeth:zap"]);
});

test("Liquity V2 overview: route, station, flow and router each trace their set", () => {
  const { view, trace } = setup(Q.LIQUITY_V2_RAIL, liquity);
  assert.deepEqual(of(trace("route:earn:wsteth")), {
    ...none,
    routes: ["earn:wsteth"],
    tracks: ["earn:wsteth"],
    stations: ["stability-pool:wsteth"],
  });
  // A branch's Troves: its Borrow, the redemptions' stub into it with the
  // trunk it hangs off, and its interest out.
  const troves = of(trace("station:troves:wsteth"));
  assert.deepEqual(troves.routes, ["borrow:wsteth"]);
  for (const l of ["lowest-rate", "lowest-rate:wsteth", "interest-pool:wsteth"])
    assert.ok(troves.lanes.includes(l), `troves: ${l}`);
  assert.ok(!troves.lanes.includes("lowest-rate:weth"), "not the other branch's stub");
  for (const s of ["troves:wsteth", "redemptions", "stability-pool:wsteth"])
    assert.ok(troves.stations.includes(s), `troves: ${s}`);
  // "lowest rate first": the trunk and each branch's stub.
  assert.deepEqual(of(trace("lane:lowest-rate")), {
    ...none,
    lanes: ["lowest-rate", "lowest-rate:weth", "lowest-rate:wsteth"],
    stations: ["redemptions", "troves:weth", "troves:wsteth"],
  });
  assert.deepEqual(of(trace("lane:interest-pool:weth")), {
    ...none,
    lanes: ["interest-pool:weth"],
    stations: ["stability-pool:weth", "troves:weth"],
  });
  // Liquity V2 has no router: its trace lights nothing on the drawing.
  assert.equal(view.router, undefined);
  assert.equal(liquity.router, undefined);
  assert.deepEqual(of(trace("router")), { ...none, stations: [], router: true });
});

test("a group's map: a flow's trace lights the edge tag it leaves by", () => {
  const { view, trace } = setup(Q.LIQUITY_V2_RAIL, liquity, "weth");
  assert.ok(view.tags.some((t) => t.id === "from-redemptions"));
  assert.deepEqual(of(trace("lane:from-redemptions")).tags, ["from-redemptions"]);
  assert.deepEqual(of(trace("route:borrow:weth")).tags, []);
});

test("one transaction's map under its sheet traces nothing, in both families", () => {
  const p = P.buildRailModel(c513, CTX, { tx: BOOT_TX });
  const q = Q.buildLiquityRailModel(Q.liquityRailAnswer(json), LQ_CTX, { tx: earnTx });
  for (const [f, m, keys] of [
    [POLARIS_RAIL, p, ["route:bootstrap", "station:curve", "lane:rewards-cdps", "router"]],
    [Q.LIQUITY_V2_RAIL, q, ["route:earn:wsteth", "station:troves:wsteth", "lane:lowest-rate"]],
  ]) {
    assert.ok(m.whole, "the sheet draws");
    const { trace } = setup(f, m);
    for (const k of keys) assert.equal(trace(k), null, k);
  }
});

test("a key the view does not hold, or none, traces nothing", () => {
  const { trace } = setup(POLARIS_RAIL, polaris);
  for (const k of [null, "route:nope", "station:nope", "lane:nope", "stub"]) assert.equal(trace(k), null, String(k));
});
