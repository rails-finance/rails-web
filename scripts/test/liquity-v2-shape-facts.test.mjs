// Liquity V2 on the CDP shape (ui-jobs 1079): the address's rail model read
// into the shape's facts (lib/liquity-v2/rail-shape-facts.ts), each fact
// from the model, and every line a Trove event can land on
// (lib/liquity-v2/trove-event-lines.ts) a select in its Trove's window.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    for (const tail of [".ts", "/index.ts"]) {
      const url = new URL(specifier + tail, context.parentURL).href;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const Q = await import("../../lib/liquity-v2/rail-map.ts");
const F = await import("../../lib/liquity-v2/rail-shape-facts.ts");
const EL = await import("../../lib/liquity-v2/trove-event-lines.ts");
const { railShapeLayout } = await import("../../lib/shared/rail-map/shapes/index.ts");
const { CDP_FIXTURE } = await import("../../lib/shared/rail-map/shapes/fixtures/cdp.ts");

const CTX = { troveHref: (s, id) => `/t/${s}/${id}`, depositHref: (s) => `/sp/${s}` };
const read = (dir, name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${dir}/${name}.json`, import.meta.url), "utf8"));
const cfg = Q.LIQUITY_V2_RAIL_CONFIG;
const OPTS = { chainId: 1, protocol: "liquity" };
const modelOf = (name) => {
  const j = read("liquity-v2-rail-map", name);
  return { j, m: Q.buildLiquityRailModel(Q.liquityRailAnswer(j), CTX) };
};
const band = (facts, k) => facts.sections[0].bands.find((b) => b.key === k);
const route = (b, kind) => b.routes.find((r) => r.kind === kind);

test("shape facts: one CDP section of every branch, the fixture's trunks, the routes the template draws", () => {
  const { j, m } = modelOf("one-map");
  const f = F.liquityShapeFacts(cfg, m, { ...OPTS, unserved: j._unserved_parties });
  assert.equal(f.sections.length, 1);
  assert.equal(f.sections[0].shape, "cdp");
  assert.deepEqual(
    f.sections[0].bands.map((b) => b.key),
    cfg.branches.map((b) => b.key),
  );
  assert.deepEqual(
    f.trunks.map((t) => [t.id, t.role]),
    CDP_FIXTURE.facts.trunks.map((t) => [t.id, t.role]),
  );
  for (const b of f.sections[0].bands)
    assert.deepEqual(
      b.routes.map((r) => r.kind),
      ["borrow", "earn", "claim"],
    );
  // rETH unused; the others used.
  assert.deepEqual(
    f.sections[0].bands.map((b) => b.used),
    [true, true, false],
  );
});

test("shape facts: crossings are the assets each route's flows moved, sorted to their strands", () => {
  const { m } = modelOf("one-map");
  const f = F.liquityShapeFacts(cfg, m, OPTS);
  assert.deepEqual(route(band(f, "weth"), "borrow").assets, { debt: ["BOLD"], collateral: ["WETH"] });
  assert.deepEqual(route(band(f, "wsteth"), "borrow").assets, { collateral: ["wstETH"], debt: ["BOLD"] });
  // Earn: the deposit paid in, the gains out in the collateral.
  assert.deepEqual(route(band(f, "wsteth"), "earn").assets, { "paid-in": ["BOLD"], collateral: ["wstETH"] });
  assert.equal(route(band(f, "weth"), "earn").used, false);
  assert.equal(route(band(f, "weth"), "earn").assets, undefined);
  // Surplus claims are never counted.
  for (const b of f.sections[0].bands) assert.equal(route(b, "claim").counted, "not-counted");
  // The Trove NFTs to and from other addresses name no asset.
  assert.equal(f.outside.transfers.used, true);
  assert.equal(f.outside.transfers.assets, undefined);
  assert.equal(f.outside.uncounted, "LQTY staking, pools and DEX swaps");
  assert.equal(f.sections[0].redeem.used, false);
});

test("shape facts: acts from the lanes' hits, the rate mark, the reserve, the third parties' counted state", () => {
  const { j, m } = modelOf("one-map");
  const f = F.liquityShapeFacts(cfg, m, { ...OPTS, unserved: j._unserved_parties });
  const weth = band(f, "weth");
  const wsteth = band(f, "wsteth");
  assert.deepEqual(weth.acts, [{ actor: "redeemer", station: "position", assets: ["WETH"] }]);
  assert.deepEqual(wsteth.acts, [{ actor: "liquidator", station: "position", assets: ["wstETH"] }]);
  assert.equal(band(f, "reth").acts, undefined);
  assert.deepEqual(weth.marks, [{ setting: "Interest rate", station: "position", on: true }]);
  // The reserve: used where its lane is touched; no asset, the model names none.
  assert.deepEqual(weth.services, [{ kind: "reserve", used: true }]);
  assert.deepEqual(band(f, "reth").services, [{ kind: "reserve", used: false }]);
  // A batch manager holds WETH's rate and the fixture serves its changes:
  // counted. Rails sees no individual rate delegate: always unread.
  assert.deepEqual(
    weth.parties.map((p) => [p.role, p.counted]),
    [["Batch manager", true]],
  );
  assert.deepEqual(weth.unread, ["Rate delegate"]);
  // The fixture's add/remove manager has no line in the shape: left off.
  assert.ok(!f.sections[0].bands.some((b) => (b.parties ?? []).some((p) => /add/i.test(p.role))));
  // Where the answer serves no batch rate change, the batch manager is dotted.
  const s = modelOf("sample").m;
  const fs = F.liquityShapeFacts(cfg, s, OPTS);
  assert.deepEqual(band(fs, "weth").unread, ["Rate delegate", "Batch manager"]);
  assert.deepEqual(
    band(fs, "weth").parties.map((p) => [p.role, p.counted]),
    [["Batch manager", false]],
  );
});

test("shape facts: the map draws them, the batch manager solid where counted and the delegate dotted", () => {
  const { j, m } = modelOf("one-map");
  const { view } = railShapeLayout(F.liquityShapeFacts(cfg, m, { ...OPTS, unserved: j._unserved_parties }));
  const lane = (sel) => view.lanes.find((l) => l.select === sel);
  assert.equal(lane("party:batch-manager:weth").dotted, undefined);
  // wstETH has none, and the answer serves batch rate changes: muted solid.
  assert.equal(lane("party:batch-manager:wsteth").dotted, undefined);
  assert.equal(lane("party:batch-manager:wsteth").look, "idle");
  assert.equal(lane("party:rate-delegate:weth").dotted, true);
  assert.equal(lane("party:rate-delegate:weth").look, "idle");
  assert.ok(view.lanes.some((l) => l.select === "hit:redeemer:weth"));
  assert.ok(view.lanes.some((l) => l.select === "hit:liquidator:wsteth"));
  // The shape page's fixture is drawn as before: its batch manager dotted.
  const fx = railShapeLayout(CDP_FIXTURE.facts).view;
  assert.equal(fx.lanes.find((l) => l.select === "party:batch-manager:wsteth").dotted, true);
  assert.equal(fx.lanes.find((l) => l.select === "party:rate-delegate:weth").dotted, undefined);
});

/** Every operation an event can carry, each side combination. */
const OPS_SIDES = EL.LIQUITY_EVENT_LINE_OPS.flatMap((op) => [
  [op, {}],
  [op, { collateral: true }],
  [op, { debt: true }],
]);

test("each Trove event's lines: every line any operation can carry is a select in its Trove's window, redeemed and liquidated or not", () => {
  for (const name of ["one-map", "sample", "trove-page", "trove-page-2"]) {
    const { j, m } = modelOf(name);
    const layout = railShapeLayout(F.liquityShapeFacts(cfg, m, { ...OPTS, unserved: j._unserved_parties ?? [] }));
    const selects = new Set([
      ...layout.view.tracks.map((t) => t.select),
      ...layout.view.lanes.map((l) => l.select),
      ...layout.view.stations.map((s) => s.select),
      ...(layout.view.hub ? ["holder"] : []),
    ]);
    for (const b of cfg.branches) {
      const win = layout.windows.find((w) => w.id === `position:${b.key}`);
      assert.ok(win, `${name}: ${b.key} window`);
      const inWin = new Set([...win.lines, ...win.stations, "holder"]);
      for (const [op, sides] of OPS_SIDES) {
        const lines = EL.liquityEventLines(op, b.symbol, sides);
        assert.ok(lines.length, op);
        // A redemption or liquidation names its `hit:` and `lane:` selects;
        // the map draws one of them, in the window.
        const drawn = lines.filter((l) => selects.has(l));
        const acted = lines.filter((l) => /^(hit|lane:tap):/.test(l));
        for (const l of lines.filter((l) => !acted.includes(l)))
          assert.ok(selects.has(l) && inWin.has(l), `${name}: ${op} ${l} in the ${b.key} window`);
        if (acted.length)
          assert.ok(
            acted.some((l) => selects.has(l) && inWin.has(l)),
            `${name}: ${op} ${acted.join("|")} in the ${b.key} window`,
          );
        assert.ok(drawn.length, `${name}: ${op} draws`);
        for (const l of lines) assert.ok(EL.liquityLineName(l), `${l} named`);
      }
    }
  }
});

test("each Trove event's lines: both Trove fixtures' events map; Borrow's shared stretch takes either rail", () => {
  for (const trove of ["sample", "sample2"]) {
    const t = read("liquity-v2-trove-page", trove);
    for (const e of t.timeline.events)
      assert.ok(EL.liquityEventLines(e.context.data.operation, t.collateralType).length);
  }
  assert.deepEqual(EL.liquityEventLines("somethingNew", "weth"), []);
  assert.deepEqual(EL.liquityEventLines("redeemCollateral", "WETH"), [
    "hit:redeemer:weth",
    "lane:tap:redeemer:position:weth",
  ]);
  assert.ok(EL.liquityEventLines("openTrove", "weth").includes("service:reserve:weth"));
  assert.ok(EL.liquityEventLines("liquidate", "weth").includes("service:reserve:weth"));
  assert.ok(!EL.liquityEventLines("adjustTrove", "weth").includes("service:reserve:weth"));
  assert.deepEqual(EL.liquityEventLines("adjustTrove", "WETH", { debt: true }), ["route:borrow:weth:debt"]);
  assert.deepEqual(EL.liquityEventLines("setBatchManagerAnnualInterestRate", "weth"), ["party:batch-manager:weth"]);
  assert.deepEqual(EL.liquityEventLines("adjustTroveInterestRate", "weth"), ["setting:position:weth"]);
  assert.ok(EL.liquityLineHas(["route:borrow:weth:debt"], "route:borrow:weth"));
  assert.ok(!EL.liquityLineHas(["route:borrow:weth:debt"], "route:borrow:weth:collateral"));
  assert.equal(EL.liquityLineName("route:borrow:weth"), "Borrow");
  assert.equal(EL.liquityLineName("hit:liquidator:weth"), "Liquidation");
});
