// The Liquity V2 rail map (ui-jobs 875): the fixed layout
// (lib/liquity-v2/rail-map-layout.ts), the family's tables
// (lib/liquity-fork/rail-map-family.ts), the adapter and the model
// (lib/liquity-v2/rail-map.ts), and the page rendered on the server. The
// shared rules (no not-counted route says "did not use", contrast, the
// overview's bundles and stub) run over this family in rail-map.test.mjs.
// Fixture: scripts/fixtures/liquity-v2-rail-map/sample.json, SYNTHETIC rows
// in rails-server b791bc5a's shape (WETH Borrow 6 tx, wstETH Earn 3 tx, one
// rETH Trove NFT received, a WETH Trove redeemed against, WETH and rETH
// Troves held, so their interest flows touched).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
const Q = await import("../../lib/liquity-v2/rail-map.ts");
const D = await import("../../lib/shared/rail-map/decision.ts");
const F = Q.LIQUITY_V2_RAIL;

const json = JSON.parse(readFileSync(new URL("../fixtures/liquity-v2-rail-map/sample.json", import.meta.url), "utf8"));
// An `incomplete` answer as the route serves it: an ownership gap, no rows.
const INCOMPLETE = (json) => ({
  ...json,
  status: "incomplete",
  reason: "a Trove NFT left the address with no stored arrival before it, so its holding span is unknown",
  ownership_gaps: ["WETH:1"],
  route_totals: null,
  signal_totals: null,
  flows: null,
  total_rows: null,
  rows: null,
});
const ADDRESS = "0xaf87a69642e9c66cae994e2a85f26498a76aa30e";
const CTX = { troveHref: (s, id) => `/t/${s}/${id}`, depositHref: (s) => `/sp/${s}/${ADDRESS}` };
const sample = Q.liquityRailAnswer(json);
const m = Q.buildLiquityRailModel(sample, CTX);
const borrowTx = json.rows.find((r) => r.routes.some((x) => x.route === "borrow:WETH")).tx_hash;

// ── The layout ──────────────────────────────────────────────────────────────

test("layout: every route has a track, every lane a rule, on the overview and each branch map", () => {
  const over = F.view(null);
  const drawn = new Set(over.tracks.map((t) => t.route));
  for (const b of F.groups) for (const t of F.view(b.key).tracks) drawn.add(t.route);
  for (const id of Q.liquityRailRouteIds()) assert.ok(drawn.has(id), `${id} has a track`);
  const lanes = new Set([...over.lanes, ...F.view("weth").lanes].map((l) => l.id.replace(/:(weth|wsteth|reth)$/, "")));
  for (const id of lanes)
    assert.ok(
      Object.keys(F.laneRules).some((k) => k === id || k.startsWith(`${id}:`)),
      `${id} has a rule`,
    );
  // One bundle, one "lowest rate first" stub and the interest split per
  // branch, with every branch open.
  assert.equal(over.bundles.length, 3);
  assert.equal(over.stub, null);
  for (const b of F.groups)
    for (const id of [`lowest-rate:${b.key}`, `interest-pool:${b.key}`, `interest-gov:${b.key}`])
      assert.ok(
        over.lanes.some((l) => l.id === id),
        id,
      );
});

test("layout: every point, label, marker and tag sits inside its view's frame", () => {
  for (const key of [null, ...F.groups.map((g) => g.key)]) {
    const v = F.view(key);
    const { w, h } = v.size;
    const inside = (p, what) =>
      assert.ok(p[0] >= 0 && p[0] <= w && p[1] >= 0 && p[1] <= h, `${key ?? "overview"} ${what} ${p} inside ${w}×${h}`);
    for (const t of v.tracks) {
      t.points.forEach((p) => inside(p, `track ${t.route}`));
      if (t.pill) inside(t.pill, `markers ${t.route}`);
    }
    for (const l of v.lanes) {
      l.points.forEach((p) => inside(p, `lane ${l.id}`));
      inside(l.labelAt, `lane label ${l.id}`);
    }
    for (const s of v.stations) inside(s.at, `station ${s.id}`);
    for (const t of v.tags) inside([t.at[0] + t.w, t.at[1] + 22], `tag ${t.id}'s far corner`);
    for (const z of v.zones) inside([z.box.x + z.box.w, z.box.y + z.box.h], `zone ${z.id}`);
  }
});

test("layout: the branch map's flows, tags and the surplus claim's head", () => {
  const v = F.view("wsteth");
  const lane = (id) => v.lanes.find((l) => l.id === id);
  assert.equal(lane("gas-deposit").way, "two");
  assert.equal(lane("gas-deposit").label, "gas deposit, back on close");
  assert.equal(lane("gas-comp").way, "one");
  assert.equal(lane("from-redemptions").way, "two");
  assert.equal(lane("from-redemptions").label, "lowest rate first");
  assert.deepEqual(
    ["interest", "interest-pool", "interest-gov", "liquidations", "surplus"].map((id) => [
      lane(id).way,
      lane(id).label,
    ]),
    [
      ["one", "interest"],
      ["one", "75%"],
      ["one", "25%"],
      ["one", "liquidations"],
      ["one", "surplus"],
    ],
  );
  const tag = (id) => v.tags.find((t) => t.id === id);
  assert.equal(tag("liquidator").text, "liquidator ▸");
  assert.equal(tag("liquidator").href, false, "no overview target");
  assert.equal(tag("from-redemptions").text, "◂ from Redemptions");
  assert.equal(tag("to-initiatives").text, "PIL ▸");
  const surplus = v.tracks.find((t) => t.route === "surplus:wsteth");
  assert.equal(surplus.head, true, "the surplus claim's track points to the address");
  assert.ok(!v.tracks.some((t) => t.route !== "surplus:wsteth" && t.head), "no other route has a head");
  assert.equal(v.stations.find((s) => s.id === "troves").label, "wstETH Troves");
  assert.equal(v.stations.find((s) => s.id === "stability-pool").label, "wstETH Stability Pool");
  assert.equal(v.stations.find((s) => s.id === "coll-surplus").label, "wstETH Collateral surplus");
  assert.deepEqual(
    v.zones.map((z) => Object.keys(z).sort()),
    [["box", "id"]],
    "the zone has no title",
  );
  assert.deepEqual(v.stations.find((s) => s.id === "stability-pool").note, [
    "if the pool is empty,",
    "other Troves take the debt",
  ]);
});

// ── The adapter ──────────────────────────────────────────────────────────────

test("adapter: server route ids to the map's, legs each way, rows newest first kept, totals left to the model", () => {
  assert.equal(sample.status, "ok");
  assert.equal(sample.rows.length, json.rows.length);
  const ids = new Set(sample.rows.flatMap((r) => r.routes.map((h) => h.id)));
  // The sample's rate-only transaction is no Borrow hit (ui-jobs 964).
  assert.deepEqual([...ids].sort(), ["borrow:weth", "earn:wsteth", "other-addresses", "rate:weth"]);
  const open = sample.rows.flatMap((r) => r.routes).find((h) => h.operations.includes("openTrove"));
  assert.deepEqual(
    open.legs.map((l) => [l.symbol, l.kind, l.dir]),
    [
      ["WETH", "collateral", "in"],
      ["BOLD", "debt", "out"],
    ],
  );
  assert.deepEqual(sample.interest, ["weth", "reth"], "flows.<branch>.interest is a boolean");
  assert.deepEqual(Q.liquityRailAnswer(INCOMPLETE(json)).interest, []);
  assert.equal(Q.liquityRailAnswer({ ...json, status: "too_heavy", rows: null }).rows, null);
  assert.equal(Q.liquityRailAnswer({ ...json, status: "too_heavy", rows: null }).status, "too_heavy");
});

// ── Counting ─────────────────────────────────────────────────────────────────

test("sample: each route's count, its markers by way with no Multiply share while it is not served, and the total", () => {
  const n = (id) => m.routes[id].txs.length;
  // Its rate-only transaction counts on the Troves station's rate mark
  // instead (ui-jobs 964).
  assert.equal(n("borrow:weth"), 5);
  assert.equal(n("earn:wsteth"), 3);
  assert.equal(n("other-addresses"), 1);
  assert.equal(n("redeem"), 0);
  assert.equal(m.routes["borrow:weth"].count, "5 transactions");
  assert.equal(m.routes["earn:wsteth"].count, "3 transactions");
  // Each transaction by its action's way (ui-jobs 961): a Trove open is
  // toward the station; an adjustment, whatever its legs moved, has no
  // fixed way; a withdrawal and a claim are back, a deposit toward.
  assert.deepEqual(m.routes["borrow:weth"].marks, [
    { kind: "to", n: 1 },
    { kind: "dot", n: 4, words: { one: "Trove adjustment", many: "Trove adjustments" } },
  ]);
  assert.deepEqual(m.routes["earn:wsteth"].marks, [
    { kind: "from", n: 2 },
    { kind: "to", n: 1 },
  ]);
  assert.deepEqual(m.routes["other-addresses"].marks, [{ kind: "from", n: 1 }]);
  for (const id of ["redeem", "surplus:weth", "pools"]) assert.deepEqual(m.routes[id].marks, [], `${id}: no marker`);
  assert.equal(m.total, 10, "the redemption against its Trove is not one of the address's transactions");
  assert.equal(m.routes["redeem"].state, "untouched");
  assert.equal(m.routes["borrow:reth"].state, "untouched");
  for (const id of ["surplus:weth", "surplus:wsteth", "surplus:reth", "stake-vote", "pools", "dex-swaps"])
    assert.equal(m.routes[id].state, "not-counted", id);
  for (const r of Object.values(m.routes)) assert.doesNotMatch(r.count ?? "", /direct/, `${r.id}: never "direct"`);
  for (const r of Object.values(m.routes))
    assert.ok(!r.marks.some((x) => x.kind === "router"), `${r.id}: no Multiply share while it is not served`);
});

test("Multiply served: Borrow says how many came through it; Earn and Surplus claim never carry a suffix", () => {
  const served = {
    ...json,
    not_counted: json.not_counted.filter((x) => x !== "via-multiply"),
    rows: json.rows.map((r) => ({
      ...r,
      routes: r.routes.map((x) => ({
        ...x,
        via_multiply: x.operations?.[0] === "adjustTrove" || x.route.startsWith("earn"),
      })),
    })),
  };
  const mm = Q.buildLiquityRailModel(Q.liquityRailAnswer(served), CTX);
  assert.equal(mm.routes["borrow:weth"].count, "5 transactions, 4 via Multiply");
  assert.deepEqual(mm.routes["borrow:weth"].marks.at(-1), { kind: "router", n: 4, via: "Multiply" });
  // Its pop-up's sections (ui-jobs 961): one per action, each transaction
  // under one, so the counts add up to the route's. The redemption against
  // its Trove, another address's transaction, has no section here.
  const sec = mm.routes["borrow:weth"].sections;
  assert.deepEqual(
    sec.map((x) => [x.head, x.kind, x.n]),
    [
      ["Trove opens", "to", 1],
      ["Trove adjustments", "dot", 4],
    ],
  );
  assert.equal(mm.routes["earn:wsteth"].count, "3 transactions");
  assert.ok(!mm.routes["earn:wsteth"].marks.some((x) => x.kind === "router"));
});

