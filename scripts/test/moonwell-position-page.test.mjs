/* The Ethereum Moonwell account page: what its strip marks under a filter
 * (lib/shared/ctoken-flows.ts), its fixtures
 * (lib/moonwell/position-page-fixture.ts) and what its notice says of each
 * live read. */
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

const { moonwellFlowRows } = await import(ROOT + "lib/moonwell/flows.ts");
const { MOONWELL_MARKET_BY_KEY } = await import(ROOT + "lib/moonwell/asset-catalog.ts");
const { ctokenFlowMarks, ctokenFlowReplay, ctokenFlowTimeline } = await import(ROOT + "lib/shared/ctoken-flows.ts");
const { buildFlowModel } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { ctokenLife } = await import(ROOT + "lib/shared/ctoken-life.ts");
const { MOONWELL_PAGE_FIXTURE_NAMES, moonwellPageFixturePath, readMoonwellPageFixture } = await import(
  ROOT + "lib/moonwell/position-page-fixture.ts"
);

const DAY = 86_400;
const file = (name) => path.join(REPO, "scripts/fixtures/moonwell-position-page", `${name}.json`);
const load = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
const flowsOf = (name) => {
  const { timeline, prices } = load(name);
  const rows = moonwellFlowRows(
    timeline.events,
    (m) => MOONWELL_MARKET_BY_KEY[m].mtoken,
    (m) => MOONWELL_MARKET_BY_KEY[m].underlying,
  );
  const opts = {
    vocab: { brand: "Moonwell", receipt: "mToken" },
    now: timeline.events.at(-1).timestamp + DAY,
    live: null,
    dailyPrices: prices.daily,
  };
  return { rows, opts, replay: ctokenFlowReplay(rows, opts), timeline: ctokenFlowTimeline(rows, opts) };
};
const sample = load("sample");

test("over every event the strip's marks are the whole history's; over nothing there are none", () => {
  const { rows, opts, replay, timeline } = flowsOf("sample");
  const ticks = (t) => buildFlowModel(t).ticks;
  assert.deepEqual(ticks(ctokenFlowMarks(replay, opts, new Set(rows.map((r) => r.id)))), ticks(timeline));
  assert.equal(ctokenFlowMarks(replay, opts, new Set()), null);
});

test("the text's amounts are the bars' lines, line by line", async () => {
  const { ctokenSums, flowSums } = await import(ROOT + "lib/shared/flow-sums.ts");
  const { CT } = await import(ROOT + "lib/shared/ctoken-flows.ts");
  for (const name of ["sample", "closed", "unpriced"]) {
    const { replay, timeline } = flowsOf(name);
    const sums = ctokenSums(replay.replayed);
    const { cum } = buildFlowModel(timeline).rows.at(-1);
    assert.ok(Object.keys(sums).length > 0, name);
    assert.deepEqual(
      Object.keys(flowSums(timeline)).sort(),
      Object.keys(sums)
        .filter((k) => sums[k] !== 0)
        .sort(),
    );
    for (const [line, bucket] of Object.entries(CT))
      assert.ok(
        Math.abs((sums[bucket] ?? 0) - (cum[bucket] ?? 0)) < 0.01,
        `${name}: ${line} ${sums[bucket]} ${cum[bucket]}`,
      );
  }
  // A line with no priced event states no amount.
  assert.deepEqual(ctokenSums([{ price: 0, legs: [{ bucket: CT.supplied, amount: 5 }] }]), { [CT.supplied]: null });
});

test("a fixture answers for its own account alone, and never in production", async () => {
  assert.equal(moonwellPageFixturePath("sample", { NODE_ENV: "production" }, REPO), null);
  assert.equal(moonwellPageFixturePath("other", { NODE_ENV: "development" }, REPO), null);
  for (const name of MOONWELL_PAGE_FIXTURE_NAMES) {
    assert.equal(moonwellPageFixturePath(name, { NODE_ENV: "development" }, REPO), file(name));
    assert.ok(await readMoonwellPageFixture(file(name), load(name).wallet));
    assert.equal(await readMoonwellPageFixture(file(name), `0x${"9".repeat(40)}`), null);
  }
});

test("the fixtures' balances follow from their rows, and every row has its price", () => {
  for (const name of MOONWELL_PAGE_FIXTURE_NAMES) {
    const { timeline, position } = load(name);
    const mTokens = {};
    const debt = {};
    for (const e of timeline.events) {
      const { market, side, eventType, raw, priceAtBlock } = e.context.data;
      assert.ok(priceAtBlock.usd > 0, e.id);
      if (eventType === "liquidation") continue;
      if (side === "supply") {
        const moved = BigInt(raw.mTokens) * BigInt(["mint", "transfer_in"].includes(eventType) ? 1 : -1);
        assert.equal(BigInt(raw.mTokensBefore), mTokens[market] ?? BigInt(0), e.id);
        assert.equal(BigInt(raw.mTokensAfter), BigInt(raw.mTokensBefore) + moved, e.id);
        mTokens[market] = BigInt(raw.mTokensAfter);
      } else {
        const moved = BigInt(raw.amount) * BigInt(eventType === "borrow" ? 1 : -1);
        assert.ok(BigInt(raw.debtBefore) >= (debt[market] ?? BigInt(0)), `${e.id}: interest only adds`);
        assert.equal(BigInt(raw.debtAfter), BigInt(raw.debtBefore) + moved, e.id);
        debt[market] = BigInt(raw.debtAfter);
      }
    }
    if (position.status !== "open") continue;
    const held = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v > BigInt(0)));
    assert.deepEqual(held(mTokens), Object.fromEntries(position.supplies.map((s) => [s.market, BigInt(s.mTokensRaw)])));
    assert.deepEqual(held(debt), Object.fromEntries(position.borrows.map((b) => [b.market, BigInt(b.amountRaw)])));
  }
});

