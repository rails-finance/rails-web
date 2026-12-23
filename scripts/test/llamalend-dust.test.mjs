// One rule for what a LlamaLend AMM has converted (`llamalendConverted`): a
// balance at or under a millionth of a millionth of a token is none, on an
// event's figures, its card and the wallet page's card alike. The cards are
// drawn in Chromium with no network; without it they are skipped
// (REQUIRE_BROWSER=1 makes that a failure). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { convertedTakenOf, llamalendEventFigures } = await import("../../lib/llamalend/event-figures.ts");
const { llamalendConverted } = await import("../../lib/llamalend/held-usd.ts");

// 18 decimals: the threshold, and the first wei past it.
const AT = "1000000";
const PAST = "1000001";
const DUST = "5";
const REAL = "1500000000000000000000";
const CTX = { eventType: "repay", collateralDecimals: 18, borrowedDecimals: 18 };
const side = (convertedRaw, more = {}) => ({
  hasLoan: true,
  collateralRaw: "2000000000000000000",
  convertedRaw,
  debtRaw: "3000000000000000000000",
  healthRaw: "50000000000000000",
  pUpRaw: "2000000000000000000000",
  pDownRaw: "1800000000000000000000",
  liquidationDiscountRaw: null,
  priceOracleRaw: "2500000000000000000000",
  ...more,
});
const figures = (before, after) => llamalendEventFigures(CTX, { before: side(before), after: side(after) });

test("an event's converted balance is none at the threshold and stands past it", () => {
  const at = figures(AT, AT);
  assert.deepEqual([at.convBefore, at.convAfter], [0, 0]);
  const past = figures(PAST, PAST);
  assert.ok(past.convBefore > 0 && past.convAfter > 0);
  assert.equal(past.convAfter, llamalendConverted(Number(PAST) / 1e18));
});

test("a balance the read did not state stays unstated", () => {
  assert.equal(figures(null, REAL).convBefore, null);
});

test("what a liquidation took is read by the same rule", () => {
  assert.equal(convertedTakenOf({ ...CTX, convertedTaken: "0.000000000001" }), 0);
  assert.equal(convertedTakenOf({ ...CTX, convertedTaken: "-0.0000000000011" }), 0.0000000000011);
  assert.equal(convertedTakenOf(CTX), 0);
});

const browser = await launch();
const js = browser ? await bundle("llamalend-dust.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

async function open(before, after) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.route("**/api/chain/llamalend/event-state**", (r) =>
    r.fulfill({
      json: {
        controller: new URL(r.request().url()).searchParams.get("controller"),
        user: "0x2222222222222222222222222222222222222222",
        before: { block: 20_000_043, ...side(before) },
        after: { block: 20_000_044, ...side(after, { debtRaw: "2000000000000000000000" }) },
      },
    }),
  );
  return { ctx, page };
}
const REPAY = {
  eventType: "repay",
  debtDelta: "-1000",
  collateralAfter: "2",
  debtAfter: "2000",
};
const LIQUIDATION = { eventType: "liquidation", role: "borrower", collateralDelta: "-2", debtDelta: "-3000" };
const card = async (page) => (await page.locator("#root > section").innerText()).replace(/\s+/g, " ");
/** The card once its reads at the block have landed. */
async function drawn(page, data, flows) {
  const thrown = [];
  page.on("pageerror", (e) => thrown.push(e.message));
  const read = page.waitForResponse("**/api/chain/llamalend/event-state**");
  await page.evaluate(([d, f]) => window.t.event(d, f), [data, flows]);
  await read;
  await page.waitForTimeout(150);
  assert.deepEqual(thrown, []);
  return card(page);
}

test("a repay with dust in the bands reads as one outside them", opts, async () => {
  const dust = await open(DUST, DUST);
  const quiet = await drawn(dust.page, REPAY);
  assert.doesNotMatch(quiet, /soft-liquidation|converted/i);
  assert.match(quiet, /before the bands/);
  await dust.ctx.close();
  const real = await open(REAL, REAL);
  const told = await drawn(real.page, REPAY);
  assert.match(told, /was in soft-liquidation: the AMM held 1,500(\.0+)? crvUSD/);
  assert.doesNotMatch(told, /before the bands/);
  await real.ctx.close();
});

test("the sheet has no row for what the page does not read", opts, async () => {
  const { ctx, page } = await open("0", "0");
  assert.doesNotMatch(await drawn(page, REPAY), /Not read on this page|Borrow rate|Loan discount/);
  await ctx.close();
});

