/* The Dolomite account page: what its strip marks under a filter
 * (lib/dolomite/flows.ts), its fixtures
 * (lib/dolomite/position-page-fixture.ts), and its notice over each live
 * read. */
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

const { dolomiteFlowMarks, dolomiteFlowReplay, dolomiteFlowRows, dolomiteFlowTimeline } = await import(
  ROOT + "lib/dolomite/flows.ts"
);
const { buildFlowModel } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { DOLOMITE_PAGE_FIXTURE_NAMES, dolomitePageFixturePath, readDolomitePageFixture } = await import(
  ROOT + "lib/dolomite/position-page-fixture.ts"
);

const DAY = 86_400;
const NAMES = [...DOLOMITE_PAGE_FIXTURE_NAMES];
const file = (name) => path.join(REPO, "scripts/fixtures/dolomite-position-page", `${name}.json`);
const load = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
const sample = load("sample");
const { events } = sample.timeline;
const rows = dolomiteFlowRows(events, sample.owner);
const opts = { now: events.at(-1).timestamp + DAY, live: null, dailyPrices: sample.prices.daily };
const replay = dolomiteFlowReplay(rows, opts);
/** The marks as the page places them: each with its calendar day. */
const ticks = (t) => {
  const m = buildFlowModel(t);
  return m.ticks.map((x) => ({ ...x, day: x.day + m.start / (DAY * 1000) }));
};
const marks = (list) => dolomiteFlowMarks(replay, new Set(list.map((r) => r.id)));
const whole = ticks(dolomiteFlowTimeline(rows, opts));

test("over every event the marks are the whole history's", () => {
  assert.equal(rows.length, events.length);
  assert.deepEqual(ticks(marks(rows)), whole);
});

test("over some events the marks are those events' days and sides, as in the whole history", () => {
  const alone = rows.filter((r) => rows.every((o) => o === r || o.tx !== r.tx) && r.kind === "deposit");
  assert.ok(alone.length > 1 && alone.length < rows.length);
  const days = new Set(alone.map((r) => Math.floor(r.ts / DAY)));
  assert.deepEqual(
    ticks(marks(alone)),
    whole.filter((t) => days.has(t.day)),
  );
});

test("over nothing there is no history", () => {
  assert.equal(marks([]), null);
});

test("a fixture answers for its own account alone, and never in production", async () => {
  assert.equal(dolomitePageFixturePath("sample", { NODE_ENV: "production" }, REPO), null);
  assert.equal(dolomitePageFixturePath("other", { NODE_ENV: "development" }, REPO), null);
  for (const name of NAMES) {
    const { owner, accountNumber } = load(name);
    assert.equal(dolomitePageFixturePath(name, { NODE_ENV: "development" }, REPO), file(name));
    assert.ok(await readDolomitePageFixture(file(name), owner, accountNumber));
    assert.equal(await readDolomitePageFixture(file(name), `0x${"9".repeat(40)}`, accountNumber), null);
    assert.equal(await readDolomitePageFixture(file(name), owner, "0"), null);
  }
});

test("the fixtures cover what the page draws", () => {
  const { supplies, borrows, liquidationCount } = sample.position;
  assert.equal(supplies.length, 2);
  assert.equal(borrows.length, 2);
  assert.equal(liquidationCount, 1);
  // A withdrawal past its supply, which leaves a debt.
  assert.ok(rows.some((r) => r.kind === "withdraw" && r.before > 0 && r.after < 0));
  const closed = load("closed");
  assert.equal(closed.position.status, "liquidated");
  assert.equal(closed.position.supplies.length + closed.position.borrows.length, 0);
});

test("the fixtures' balances follow from their rows, and the live read holds them", () => {
  for (const name of NAMES) {
    const { owner, timeline, chain } = load(name);
    const at = {};
    for (const r of dolomiteFlowRows(timeline.events, owner)) {
      const was = at[r.market] ?? 0;
      // Interest moves a balance away from zero between two rows.
      assert.ok(Math.abs(r.before) >= Math.abs(was) - 1e-9 && r.before * was >= 0, `${name} ${r.id}`);
      at[r.market] = r.after;
    }
    const held = Object.entries(at).filter(([, v]) => v !== 0);
    assert.deepEqual(held.map(([m]) => m).sort(), chain.balances.map((b) => String(b.marketId)).sort());
    for (const b of chain.balances) assert.ok(Math.abs(b.wei / at[b.marketId] - 1) < 0.05, `${name} ${b.symbol}`);
  }
});

test("a fixture prices every row's market on every day, so no row asks for a read", () => {
  for (const name of NAMES) {
    const { owner, timeline, prices } = load(name);
    for (const r of dolomiteFlowRows(timeline.events, owner)) {
      const day = Math.floor(r.ts / DAY);
      assert.ok(
        prices.daily[r.market].some(([d]) => d === day),
        `${name} ${r.id}`,
      );
    }
  }
});

