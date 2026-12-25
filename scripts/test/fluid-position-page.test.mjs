/* The Fluid position page: the rows its timeline draws from the recorded
 * events (lib/fluid/rows.ts) and what a merged row says, what its strip marks
 * under a filter (lib/fluid/flows.ts), and its fixtures
 * (lib/fluid/position-page-fixture.ts). */
import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { fluidFlowEvents, fluidFlowMarks, fluidFlowReplay, fluidFlowTimeline } = await import(
  ROOT + "lib/fluid/flows.ts"
);
const { buildFluidPositionRows } = await import(ROOT + "lib/sources/api/fluid-positions.ts");
const { fluidShareCardModel } = await import(ROOT + "lib/fluid/share-card.ts");
const { buildFlowModel } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { FLUID_PAGE_FIXTURE_NAMES, fluidPageFixturePath, readFluidPageFixture } = await import(
  ROOT + "lib/fluid/position-page-fixture.ts"
);

const DAY = 86_400;
const file = (name) => path.join(REPO, "scripts/fixtures/fluid-position-page", `${name}.json`);
const load = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/fluid-position-page.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const said = (name, kind) => Object.entries(got[name].said).filter(([id]) => id.startsWith(`${kind}:`));

test("every event is a row or stands in a row of its transaction", () => {
  for (const [name, f] of Object.entries(got)) {
    const tx = new Map(f.events.map((e) => [e.id, e.tx]));
    assert.equal(f.rows.length + f.rowOf.length, f.events.length, name);
    for (const [id, row] of f.rowOf) {
      assert.ok(f.rows.includes(row), `${name} ${id}`);
      assert.equal(tx.get(id), tx.get(row), `${name} ${id}`);
      assert.match(id, /^(mint|transfer):/);
    }
    // Every recorded position was minted in its first operation's transaction.
    assert.deepEqual(f.mints, [[f.rows[0], f.events.find((e) => e.type === "mint").id]], name);
  }
});

test("a transfer that changes the holder keeps its row", () => {
  const moves = got["open-interest"].events.filter((e) => e.type === "transfer");
  assert.equal(moves.length, 2);
  assert.deepEqual(
    moves.map((e) => got["open-interest"].rows.includes(e.id)),
    [false, true],
  );
});

test("an opening says who the NFT was minted to and who it then went to", () => {
  assert.match(
    said("closed-repaid", "deposit_borrow")[0][1],
    /^The vault factory minted NFT #22 to 0x692f…fe28, .* In the same transaction the NFT went to 0x9445…d82a\.$/,
  );
  assert.doesNotMatch(said("supply-only", "deposit")[0][1], /the NFT went to/);
});

test("an operation the NFT went out for says where it went and that it came back", () => {
  const out = said("liquidated-ten-closed", "withdraw_payback");
  assert.equal(out.length, 2);
  for (const [, words] of out)
    assert.match(
      words,
      /the position's NFT went out to 0x4112…2979, which ran this operation, and back to 0xaa34…960f/,
    );
});

const sample = load("sample");
const rows = fluidFlowEvents(sample.events);
const { chain } = sample;
const opts = {
  collSymbol: "WBTC",
  debtSymbol: "USDC",
  now: sample.events.at(-1).timestamp + 20 * DAY,
  open: true,
  live: { price: chain.oraclePriceDebtPerCol, coll: chain.supply, debt: chain.borrow, supplyApr: 0, borrowApr: 0.06 },
};
const replay = fluidFlowReplay(rows, opts);
/** The marks as the page places them: each with its calendar day. */
const ticks = (t) => {
  const m = buildFlowModel(t);
  return m.ticks.map((x) => ({ ...x, day: x.day + m.start / (DAY * 1000) }));
};
const marks = (list) => fluidFlowMarks(replay, opts, new Set(list.map((r) => r.id)));
const whole = ticks(fluidFlowTimeline(rows, opts));

test("over every event the marks are the whole history's, and over nothing there are none", () => {
  assert.deepEqual(ticks(marks(rows)), whole);
  assert.equal(marks([]), null);
});

test("over the liquidations the marks are their days", () => {
  const some = rows.filter((r) => r.kind === "liquidated");
  assert.equal(some.length, 4);
  assert.deepEqual(
    ticks(marks(some)).map((t) => t.day),
    [...new Set(some.map((r) => Math.floor(r.ts / DAY)))],
  );
});

test("a closed position's word is its latest life's, or any life's from an api that serves no latest life", () => {
  const row = (o) => ({ nft_id: "1", col_net: "0", debt_net: "0", chain: null, was_liquidated: true, ...o });
  const read = (o) => {
    const [r] = buildFluidPositionRows([row(o)]);
    return [r.status, r.lastLifeLiquidated, r.wasLiquidated, fluidShareCardModel(r, "1").status];
  };
  assert.deepEqual(read({ status: "liquidated", last_life_liquidated: true }), ["closed", true, true, "Liquidated"]);
  assert.deepEqual(read({ status: "closed", last_life_liquidated: false }), ["closed", false, true, "Closed"]);
  assert.deepEqual(read({ status: "open", last_life_liquidated: true }), ["open", true, true, "Open"]);
  assert.deepEqual(read({ status: "open", last_life_liquidated: false }), ["open", false, true, "Open"]);
  assert.deepEqual(read({ status: "closed" }), ["closed", true, true, "Liquidated"]);
  assert.deepEqual(read({ status: "closed", was_liquidated: false }), ["closed", false, false, "Closed"]);
});

test("a fixture answers for its own position alone, on a preview or in local dev", async () => {
  assert.equal(fluidPageFixturePath("sample", { NODE_ENV: "production" }, REPO), null);
  assert.equal(fluidPageFixturePath("other", { NODE_ENV: "development" }, REPO), null);
  for (const name of FLUID_PAGE_FIXTURE_NAMES) {
    assert.equal(fluidPageFixturePath(name, { NODE_ENV: "development" }, REPO), file(name));
    const { nft, chain: live, position } = load(name);
    assert.equal(live.isEmpty, position.status === "closed", name);
    assert.ok(await readFluidPageFixture(file(name), nft));
    assert.equal(await readFluidPageFixture(file(name), "999999"), null);
  }
});

test("the unpriced sample: an event with no price near it is a gap with its reason, one beside another takes that one", () => {
  const f = load("unpriced");
  const list = fluidFlowEvents(f.events);
  const t = fluidFlowTimeline(list, opts);
  const [none, near] = list.filter((r) => r.price == null);
  assert.deepEqual(t.priceStands.coll, [
    [20_043, null],
    [20_408, 20_407],
  ]);
  const day = (r) => t.days.find((d) => d.day === Math.floor(r.ts / DAY));
  const why = (r) =>
    day(r)
      .unsure.map((u) => u.why)
      .join();
  assert.match(why(none), /^WBTC has no figure at an event where .* nor one within 7 days of it\.$/);
  assert.match(why(near), /^WBTC priced at the vault oracle's price of 15 Nov 2025, the nearest/);
  const [gap, stood] = [none, near].map((r) => fluidFlowReplay(list, opts).replayed.find((x) => x.ev.id === r.id));
  assert.equal(gap.price, null);
  assert.equal(stood.price, list.filter((r) => Math.floor(r.ts / DAY) === 20_407).at(-1).price);
  // With no live read long after its last event the position has no price today.
  const late = fluidFlowTimeline(list, { ...opts, live: { ...opts.live, price: null } });
  assert.equal(late.todayPrices.coll, undefined);
  assert.equal(late.live.assets[0].unpriced, true);
});
