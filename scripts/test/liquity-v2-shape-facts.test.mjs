// Liquity V2 on the CDP shape (rails-ops standards/rail-map-shapes.md): the
// address's rail model read into the shape's facts (lib/liquity-v2/rail-shape-facts.ts), each fact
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
const O = await import("../../lib/liquity-v2/rail-one-map.ts");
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
  const f = F.liquityShapeFacts(cfg, m, { ...OPTS, unserved: j._unserved_parties, notCounted: j.not_counted });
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
  // counted. The answer lists rate-delegate:individual (liquityRateMarks'
  // rule): an individual delegate's rate changes read as the owner's, its
  // line dotted.
  assert.deepEqual(
    weth.parties.map((p) => [p.role, p.counted]),
    [["Batch manager", true]],
  );
  assert.ok(j.not_counted.includes("rate-delegate:individual"));
  assert.deepEqual(weth.unread, ["Rate delegate"]);
  // An answer that does not list it leaves nothing about the delegate
  // uncounted: no act, its line muted.
  assert.deepEqual(band(F.liquityShapeFacts(cfg, m, OPTS), "weth").unread, []);
  // The fixture's add/remove manager has no line in the shape: left off.
  assert.ok(!f.sections[0].bands.some((b) => (b.parties ?? []).some((p) => /add/i.test(p.role))));
  // Where the answer serves no batch rate change, the batch manager is
  // dotted. The sample's answer predates rate-delegate:individual.
  const { j: sj, m: s } = modelOf("sample");
  const fs = F.liquityShapeFacts(cfg, s, { ...OPTS, notCounted: sj.not_counted });
  assert.deepEqual(band(fs, "weth").unread, ["Batch manager"]);
  assert.deepEqual(
    band(fs, "weth").parties.map((p) => [p.role, p.counted]),
    [["Batch manager", false]],
  );
});

test("shape facts: the map draws them, the batch manager solid where counted and the delegate dotted where uncounted", () => {
  const { j, m } = modelOf("one-map");
  const { view } = railShapeLayout(
    F.liquityShapeFacts(cfg, m, { ...OPTS, unserved: j._unserved_parties, notCounted: j.not_counted }),
  );
  const lane = (sel) => view.lanes.find((l) => l.select === sel);
  assert.equal(lane("party:batch-manager:weth").dotted, undefined);
  // wstETH has none, and the answer serves batch rate changes: muted solid.
  assert.equal(lane("party:batch-manager:wsteth").dotted, undefined);
  assert.equal(lane("party:batch-manager:wsteth").look, "idle");
  assert.equal(lane("party:rate-delegate:weth").dotted, true);
  assert.equal(lane("party:rate-delegate:weth").look, "idle");
  // Not listed: muted solid.
  const quiet = railShapeLayout(F.liquityShapeFacts(cfg, m, OPTS)).view;
  const qd = quiet.lanes.find((l) => l.select === "party:rate-delegate:weth");
  assert.deepEqual([qd.dotted, qd.look], [undefined, "idle"]);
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
    const layout = railShapeLayout(
      F.liquityShapeFacts(cfg, m, { ...OPTS, unserved: j._unserved_parties ?? [], notCounted: j.not_counted }),
    );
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
  assert.deepEqual(EL.liquityEventLines("setBatchManagerAnnualInterestRate", "weth"), [
    "party:batch-manager:weth",
    "setting:position:weth",
  ]);
  // The timeline's delegate join and leave: the settings line and the batch
  // manager's; an open into a batch, Borrow's rails and the manager's.
  for (const op of ["setInterestBatchManager", "removeFromBatch"])
    assert.deepEqual(EL.liquityEventLines(op, "WETH"), ["setting:position:weth", "party:batch-manager:weth"]);
  assert.deepEqual(EL.liquityEventLines("openTroveAndJoinBatch", "weth"), [
    "route:borrow:weth:collateral",
    "route:borrow:weth:debt",
    "party:batch-manager:weth",
    "service:reserve:weth",
  ]);
  // No operation lands on the individual delegate's line.
  for (const op of EL.LIQUITY_EVENT_LINE_OPS)
    assert.ok(!EL.liquityLineHas(EL.liquityEventLines(op, "weth"), "party:rate-delegate:weth"), op);
  assert.equal(EL.liquityLineName("party:rate-delegate:weth"), "Delegate");
  assert.deepEqual(EL.liquityEventLines("adjustTroveInterestRate", "weth"), ["setting:position:weth"]);
  assert.ok(EL.liquityLineHas(["route:borrow:weth:debt"], "route:borrow:weth"));
  assert.ok(!EL.liquityLineHas(["route:borrow:weth:debt"], "route:borrow:weth:collateral"));
  assert.equal(EL.liquityLineName("route:borrow:weth"), "Borrow");
  assert.equal(EL.liquityLineName("hit:liquidator:weth"), "Liquidation");
});

test("shape facts: a batch joined or left in the history uses the batch manager's line", () => {
  const { m } = modelOf("trove-page");
  const mark = m.stationMarks.find((x) => x.id === "rate:weth");
  assert.ok(mark);
  const joined = {
    ...m,
    stationMarks: m.stationMarks.map((x) =>
      x === mark ? { ...x, log: [{ tx: "0x1", time: 1, by: "own", what: Q.LIQUITY_RATE_WHAT.delegate }] } : x,
    ),
  };
  assert.deepEqual(band(F.liquityShapeFacts(cfg, m, OPTS), "weth").parties, undefined);
  assert.deepEqual(
    band(F.liquityShapeFacts(cfg, joined, OPTS), "weth").parties.map((p) => [p.role, p.counted]),
    [["Batch manager", false]],
  );
});