test("the sample's core read is the core's arithmetic", () => {
  const c = sample.chain;
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 1e-6, `${a} vs ${b}`);
  const sum = (keep, of) => c.balances.filter(keep).reduce((s, b) => s + of(b), 0);
  near(
    c.adjSupplyValueUsd,
    sum(
      (b) => b.wei > 0,
      (b) => (b.wei * b.priceUsd) / (1 + b.marginPremium),
    ),
  );
  near(
    c.adjBorrowValueUsd,
    sum(
      (b) => b.wei < 0,
      (b) => -b.wei * b.priceUsd * (1 + b.marginPremium),
    ),
  );
  near(c.collateralization, c.adjSupplyValueUsd / c.adjBorrowValueUsd);
});

let notices;
const NOTICE = () =>
  (notices ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/dolomite-position-page.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  ));
/** What the notice's Learn more says past the line, as the copy takes it. */
const behind = (html) =>
  [...html.matchAll(/data-past-line="([^"]*)"/g)].map((m) => m[1].replace(/&#x27;/g, "'")).join(" ");
const warned = (html) => [...html.matchAll(/<p data-notice-line="([a-z-]+)"/g)].map((m) => m[1]);
/** The notice as it reads, without its marks. */
const text = (html) =>
  html
    .replace(/<[^>]*>/g, "")
    .replaceAll("&#x27;", "'")
    .replaceAll("’", "'");
const said = (html) => [...html.matchAll(/<span data-notice-line="([a-z-]+)"/g)].map((m) => m[1]);

test("the notice says nothing over a read still out or a closed account", () => {
  for (const name of ["waiting", "closed"]) assert.equal(NOTICE()[name], "", name);
});

test("a borrower over its line reads its premiums and what its supplies earn, and no warning", () => {
  const n = NOTICE();
  assert.deepEqual(warned(n.sample), []);
  assert.deepEqual(said(n.sample), ["premiums", "earns"]);
  for (const b of n.chain.balances.filter((x) => x.marginPremium > 0)) {
    assert.ok(text(n.sample).includes(`${b.symbol} (${(b.marginPremium * 100).toFixed(1)}%)`), b.symbol);
  }
  assert.deepEqual(said(n.plain), ["earns"]);
});

test("a failed or stale read says what is not known, and only of an account that owes", () => {
  const n = NOTICE();
  for (const k of ["failed", "stale"]) {
    assert.deepEqual(said(n[k]), ["unread"], k);
    assert.match(n[k], /whether it can be liquidated is not stated/);
  }
  assert.deepEqual(said(n.failedNoDebt), ["unread", "no-debt"]);
  assert.doesNotMatch(n.failedNoDebt, /whether it can be liquidated/);
});

test("an account under its line is warned, and Learn more says who may act, for what, and how much they repay", () => {
  const n = NOTICE();
  assert.deepEqual(warned(n.past), ["past"]);
  assert.match(behind(n.past), /at least 5%\. They repay half the debt/);
  assert.match(text(n.pastOverride), /111\.11% line/);
  assert.match(behind(n.pastOverride), /plus 4%\./);
});

test("the account's risk terms name its line only where it differs from the global one", () => {
  const n = NOTICE();
  assert.deepEqual(said(n.override), ["override", "earns"]);
  assert.match(text(n.override), /its line is 111\.11% in place of the global/);
  assert.doesNotMatch(text(n.overrideSameLine), /in place of/);
});

test("nothing owed, a status the core set, another address and a missing price are each said once", () => {
  const n = NOTICE();
  assert.deepEqual(said(n.lends), ["no-debt", "earns"]);
  assert.deepEqual(said(n.status), ["status", "earns"]);
  assert.deepEqual(said(n.operated), ["earns", "operators"]);
  assert.deepEqual(said(n.oneUnpriced), ["earns", "no-price"]);
});

test("the liquidation line's tip says how a liquidation pays, and the dollar line's the adjusted debt", () => {
  const rows = Object.fromEntries(NOTICE().rows.map((r) => [r.id, r.tip]));
  assert.match(rows["liquidation-line"], /plus at least 5%: half where the health factor is 0\.95 or above/);
  assert.match(rows["liquidation-debt"], /The debt after the same adjustments is \$/);
});

test("each status names the operation that sets it", () => {
  const n = NOTICE();
  assert.match(text(n.status), /is Liquid, which a liquidation sets\./);
  assert.match(text(n.vapor), /is Vapor, which a vaporization sets when it writes off a debt\./);
});

test("every percentage the notice reads from the core carries a receipt", () => {
  const n = NOTICE();
  // 0.95 is Dolomite's constant; the rest are the core's reads.
  for (const k of ["sample", "plain", "past", "pastOverride", "override"]) {
    const bare = n[k].replace(/<span[^>]*data-prov[^>]*>.*?<\/span>/gs, "");
    assert.match(text(n[k]), /\d%/, k);
    assert.doesNotMatch(text(bare), /\d%/, k);
  }
});