test("the closed fixture lived once and the reopened one again, each ended in a liquidation", () => {
  const life = (name) => ctokenLife({ read: "done", ...flowsOf(name) });
  assert.equal(life("closed").reopened, false);
  assert.equal(life("closed").liquidations, 1);
  assert.equal(life("reopened").reopened, true);
  assert.equal(life("reopened").liquidations, 1);
});

test("the open fixtures are in the reader's units, so the overview's figures are its arithmetic", () => {
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 1e-6, `${a} vs ${b}`);
  for (const name of ["sample", "shortfall"]) {
    const c = load(name).chain;
    const on = c.markets.filter((m) => m.entered);
    const sum = (list, of) => list.reduce((s, m) => s + of(m), 0);
    near(
      c.collateralValueUsd,
      sum(on, (m) => m.supplyUnderlying * m.priceUsd),
    );
    near(
      c.collateralCapacityUsd,
      sum(on, (m) => m.supplyUnderlying * m.priceUsd * m.collateralFactor),
    );
    near(
      c.debtValueUsd,
      sum(c.markets, (m) => m.borrowUnderlying * m.priceUsd),
    );
    near(c.liquidityUsd - c.shortfallUsd, c.collateralCapacityUsd - c.debtValueUsd);
    near(c.healthFactor, c.collateralCapacityUsd / c.debtValueUsd);
  }
  assert.equal(sample.chain.shortfallUsd, 0);
  assert.ok(load("shortfall").chain.shortfallUsd > 0);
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
        "scripts/test/moonwell-position-page.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  ));
const said = (html) => [...html.matchAll(/data-notice-line="([a-z-]+)"/g)].map((m) => m[1]);
/** What the notice's Learn more says past the line, as the copy takes it. */
const behind = (html) =>
  [...html.matchAll(/data-past-line="([^"]*)"/g)].map((m) => m[1].replace(/&#x27;/g, "'")).join(" ");
const warned = (html) => [...html.matchAll(/<p data-notice-line="([a-z-]+)"/g)].map((m) => m[1]);

test("the notice says nothing over a read still out or a closed account", () => {
  for (const name of ["waiting", "closed"]) assert.equal(NOTICE()[name], "", name);
});

test("a healthy borrower reads what the supplies count for and earn, and no warning", () => {
  assert.deepEqual(said(NOTICE().healthy), ["entered", "earns"]);
  assert.doesNotMatch(NOTICE().healthy, /data-notice-caution/);
});

test("the notice names a failed or stale read, and says what the debts then stand at", () => {
  assert.deepEqual(said(NOTICE().failed), ["unread", "unread-debt"]);
  assert.deepEqual(said(NOTICE().stale), ["unread", "unread-debt"]);
  assert.deepEqual(said(NOTICE().failedNoDebt), ["unread"]);
});

test("the notice says which supplies back nothing, and why", () => {
  const n = NOTICE();
  assert.deepEqual(said(n.idle), ["idle-risk", "idle-room", "entered", "earns"]);
  assert.deepEqual(said(n.supplyOnly), ["supply-only", "earns"]);
  assert.deepEqual(said(n.unentered), ["entered", "unentered", "earns"]);
  assert.deepEqual(said(n.noFactor), ["entered", "no-factor", "earns"]);
  assert.match(n.noFactor, /cbBTC doesn&#x27;t: Moonwell lets nothing be borrowed against it\./);
  for (const k of ["idle", "supplyOnly", "unentered", "noFactor", "earnsNothing"])
    assert.doesNotMatch(n[k].replace(/<[^>]*>/g, ""), /entered|at this read|backs nothing|collateral factor/, k);
  assert.match(n.earnsNothing, /(None of the account&#x27;s supplies earns|The supply earns no) interest now\./);
});

test("the notice names each asset with no price once, a debt's as a supply's", () => {
  assert.deepEqual(said(NOTICE().oneUnpriced), ["entered", "earns", "no-price"]);
  assert.match(NOTICE().oneUnpriced, /WETH has no oracle price/);
  assert.deepEqual(said(NOTICE().priceElsewhere), ["entered", "earns", "price-unread"]);
  assert.match(NOTICE().twoUnpriced, /WETH and USDC have no oracle price/);
});

test("an account in shortfall is warned with its size, and Learn more says who may repay and the pause Rails does not read", () => {
  const { past } = NOTICE();
  assert.match(past, /data-notice-caution/);
  assert.deepEqual(warned(past), ["shortfall"]);
  assert.match(past, /\$497 shortfall/);
  assert.match(behind(past), /up to 50% of .* plus 10%\. Moonwell's pause guardian/);
});
