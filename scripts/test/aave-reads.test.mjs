// What an Aave V3 account's page asks for. It reads the day rows once: its bars and its line share them
// (lib/api/fetch-aave-v3-flow-series.ts), on an event's address too. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const sample = JSON.parse(
  readFileSync(new URL("../fixtures/aave-v3-position-page/sample.json", import.meta.url), "utf8"),
);
const [browser, js] = await Promise.all([launch(), bundle("aave-reads.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "no Chromium to launch" };

const event = sample.timeline.events.at(-1);
const leg = (before, after) => ({
  before,
  after,
  scaledBefore: before,
  scaledAfter: after,
  index: "1000000000000000000000000000",
  rduBlock: event.blockNumber,
  rduTxHash: event.txHash,
  rduTimestamp: event.timestamp,
  rate: "0",
});
const side = (collateral) => ({
  totalCollateralBase: collateral,
  totalDebtBase: "0",
  ltvBps: 8000,
  liquidationThresholdBps: 8300,
  healthFactor: null,
});
/** The account around the last event, its withdrawal of 0.25 wstETH. */
const STATE = {
  wallet: sample.wallet,
  market: "Prime",
  marketKey: "prime",
  block: event.blockNumber,
  txHash: event.txHash,
  txIndex: 1,
  blockTimestamp: event.timestamp,
  complete: true,
  reserves: [
    {
      reserve: event.flows[0].token,
      symbol: "wstETH",
      decimals: 18,
      supply: leg("42500000000000000000", "42250000000000000000"),
      debt: leg("0", "0"),
      collateral: { before: true, after: true },
      priceBase: "385965000000",
      ltvBps: 8000,
      liquidationThresholdBps: 8300,
      inEmode: false,
    },
  ],
  emode: { before: 0, after: 0, categories: {} },
  account: { before: side("16403512500000"), after: side("16307021250000") },
  sources: {
    balances: "scaled-deltas",
    settings: "pool-events",
    market: "chain-read-at-block",
    marketReadBlock: event.blockNumber,
    poolRevision: 1,
  },
  notes: [],
};

/** The page and the paths it asked for. */
async function open({ eventId, folder = 503 } = {}) {
  const { page, ctx } = await openPage(browser, { html: shell(""), js });
  const asked = [];
  await page.route("**/api/**", (r) => {
    const { pathname } = new URL(r.request().url());
    asked.push(pathname);
    if (pathname === "/api/aave-v3/flows") return r.fulfill({ json: sample.flows });
    if (pathname.endsWith("/position-state")) return r.fulfill({ json: STATE });
    if (pathname.endsWith("/timeline/folder") && folder === 404)
      return r.fulfill({ status: 404, json: { code: "NOT_IN_A_FOLDER", message: "No group holds it." } });
    return r.fulfill({ status: 503, json: {} });
  });
  await page.evaluate((id) => window.t.mount(id), eventId);
  await page.waitForTimeout(1500);
  return { page, ctx, count: (p) => asked.filter((a) => a === p).length, asked };
}

const DAYS = "/api/aave-v3/flows";
const LINE = "/api/aave-v3/flows/series";
const LOG = "/api/chain/aave-v3/config-log";

test("an account's page reads its day rows once, for the bars and the line", opts, async () => {
  const { page, ctx, count } = await open();
  assert.equal((await page.locator("[data-flow-strip], [data-lifetime-line]").count()) > 0, true, "the panel is drawn");
  assert.equal(count(DAYS), 1);
  assert.equal(count(LINE), 0);
  assert.equal(count(LOG), 1);
  await ctx.close();
});

test("an event's address opens the account's page on it, with the account's reads", opts, async () => {
  const { page, ctx, count } = await open({ eventId: event.id });
  assert.equal(await page.locator("[data-pane-selected]").getAttribute("data-pane-card"), `aave-v3:${event.id}`);
  assert.equal(count(DAYS), 1);
  assert.equal(count(LOG), 1);
  // Another event chosen: the address is the position's, in the same entry.
  const at = () => page.evaluate(() => [location.pathname, history.length]);
  const [path, entries] = await at();
  assert.equal(path, `/ethereum/aave-v3/${sample.wallet}/event/${event.id}`);
  await page.locator("[data-flow-step]:not([aria-disabled])").first().dispatchEvent("click");
  await page.waitForFunction(() => !location.pathname.includes("/event/"), null, { timeout: 5000 });
  assert.deepEqual(await at(), [`/ethereum/aave-v3/${sample.wallet}`, entries]);
  await ctx.close();
});

test("an event the account does not hold opens the page with a line saying so", opts, async () => {
  const { page, ctx } = await open({ eventId: `0x${"ab".repeat(32)}-7`, folder: 404 });
  assert.match(await page.locator("[data-event-not-found]").innerText(), /isn.t among the events Rails has served/);
  assert.ok((await page.locator("[data-event-id]").count()) > 0, "the timeline stands under it");
  await ctx.close();
});

test("an event whose read got no answer says it could not be read", opts, async () => {
  const { page, ctx } = await open({ eventId: `0x${"ab".repeat(32)}-7` });
  assert.match(await page.locator("[data-pinned-read-failed]").innerText(), /could not be read/);
  assert.equal(await page.locator("[data-event-not-found]").count(), 0);
  await ctx.close();
});

test("the logs that mark a family's chart are not read on an event's page", () => {
  const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  for (const [p, guard] of [
    ["hooks/useAaveFamilyHealth.ts", /const market = onEventPage \? null : asked;/],
    ["hooks/useFactorChanges.ts", /const url = onEventPage \? null : asked;/],
  ])
    assert.match(src(p), guard, p);
});
