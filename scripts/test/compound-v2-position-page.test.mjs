/* The Ethereum Compound V2 account page: what its strip marks under a filter
 * (lib/shared/ctoken-flows.ts), its fixtures
 * (lib/compound-v2/position-page-fixture.ts) and what its notice says of each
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

const { compoundV2FlowRows, compoundV2PricePairs, compoundV2RowPrices } = await import(
  ROOT + "lib/compound-v2/flows.ts"
);
const { ctokenFlowMarks, ctokenFlowReplay, ctokenFlowTimeline } = await import(ROOT + "lib/shared/ctoken-flows.ts");
const { buildFlowModel } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { flowPriceSeries } = await import(ROOT + "lib/shared/flows-price.ts");
const {
  COMPOUND_V2_PAGE_FIXTURE_NAMES,
  LONG_OPENS_ON,
  compoundV2OpeningFlows,
  compoundV2PageFixturePath,
  readCompoundV2PageFixture,
} = await import(ROOT + "lib/compound-v2/position-page-fixture.ts");
const { openingOfEvents, placeOfEvents } = await import(ROOT + "lib/shared/place-of-events.ts");

const DAY = 86_400;
const file = (name) => path.join(REPO, "scripts/fixtures/compound-v2-position-page", `${name}.json`);
const load = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
const sample = load("sample");
/** What each name reads: its file, or every event of one the page opens by place. */
const read = new Map(
  await Promise.all(
    [...COMPOUND_V2_PAGE_FIXTURE_NAMES].map(async (name) => {
      const got = await readCompoundV2PageFixture(file(name), load(name).wallet ?? sample.wallet);
      return [name, got && { ...got, timeline: { events: got.life ?? got.events } }];
    }),
  ),
);
const { events } = sample.timeline;
const rows = compoundV2FlowRows(events, new Map(Object.entries(sample.prices.atBlock)));
const opts = {
  vocab: { brand: "Compound", receipt: "cToken" },
  now: events.at(-1).timestamp + DAY,
  live: null,
  dailyPrices: sample.prices.daily,
};
const replay = ctokenFlowReplay(rows, opts);
/** The marks as the page places them: each with its calendar day. */
const ticks = (t) => {
  const m = buildFlowModel(t);
  return m.ticks.map((x) => ({ ...x, day: x.day + m.start / (DAY * 1000) }));
};
const marks = (list) => ctokenFlowMarks(replay, opts, new Set(list.map((r) => r.id)));
const whole = ticks(ctokenFlowTimeline(rows, opts));

test("over every event the marks are the whole history's", () => {
  assert.deepEqual(ticks(marks(rows)), whole);
});

test("over some events the marks are those events' days and sides, as in the whole history", () => {
  const alone = rows.filter((r) => rows.every((o) => o === r || o.tx !== r.tx));
  assert.ok(alone.length > 1 && alone.length < rows.length);
  const days = new Set(alone.map((r) => Math.floor(r.ts / DAY)));
  assert.deepEqual(
    ticks(marks(alone)),
    whole.filter((t) => days.has(t.day)),
  );
});

test("a day's mark drops the side a filter leaves out", () => {
  const borrow = rows.find((r) => r.kind === "borrow" && rows.some((o) => o.tx === r.tx && o.kind === "mint"));
  const both = rows.filter((r) => r.tx === borrow.tx);
  assert.notDeepEqual(ticks(marks(both)), ticks(marks([borrow])));
});

test("over nothing there is no history", () => {
  assert.equal(marks([]), null);
});

test("a fixture answers for its own account alone, and never in production", async () => {
  assert.equal(compoundV2PageFixturePath("sample", { NODE_ENV: "production" }, REPO), null);
  assert.equal(compoundV2PageFixturePath("other", { NODE_ENV: "development" }, REPO), null);
  for (const name of COMPOUND_V2_PAGE_FIXTURE_NAMES) {
    assert.equal(compoundV2PageFixturePath(name, { NODE_ENV: "development" }, REPO), file(name));
    assert.ok(await readCompoundV2PageFixture(file(name), load(name).wallet ?? sample.wallet));
    assert.equal(await readCompoundV2PageFixture(file(name), `0x${"9".repeat(40)}`), null);
  }
});