test("flows: a redemption against its WETH Trove touches lowest rate first; interest and gas on WETH; surplus not counted", () => {
  assert.ok(m.signals.includes("redeemed:weth"));
  assert.equal(m.lanes["lowest-rate"].touched, true);
  assert.equal(m.lanes["lowest-rate:weth"].touched, true);
  assert.equal(m.lanes["lowest-rate:wsteth"].touched, false);
  assert.equal(m.lanes["from-redemptions:weth"].touched, true);
  assert.equal(m.lanes["interest:weth"].touched, true);
  assert.equal(m.lanes["gas-deposit:weth"].touched, true);
  assert.equal(m.lanes["interest-pool:wsteth"].touched, true, "a deposit earns the pool's share");
  assert.equal(m.lanes["gov-interest"].touched, true);
  assert.equal(m.lanes["votes"].touched, null, "staking and votes are not counted");
  assert.equal(m.lanes["surplus:weth"].touched, null);
  assert.match(m.lanes["surplus:weth"].part, /does not record a surplus claim/);
  assert.deepEqual(m.lanes["interest:weth"].amounts, [], "the answer serves no interest amount");
  assert.equal(m.lanes["interest:reth"].touched, true, "a Trove held with no change still pays interest");
  assert.equal(m.lanes["interest:reth"].part, "This address held a rETH Trove, which pays interest here.");
  assert.equal(m.lanes["interest-gov:reth"].touched, true);
  assert.equal(m.lanes["interest:wsteth"].touched, false);
  for (const l of Object.values(m.lanes)) assert.doesNotMatch(l.part, /BOLD interest/);
  const t = Q.buildLiquityRailModel(sample, CTX, { tx: borrowTx });
  assert.equal(t.lanes["interest:reth"].touched, false, "one transaction's map does not read the held Troves");
  assert.ok(m.signals.includes("sp-gain:wsteth"), "a collateral gain on the deposit");
  assert.equal(m.lanes["liquidations:wsteth"].touched, true);
});

test("a route's amounts each way carry receipts, at each token's decimals", () => {
  const f = m.routes["borrow:weth"].flows;
  assert.deepEqual(
    f.map((x) => x.words),
    ["to the WETH Troves", "from the WETH Troves"],
  );
  const to = f[0].amounts.find((a) => a.asset === "WETH");
  assert.equal(to.raw, String(6n * 10n ** 18n));
  assert.equal(to.decimals, 18);
  assert.match(to.receipt.summary, /summed over 2 transactions/);
  assert.match(to.receipt.via, /^GET \/api\/liquity-v2\/rail\/<address> · legs · collateral$/);
  assert.ok(m.routes["borrow:weth"].places.some((p) => p.href.startsWith("/t/WETH/")));
  assert.ok(m.routes["earn:wsteth"].places.some((p) => p.href === `/sp/wstETH/${ADDRESS}`));
});

test("the route not served, an ownership gap, too heavy or an unknown status: every route and flow not counted, with the gap line", () => {
  for (const [a, gap] of [
    [Q.LIQUITY_RAIL_UNSERVED, "unserved"],
    [Q.liquityRailAnswer(INCOMPLETE(json)), "ownership"],
    [Q.liquityRailAnswer({ ...json, status: "pending", rows: null }), "reading"],
    [Q.liquityRailAnswer({ ...json, status: "too_heavy", rows: null }), "too_heavy"],
  ]) {
    const g = Q.buildLiquityRailModel(a, CTX);
    assert.equal(g.gap, gap);
    assert.equal(g.total, 0);
    for (const r of Object.values(g.routes)) {
      assert.equal(r.state, "not-counted", `${gap}: ${r.id}`);
      assert.doesNotMatch(r.status, /did not use|not touched/);
    }
    for (const l of Object.values(g.lanes)) assert.equal(l.touched, null, `${gap}: ${l.id}`);
  }
});

test("?tx: a Borrow transaction colours its route alone; the rest fade; an unknown hash gives the notice", () => {
  const t = Q.buildLiquityRailModel(sample, CTX, { tx: borrowTx });
  assert.equal(t.tx.hash, borrowTx);
  const used = Object.values(t.routes).filter((r) => r.state === "used");
  assert.deepEqual(
    used.map((r) => r.id),
    ["borrow:weth"],
  );
  assert.equal(used[0].status, "in this transaction");
  assert.equal(t.routes["earn:wsteth"].state, "faded");
  assert.equal(t.routes["surplus:weth"].state, "not-counted");
  const u = Q.buildLiquityRailModel(sample, CTX, { tx: `0x${"ab".repeat(32)}` });
  assert.equal(u.tx, null);
  assert.match(u.txNotice, /not in what Rails read for this address/);
});

// ── The family's map and the page, rendered on the server ─────────────────

/** The opening tag carrying `attr`, whatever the order of its other
 *  attributes. */
const tagWith = (html, attr) => html.match(new RegExp(`<[a-z]+ [^>]*${attr}[^>]*>`))?.[0] ?? "";

const RAW = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/liquity-v2-rail-map.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  ),
);
// A group's render draws the overview with the group's map in a panel over
// it (ui-jobs 965); SSR reads the panel's map there (rail-map-panel.mjs).
const SSR = railOneMapEach(RAW);

test("another address's act on a Trove (ui-jobs 986): its whole path dashed in the timeline's tone, its count a control", () => {
  const tap = m.lanes["lowest-rate:weth"].hit;
  assert.deepEqual(
    [tap.tone, tap.n, tap.words, tap.popup.head],
    ["caution", 1, "Redeemed against 1 time", "Redeemed against"],
  );
  assert.deepEqual(m.lanes["from-redemptions:weth"].hit.n, 1);
  // The trunk: the branches reached, and no redemption by the address.
  const trunk = m.lanes["lowest-rate"].hit;
  assert.deepEqual([trunk.groups, trunk.own, trunk.popup], [["weth"], false, undefined]);
  for (const id of ["lowest-rate:wsteth", "from-redemptions:wsteth", "liquidations:weth"])
    assert.equal(m.lanes[id].hit, undefined, id);
  const lanes = (html, id) =>
    [...html.matchAll(new RegExp(`<g data-rail-lane="${id}"[^>]*>[\\s\\S]*?</g>`, "g"))].map((x) => x[0]);
  const dashed = /stroke="var\(--tone-caution-text\)" stroke-width="2.5" stroke-dasharray="6 6"/;
  const over = railOverviewOf(RAW.sample);
  // The overview: the trunk's stretch from Redemptions down to the WETH
  // branch dashed, the stretches below it idle, the WETH tap dashed.
  const trunkGs = lanes(over, "lowest-rate");
  assert.ok(trunkGs.length > 1, "the trunk in stretches");
  assert.match(trunkGs[0], dashed);
  assert.match(trunkGs[0], />lowest rate first</);
  for (const g of trunkGs.slice(1)) {
    assert.doesNotMatch(g, /data-rail-hit/);
    assert.match(g, /stroke="var\(--rail-idle\)"/);
  }
  assert.match(lanes(over, "lowest-rate:weth")[0], dashed);
  assert.doesNotMatch(lanes(over, "lowest-rate:wsteth")[0], /data-rail-hit/);
  // The branch map: the flow from Redemptions dashed.
  assert.match(lanes(SSR.branchWeth, "from-redemptions")[0], dashed);
  // The count: one control in a route marker's layout, the triangle on the
  // line in a marker's circle, its count's pill above.
  for (const [html, id] of [
    [over, "lowest-rate:weth"],
    [SSR.branchWeth, "from-redemptions"],
  ]) {
    const g = html.match(
      new RegExp(
        `<g role="button" tabindex="0"[^>]*data-rail-hit-count="${id}"[\\s\\S]*?data-rail-pill-text[^>]*>1</text>`,
      ),
    )?.[0];
    assert.ok(g, `${id}: its count is a control`);
    assert.match(g, /aria-haspopup="dialog"/);
    assert.match(g, /aria-label="open redeemed against, WETH branch: 1 transaction by another address"/);
    assert.match(g, /data-rail-count-ring=""/);
    assert.match(g, /data-rail-lane-hit=[^>]*><circle r="8"/);
    assert.match(g, /<use href="#icon-triangle"/);
  }
  // No count on a trunk's stretch.
  assert.doesNotMatch(over, /data-rail-hit-count="lowest-rate"/);
});

test("the timeline filter (ui-jobs 947): a route with one place links its timeline filtered to the route", () => {
  const ctx = { ...CTX, timelineHref: (id, place) => Q.liquityRouteTimelineHref(place.href, id, ADDRESS) };
  const mm = Q.buildLiquityRailModel(sample, ctx);
  for (const r of Object.values(mm.routes)) {
    if (r.txs.length > 0 && r.places.length === 1)
      assert.equal(
        r.timelineHref,
        `${r.places[0].href}?box=${encodeURIComponent(`route:${r.id}`)}&by=${ADDRESS}`,
        `${r.id}: its one place, filtered`,
      );
    else assert.equal(r.timelineHref, null, `${r.id}: no place or several, no link`);
  }
  assert.ok(mm.routes["earn:wsteth"].timelineHref, "the wstETH deposit's timeline");
  // No link with no context, and none on one transaction's map.
  assert.equal(m.routes["earn:wsteth"].timelineHref, null);
  assert.equal(Q.buildLiquityRailModel(sample, ctx, { tx: borrowTx }).routes["borrow:weth"].timelineHref, null);
});

test("the timeline filter: ?box= names a drawn route, and resolves to the route's transactions as the map counts them", () => {
  assert.equal(Q.liquityBoxFromParam("route:earn:wsteth"), "earn:wsteth");
  assert.equal(Q.liquityBoxFromParam("route:redeem"), "redeem");
  for (const bad of [null, "", "earn:wsteth", "route:earn:dai", "route:", "route:borrow"])
    assert.equal(Q.liquityBoxFromParam(bad), null, String(bad));
  for (const r of Object.values(m.routes))
    assert.deepEqual(Q.liquityRouteTxs(sample, r.id), r.txs, `${r.id}: the pop-up's count`);
  // Another address's redemptions of a branch's Troves: a box apart.
  assert.equal(Q.liquityBoxFromParam("route:redeemed:weth"), "redeemed:weth");
  assert.equal(Q.liquityBoxFromParam("route:liquidated:reth"), "liquidated:reth");
  assert.equal(Q.liquityBoxFromParam("route:redeemed:dai"), null);
  const redeemedTx = json.rows.find((x) => x.signals.some((s) => s.signal === "redeemed_against")).tx_hash;
  assert.deepEqual(Q.liquityRouteTxs(sample, "redeemed:weth"), [redeemedTx]);
  assert.deepEqual(Q.liquityRouteTxs(sample, "redeemed:wsteth"), []);
  assert.equal(Q.liquityBoxOnWords("redeemed:weth"), "where another address redeemed against this Trove");
  assert.equal(Q.liquityBoxOnWords("liquidated:weth"), "where another address liquidated this Trove");
  assert.equal(Q.liquityBoxOnWords("borrow:weth"), undefined);
  const trove = json.rows.flatMap((r) => r.routes).find((x) => x.route === "borrow:WETH" && x.trove_id).trove_id;
  const onTrove = Q.liquityRouteTxs(sample, "borrow:weth", trove);
  const all = Q.liquityRouteTxs(sample, "borrow:weth");
  assert.ok(onTrove.length > 0 && onTrove.every((t) => all.includes(t)), "a Trove's share");
  assert.deepEqual(Q.liquityRouteTxs(sample, "borrow:weth", "999999999"), [], "another Trove's: none");
  assert.deepEqual(Q.liquityRouteTxs(Q.LIQUITY_RAIL_UNSERVED, "borrow:weth"), [], "none on a gap");
  assert.deepEqual(Q.liquityRouteTxs(null, "borrow:weth"), [], "none unread");
});