// The Trove page's lines before the CDP shape (ffa4feec3^): each operation's
// selects on the one map's Trove segment.
function oldLines(op, k, moved = {}) {
  const gas = ["openTrove", "openTroveAndJoinBatch", "closeTrove", "liquidate"].includes(op)
    ? [`lane:gas-deposit:${k}`]
    : [];
  const both = (id) => [`hit:${id}:${k}`, `lane:${id}:${k}`];
  const T = {
    adjustTroveInterestRate: `mark:rate:${k}`,
    setInterestBatchManager: `mark:rate:${k}`,
    removeFromBatch: `mark:rate:${k}`,
    setBatchManagerAnnualInterestRate: `mark:rate:${k}`,
    applyPendingDebt: `lane:interest:${k}`,
    redeemCollateral: both("from-redemptions"),
    adjustUnredeemableZombieTrove: both("from-redemptions"),
    liquidate: both("liquidations"),
    transferTrove: "holder",
  };
  if (T[op]) return [].concat(T[op], gas);
  const sides = ["collateral", "debt"].filter((s) => moved[s]);
  return [...(sides.length ? sides : ["collateral", "debt"]).map((s) => `route:borrow:${k}:${s}`), ...gas];
}

/** The old ids a `?line=` link could carry: the ones the old page named. */
const OLD_NAMED = (k) => [
  `route:borrow:${k}:collateral`,
  `route:borrow:${k}:debt`,
  `mark:rate:${k}`,
  `lane:interest:${k}`,
  `hit:from-redemptions:${k}`,
  `lane:from-redemptions:${k}`,
  `hit:liquidations:${k}`,
  `lane:liquidations:${k}`,
  "holder",
  `lane:gas-deposit:${k}`,
];

/** Old ids with no part on the shape map: kept as they came, naming no
 *  line, so a `?line=` link with one opens the whole timeline. */
const OLD_NONE = new Set([
  "route:stake-vote",
  "station:staking",
  "lane:votes",
  "lane:lowest-rate",
  "lane:gov-interest",
  "lane:gas-comp",
  "route:pools",
  "route:dex-swaps",
]);

/** An actor's tap's select where the branch was redeemed against or
 *  liquidated: its `hit:` (every act event carries both). */
const hitOf = (sel) => sel.replace(/^lane:tap:(redeemer|liquidator):position:/, "hit:$1:");

test("?line= aliases: every id the old Trove map could emit resolves to a select the new map draws", () => {
  for (const name of ["one-map", "sample", "trove-page", "trove-page-2"]) {
    const { j, m } = modelOf(name);
    const unserved = j._unserved_parties ?? [];
    const layout = railShapeLayout(F.liquityShapeFacts(cfg, m, { ...OPTS, unserved, notCounted: j.not_counted }));
    const drawn = new Set([
      ...["tracks", "lanes", "stations"].flatMap((p) => layout.view[p].map((x) => x.select)),
      "holder",
    ]);
    const old = O.liquityOneMapView(cfg, O.liquityOneMapState(cfg, m, unserved), { bar: true, trove: true });
    const oldSelects = new Set(
      ["tracks", "lanes", "stations", "icons", "counts", "rates", "hits"]
        .flatMap((p) => old[p] ?? [])
        .map((x) => x.select)
        .filter((x) => typeof x === "string" && !x.startsWith("stub:")),
    );
    for (const b of cfg.branches) {
      const k = b.key;
      const win = layout.windows.find((w) => w.id === `position:${k}`);
      const inWin = new Set([...win.lines, ...win.stations, "holder"]);
      const mine = [...oldSelects].filter((x) => !cfg.branches.some((o) => o.key !== k && x.endsWith(`:${o.key}`)));
      for (const id of [...mine, ...OLD_NAMED(k), `route:borrow:${k}`]) {
        const to = EL.liquityLineAlias(id);
        if (OLD_NONE.has(id)) {
          assert.equal(to, id, `${name}: ${id} kept`);
          continue;
        }
        assert.ok(drawn.has(to) || drawn.has(hitOf(to)), `${name}: ${id} → ${to} drawn`);
      }
      // A line an event landed on resolves to a named select in the
      // Trove's window, and filters the same events it did.
      for (const id of OLD_NAMED(k)) {
        const to = EL.liquityLineAlias(id);
        assert.ok(inWin.has(to) || inWin.has(hitOf(to)), `${name}: ${id} → ${to} in the ${k} window`);
        assert.ok(EL.liquityLineName(to), `${id} → ${to} named`);
        for (const [op, sides] of OPS_SIDES)
          assert.equal(
            EL.liquityLineHas(EL.liquityEventLines(op, b.symbol, sides), to),
            oldLines(op, k, sides).includes(id),
            `${op} ${JSON.stringify(sides)} on ${id} → ${to}`,
          );
      }
    }
  }
  assert.equal(EL.liquityLineAlias("mark:rate:weth"), "setting:position:weth");
  assert.equal(EL.liquityLineAlias("lane:gas-deposit:weth"), "service:reserve:weth");
  assert.equal(EL.liquityLineAlias("setting:position:weth"), "setting:position:weth");
  assert.equal(EL.liquityLineAlias("route:borrow:weth:debt"), "route:borrow:weth:debt");
});

test("every line in a Trove's window has the name its panel heads with", () => {
  for (const name of ["one-map", "sample", "trove-page", "trove-page-2"]) {
    const { j, m } = modelOf(name);
    const layout = railShapeLayout(
      F.liquityShapeFacts(cfg, m, { ...OPTS, unserved: j._unserved_parties ?? [], notCounted: j.not_counted }),
    );
    for (const w of layout.windows.filter((w) => w.id.startsWith("position:")))
      assert.deepEqual(
        w.lines.filter((l) => !EL.liquityLineName(l)),
        [],
        `${name}: ${w.id}`,
      );
  }
});