test("the long fixture opens on its newest events, with the older ones to be read", async () => {
  const { life, events: opened, position } = read.get("long");
  assert.ok(life.length > opened.length * 3);
  assert.deepEqual(opened, life.slice(-opened.length));
  assert.equal(position.txCount, life.length);
  assert.deepEqual(
    life.map((e) => e.timestamp),
    life.map((e) => e.timestamp).sort((a, b) => a - b),
  );
});

test("the fixtures cover what the page draws", () => {
  const { supplies, borrows, liquidationCount } = sample.position;
  assert.ok(supplies.some((s) => borrows.some((b) => b.market === s.market)));
  assert.equal(liquidationCount, 1);
  const repays = events.filter((e) => e.actionType === "repay");
  assert.equal(repays.filter((e) => e.context.data.txFrom !== sample.wallet).length, 1);
  const closed = load("closed");
  assert.equal(closed.position.status, "liquidated");
  assert.equal(closed.position.supplies.length + closed.position.borrows.length, 0);
});

test("the fixtures' balances follow from their rows", () => {
  for (const name of COMPOUND_V2_PAGE_FIXTURE_NAMES) {
    const { timeline, position } = read.get(name);
    const cTokens = {};
    const debt = {};
    for (const e of timeline.events) {
      const { market, side, eventType, raw } = e.context.data;
      if (side === "supply") {
        const moved = BigInt(raw.cTokens) * BigInt(eventType === "mint" ? 1 : -1);
        assert.equal(BigInt(raw.cTokensBefore), cTokens[market] ?? BigInt(0), e.id);
        assert.equal(BigInt(raw.cTokensAfter), BigInt(raw.cTokensBefore) + moved, e.id);
        const scale = BigInt(10) ** BigInt(18);
        assert.equal(BigInt(raw.supplyAfter), (BigInt(raw.cTokensAfter) * BigInt(raw.exchangeRate)) / scale, e.id);
        cTokens[market] = BigInt(raw.cTokensAfter);
      } else {
        const moved = BigInt(raw.amount) * BigInt(eventType === "borrow" ? 1 : -1);
        assert.ok(BigInt(raw.debtBefore) >= (debt[market] ?? BigInt(0)), `${e.id}: interest only adds`);
        assert.equal(BigInt(raw.debtAfter), BigInt(raw.debtBefore) + moved, e.id);
        debt[market] = BigInt(raw.debtAfter);
      }
    }
    const held = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v > BigInt(0)));
    assert.deepEqual(held(cTokens), Object.fromEntries(position.supplies.map((s) => [s.market, BigInt(s.cTokensRaw)])));
    assert.deepEqual(held(debt), Object.fromEntries(position.borrows.map((b) => [b.market, BigInt(b.amountRaw)])));
  }
});

test("the seizure's two legs are the liquidation's seized cTokens", () => {
  for (const name of COMPOUND_V2_PAGE_FIXTURE_NAMES) {
    const evs = read.get(name).timeline.events;
    const liq = evs.find((e) => e.actionType === "liquidation");
    const legs = evs.filter((e) => e.txHash === liq.txHash && e.actionType.startsWith("seize_"));
    assert.equal(legs.length, 2);
    const seized = legs.reduce((s, e) => s + BigInt(e.context.data.raw.cTokens), BigInt(0));
    assert.equal(seized, BigInt(liq.context.data.raw.seizeTokens));
  }
});

test("a fixture prices every row, so no row asks for a read", () => {
  for (const name of COMPOUND_V2_PAGE_FIXTURE_NAMES) {
    const { timeline, prices } = read.get(name);
    const known = new Map([...compoundV2RowPrices(timeline.events), ...Object.entries(prices.atBlock)]);
    assert.deepEqual(compoundV2PricePairs(timeline.events, known), []);
  }
});