test("rendered: the overview's bundles, the gathered stub, untitled zones, subtitle and key's button (ui-jobs 948, 961)", () => {
  const html = SSR.sample;
  assert.match(html, /data-rail-map="" data-rail-view="overview"/);
  assert.match(html, /aria-label="Liquity V2 rail map"/);
  // No heading or price over the map; the count under it, beside the
  // key's button (ui-jobs 961).
  assert.doesNotMatch(html, /liquity-map-heading|>Liquity V2 map<\/h2>/);
  assert.doesNotMatch(html, /data-latest-price/);
  assert.match(
    html,
    /<\/svg><\/div><\/div><div[^>]*><p[^>]*data-rail-subtitle="">10 transactions; one can travel several routes\. Open a branch for its full map\.<\/p><button[^>]*data-rail-key-open=""/,
  );
  assert.doesNotMatch(html, /data-rail-key=""/);
  for (const z of ["BOLD", "BRANCHES", "GOVERNANCE", "OUTSIDE LIQUITY"])
    assert.doesNotMatch(html, new RegExp(`>${z}<`), z);
  assert.doesNotMatch(html, /data-rail-market-card/);
  // WETH and wstETH carry counted use: open, as bundles with their map
  // buttons; rETH has none and is gathered.
  for (const b of ["weth", "wsteth"]) {
    assert.match(html, new RegExp(`data-rail-interchange="${b}"`), b);
    assert.match(html, new RegExp(`href="/ethereum/liquity-v2/map/${ADDRESS}\\?branch=${b}"`), b);
  }
  assert.doesNotMatch(html, /data-rail-interchange="reth"/);
  assert.match(html, /data-rail-stub="" data-rail-gathered="reth"/);
  assert.match(html, /data-rail-stub-count="">1 branch</);
  assert.match(html, /aria-label="open 1 branch: rETH"/);
  assert.match(html, /aria-label="show rETH on the map"/);
  assert.doesNotMatch(html, /not used|unused|did not use|nothing counted/i);
  // Stations named with the branch; a used route's name over its line.
  for (const st of ["WETH Troves", "WETH Stability Pool", "WETH Collateral surplus", "wstETH Stability Pool"])
    assert.match(html, new RegExp(`>${st}<`), st);
  assert.match(html, /data-rail-count="borrow:weth"/);
  // Its markers' counts, with no "tx" on the map (ui-jobs 960).
  assert.match(html, /aria-label="open borrow, WETH branch: 1 to the WETH Troves, 4 Trove adjustments"/);
  // The rate-only transaction on the WETH Troves' rate mark (ui-jobs 964),
  // inside the zone, so a drawing whose press is the zone's (ui-jobs 965);
  // it opens on the branch's map. No Trove is with a delegate, so no
  // footpath mark.
  assert.match(html, /<g aria-hidden="true" style="pointer-events:none" data-rail-mark-id="rate:weth"/);
  assert.doesNotMatch(html, /aria-label="open interest rate/);
  assert.match(SSR.branchWeth, /aria-label="open interest rate, WETH branch: 1 change"[^>]*data-anatomy="O13\.13"/);
  assert.doesNotMatch(html, /data-rail-footpath-mark=/);
  assert.doesNotMatch(html.slice(html.indexOf("<svg"), html.lastIndexOf("</svg>")), /\d tx\b/);
  assert.match(html, /text-anchor="end"[^>]*>Borrow</);
  // Its key's entries are tested in the modal (rail-map-popup.test.mjs).
  // Surplus claim stays on the overview of every open branch, dotted.
  for (const b of ["weth", "wsteth"])
    assert.match(html, new RegExp(`data-rail-route="surplus:${b}" data-rail-state="not-counted"`), b);
});

test("rendered: ?branch draws the overview with the WETH branch map in a panel over it (ui-jobs 965)", () => {
  const html = RAW.branchWeth;
  const panel = railPanelOf(html);
  const overview = railOverviewOf(html);
  assert.ok(panel, "a panel");
  assert.match(overview, /data-rail-map="" data-rail-view="overview"/);
  assert.doesNotMatch(overview, /data-rail-view="weth"/);
  assert.match(panel, /data-rail-view="weth"/);
  // A modal dialog named by its title, the group's name, with the X.
  const dialog = panel.match(/<div [^>]*role="dialog"[^>]*>/)[0];
  assert.match(dialog, /aria-modal="true"/);
  assert.match(dialog, /data-rail-panel=""/);
  assert.match(dialog, /data-anatomy="O13\.16"/);
  const id = dialog.match(/aria-labelledby="([^"]+)"/)[1];
  assert.match(panel, new RegExp(`<h2 id="${id}"[^>]*>WETH branch</h2>`));
  assert.match(panel, /<button [^>]*aria-label="Close"[^>]*data-rail-panel-close=""/);
  // The overview's WETH zone opens the panel's URL.
  assert.match(
    overview,
    new RegExp(`<a href="/ethereum/liquity-v2/map/${ADDRESS}\\?branch=weth"[^>]*data-rail-open-market="weth"`),
  );
  // No back link and no second heading: the panel's head names the branch.
  assert.doesNotMatch(html, /back to overview|data-rail-back/);
  assert.doesNotMatch(panel, /<h3/);
  // Without ?branch, no panel.
  for (const k of ["sample", "unserved", "txBorrow", "delegated"]) {
    assert.equal(railPanelOf(RAW[k]), null, k);
    assert.doesNotMatch(RAW[k], /role="dialog"|data-rail-panel/, k);
  }
});

test("rendered: the WETH branch map's tags", () => {
  const html = SSR.branchWeth;
  assert.match(html, /data-rail-view="weth"/);
  assert.match(html, /aria-label="WETH branch map"/);
  assert.match(html, /<g role="note" aria-label="liquidator, outside this map" data-rail-tag="liquidator">/);
  assert.match(
    html,
    /<a href="\/ethereum\/liquity-v2\/map\/[^"]+" aria-label="from Redemptions, on the overview" data-rail-tag="from-redemptions">/,
  );
  assert.match(html, /data-rail-track-head=""/);
  assert.match(html, /data-rail-route="surplus:weth" data-rail-state="not-counted"/);
});

test("rendered: the route not served draws the gap, counts nothing and never says did not use", () => {
  for (const k of ["unserved", "gapBranchWeth"]) {
    const html = RAW[k];
    assert.doesNotMatch(html, /did not use|not touched|data-rail-state="untouched"/);
    assert.doesNotMatch(html, /data-rail-touched=""/);
  }
  // The gap line heads the page, over the one map.
  assert.match(RAW.pageUnserved, /data-liquity-map-gap="unserved"/);
  assert.match(RAW.pageUnserved, /Rails does not serve this map’s history yet/);
  assert.match(RAW.pageUnserved, /data-one-map=""/);
  assert.doesNotMatch(RAW.pageUnserved, /did not use/);
  assert.match(RAW.pageOwnership, /data-liquity-map-gap="ownership"/);
  assert.match(RAW.pageOwnership, /A Trove left this address with no record of how it arrived/);
  assert.doesNotMatch(RAW.pageOwnership, /still being read/);
  assert.match(RAW.pageUnread, /The index did not answer for this address/);
  assert.doesNotMatch(RAW.pageUnread, /data-one-map/);
});

test("the map page (ui-jobs 997): the one map, a band per branch, no overview, no branch panel", () => {
  const html = RAW.page;
  assert.match(html, /data-liquity-map-page=""/);
  assert.match(
    html,
    /data-one-map=""[^>]*data-anatomy="O13\.19"|data-anatomy="O13\.19"[^>]*data-one-map=""|data-one-map="" data-anatomy="O13\.19"/,
  );
  for (const b of ["weth", "wsteth", "reth"]) assert.match(html, new RegExp(`data-one-band="${b}"`), b);
  assert.doesNotMatch(html, /data-rail-view=|data-rail-panel|data-rail-stub/);
  assert.doesNotMatch(html, /\?branch=/);
  // Close, on a phone, goes to the address's Liquity V2 positions.
  const close = html.match(/<a [^>]*data-one-close=""[^>]*>/)[0];
  assert.ok(close.includes(`href="/wallet/${ADDRESS}?protocol=liquity-v2"`), close);
  assert.doesNotMatch(html, /\bmock\b/i);
});

test("the map page: ?tx= lights its routes under the strip and centres their branch; ?focus= a branch", () => {
  const M = RAW.mark;
  assert.equal(M.txBorrow.focus, "weth");
  assert.deepEqual(M.txBorrow.marked, ["route:borrow:weth"]);
  assert.equal(M.txBorrow.tx.hash, borrowTx);
  // An unknown hash marks nothing and falls back to ?focus=.
  assert.deepEqual({ ...M.unknown }, { focus: "wsteth", marked: [], tx: null });
  assert.deepEqual(M.none, { focus: null, marked: [], tx: null });
  assert.deepEqual(M.unread, { focus: null, marked: [], tx: null });
  assert.equal(M.badFocus.focus, null, "a key no branch has");
  // Rendered: greyed but for the lit route, with the strip over the map.
  const html = RAW.pageTxBorrow;
  assert.match(html, /data-one-map=""[^>]*data-selecting=""/);
  assert.match(html, /data-one-part="route:borrow:weth" data-on=""/);
  assert.match(html, new RegExp(`data-one-strip=""[^]*data-rail-tx="${borrowTx}"`));
  assert.match(html, /data-rail-tx-clear=""[^>]*>◂ all transactions/);
  assert.doesNotMatch(RAW.page, /data-one-map=""[^>]*data-selecting=""|data-one-strip=""/);
  assert.match(RAW.pageFocusReth, /data-one-map=""/);
});

test("the map page: a ?tx= in the rows read makes no second read; one outside them is read alone and lit; else the notice", () => {
  const { hit, outside, nowhere } = RAW.second;
  assert.equal(hit.reads, 0, "a hit makes no second read");
  assert.equal(outside.reads, 1);
  assert.deepEqual(outside.m.marked, ["route:borrow:weth"]);
  assert.equal(outside.m.tx.hash, borrowTx);
  assert.equal(outside.m.notice, null);
  assert.match(RAW.pageTxOutside, new RegExp(`data-one-strip=""[^]*data-rail-tx="${borrowTx}"`));
  assert.match(RAW.pageTxOutside, /data-one-part="route:borrow:weth" data-on=""/);
  // Read alone and still not placed: the rows' notice where the strip goes,
  // the map centred on ?focus=.
  assert.equal(nowhere.reads, 1);
  assert.deepEqual(nowhere.m.marked, []);
  assert.equal(nowhere.m.focus, "weth");
  assert.match(nowhere.m.notice, /^This transaction is not in the newest \d+ transactions Rails read for this address/);
  assert.match(RAW.pageTxNowhere, /data-one-strip=""[^]*data-rail-tx-notice="">This transaction is not in the newest/);
});

