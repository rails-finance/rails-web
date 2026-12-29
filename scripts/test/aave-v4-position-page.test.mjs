/* The Aave V4 position page: what its strip marks under a filter
 * (lib/aave-v4/flows-timeline.ts), its fixtures
 * (lib/aave-v4/position-page-fixture.ts), and its notice over each live
 * read. Run: npm test */
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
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

const { aaveV4EventLegs, aaveV4FlowMarks, aaveV4FlowSeriesTimeline } = await import(
  ROOT + "lib/aave-v4/flows-timeline.ts"
);
const { expandAaveV4Swaps } = await import(ROOT + "lib/aave-v4/swaps.ts");
const { buildFlowModel } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { AAVE_V4_PAGE_FIXTURE_NAMES, aaveV4PageFixturePath, readAaveV4PageFixture } = await import(
  ROOT + "lib/aave-v4/position-page-fixture.ts"
);

const DAY = 86_400;
const NAMES = [...AAVE_V4_PAGE_FIXTURE_NAMES];
const file = (name) => path.join(REPO, "scripts/fixtures/aave-v4-position-page", `${name}.json`);
const load = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
/** The marks as the page places them: each with its calendar day. */
const ticks = (t) => {
  const m = buildFlowModel(t);
  return m.ticks.map((x) => ({ ...x, day: x.day + m.start / (DAY * 1000) }));
};
const marks = ({ wallet, timeline }, keep = () => true) =>
  ticks(aaveV4FlowMarks(expandAaveV4Swaps(timeline.events.filter(keep)), wallet, "Main"));
const day = (e) => Math.floor(e.timestamp / DAY);

test("over every event the marks fall on the served history's days and sides", () => {
  for (const name of ["sample", "closed", "past-line", "two-hubs"]) {
    const j = load(name);
    const served = ticks(aaveV4FlowSeriesTimeline(j.flows, null, {}));
    const of = (t) => t.map(({ day: d, kind, tick }) => ({ d, kind, tick }));
    assert.deepEqual(of(marks(j)), of(served), name);
  }
});

test("over some events the marks are those events' days", () => {
  const j = load("sample");
  const borrows = (e) => e.actionType === "borrow";
  const days = [...new Set(j.timeline.events.filter(borrows).map(day))];
  assert.deepEqual(
    marks(j, borrows).map((t) => t.day),
    days,
  );
  assert.ok(days.length < marks(j).length);
});

test("a swap is one event of the timeline and both its legs in the marks", () => {
  const j = load("sample");
  const swap = j.timeline.events.find((e) => e.context.data.swap);
  assert.ok(swap);
  assert.deepEqual(
    expandAaveV4Swaps([swap]).flatMap((e) => aaveV4EventLegs(e).map((l) => l.leg)),
    ["supplied", "withdrawn"],
  );
  assert.equal(marks(j, (e) => e === swap).length, 1);
});

test("a windowed history serves its newest events and every day of its life", () => {
  const { timeline, flows } = load("windowed");
  assert.ok(timeline.events.length < timeline.eventsBySpoke.Main);
  assert.equal(flows.totalEvents, timeline.eventsBySpoke.Main);
  assert.ok(flows.days[0][0] < day(timeline.events[0]));
});

test("a fixture answers for its wallet and spoke alone, on a preview or in local dev", async () => {
  const dev = { NODE_ENV: "development" };
  for (const name of NAMES) {
    const at = aaveV4PageFixturePath(name, dev, REPO);
    assert.equal(at, file(name));
    const { wallet } = load(name);
    assert.ok((await readAaveV4PageFixture(at, wallet, "Main")).oracle, name);
    assert.equal(await readAaveV4PageFixture(at, wallet, "Bluechip"), null);
    assert.equal(await readAaveV4PageFixture(at, "0x" + "d".repeat(40), "Main"), null);
  }
  assert.equal(aaveV4PageFixturePath("other", dev, REPO), null);
  assert.equal(aaveV4PageFixturePath("sample", { NODE_ENV: "production", VERCEL_ENV: "production" }, REPO), null);
});

test("each fixture's spoke read is the spoke's arithmetic", () => {
  for (const name of NAMES) {
    const { chain, oracle } = load(name);
    if (!chain) continue;
    let [backing, owed] = [0, 0];
    for (const r of chain.reserves) {
      const usd = (raw) => (Number(raw) / 10 ** r.decimals) * oracle.prices[r.address].usd;
      if (r.isCollateral) backing += usd(r.supplyBalanceRaw) * r.lt;
      owed += usd(r.debtBalanceRaw);
    }
    if (owed === 0) assert.equal(chain.healthFactor, null, name);
    else assert.ok(Math.abs(chain.healthFactor / (backing / owed) - 1) < 1e-9, name);
  }
});

const n = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/aave-v4-position-page.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

