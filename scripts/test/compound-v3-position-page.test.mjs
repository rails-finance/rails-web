/* The Ethereum Compound V3 position page: what its strip marks under a filter
 * (lib/compound/flows.ts), its fixtures (lib/compound/position-page-fixture.ts)
 * and what its notice says of each live read. */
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

const { compoundFlowEvents, compoundFlowMarks, compoundFlowReplay, compoundFlowTimeline } = await import(
  ROOT + "lib/compound/flows.ts"
);
const { buildFlowModel } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { COMPOUND_PAGE_FIXTURE_NAMES, compoundPageFixturePath, readCompoundPageFixture } = await import(
  ROOT + "lib/compound/position-page-fixture.ts"
);
const { flowPriceSeries } = await import(ROOT + "lib/shared/flows-price.ts");
const { startLiveRead } = await import(ROOT + "lib/shared/live-read.ts");

const DAY = 86_400;
const file = (name) => path.join(REPO, "scripts/fixtures/compound-v3-position-page", `${name}.json`);
const load = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
const sample = load("sample");
const { base } = sample.position;
const rows = compoundFlowEvents(sample.timeline.events, base.address, base.decimals, new Map(sample.prices.atBlock));
const opts = {
  baseToken: base.address,
  baseSymbol: base.symbol,
  baseDecimals: base.decimals,
  now: sample.timeline.events.at(-1).timestamp + DAY,
  live: null,
};
const replay = compoundFlowReplay(rows, opts);
/** The marks as the page places them: each with its calendar day. */
const ticks = (t) => {
  const m = buildFlowModel(t);
  return m.ticks.map((x) => ({ ...x, day: x.day + m.start / (DAY * 1000) }));
};
const marks = (list) => compoundFlowMarks(replay, opts, new Set(list.map((r) => r.id)));
const whole = ticks(compoundFlowTimeline(rows, opts));

test("over every event the marks are the whole history's", () => {
  assert.deepEqual(ticks(marks(rows)), whole);
});

test("over some events the marks are those events' days and sides, as in the whole history", () => {
  const added = rows.filter((r) => r.kind === "supply_collateral" && rows.every((o) => o === r || o.tx !== r.tx));
  assert.ok(added.length > 1);
  const days = new Set(added.map((r) => Math.floor(r.ts / DAY)));
  assert.deepEqual(
    ticks(marks(added)),
    whole.filter((t) => days.has(t.day)),
  );
});

test("a day's mark drops the side a filter leaves out", () => {
  const borrow = rows.find((r) => r.isBase && r.delta < 0 && rows.some((o) => o.tx === r.tx && !o.isBase));
  const both = rows.filter((r) => r.tx === borrow.tx);
  assert.notDeepEqual(ticks(marks(both)), ticks(marks([borrow])));
});

test("over nothing there is no history", () => {
  assert.equal(marks([]), null);
});

test("a fixture answers for its own account and market alone", async () => {
  assert.equal(compoundPageFixturePath("sample", { NODE_ENV: "production" }, REPO), null);
  assert.equal(compoundPageFixturePath("other", { NODE_ENV: "development" }, REPO), null);
  for (const name of COMPOUND_PAGE_FIXTURE_NAMES) {
    assert.equal(compoundPageFixturePath(name, { NODE_ENV: "development" }, REPO), file(name));
    const { market, wallet } = load(name);
    assert.ok(await readCompoundPageFixture(file(name), market, wallet));
    assert.equal(await readCompoundPageFixture(file(name), "weth", wallet), null);
    assert.equal(await readCompoundPageFixture(file(name), market, `0x${"9".repeat(40)}`), null);
  }
});

test("the fixtures' balances follow from their rows", () => {
  for (const name of COMPOUND_PAGE_FIXTURE_NAMES) {
    const { timeline, position } = load(name);
    let held = 0;
    for (const e of timeline.events) {
      const c = e.context.data;
      const next = held + Number(c.baseInterest ?? 0) + (c.isBase ? Number(c.assetsDelta) : 0);
      assert.ok(Math.abs(next - Number(c.baseAfter)) < 1e-5, `${name} ${e.id}: ${next} vs ${c.baseAfter}`);
      held = Number(c.baseAfter);
    }
    assert.equal(held, position.base.amount);
  }
});