test("the loan discount waits for the flow history, and says when it did not come back", opts, async () => {
  for (const [flows, says] of [
    ["reading", /Loan discount.{0,60}Reading…/],
    ["failed", /Loan discount.{0,60}Not read on this page/],
  ]) {
    const { ctx, page } = await open("0", "0");
    assert.match(await drawn(page, REPAY, flows), says);
    await ctx.close();
  }
});

test("a balance past dust and under a millionth draws the card", opts, async () => {
  const { ctx, page } = await open("5000000000", "5000000000");
  assert.match(await drawn(page, REPAY), /was in soft-liquidation: the AMM held <0\.000001 crvUSD/);
  await ctx.close();
});

test("a liquidation that took dust says nothing of a converted part", opts, async () => {
  // The page keeps an event's read, so each amount has a page of its own.
  for (const [raw, taken, says] of [
    [DUST, "0.000000000000000005", null],
    [PAST, "0.000000000001000001", "<0.000001"],
    ["1000000000", "0.000000001", "<0.000001"],
    [REAL, "1500", "1,500"],
  ]) {
    const { ctx, page } = await open(raw, "0");
    const told = await drawn(page, { ...LIQUIDATION, convertedTaken: taken });
    assert.match(told, /A liquidator settled this position/);
    if (says) assert.ok(told.includes(`along with ${says} crvUSD the AMM had converted`), told);
    else assert.doesNotMatch(told, /converted/i);
    await ctx.close();
  }
});

test("a self-liquidation says soft-liquidation only where the AMM had converted", opts, async () => {
  for (const [raw, taken, soft] of [
    [DUST, "0.000000000000000005", false],
    [REAL, "1500", true],
  ]) {
    const { ctx, page } = await open(raw, "0");
    const told = await drawn(page, { ...LIQUIDATION, role: "self", selfLiquidation: true, convertedTaken: taken });
    assert.match(told, /The borrower closed the position/);
    assert.equal(/soft-liquidation/i.test(told), soft, told);
    await ctx.close();
  }
});

// What paid a self-liquidation's debt, from its log's own amounts. The first is
// LlamaLend 0x652a…6b11 / 0x9c28…9112's.
const SETTLED = [
  [
    "covers the debt",
    { convertedTaken: "20631.162", debtDelta: "-16485.475" },
    /The 20,631\.162 crvUSD the AMM had already converted covered the 16,485\.475 crvUSD of debt cleared; the 4,145\.687 crvUSD left over went to the borrower\./,
  ],
  [
    "is the debt",
    { convertedTaken: "3000", debtDelta: "-3000" },
    /The 3,000 crvUSD the AMM had already converted covered the 3,000 crvUSD of debt cleared\./,
  ],
  [
    "falls short",
    { convertedTaken: "1200", debtDelta: "-3000" },
    /The 1,200 crvUSD the AMM had already converted went toward the 3,000 crvUSD of debt cleared; the other 1,800 crvUSD was paid in\./,
  ],
  [
    "is none",
    { convertedTaken: "0", debtDelta: "-3000" },
    /No converted crvUSD went into the settlement: all 3,000 crvUSD of the debt cleared was paid in\./,
  ],
  ["is not stated", { convertedTaken: undefined }, null],
  ["stands beside no debt", { convertedTaken: "1200", debtDelta: undefined }, null],
];
test("a self-liquidation says what paid its debt", opts, async (t) => {
  for (const [name, amounts, words] of SETTLED)
    await t.test(`the converted amount ${name}`, async () => {
      const { ctx, page } = await open(REAL, "0");
      const told = await drawn(page, { ...LIQUIDATION, role: "self", selfLiquidation: true, ...amounts });
      assert.doesNotMatch(told, /topped up/);
      if (words) assert.match(told, words);
      else assert.doesNotMatch(told, /of debt cleared|paid in|left over/);
      await ctx.close();
    });
});

test("the wallet page's card states the converted part past dust alone", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const line = page.locator("[data-wallet-position] [data-llamalend-converted]");
  await page.evaluate((raw) => window.t.wallet(raw), "10600000000000000000000");
  assert.match((await line.innerText()).replace(/\s+/g, " "), /^and 10[.,]6\S* .*converted$/);
  await page.evaluate((raw) => window.t.wallet(raw, "0"), "10600000000000000000000");
  assert.equal(await line.innerText(), "all converted from WETH");
  for (const raw of [DUST, AT, "0"]) {
    await page.evaluate((r) => window.t.wallet(r), raw);
    assert.equal(await page.locator("[data-wallet-position]").count(), 1, raw);
    assert.equal(await line.count(), 0, raw);
  }
  await ctx.close();
});