test("the sample is in the producer's units, so its overview's figures are the reader's arithmetic", () => {
  const c = sample.chain;
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 1e-6, `${a} vs ${b}`);
  const on = c.markets.filter((m) => m.entered);
  for (const m of c.markets) {
    if (m.supplyUnderlying > 0) near(m.supplyUnderlying, (Number(m.ctokenBalanceRaw) / 1e8) * m.exchangeRate);
    if (m.borrowUnderlying > 0) near(m.borrowUnderlying, Number(m.borrowBalanceRaw) / 10 ** m.decimals);
  }
  near(
    c.collateralValueUsd,
    on.reduce((s, m) => s + m.supplyUnderlying * m.priceUsd, 0),
  );
  near(
    c.collateralCapacityUsd,
    on.reduce((s, m) => s + m.supplyUnderlying * m.priceUsd * m.collateralFactor, 0),
  );
  near(
    c.debtValueUsd,
    c.markets.reduce((s, m) => s + m.borrowUnderlying * m.priceUsd, 0),
  );
  near(c.liquidityUsd, c.collateralCapacityUsd - c.debtValueUsd);
  near(c.healthReplica, c.collateralCapacityUsd / c.debtValueUsd);
});

test("the price list names an asset once, though the account supplies and borrows it", () => {
  const symbols = flowPriceSeries(ctokenFlowTimeline(rows, opts)).map((s) => s.asset.symbol);
  assert.deepEqual([...symbols].sort(), ["DAI", "ETH", "USDC", "WBTC"]);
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
        "scripts/test/compound-v2-position-page.render.mjs",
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
  assert.deepEqual(said(n.disabled), ["entered", "disabled", "earns"]);
  // In a reader's words (ui-jobs 1199): the zero factor answers the
  // collateral sentence, and none of the protocol's terms stands on the face.
  assert.match(n.disabled, /count as collateral\.|counts as collateral\./);
  assert.match(n.disabled, /(don|doesn)&#x27;t: Compound lets nothing be borrowed against (them|it)\./);
  // (The deprecated case's caution keeps the protocol's words in its tip.)
  for (const k of ["idle", "supplyOnly", "unentered", "disabled", "earnsNothing"])
    assert.doesNotMatch(n[k].replace(/<[^>]*>/g, ""), /entered|at this read|backs nothing|collateral factor/, k);
  // A 0% rate alone gives no reason; a deprecated market's reserve factor does.
  assert.match(n.earnsNothing, /(None of the position&#x27;s supplies earns|The supply earns no) interest now\./);
  assert.doesNotMatch(n.earnsNothing, /reserves/);
  assert.match(n.earnsNothingDeprecated, /sends all the borrowers&#x27; interest/);
});

test("the notice names each asset with no price once", () => {
  assert.deepEqual(said(NOTICE().oneUnpriced), ["entered", "earns", "no-price"]);
  assert.match(NOTICE().oneUnpriced, /DAI has no price/);
  assert.match(NOTICE().twoUnpriced, /DAI and ETH have no price/);
});

test("an account in shortfall is warned with its size, and Learn more says who may repay and the pause Rails does not read", () => {
  const { past } = NOTICE();
  assert.match(past, /data-notice-caution/);
  assert.deepEqual(warned(past), ["shortfall"]);
  assert.match(past, /\$1,234/);
  assert.match(behind(past), /up to 50% of .* plus 8%\. Compound's pause guardian/);
});

test("a borrow in a deprecated market is warned of at any health", () => {
  assert.deepEqual(warned(NOTICE().deprecated), ["deprecated"]);
  assert.match(NOTICE().deprecated, /USDT/);
  assert.match(NOTICE().deprecated, /liquidated in full at any time/);
});

test("the long fixture's menus hold every type, and one kept alone leaves no other", () => {
  const { life } = read.get("long");
  const { place, opening } = openingOfEvents(life, LONG_OPENS_ON, compoundV2OpeningFlows);
  const count = (list) => list.reduce((m, e) => m.set(e.actionType, (m.get(e.actionType) ?? 0) + 1), new Map());
  const all = new Map(opening.byAction.map((b) => [b.key, b.count]));
  for (const [key, n] of count(place.events.filter((e) => e.blockNumber >= opening.cutoffBlock)))
    all.set(key, (all.get(key) ?? 0) + n);
  assert.deepEqual([...all].sort(), [...count(life)].sort());
  assert.ok(!place.events.some((e) => e.actionType === "liquidation") && all.has("liquidation"));
  const hideActions = [...all.keys()].filter((k) => k !== "mint");
  const ask = { ordinal: life.length, older: life.length, newer: 0 };
  const got = placeOfEvents(life, ask, { hideActions, hideAssets: [], dates: null });
  assert.equal(got.matching, all.get("mint"));
  assert.ok(got.rows.length === got.matching && got.rows.every((r) => r.event.actionType === "mint"));
});