test("events left out and not counted: no history is whole, and the count is a floor", async () => {
  const at = file("uncounted");
  assert.equal((await readAaveV4PageFixture(at, load("uncounted").wallet, "Main")).leftOutUnknown, true);
  assert.equal((await readAaveV4PageFixture(file("closed"), load("closed").wallet, "Main")).leftOutUnknown, false);
  assert.equal(n.counted.whole, "5 events");
  assert.match(n.counted.floor, /^at least 5 events · loaded /);
  // The share card's peaks need the whole history.
  assert.deepEqual(
    n.shared.unknown.stats.map((s) => s.value),
    ["—", "—"],
  );
  assert.ok(n.shared.whole.stats.every((s) => s.value !== "—"));
});
/** What the notice's Learn more says past the line, as the copy takes it. */
const behind = (html) =>
  [...html.matchAll(/data-past-line="([^"]*)"/g)].map((m) => m[1].replace(/&#x27;/g, "'")).join(" ");
const warned = (html) => [...html.matchAll(/<p data-notice-line="([a-z-]+)"/g)].map((m) => m[1]);
const said = (html) => [...html.matchAll(/<span data-notice-line="([a-z-]+)"/g)].map((m) => m[1]);
/** The words outside a receipted figure. */
const bare = (html) => html.replace(/<span[^>]*data-prov-[^>]*>.*?<\/span>/g, "").replace(/<[^>]+>/g, "");

test("a token held on two hubs counts whole in the chart, the ledger and the liquidation price", () => {
  const { rows, unlisted, owedInChart, owedTotal, card } = n.twoHubs;
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${a} is ${b}`);
  const by = Object.fromEntries(rows.map((r) => [r[0], r]));
  near(by.USDC[2], 15147.56679);
  near(by.wstETH[1], 10.0008);
  near(by.wstETH[3], (6.0005 * 0.81 + 4.0003 * 0.845) / 10.0008);
  assert.deepEqual(
    unlisted.map((r) => r[0]),
    ["wstETH", "USDC"],
  );
  near(unlisted[1][2], 15147.56679);
  near(owedInChart, card.debt);
  assert.ok(Math.abs(owedTotal - card.debt) < 0.02);
  // One row for the token, at the price that takes the health factor to 1.
  assert.equal(card.liq.length, 1);
  near(card.liq[0].liqPrice, 3180 / card.hf);
});

test("the notice says nothing over a read still out, a closed position or an unread status", () => {
  for (const k of ["waiting", "closed", "unknown"]) assert.equal(n[k], "", k);
});

test("a failed or stale read says what is not known, and only of a position that owes", () => {
  for (const k of ["failed", "stale"]) {
    assert.deepEqual(said(n[k]), ["unread"], k);
    assert.match(n[k], /cannot say whether this position can be liquidated/);
  }
  assert.deepEqual(said(n.failedNoDebt), ["unread", "no-debt"]);
  assert.doesNotMatch(n.failedNoDebt, /whether it can be liquidated/);
});

test("908b aave-v4 ethereum: past the line, toward the spoke's target, up to the position's maximum bonus (live 10555), the pause unread", () => {
  assert.deepEqual(warned(n.past), ["hf"]);
  assert.equal(
    behind(n.past),
    "Anyone but the borrower can repay debt to bring the health factor back to the spoke's target. A liquidation that would leave under $1,000 of a debt or a collateral takes all of it. The position gives up collateral worth the repayment plus up to 5.55%. Rails does not read whether Aave has paused any reserve this position uses.",
  );
  assert.match(behind(n.pastRange), /4% to 7%/);
  // The head route carries no bonus: the sentence steps aside.
  assert.doesNotMatch(behind(n.pastNoBonus), /gives up/);
  assert.match(behind(n.pastNoBonus), /takes all of it\. Rails does not read/);
  // Under the line, nothing.
  assert.deepEqual(warned(n.room), []);
});

test("at the line the notice says what takes the position below 1, and not that it can be liquidated now", () => {
  assert.deepEqual(warned(n.atOne), ["hf", "at-line"]);
  assert.equal(behind(n.atOne), "");
  assert.match(n.atOne, /a small fall in WETH/);
});

test("room to borrow is stated only while every debt has a price", () => {
  assert.deepEqual(said(n.room), ["room"]);
  assert.deepEqual(said(n.lends), ["no-debt", "room"]);
  assert.equal(n.debtUnpriced, "");
});

test("another address's part and a wallet with no position here are each said", () => {
  assert.deepEqual(said(n.acted), ["room", "operators"]);
  assert.deepEqual(said(n.none), ["no-position"]);
});

test("every percentage and dollar figure in the notice carries a receipt", () => {
  for (const k of ["room", "past", "pastRange", "lends"]) assert.doesNotMatch(bare(n[k]), /\$|\d%/, k);
});