test("the sample is in the producer's units, so its overview's figures are the reader's arithmetic", () => {
  const c = sample.chain;
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 1e-6, `${a} vs ${b}`);
  const sum = (factor) =>
    c.collateral.reduce((s, x) => s + (Number(x.balanceRaw) / 10 ** x.decimals) * x.price * x[factor], 0);
  near(c.borrowCapacity, sum("borrowCollateralFactor"));
  near(c.liquidationCapacity, sum("liquidateCollateralFactor"));
  near(c.debtValue, (Number(c.borrowBalanceRaw) / 10 ** c.baseDecimals) * c.basePrice);
  near(c.healthFactor, c.liquidationCapacity / c.debtValue);
});

test("the Comet read's wait ends on a stale answer, on none and on a failure, and takes none of them", async () => {
  const reads = {
    stale: async () => ({ ...sample.chain, chainStale: true }),
    none: async () => null,
    failed: () => Promise.reject(new Error("502")),
  };
  for (const [name, read] of Object.entries(reads)) {
    const got = [];
    await new Promise((done) => {
      startLiveRead(read, {
        answer: () => got.push("answer"),
        settled: () => {
          got.push("settled");
          done();
        },
      });
    });
    assert.deepEqual(got, ["settled"], name);
  }
});

test("the price list names the base once, after the collateral, though both sides held it", () => {
  const symbols = flowPriceSeries(compoundFlowTimeline(rows, { ...opts, dailyPrices: sample.prices.daily })).map(
    (s) => s.asset.symbol,
  );
  assert.equal(symbols.filter((s) => s === base.symbol).length, 1);
  assert.equal(symbols.at(-1), base.symbol);
  assert.equal(symbols.length, 4);
});

let rendered = null;
const NOTICE = () =>
  (rendered ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/compound-v3-position-page.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  ));
/** What the notice's Learn more says past the line, as the copy takes it. */
const behind = (html) =>
  [...html.matchAll(/data-past-line="([^"]*)"/g)].map((m) => m[1].replace(/&#x27;/g, "'")).join(" ");
const warned = (html) => [...html.matchAll(/<p data-notice-line="([a-z-]+)"/g)].map((m) => m[1]);
const said = (html) => [...html.matchAll(/data-notice-line="([a-z-]+)"/g)].map((m) => m[1]);

test("the notice says nothing over a healthy borrower, a read still out or a closed account", () => {
  for (const name of ["healthy", "waiting", "closed"]) assert.equal(NOTICE()[name], "", name);
});

test("the notice names a failed read, a limit passed, idle collateral, a deprecated asset and a missing price", () => {
  const n = NOTICE();
  assert.deepEqual(said(n.failed), ["unread"]);
  assert.deepEqual(said(n.over), ["verdict"]);
  assert.deepEqual(said(n.idle), ["idle-risk", "idle-capacity"]);
  assert.deepEqual(said(n.deprecated), ["deprecated"]);
  assert.match(n.deprecated, /WETH/);
  assert.deepEqual(said(n.oneUnpriced), ["no-price"]);
  assert.deepEqual(said(n.twoUnpriced), ["no-price"]);
  assert.match(n.twoUnpriced, /WETH.* and .*wstETH/);
});

test("an account past the liquidation point is warned, and Learn more has the penalty's range and the pause Rails does not read", () => {
  const { past } = NOTICE();
  assert.match(past, /data-notice-caution/);
  assert.deepEqual(warned(past), ["verdict"]);
  // The collaterals' liquidation factors are 0.95 and 0.92.
  assert.match(behind(past), /anyone may call absorb on it\. Absorb takes all .* 5% to 8% penalty.* pause guardian/);
  assert.match(past, /can be liquidated now\./);
  assert.deepEqual(said(past), warned(past));
});