test("the map page: the server draws the first view, the drawing and the labels at one zoom", () => {
  const html = RAW.page;
  // A script draws the first view on the real surface before the first
  // paint; the client removes its style once it has drawn the same view.
  assert.match(html, /<script>\(function\(\)\{var S="\[data-one-map-id=/);
  assert.match(html, /data-one-surface=""/);
  assert.match(html, /<g [^>]*data-one-g=""/);
  const z = Number(html.match(/--one-z:([0-9.]+)/)[1]);
  assert.ok(z > 0.4 && z < 0.7, `a phone's smallest zoom (${z})`);
  const g = html.match(/<g transform="translate\(([-0-9.]+) ([-0-9.]+)\) scale\(([0-9.]+)\)"/);
  assert.ok(g, "the drawing's transform is on the server's render");
  assert.equal(Number(g[3]), z);
  assert.match(html, new RegExp(`transform:translate\\(${g[1]}px, ${g[2]}px\\)`));
});

test("the map page: the parts with no label of their own are reached by Tab; the sheet is named by its title", () => {
  const html = RAW.page;
  assert.match(html, /data-one-select="holder" role="button" tabindex="0"/);
  // A route's name and a flow's caption open their part; on the bars' map
  // (ui-jobs 1028) Borrow's Collateral and Debt are lines of their own,
  // each name opening Borrow.
  for (const side of ["collateral", "debt"]) {
    const borrowName = tagWith(html, `data-one-name="borrow:weth:${side}"`);
    for (const a of [/data-one-select="route:borrow:weth"/, /role="button"/, /tabindex="0"/])
      assert.match(borrowName, a);
  }
  // One hit path per unlabelled part, named, the rest not focusable.
  const tabbed = [...html.matchAll(/<path [^>]*data-one-hit=""[^>]*>/g)]
    .map((m) => m[0])
    .filter((t) => /tabindex="0"/.test(t));
  const names = tabbed.map((t) => t.match(/aria-label="([^"]+)"/)[1]);
  assert.ok(names.includes("Lowest rate"), names.join(" | "));
  assert.equal(new Set(names).size, names.length, "no part twice");
  // A router's ring is reached too; the rate's group after the Troves
  // name is one press, named by both its counts.
  const router = tagWith(html, 'data-one-select="station:interest-router:weth" role="button"');
  for (const a of [/tabindex="0"/, /aria-label="Interest router, WETH"/]) assert.match(router, a);
  const rateGroup = tagWith(RAW.pageRateNow, 'data-one-rate="weth"');
  for (const a of [
    /aria-label="Interest rate[^"]*"/,
    /data-one-select="mark:rate:weth"/,
    /role="button"/,
    /tabindex="0"/,
  ])
    assert.match(rateGroup, a);
  // A route's count is a pip and its number, pressed as one through the
  // number and named in words; the pip under it in the drawing.
  assert.match(
    html,
    /data-one-select="route:borrow:weth" role="button" tabindex="0"[^>]*aria-label="1 to the WETH Troves, 4 Trove adjustments"[^>]*data-one-count="route:borrow:weth"/,
  );
  // On the bars' map (ui-jobs 1028) the count stands on Collateral's icon,
  // as a count over an Aave line's icons does: no tick.
  assert.match(html, /data-one-icon-stop="route:borrow:weth"/);
  assert.doesNotMatch(html, /<g [^>]*data-one-select="route:borrow:weth"[^>]*data-one-pip=/);
  // The address's name: its facehash and "This address", then the
  // address shortened, then the protocol's icon and name, muted.
  assert.match(
    html,
    /aria-label="This address, 0xaf87…a30e" data-one-holder=""><span[^>]*><span[^>]*data-one-icon=""><svg[^]*?<\/span>This address<\/span><span class="[^"]*text-rb-500"[^>]*>0xaf87…a30e<\/span><span class="[^"]*text-rb-500"[^>]*data-one-protocol=""><svg viewBox="0 0 40 40"[^]*?<\/svg>Liquity V2<\/span>/,
  );
  // Borrow's Collateral and Debt each a line with its name in its ink
  // (ui-jobs 1028); Earn's names split by strand, one over the line, one
  // under it past the pip; the press keeps the route's name. A strand
  // route's names show only from the near zoom.
  for (const [side, word, ink] of [
    ["collateral", "Collateral", "coll"],
    ["debt", "Debt", "debt"],
  ]) {
    const name = tagWith(html, `data-one-name="borrow:weth:${side}"`);
    for (const a of [
      new RegExp(`color:var\\(--one-${ink}\\)`),
      new RegExp(`aria-label="Borrow: ${word}"`),
      /data-one-near=""/,
    ])
      assert.match(name, a);
    assert.match(html, new RegExp(`data-one-name="borrow:weth:${side}"[^>]*>${word}<`));
  }
  // Earn unused on this branch: its words in its line's grey, as dark as
  // reads at 3:1; so is Surplus claim's.
  const earnName = tagWith(html, 'data-one-name="earn:weth"');
  for (const a of [/color:var\(--one-idle-name\)/, /aria-label="Earn: Deposit and Collateral gains"/])
    assert.match(earnName, a);
  assert.match(html, /data-one-name="earn:weth"[^>]*>Deposit</);
  assert.match(html, /color:var\(--one-idle-name\)[^>]*data-one-name="earn:weth:under"[^>]*>Collateral gains</);
  assert.match(
    html,
    /text-\[var\(--one-idle-name\)\]"[^>]*data-one-name="surplus:weth" data-one-near=""[^>]*>Surplus claim</,
  );
  assert.match(html, /\[--one-idle-name:#7F8EA4\] dark:\[--one-idle-name:#636E85\]/);
  assert.match(html, /data-one-name="redeem"(?! data-one-near)/);
  assert.match(html, /\[data-one-near\] \{ opacity: clamp\(0, calc\(\(var\(--one-z\) - 0\.85\) \* 1000\), 1\); \}/);
  // Below the near zoom they take no presses; Tab still reveals them.
  // The server's first view, a phone's, is below it: marked from the first paint.
  assert.match(tagWith(html, 'data-one-map=""'), /data-one-far=""/);
  assert.match(html, /\[data-one-map\]\[data-one-far\] \[data-one-near\] \{ pointer-events: none; \}/);
  assert.match(html, /\[data-one-near\]:focus-visible \{ opacity: 1; \}/);
  // No chevron on a route; a one-way flow's cut into its line.
  assert.doesNotMatch(html, /data-one-route="borrow:weth"[^]*?data-one-chevron=""[^]*?data-one-route="earn:weth"/);
  assert.match(html, /data-one-chevron=""/);
  // A station's name is outside its bar, the bar still reached by its name.
  assert.match(html, /data-one-station="troves:weth"/);
  // No "not counted" caption on the map: the dots say it, and a dotted
  // route's name says it to a screen reader.
  assert.doesNotMatch(html, />not counted</);
  assert.match(html, /aria-label="[^"]+, not counted"/);
  // The rate's group after its Troves name: the % and the address's own
  // count, then the batch manager, a ring where its changes are not served.
  assert.match(
    rateGroup,
    /aria-label="Interest rate: set 2 times by this address; a batch manager’s changes aren’t counted yet"/,
  );
  const group = RAW.pageRateNow.slice(RAW.pageRateNow.indexOf('data-one-symbols="troves:weth"'));
  assert.match(
    group,
    /data-one-rate="weth"[^]*?data-one-glyph="">%<\/text>[^]*?aria-hidden="true">2<\/span>[^]*?data-one-symbol="not-counted"/,
  );
  // The drawing is named as the family names its map.
  assert.match(html, /<svg [^>]*aria-label="Liquity V2 rail map"/);
});

test("rendered: ?tx draws the strip with an Ethereum explorer link and keeps ?branch on its clear link", () => {
  assert.match(SSR.txBorrow, new RegExp(`data-rail-tx="${borrowTx}"`));
  assert.match(SSR.txBorrow, /etherscan\.io\/tx\//);
  assert.doesNotMatch(SSR.txBorrow, /data-rail-tx-zap/);
  // The strip sits on the overview, under the panel; its clear link keeps
  // the open branch, and a zone keeps the transaction.
  const overview = railOverviewOf(RAW.txBranchWeth);
  assert.match(overview, new RegExp(`href="/ethereum/liquity-v2/map/${ADDRESS}\\?branch=weth">◂ all transactions`));
  assert.doesNotMatch(railPanelOf(RAW.txBranchWeth), /data-rail-tx=/);
  assert.match(
    railOverviewOf(RAW.txBorrow),
    new RegExp(
      `href="/ethereum/liquity-v2/map/${ADDRESS}\\?branch=weth&amp;tx=${borrowTx}"[^>]*data-rail-open-market="weth"`,
    ),
  );
});

// ── Map figures read as the event (ui-jobs 954) ──────────────────────────────

test("map figures: a Liquity V2 map amount is the event panel's figure for the same raw value and field", async () => {
  const F2 = await import("../../lib/liquity/figure-format.ts");
  const tokens = (raw) => Number(BigInt(raw)) / 1e18;
  const want = {
    collateral: F2.fmtColl,
    debt: F2.fmtDebt,
    coll_gain: F2.fmtGain,
    deposit: F2.fmtKept,
    yield: F2.fmtKept,
  };
  let seen = 0;
  for (const r of Object.values(m.routes))
    for (const f of r.flows)
      for (const a of f.amounts) {
        const kind = a.receipt.via.split(" · ").pop().split(" or ")[0];
        assert.ok(want[kind], kind);
        assert.equal(a.text, want[kind](tokens(a.raw)), `${a.asset} ${kind} ${a.raw}`);
        seen += 1;
      }
  assert.ok(seen > 0);
  // Below one, a collateral gain keeps four significant digits on both.
  assert.equal(F2.fmtGain(0.00079341), "0.0007934");
});

test("the fixture's ?tx= read answers as the route does: that transaction's row alone, the address's summary", () => {
  const tx = json.rows.find((r) => r.routes.some((x) => x.route === "earn:wstETH")).tx_hash;
  const one = Q.liquityRailTxJson(json, tx.toUpperCase().replace("0X", "0x"));
  assert.deepEqual(
    one.rows.map((r) => r.tx_hash),
    [tx],
  );
  for (const k of ["total_rows", "limit", "offset"]) assert.equal(one[k], null, k);
  for (const k of ["route_totals", "signal_totals", "flows"]) assert.deepEqual(one[k], json[k], k);
  assert.equal(one.summary, "ok");
  assert.equal(one.tx, tx.toLowerCase());
  assert.equal(one.status, "ok");
  assert.deepEqual(Q.liquityRailTxJson(json, `0x${"ab".repeat(32)}`).rows, []);
  // The adapter reads it: the transaction's row and the summary.
  const a = Q.liquityRailAnswer(one);
  assert.equal(a.status, "ok");
  assert.equal(a.rows.length, 1);
  assert.deepEqual(a.summary.routes, { "borrow:weth": 6, "earn:wsteth": 3, "other-addresses": 1 });
  assert.deepEqual(a.summary.signals, [
    "batched:weth",
    "interest:reth",
    "interest:weth",
    "redeemed:weth",
    "sp-gain:wsteth",
  ]);
  // Past the route's gate, and from a route that predates the summary: the
  // row, and no summary.
  for (const v of ["too_heavy", "none"]) {
    const n = Q.liquityRailTxJson(json, tx, v);
    for (const k of ["route_totals", "signal_totals", "flows"]) assert.equal(n[k], null, `${v}: ${k}`);
    assert.equal(n.summary, v === "none" ? undefined : v);
    assert.equal(Q.liquityRailAnswer(n).rows.length, 1, v);
    assert.equal(Q.liquityRailAnswer(n).summary, null, v);
  }
  // An answer that is not "ok" keeps its nulls and takes the hash.
  const heavy = Q.liquityRailTxJson({ ...json, status: "too_heavy", rows: null }, tx);
  assert.equal(heavy.rows, null);
  assert.equal(heavy.tx, tx.toLowerCase());
  const gap = Q.liquityRailTxJson(INCOMPLETE(json), tx);
  assert.equal(gap.summary, "incomplete");
  assert.equal(Q.liquityRailAnswer(gap).summary, null);
});

// ── The whole map under the sheet (ui-jobs 954) ──────────────────────────────

const earnTx = json.rows.find((r) => r.routes.some((x) => x.route === "earn:wstETH")).tx_hash;
const usedOf = (w) =>
  Object.entries(w.routes)
    .filter(([, r]) => r.state === "used")
    .map(([id]) => id)
    .sort();
const touchedOf = (w) =>
  Object.entries(w.lanes)
    .filter(([, l]) => l.touched === true)
    .map(([id]) => id);

test("?tx: the whole map from the route's one-transaction answer is the whole answer's map", () => {
  const overview = Q.buildLiquityRailModel(sample, CTX);
  for (const tx of [borrowTx, earnTx]) {
    const t = Q.buildLiquityRailModel(Q.liquityRailAnswer(Q.liquityRailTxJson(json, tx)), CTX, { tx });
    assert.equal(t.tx.hash, tx);
    // The summary's route_totals count the rate-only transaction on Borrow;
    // the rows move it onto the rate mark (ui-jobs 964), one fewer.
    assert.deepEqual(
      t.whole.routes,
      Object.fromEntries(
        Object.entries(overview.routes).map(([k, r]) => [
          k,
          { state: r.state, zap: r.zap, direct: r.direct + (k === "borrow:weth" ? 1 : 0) },
        ]),
      ),
      tx,
    );
    assert.deepEqual(
      t.whole.lanes,
      Object.fromEntries(Object.entries(overview.lanes).map(([k, l]) => [k, { touched: l.touched }])),
      tx,
    );
    assert.equal(t.whole.gap, null);
    assert.equal(t.whole.tx, null);
    // The probe: the address's routes and flows, read from the summary.
    assert.deepEqual(usedOf(t.whole), ["borrow:weth", "earn:wsteth", "other-addresses"], tx);
    assert.equal(touchedOf(t.whole).length, 13, tx);
    assert.ok(t.whole.lanes["liquidations:wsteth"].touched, `${tx}: the deposit's collateral gain`);
    // And the same whole as the address's answer gives under ?tx, but for
    // the summary's Borrow count holding the rate-only transaction (no
    // drawing reads `direct`).
    const fromRows = Q.buildLiquityRailModel(sample, CTX, { tx }).whole;
    const bw = fromRows.routes["borrow:weth"];
    assert.deepEqual(
      t.whole,
      { ...fromRows, routes: { ...fromRows.routes, "borrow:weth": { ...bw, direct: bw.direct + 1 } } },
      tx,
    );
  }
});

test("?tx: the map page's whole map reads the summary, not the newest rows read, so it is the event page's", () => {
  // The map page's answer holds the newest rows read of more; the summary
  // counts them all.
  const read = sample.rows.filter((r) => r.hash === earnTx);
  assert.ok(read.length > 0 && read.length < sample.rows.length);
  const page = { ...sample, rows: read, totalRows: sample.rows.length + 40 };
  const t = Q.buildLiquityRailModel(page, CTX, { tx: earnTx });
  const event = Q.buildLiquityRailModel(Q.liquityRailAnswer(Q.liquityRailTxJson(json, earnTx)), CTX, { tx: earnTx });
  assert.deepEqual(t.whole, event.whole);
  assert.deepEqual(usedOf(t.whole), ["borrow:weth", "earn:wsteth", "other-addresses"]);
  // With no summary, the rows read.
  const rowsOnly = Q.buildLiquityRailModel({ ...page, summary: null }, CTX, { tx: earnTx });
  assert.deepEqual(usedOf(rowsOnly.whole), ["earn:wsteth"]);
});

test("?tx: the map page's whole map reads its rows where they are all, or where the answer predates 954's summary", () => {
  // Production today (rails-server 2afdf042): route_totals, signal_totals
  // and flows, with no `sp_gain` in the flows and no `summary` field.
  const old = {
    ...json,
    flows: Object.fromEntries(Object.entries(json.flows).map(([k, { sp_gain: _, ...v }]) => [k, v])),
  };
  delete old.summary;
  const a = Q.liquityRailAnswer(old);
  assert.equal(a.summary.complete, false);
  assert.equal(sample.summary.complete, true);
  const fromRows = Q.buildLiquityRailModel(sample, CTX, { tx: earnTx }).whole;
  // All the rows read: the rows, so the deposit's collateral gain lights
  // its flow, as on the overview.
  for (const ans of [a, sample]) {
    const t = Q.buildLiquityRailModel(ans, CTX, { tx: earnTx });
    assert.ok(t.whole.lanes["liquidations:wsteth"].touched, "the collateral gain's flow");
    assert.deepEqual(t.whole, fromRows);
  }
  // The newest of more, on the old shape: still the rows.
  const read = a.rows.filter((r) => r.hash === earnTx);
  const t = Q.buildLiquityRailModel({ ...a, rows: read, totalRows: a.rows.length + 40 }, CTX, { tx: earnTx });
  assert.deepEqual(usedOf(t.whole), ["earn:wsteth"]);
});

test("?tx: without the address's summary there is no whole map, so no sheet", () => {
  for (const v of ["too_heavy", "none"]) {
    const t = Q.buildLiquityRailModel(Q.liquityRailAnswer(Q.liquityRailTxJson(json, earnTx, v)), CTX, { tx: earnTx });
    assert.equal(t.tx.hash, earnTx, v);
    assert.equal(t.whole, undefined, v);
    // The transaction's map stands: its route used, the rest faded.
    assert.deepEqual(usedOf(t), ["earn:wsteth"], v);
    assert.equal(t.routes["borrow:weth"].state, "faded", v);
  }
  const gap = Q.buildLiquityRailModel(Q.liquityRailAnswer(Q.liquityRailTxJson(INCOMPLETE(json), earnTx)), CTX, {
    tx: earnTx,
  });
  assert.equal(gap.whole, undefined);
  assert.equal(gap.tx, null);
});

test("one function for the states: the overview's routes and flows are liquityRailStates' answer", () => {
  const counts = Object.fromEntries(
    Object.values(m.routes)
      .filter((r) => r.txs.length > 0)
      .map((r) => [r.id, { n: r.txs.length, zap: r.zap }]),
  );
  const facts = { gap: false, one: false, multiplyServed: false };
  const { whole } = Q.liquityRailStates(counts, new Set(m.signals), facts, null);
  for (const [k, r] of Object.entries(m.routes)) assert.equal(whole.routes[k].state, r.state, k);
  for (const [k, l] of Object.entries(m.lanes)) assert.equal(whole.lanes[k].touched, l.touched, k);
  assert.deepEqual(Object.keys(whole.lanes), Object.keys(m.lanes));
});

test("sections by action (ui-jobs 961): a Trove open goes whole under Trove opens, collateral sent and BOLD received, under a count of 1 and an arrow to the Troves", () => {
  const open = json.rows.find((r) =>
    r.routes.some((x) => x.route === "borrow:WETH" && x.operations.includes("openTrove")),
  );
  const one = Q.buildLiquityRailModel(Q.liquityRailAnswer(Q.liquityRailTxJson(json, open.tx_hash)), CTX, {
    tx: open.tx_hash,
  });
  const r = one.routes["borrow:weth"];
  assert.equal(r.txs.length, 1);
  assert.deepEqual(D.railMarksOf(r), [{ kind: "to", n: 1 }]);
  assert.deepEqual(
    r.sections.map((s) => [s.head, s.n, s.flows.flatMap((f) => f.amounts.map((a) => `${f.way}:${a.asset}`))]),
    [["Trove opens", 1, ["to:WETH", "from:BOLD"]]],
  );
});

const hitRow = (hash, routes) => ({ tx_hash: hash, block_number: "1", block_timestamp: null, routes, signals: [] });
const trove = (op, legs) => ({
  route: "borrow:WETH",
  branch: "WETH",
  trove_id: "7",
  operations: [op],
  upfront_fee_raw: "0",
  legs: legs.map(([symbol, kind, dir, raw]) => ({ symbol, decimals: 18, kind, dir, raw })),
});
const answerOf = (rows) =>
  Q.liquityRailAnswer({ ...json, rows, total_rows: rows.length, route_totals: undefined, signal_totals: undefined });

test("sections by action (ui-jobs 961): Borrow's open, adjustment and close each under their own head, the marker both ways", () => {
  const h = (k) => "0x" + k.repeat(64);
  const mm = Q.buildLiquityRailModel(
    answerOf([
      hitRow(h("1"), [
        trove("openTrove", [
          ["WETH", "collateral", "in", "5"],
          ["BOLD", "debt", "out", "8"],
        ]),
      ]),
      // A pending debt applied alone stays a Borrow adjustment (ui-jobs 964).
      hitRow(h("2"), [trove("applyPendingDebt", [])]),
      hitRow(h("3"), [
        trove("closeTrove", [
          ["BOLD", "debt", "in", "8"],
          ["WETH", "collateral", "out", "5"],
        ]),
      ]),
    ]),
    CTX,
  );
  const r = mm.routes["borrow:weth"];
  assert.deepEqual(
    r.sections.map((s) => [s.head, s.kind, s.n, s.flows.map((f) => f.way)]),
    [
      ["Trove opens", "to", 1, ["to", "from"]],
      // The adjustment moved nothing: its section and count, no rows.
      ["Trove adjustments", "dot", 1, []],
      ["Trove closes", "from", 1, ["to", "from"]],
    ],
  );
  // The adjustment counts in the marker's total and leaves its arrow.
  assert.deepEqual(D.railMarksOf(r), [{ kind: "both", n: 3 }]);
  assert.deepEqual(D.railRouteMarkWords(r.marks, r.place), ["2 to and from the WETH Troves", "1 Trove adjustment"]);
});

test("another address's redemption and liquidation of a Trove (ui-jobs 986): their own pop-ups; Borrow keeps its own and points there", () => {
  const h = (k) => "0x" + k.repeat(64);
  const hit = (k, signal, troveId, debt, coll) => ({
    ...hitRow(h(k), []),
    signals: [{ signal, branch: "WETH", trove_id: troveId, debt_change_raw: debt, coll_change_raw: coll }],
  });
  const a = answerOf([
    hitRow(h("1"), [
      trove("openTrove", [
        ["WETH", "collateral", "in", "4136400000000000000"],
        ["BOLD", "debt", "out", "5000000000000000000000"],
      ]),
    ]),
    hit("4", "redeemed_against", "7", "-5000000000000000000000", "-940000000000000000"),
    hit("5", "liquidated", "7", "-1200000000000000000000", "-500000000000000000"),
    hitRow(h("3"), [trove("closeTrove", [["WETH", "collateral", "out", "3196400000000000000"]])]),
  ]);
  const ctx = { ...CTX, timelineHref: (id, place) => Q.liquityRouteTimelineHref(place.href, id, ADDRESS) };
  const mm = Q.buildLiquityRailModel(a, ctx);
  // Borrow: the address's transactions, and a line for each act.
  const r = mm.routes["borrow:weth"];
  assert.deepEqual(
    r.sections.map((s) => [s.head, s.kind, s.n]),
    [
      ["Trove opens", "to", 1],
      ["Trove closes", "from", 1],
    ],
  );
  assert.deepEqual(r.notes, [
    "A redemption by another address reached this Trove.",
    "A liquidation by another address closed this Trove.",
  ]);
  assert.deepEqual(r.txs, [h("1"), h("3")]);
  assert.equal(r.count, "2 transactions");
  assert.equal(mm.total, 2);
  assert.deepEqual(r.places, [{ label: "WETH Trove 7…", href: "/t/WETH/7" }]);
  assert.deepEqual(Q.liquityRouteTxs(a, "borrow:weth", "7"), [h("1"), h("3")], "Borrow's filter: its own");
  // The redemption's pop-up, on its flow: head, figures in the caution tone,
  // the line, the Trove and its timeline filtered to the redemption.
  const red = mm.lanes["lowest-rate:weth"].hit;
  assert.deepEqual([red.tone, red.n, red.words], ["caution", 1, "Redeemed against 1 time"]);
  assert.deepEqual(mm.lanes["from-redemptions:weth"].hit, red);
  const sec = red.popup.section;
  assert.deepEqual(
    [red.popup.head, sec.head, sec.kind, sec.n, sec.tone],
    ["Redeemed against", "", "dot", 1, "caution"],
  );
  assert.deepEqual(
    sec.flows.map((f) => [f.label, f.way, f.amounts.map((x) => [x.text, x.asset, x.raw])]),
    [
      ["collateral taken", undefined, [["0.9400", "WETH", "940000000000000000"]]],
      ["debt cleared", undefined, [["5,000", "BOLD", "5000000000000000000000"]]],
    ],
  );
  assert.equal(
    sec.note,
    "Another address’s redemption of BOLD took this collateral from the Trove and cleared this debt.",
  );
  assert.match(sec.flows[0].amounts[0].receipt.via, /signals · coll_change_raw$/);
  assert.deepEqual(red.popup.places, [{ label: "WETH Trove 7…", href: "/t/WETH/7" }]);
  assert.equal(red.popup.timelineHref, `/t/WETH/7?box=${encodeURIComponent("route:redeemed:weth")}&by=${ADDRESS}`);
  assert.deepEqual(Q.liquityRouteTxs(a, "redeemed:weth", "7"), [h("4")]);
  // The liquidation's, on the branch's liquidations flow, critical.
  const liq = mm.lanes["liquidations:weth"].hit;
  assert.deepEqual(
    [liq.tone, liq.words, liq.popup.head, liq.popup.section.tone],
    ["critical", "Liquidated 1 time", "Liquidated", "critical"],
  );
  assert.equal(
    liq.popup.section.note,
    "Another address’s liquidation took this collateral from the Trove and cleared this debt.",
  );
  assert.equal(liq.popup.timelineHref, `/t/WETH/7?box=${encodeURIComponent("route:liquidated:weth")}&by=${ADDRESS}`);
  assert.deepEqual(Q.liquityRouteTxs(a, "liquidated:weth"), [h("5")]);
  // Several: plural words; a redemption the address sent keeps the
  // trunk solid (`own`); no timeline link on one transaction's map.
  const two = answerOf([
    hitRow(h("1"), [trove("openTrove", [])]),
    hit("4", "redeemed_against", "7", "-1", "-1"),
    hit("6", "redeemed_against", "8", "-1", "-1"),
    hitRow(h("9"), [{ route: "redeem", legs: [] }]),
  ]);
  const m2 = Q.buildLiquityRailModel(two, ctx);
  assert.deepEqual(m2.routes["borrow:weth"].notes, ["Redemptions by other addresses reached these Troves."]);
  assert.equal(m2.lanes["lowest-rate:weth"].hit.popup.section.note.startsWith("Other addresses’ redemptions"), true);
  assert.equal(m2.lanes["lowest-rate:weth"].hit.popup.timelineHref, null, "two Troves: their links, no one timeline");
  assert.equal(m2.lanes["lowest-rate"].hit.own, true);
  assert.equal(Q.buildLiquityRailModel(a, ctx, { tx: h("4") }).lanes["lowest-rate:weth"].hit.popup.timelineHref, null);
});

test("another address's act (ui-jobs 986): the address's own redemption is none, one redemption counts once on the trunk, a partial read says so", () => {
  const h = (k) => "0x" + k.repeat(64);
  const sig = (signal, branch, troveId) => ({
    signal,
    branch,
    trove_id: troveId,
    debt_change_raw: "-100",
    coll_change_raw: "-1",
  });
  const row = (k, routes, signals, block = "1") => ({ ...hitRow(h(k), routes), block_number: block, signals });
  const ctx = { ...CTX, timelineHref: (id, place) => Q.liquityRouteTimelineHref(place.href, id, ADDRESS) };
  // The address's redemption reached its Trove: the server signals
  // it, and the map counts no other address's act.
  const ownA = answerOf([
    row("1", [trove("openTrove", [])], []),
    row("2", [{ route: "redeem", legs: [] }], [sig("redeemed_against", "WETH", "7")]),
  ]);
  const own = Q.buildLiquityRailModel(ownA, ctx);
  assert.equal(own.lanes["lowest-rate:weth"].hit, undefined);
  assert.equal(own.lanes["lowest-rate"].hit, undefined);
  assert.deepEqual(own.routes["borrow:weth"].notes, []);
  assert.deepEqual(Q.liquityRouteTxs(ownA, "redeemed:weth"), []);
  assert.equal(own.routes.redeem.txs.length, 1, "its Redeem route counts it");
  // One redemption reaching Troves on two branches: once on each tap, once
  // on the trunk.
  const two = Q.buildLiquityRailModel(
    answerOf([
      row("1", [trove("openTrove", [])], []),
      row("3", [], [sig("redeemed_against", "WETH", "7"), sig("redeemed_against", "wstETH", "9")]),
    ]),
    ctx,
  );
  assert.equal(two.lanes["lowest-rate:weth"].hit.n, 1);
  assert.equal(two.lanes["lowest-rate:wsteth"].hit.n, 1);
  assert.deepEqual([two.lanes["lowest-rate"].hit.n, two.lanes["lowest-rate"].hit.groups], [1, ["weth", "wsteth"]]);
  assert.equal(two.lanes["lowest-rate"].hit.words, "Redeemed against 1 time");
  // The newest of more rows read: the count's words, the line and the
  // receipt say so; the Borrow line too.
  const part = Q.buildLiquityRailModel(
    {
      ...answerOf([row("1", [trove("openTrove", [])], []), row("4", [], [sig("redeemed_against", "WETH", "7")])]),
      totalRows: 50,
    },
    ctx,
  );
  const hit = part.lanes["lowest-rate:weth"].hit;
  assert.equal(hit.words, "Redeemed against 1 time in the newest 2 transactions read");
  assert.equal(
    hit.popup.section.note,
    "In the newest 2 transactions read, another address’s redemption of BOLD took this collateral from the Trove and cleared this debt.",
  );
  assert.match(hit.popup.section.flows[0].amounts[0].receipt.summary, /, in the newest 2 transactions read\.$/);
  assert.deepEqual(part.routes["borrow:weth"].notes, [
    "In the newest 2 transactions read, a redemption by another address reached this Trove.",
  ]);
});

test("sections by action (ui-jobs 961): Earn's deposit and withdrawal under Deposits and Withdrawals, a claim alone under Claims", () => {
  const h = (k) => "0x" + k.repeat(64);
  const earn = (legs) => ({
    route: "earn:wstETH",
    branch: "wstETH",
    legs: legs.map(([symbol, kind, dir, raw]) => ({ symbol, decimals: 18, kind, dir, raw })),
  });
  const mm = Q.buildLiquityRailModel(
    answerOf([
      hitRow(h("4"), [earn([["BOLD", "deposit", "in", "9"]])]),
      // A withdrawal that claims its gains stays whole under Withdrawals.
      hitRow(h("5"), [
        earn([
          ["BOLD", "deposit", "out", "3"],
          ["BOLD", "yield", "out", "1"],
        ]),
      ]),
      hitRow(h("6"), [earn([["wstETH", "coll_gain", "out", "2"]])]),
    ]),
    CTX,
  );
  const r = mm.routes["earn:wsteth"];
  assert.deepEqual(
    r.sections.map((s) => [s.head, s.kind, s.n]),
    [
      ["Deposits", "to", 1],
      ["Withdrawals", "from", 1],
      ["Claims", "from", 1],
    ],
  );
  assert.deepEqual(D.railMarksOf(r), [{ kind: "both", n: 3 }]);
});

test("liquityRailAct (ui-jobs 961): Trove sent and received, Redemptions, an unknown operation", () => {
  const act = (h) => Q.liquityRailAct({ operations: [], legs: [], nft: null, ...h });
  assert.deepEqual(
    [
      act({ kind: "other-addresses", nft: { dir: "sent", counterparty: null } }),
      act({ kind: "other-addresses", nft: { dir: "received", counterparty: null } }),
      act({ kind: "redeem" }),
      act({ kind: "borrow", operations: ["liquidate"] }),
      act({ kind: "borrow", operations: ["applyPendingDebt", "closeTrove"] }),
    ].map((a) => [a.head, a.way]),
    [
      ["Troves sent", "to"],
      ["Troves received", "from"],
      ["Redemptions", "to"],
      ["Direction not recorded", null],
      ["Trove closes", "from"],
    ],
  );
  // The answer's operations come in no fixed order: open, then close, then
  // adjustment, either way round.
  for (const ops of [
    ["applyPendingDebt", "closeTrove"],
    ["closeTrove", "applyPendingDebt"],
  ])
    assert.equal(act({ kind: "borrow", operations: ops }).head, "Trove closes", ops.join(", "));
  assert.equal(act({ kind: "borrow", operations: ["adjustTrove", "openTrove"] }).head, "Trove opens");
  // A Stake & vote operation not confirmed reads as not recorded, never by its raw name.
  assert.equal(act({ kind: "stake-vote", operations: ["vote"] }).head, "Direction not recorded");
  // An Earn hit's deposit legs by their net, in either order.
  const earn = (legs) => act({ kind: "earn", legs: legs.map(([dir, raw]) => ({ kind: "deposit", dir, raw })) });
  assert.equal(
    earn([
      ["in", "9"],
      ["out", "3"],
    ]).head,
    "Deposits",
  );
  assert.equal(
    earn([
      ["out", "3"],
      ["in", "9"],
    ]).head,
    "Deposits",
  );
  // A deposit and a withdrawal that net to zero, with no gains: no way.
  assert.equal(
    earn([
      ["in", "5"],
      ["out", "5"],
    ]).head,
    "Direction not recorded",
  );
  // Two hits on one route: the same action whichever comes first.
  const sent = act({ kind: "other-addresses", nft: { dir: "sent", counterparty: null } });
  const got = act({ kind: "other-addresses", nft: { dir: "received", counterparty: null } });
  assert.equal(Q.liquityActFirst(sent, got).head, Q.liquityActFirst(got, sent).head);
});

// ── The rate mark and the delegate's footpath (decision 0075, ui-jobs 964) ──

test("rate mark: a rate-only transaction leaves Borrow for the mark; a mixed one counts on both", () => {
  const h = (k) => "0x" + k.repeat(64);
  const ops = (operations) => ({ ...trove(operations[0], []), operations });
  const a = answerOf([
    hitRow(h("1"), [trove("openTrove", [["WETH", "collateral", "in", "5"]])]),
    hitRow(h("2"), [ops(["adjustTroveInterestRate"])]),
    hitRow(h("3"), [ops(["adjustTrove", "adjustTroveInterestRate"])]),
    hitRow(h("4"), [ops(["setInterestBatchManager"])]),
    hitRow(h("5"), [ops(["removeFromBatch"])]),
  ]);
  const mm = Q.buildLiquityRailModel(a, CTX);
  assert.deepEqual(mm.routes["borrow:weth"].txs.sort(), [h("1"), h("3")]);
  assert.equal(mm.routes["rate:weth"], undefined, "the rate is no drawn route");
  assert.equal(mm.total, 5, "every row in the total");
  const mark = mm.stationMarks.find((x) => x.id === "rate:weth");
  assert.equal(mark.station, "troves:weth");
  assert.equal(mark.glyph, "percent");
  assert.equal(mark.state, null, "the answer carries no rate now");
  assert.deepEqual(mark.txs.sort(), [h("2"), h("3"), h("4"), h("5")]);
  // The modal's sections, each transaction under one.
  assert.deepEqual(
    mark.sections.map((x) => [x.head, x.n]),
    [
      ["Rate changes", 2],
      ["Batch joins", 1],
      ["Batch exits", 1],
    ],
  );
  assert.deepEqual(
    mm.stationMarks.filter((x) => x.txs.length > 0).map((x) => x.id),
    ["rate:weth"],
  );
  // The box filter resolves the mark's transactions.
  assert.equal(Q.liquityBoxFromParam("route:rate:weth"), "rate:weth");
  assert.deepEqual(Q.liquityRouteTxs(a, "rate:weth").sort(), mark.txs);
  // The footpath: the Trove left the batch last, so none.
  assert.deepEqual(mm.footpaths, []);
});

test("footpath: only while a Trove is in a batch, on the branch map; the rate mark's badge on the overview", () => {
  const h = (k) => "0x" + k.repeat(64);
  const row = (k, block, op) => ({ ...hitRow(h(k), [{ ...trove(op, []), operations: [op] }]), block_number: block });
  const on = Q.buildLiquityRailModel(
    answerOf([row("2", "20", "setInterestBatchManager"), row("1", "10", "openTrove")]),
    CTX,
  );
  assert.deepEqual(
    on.footpaths.map((f) => [f.id, f.station, f.market]),
    [["delegate:weth", "troves:weth", "weth"]],
  );
  assert.equal(
    on.footpaths[0].words,
    "A batch manager sets the rate of these Troves until their owner leaves the batch.",
  );
  assert.equal(on.footpaths[0].name, "Batch manager", "an older answer names no manager");
  const off = (op) =>
    Q.buildLiquityRailModel(
      answerOf([row("3", "30", op), row("2", "20", "setInterestBatchManager"), row("1", "10", "openTrove")]),
      CTX,
    ).footpaths;
  assert.deepEqual(off("removeFromBatch"), []);
  assert.deepEqual(off("closeTrove"), []);
  assert.deepEqual(Q.buildLiquityRailModel(answerOf([row("1", "10", "adjustTroveInterestRate")]), CTX).footpaths, []);
  // One hit that joins and leaves: the join wins in either order, as an
  // answer without `footpaths` lists a hit's operations in no set order (a
  // switch of batch manager leaves the old and joins the new).
  const ops = (k, block, operations) => ({
    ...hitRow(h(k), [{ ...trove(operations[0], []), operations }]),
    block_number: block,
  });
  for (const [operations, ids] of [
    [["removeFromBatch", "setInterestBatchManager"], ["delegate:weth"]],
    [["setInterestBatchManager", "removeFromBatch"], ["delegate:weth"]],
  ])
    assert.deepEqual(
      Q.buildLiquityRailModel(
        answerOf([ops("3", "30", operations), row("2", "20", "setInterestBatchManager"), row("1", "10", "openTrove")]),
        CTX,
      ).footpaths.map((f) => f.id),
      ids,
      operations.join(","),
    );
  // Joined and left in one transaction from no batch: the join wins here
  // too; the server's `footpaths` settles that case.
  assert.deepEqual(
    Q.buildLiquityRailModel(
      answerOf([ops("2", "20", ["setInterestBatchManager", "removeFromBatch"]), row("1", "10", "openTrove")]),
      CTX,
    ).footpaths.map((f) => f.id),
    ["delegate:weth"],
  );
  // An individual interest delegate's rate change is an owner's operation:
  // no footpath.
  assert.deepEqual(
    Q.buildLiquityRailModel(answerOf([row("2", "20", "adjustTroveInterestRate"), row("1", "10", "openTrove")]), CTX)
      .footpaths,
    [],
  );
  // A liquidation by another address's transaction: a signal on the Trove.
  const liquidated = {
    ...hitRow(h("3"), []),
    block_number: "30",
    signals: [{ signal: "liquidated", branch: "WETH", trove_id: "7" }],
  };
  assert.deepEqual(
    Q.buildLiquityRailModel(
      answerOf([liquidated, row("2", "20", "setInterestBatchManager"), row("1", "10", "openTrove")]),
      CTX,
    ).footpaths,
    [],
  );
  // Opening into a batch: the footpath, a Borrow open and a Batch join on
  // the rate mark.
  const joinOpen = Q.buildLiquityRailModel(answerOf([row("1", "10", "openTroveAndJoinBatch")]), CTX);
  assert.deepEqual(
    joinOpen.footpaths.map((f) => f.id),
    ["delegate:weth"],
  );
  assert.deepEqual(joinOpen.routes["borrow:weth"].txs, [h("1")]);
  assert.deepEqual(
    joinOpen.routes["borrow:weth"].sections.map((x) => [x.head, x.n]),
    [["Trove opens", 1]],
  );
  assert.deepEqual(
    joinOpen.stationMarks.find((x) => x.id === "rate:weth").sections.map((x) => [x.head, x.n]),
    [["Batch joins", 1]],
  );
  // No standing say on rows that are not the whole history: one
  // transaction's map, the newest rows of more, one transaction's answer.
  const whole = answerOf([row("2", "20", "setInterestBatchManager"), row("1", "10", "openTrove")]);
  assert.deepEqual(Q.buildLiquityRailModel(whole, CTX, { tx: h("2") }).footpaths, []);
  assert.deepEqual(Q.buildLiquityRailModel({ ...whole, totalRows: 5 }, CTX).footpaths, []);
  assert.deepEqual(Q.buildLiquityRailModel({ ...whole, totalRows: null }, CTX).footpaths, []);
  // Rendered: on the overview the rate mark carries the delegate's badge and
  // its words, and no footpath mark of its own (ui-jobs 965); the branch
  // map's footpath and its station, and no footpath mark there.
  assert.doesNotMatch(SSR.delegated, /data-rail-station-mark="footpath"|data-rail-footpath-mark=/);
  assert.match(SSR.delegated, /data-rail-mark-party=""/);
  assert.match(
    SSR.delegatedBranchWeth,
    /aria-label="open interest rate, WETH branch: \d+ changes?; A batch manager sets the rate of these Troves until their owner leaves the batch\."/,
  );
  assert.doesNotMatch(SSR.delegated, /data-rail-footpath="/);
  assert.match(SSR.delegatedBranchWeth, /data-rail-footpath="delegate"/);
  assert.match(SSR.delegatedBranchWeth, />Batch manager</);
  assert.doesNotMatch(SSR.delegatedBranchWeth, /data-rail-footpath-mark=/);
  assert.doesNotMatch(SSR.branchWeth, /data-rail-footpath=/);
});

// Its clearance of every label and station name: rail-map.test.mjs.
test("rate mark: drawn on the synthetic Liquity overview and WETH branch map, delegated or not", () => {
  for (const k of ["sample", "branchWeth", "delegated", "delegatedBranchWeth"]) {
    const html = SSR[k];
    assert.match(html, /data-rail-station-mark="setting"/, k);
  }
});

test("footpath: its line and station in the timeline's third-party pink; the rate mark's badge its person on party pink (decision 0075, ui-jobs 965)", () => {
  // The rate mark inside the Troves at their right end, its badge the
  // spine's actor badge over its top left where a delegate holds the rate.
  for (const [k, badge] of [
    ["sample", false],
    ["branchWeth", false],
    ["delegated", true],
    ["delegatedBranchWeth", true],
  ]) {
    const html = SSR[k];
    assert.equal(/data-rail-mark-party=""/.test(html), badge, `${k}: the badge`);
    if (!badge) continue;
    const b = html.slice(html.indexOf("data-rail-mark-party"));
    assert.match(b, /^data-rail-mark-party=""><circle r="4.75" fill="var\(--color-pink-500\)"/, k);
    assert.match(b, /<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/, k);
  }
  // The branch map's footpath and its station in the party pink.
  const branch = SSR.delegatedBranchWeth;
  assert.match(branch, /stroke="var\(--rail-party\)"[^>]*data-rail-footpath="delegate"/);
  const st = branch.slice(branch.indexOf('data-rail-station="delegate"'));
  assert.match(st.slice(0, st.indexOf("</g></g>")), /stroke="var\(--rail-party\)"[^>]*data-rail-ring=""/);
  assert.match(st, /fill="var\(--rail-party\)"[^>]*>Batch manager</);
  assert.match(branch, /\[--rail-party:var\(--color-pink-700\)\] dark:\[--rail-party:var\(--color-pink-400\)\]/);
});

// ── The rate now and the batch manager (ui-jobs 956) ───────────────────────

const RATE_JSON = JSON.parse(
  readFileSync(new URL("../fixtures/liquity-v2-rail-map/rate-now.json", import.meta.url), "utf8"),
);
const MGR = "0x00000000001991cee928c561e37725816cbf73ba";
const rateNow = Q.liquityRailAnswer(RATE_JSON);
const markOf = (mm, id) => mm.stationMarks.find((x) => x.id === id);

test("adapter: marks.rate, footpaths, rate_totals and the reasons read; an older answer's are null", () => {
  assert.deepEqual(rateNow.rateTotals, { weth: 2, wsteth: 0, reth: 0 });
  assert.deepEqual(
    rateNow.rateNow.map((r) => [r.branch, r.setBy, r.delegate, r.rateRaw, r.feeRaw]),
    [
      ["weth", "batch_manager", MGR, "42000000010000001", "3000000000000000"],
      ["reth", "owner", null, "50000000000000000", null],
    ],
  );
  assert.deepEqual(
    rateNow.footpaths.map((f) => [f.branch, f.delegate, f.troveIds.length]),
    [["weth", MGR, 1]],
  );
  assert.match(rateNow.notCountedReason["rate-delegate"], /individual interest delegate/);
  for (const k of ["rateTotals", "rateNow", "footpaths"]) assert.equal(sample[k], null, k);
  // Null on too_heavy and incomplete, and on one transaction's answer past
  // the gate.
  for (const a of [
    Q.liquityRailAnswer({
      ...RATE_JSON,
      status: "too_heavy",
      rows: null,
      rate_totals: null,
      marks: null,
      footpaths: null,
    }),
    Q.liquityRailAnswer(INCOMPLETE(RATE_JSON)),
    Q.liquityRailAnswer(Q.liquityRailTxJson(RATE_JSON, RATE_JSON.rows[0].tx_hash, "too_heavy")),
  ])
    for (const k of ["rateTotals", "rateNow", "footpaths"]) assert.equal(a[k], null, k);
});

test("rate mark: the rate now as its state, who sets it on the state line, the batch manager linked", () => {
  const mm = Q.buildLiquityRailModel(rateNow, CTX);
  const weth = markOf(mm, "rate:weth");
  assert.equal(weth.state, "4.20%");
  assert.equal(weth.stateLine, "Now 4.20%, set by batch manager 0x0000…73ba with a 0.30% management fee");
  assert.deepEqual(weth.stateLinks, [{ text: "0x0000…73ba", address: MGR }]);
  assert.deepEqual(
    weth.sections.map((x) => [x.head, x.n]),
    [
      ["Rate changes", 1],
      ["Batch joins", 1],
    ],
  );
  // In the reader's words, whatever the answer's reason says.
  assert.equal(
    weth.note,
    "An individual interest delegate isn’t counted yet: a rate it sets shows here as this address’s.",
  );
  // The rETH Trove, received and never changed: its mark states the rate
  // with no change counted.
  const reth = markOf(mm, "rate:reth");
  assert.deepEqual(
    [reth.state, reth.stateLine, reth.txs, reth.stateLinks],
    ["5.00%", "Now 5.00%, set by its owner", [], undefined],
  );
  assert.equal(markOf(mm, "rate:wsteth"), undefined, "no Trove held, no change: no mark");
  // The batch manager's footpath, from the answer, named by its manager.
  assert.deepEqual(
    mm.footpaths.map((f) => [f.id, f.name, f.words]),
    [
      [
        "delegate:weth",
        "Batch manager 0x0000…73ba",
        "A batch manager sets the rate of these Troves until their owner leaves the batch.",
      ],
    ],
  );
  assert.equal(mm.stations["delegate:weth"].name, "Batch manager 0x0000…73ba");
  assert.match(mm.stations["delegate:weth"].blurb, /in its batch, for a management fee/);
  // An older answer: no state, no note, the footpath from the rows.
  const old = Q.buildLiquityRailModel(
    Q.liquityRailAnswer({
      ...RATE_JSON,
      marks: undefined,
      footpaths: undefined,
      rate_totals: undefined,
      not_counted: json.not_counted,
    }),
    CTX,
  );
  assert.deepEqual(
    [markOf(old, "rate:weth").state, markOf(old, "rate:weth").stateLine, markOf(old, "rate:weth").note],
    [null, undefined, undefined],
  );
  assert.equal(markOf(old, "rate:reth"), undefined);
  assert.deepEqual(
    old.footpaths.map((f) => [f.id, f.name]),
    [["delegate:weth", "Batch manager"]],
  );
});

test("rate mark: several Troves on a branch give the range and each Trove; a stored rate missing; no fee", () => {
  const mark = (marks) =>
    markOf(Q.buildLiquityRailModel(Q.liquityRailAnswer({ ...RATE_JSON, marks: { rate: marks } }), CTX), "rate:weth");
  const m = (trove_id, rate_raw, set_by, delegate = null, management_fee_raw = null) => ({
    branch: "WETH",
    trove_id,
    rate_raw,
    decimals: 18,
    set_by,
    delegate,
    management_fee_raw,
    as_of_block: "1",
  });
  const two = mark([
    m("1234567890", "42000000000000000", "batch_manager", MGR, "0"),
    m("9876543210", "52000000000000000", "owner"),
  ]);
  assert.equal(two.state, "4.20–5.20%");
  assert.equal(
    two.stateLine,
    "Trove 123456… now 4.20%, set by batch manager 0x0000…73ba; Trove 987654… now 5.20%, set by its owner",
  );
  const missing = mark([m("1234567890", null, "batch_manager", MGR, "3000000000000000")]);
  assert.equal(missing.state, null);
  assert.equal(
    missing.stateLine,
    "Set by batch manager 0x0000…73ba with a 0.30% management fee; its rate isn’t recorded yet",
  );
});

test("receipts on the rate and the fee (ui-jobs 969): the event's field, block and tx; the parts of the state line in order", () => {
  const TX = "0x" + "cd".repeat(32);
  const withTx = Q.liquityRailAnswer({
    ...RATE_JSON,
    marks: { rate: RATE_JSON.marks.rate.map((m) => ({ ...m, as_of_tx: TX })) },
  });
  const weth = markOf(Q.buildLiquityRailModel(withTx, CTX), "rate:weth");
  assert.deepEqual(
    weth.stateReceipts.map((r) => [r.text, r.receipt.via, r.receipt.source]),
    [
      [
        "4.20%",
        "rails-server index of decoded Liquity V2 logs · BatchUpdated log · _annualInterestRate · ÷10^16",
        { block: "24412000", txHash: TX },
      ],
      [
        "0.30%",
        "rails-server index of decoded Liquity V2 logs · BatchUpdated log · _annualManagementFee · ÷10^16",
        { block: "24412000", txHash: TX },
      ],
    ],
  );
  assert.equal(weth.stateReceipts[0].receipt.scaling.raw, "42000000010000001");
  assert.deepEqual(
    weth.stateReceipts.map((r) => r.value),
    ["4.2000000010000001", "0.3"],
    "the exact figure behind the rounded words",
  );
  assert.match(
    weth.stateReceipts[0].receipt.summary,
    /^Interest rate — the yearly rate batch manager 0x0000…73ba sets for the WETH Troves in its batch/,
  );
  const reth = markOf(Q.buildLiquityRailModel(withTx, CTX), "rate:reth");
  assert.equal(
    reth.stateReceipts[0].receipt.via,
    "rails-server index of decoded Liquity V2 logs · TroveUpdated log · _annualInterestRate · ÷10^16",
  );
  assert.match(
    reth.stateReceipts[0].receipt.summary,
    /the rETH Trove’s yearly rate, from the Trove’s last TroveUpdated\.$/,
  );
  // Today's answer carries no tx: the block alone.
  assert.deepEqual(markOf(Q.buildLiquityRailModel(rateNow, CTX), "rate:weth").stateReceipts[0].receipt.source, {
    block: "24412000",
  });
  // The line cut at its link and its figures, in order.
  assert.deepEqual(
    D.railStateParts(weth.stateLine, weth.stateLinks, weth.stateReceipts).map((p) => [
      p.text,
      p.address ? "link" : p.receipt ? "receipt" : "text",
    ]),
    [
      ["Now ", "text"],
      ["4.20%", "receipt"],
      [", set by batch manager ", "text"],
      ["0x0000…73ba", "link"],
      [" with a ", "text"],
      ["0.30%", "receipt"],
      [" management fee", "text"],
    ],
  );
  // The same figure twice: each receipt takes its place.
  const twice = D.railStateParts(
    "a 1% b 1%",
    [],
    [
      { text: "1%", receipt: { summary: "x — first", kind: "chain" } },
      { text: "1%", receipt: { summary: "y — second", kind: "chain" } },
    ],
  );
  assert.deepEqual(
    twice.map((p) => p.receipt?.summary ?? p.text),
    ["a ", "x — first", " b ", "y — second"],
  );
});

test("footpaths: the answer's over the rows', on the newest rows of more too; none on one transaction's map", () => {
  // The rows say the WETH Trove joined; the answer's footpaths say no
  // batch manager holds it now.
  const none = Q.buildLiquityRailModel(Q.liquityRailAnswer({ ...RATE_JSON, footpaths: [] }), CTX);
  assert.deepEqual(none.footpaths, []);
  assert.equal(none.stations["delegate:weth"].name, "Batch manager");
  // The newest rows of more: the answer's footpaths still draw, and the
  // mark counts the answer's rate_totals.
  const partial = Q.liquityRailAnswer({ ...RATE_JSON, total_rows: 40, rate_totals: { "rate:WETH": 7 } });
  const pm = Q.buildLiquityRailModel(partial, CTX);
  assert.deepEqual(
    pm.footpaths.map((f) => f.id),
    ["delegate:weth"],
  );
  assert.equal(markOf(pm, "rate:weth").changes, 7);
  assert.equal(markOf(pm, "rate:weth").txs.length, 2, "the sections count the rows read");
  assert.equal(markOf(pm, "rate:weth").readScoped, true);
  assert.equal(
    D.railMarkReadLine(markOf(pm, "rate:weth"), 38),
    "In the newest 38 transactions read, 2 transactions changed it.",
  );
  // None of the rows read changed it: the line says so (K = 0).
  assert.equal(
    D.railMarkReadLine({ ...markOf(pm, "rate:weth"), txs: [] }, 500),
    "In the newest 500 transactions read, none changed it.",
  );
  // A mark whose count is not scoped to the rows read (Aave V3's, txs
  // empty) says nothing.
  assert.equal(D.railMarkReadLine({ txs: [], changes: 4 }, 500), null);
  assert.equal(markOf(Q.buildLiquityRailModel(rateNow, CTX), "rate:weth").readScoped, undefined);
  // The rate now carries the block it is read at.
  assert.deepEqual(
    Q.liquityRailAnswer(RATE_JSON).rateNow.map((r) => r.asOfBlock),
    ["24412000", "24410000"],
  );
  // All rows read: the rows count.
  assert.equal(markOf(Q.buildLiquityRailModel(rateNow, CTX), "rate:weth").changes, undefined);
  // Two managers on one branch.
  const twoM = Q.buildLiquityRailModel(
    Q.liquityRailAnswer({
      ...RATE_JSON,
      footpaths: [
        ...RATE_JSON.footpaths,
        { kind: "batch_manager", branch: "WETH", delegate: "0x" + "ab".repeat(20), trove_ids: ["9"] },
      ],
    }),
    CTX,
  );
  assert.deepEqual(
    twoM.footpaths.map((f) => f.name),
    ["2 batch managers"],
  );
  // One transaction's map: no footpath and no state.
  const one = Q.buildLiquityRailModel(rateNow, CTX, { tx: RATE_JSON.rows[0].tx_hash });
  assert.deepEqual(one.footpaths, []);
  assert.equal(markOf(one, "rate:weth").state, null);
  assert.equal(markOf(one, "rate:reth"), undefined);
});

test("rendered: the rate now after the Troves' name and in the mark's label; the batch manager's station named", () => {
  assert.match(SSR.rateNow, /data-rail-mark-state=""> (<!-- -->)?4\.20%</);
  assert.match(SSR.rateNow, /data-rail-mark-state=""> (<!-- -->)?5\.00%</);
  assert.match(
    SSR.rateNowBranchWeth,
    /aria-label="open interest rate, WETH branch: 2 changes, now 4\.20%, set by batch manager 0x0000…73ba with a 0\.30% management fee"/,
  );
  assert.match(SSR.rateNowBranchWeth, />Batch manager 0x0000…73ba</);
  assert.match(SSR.rateNowBranchWeth, />WETH Troves<tspan[^>]*data-rail-mark-state=""> (<!-- -->)?4\.20%</);
  // An older answer states no rate.
  assert.doesNotMatch(SSR.delegatedBranchWeth, /data-rail-mark-state/);
  assert.match(
    SSR.rateNowBranchReth,
    /aria-label="open interest rate, rETH branch: no changes, now 5\.00%, set by its owner"/,
  );
  // A state line alone, no rate stored and no change counted, draws the
  // mark, its label saying why.
  assert.match(
    SSR.rateUnstoredBranchReth,
    /aria-label="open interest rate, rETH branch: no changes, set by batch manager 0xcdcd…cdcd; its rate isn’t recorded yet"/,
  );
  // Two Troves on the branch: each named, "Trove" kept a name.
  assert.match(
    SSR.rateTwoBranchWeth,
    /aria-label="open interest rate, WETH branch: 2 changes, Trove 583773… now 4\.20%, [^"]*; Trove 987654… now 5\.20%, set by its owner"/,
  );
  // No pill on a mark with no change.
  const reth = SSR.rateNowBranchReth.slice(SSR.rateNowBranchReth.indexOf('data-rail-mark-id="rate:reth"'));
  assert.doesNotMatch(reth.slice(0, reth.indexOf("</g>")), /data-rail-mark-pill/);
});

test("routes out of the map (ui-jobs 967): Other addresses ends in a solid arrow, Liquidity pools and DEX swaps in dotted ones, each its pop-up's opener", () => {
  const html = SSR.sample;
  const arrowOf = (id) => {
    const i = html.indexOf(`data-rail-station="${id}"`);
    assert.ok(i > 0, id);
    const g = html.slice(html.lastIndexOf("<g", i), html.indexOf("</g>", i));
    assert.match(g, /aria-haspopup="dialog"/, id);
    return g.match(/<path [^>]*data-rail-arrow=""[^>]*>/)?.[0] ?? "";
  };
  assert.match(arrowOf("other-addresses"), /stroke="var\(--rail-outside\)" stroke-width="7"/);
  for (const id of ["pools", "dex-swaps"]) assert.match(arrowOf(id), /stroke-dasharray="0\.1 /, id);
  // A branch's map, in its panel, draws none.
  assert.match(SSR.branchWeth, /^<div[^>]*data-rail-panel-backdrop/);
  assert.doesNotMatch(SSR.branchWeth, /data-rail-arrow=""/);
});

test("the rate's sheet: rate now, who sets it, the management fee with its receipt, then each change and who made it (ui-jobs 1000)", () => {
  // The fee and its receipt, the same the rate's state line carries: the
  // batch manager's last BatchUpdated, its _annualManagementFee.
  const m = Q.buildLiquityRailModel(rateNow, CTX).stationMarks.find((x) => x.id === "rate:weth");
  assert.equal(m.partyLine, "Management fee 0.30%");
  const [fee] = m.partyReceipts;
  assert.ok(m.stateReceipts.includes(fee), "the state line's own receipt");
  assert.match(fee.receipt.via, /BatchUpdated log · _annualManagementFee/);
  assert.ok(fee.receipt.source?.block);
  const html = RAW.sheetRate;
  assert.match(html, /<span class="min-w-0">Interest rate<\/span>/);
  assert.match(html, /Rate now<\/p>/);
  assert.match(html, /Set by<\/p><p[^>]*style="color:var\(--rail-party\)">Batch manager<\/p>/);
  assert.match(html, /Management fee<\/p><p[^>]*>[^]*?0\.30%[^]*?a year, to the batch manager/);
  // Each change read: who made it and what it did.
  assert.match(html, /data-one-rate-change="own"[^]*?This address<\/span>/);
  // The answer serves no batch manager's own change here: said, not guessed.
  assert.match(
    html,
    /data-one-sheet-note="delegate">A batch manager’s rate changes aren’t counted yet; the changes here are this address’s\./,
  );
  // With no BatchUpdated on file, no fee tile.
  assert.doesNotMatch(RAW.sheetRateNoFee, /Management fee<\/p>/);
});

test("the votes line's sheet says what the stakers' votes do, with no caption on the map", () => {
  assert.match(RAW.sheetVotes, /LQTY staking votes direct where the PIL initiatives’ 25% of interest goes\./);
});
