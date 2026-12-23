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
const { convertedTakenOf, llamalendEventFigures, llamalendSpineLegs } = await import(
  "../../lib/llamalend/event-figures.ts"
);
const { buildLlamalendTimeline } = await import("../../lib/sources/api/llamalend-timeline.ts");
const { liquidationConvertedProv } = await import("../../lib/llamalend/event-provenance.ts");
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

/** `more` lays over the read after the event; "failed" fails the read. */
async function open(before, after, more = {}) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  await page.route("**/api/chain/llamalend/event-state**", (r) =>
    more === "failed"
      ? r.fulfill({ status: 502, json: {} })
      : r.fulfill({
          json: {
            controller: new URL(r.request().url()).searchParams.get("controller"),
            user: "0x2222222222222222222222222222222222222222",
            before: { block: 20_000_043, ...side(before) },
            after: { block: 20_000_044, ...side(after, { debtRaw: "2000000000000000000000", ...more }) },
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
/** The card once its reads at the block have landed; a liquidator's own row
 *  makes none. */
async function drawn(page, data, flows) {
  const thrown = [];
  page.on("pageerror", (e) => thrown.push(e.message));
  const read = data.role !== "liquidator" && page.waitForResponse("**/api/chain/llamalend/event-state**");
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

test("the distance to the bands reads as a sentence, the fall a word of its own", opts, async () => {
  const { ctx, page } = await open("0", "0");
  assert.match(
    await drawn(page, REPAY),
    /the oracle price was 2,500(\.0+)? crvUSD, so the price could fall 20% before the bands\./,
  );
  await ctx.close();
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
    const told = await drawn(page, {
      ...LIQUIDATION,
      role: "self",
      selfLiquidation: true,
      convertedTaken: taken,
      collateralAfter: "0",
      debtAfter: "0",
    });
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
      else assert.doesNotMatch(told, /of debt cleared;|covered the|paid in|left over/);
      await ctx.close();
    });
});

const SELF = { ...LIQUIDATION, role: "self", selfLiquidation: true };
const NO_LOAN = { hasLoan: false, collateralRaw: null, convertedRaw: null, debtRaw: null };
test("a self-liquidation says the position closed only where no loan is left", opts, async () => {
  const told = async (data, after) => {
    const { ctx, page } = await open(REAL, "0", after);
    const words = await drawn(page, { ...SELF, convertedTaken: "1500", debtDelta: "-1800", ...data });
    await ctx.close();
    return words;
  };
  const logged = await told({ debtAfter: "0", collateralAfter: "0" }, NO_LOAN);
  assert.match(logged, /The borrower closed the position from soft-liquidation, settling the debt themselves\./);
  const read = await told({}, NO_LOAN);
  assert.match(read, /clearing 1,800(\.0+)? crvUSD themselves\./);
  assert.match(read, /The debt is cleared and the loan closed\./);
  const part = await told({}, { debtRaw: "1200000000000000000000" });
  assert.match(part, /liquidated their own position from soft-liquidation, clearing 1,800(\.0+)? crvUSD themselves\./);
  assert.match(part, /It cleared part of the debt: 1,200(\.0+)? crvUSD was left\./);
  assert.match(part, /The 2(\.0+)? WETH taken out with it went to the borrower\. No third party took any\./);
  assert.doesNotMatch(part, /closed the position|loan closed|normal close/);
  const unread = await told({}, "failed");
  assert.match(unread, /clearing 1,800(\.0+)? crvUSD themselves\./);
  assert.doesNotMatch(unread, /closed the position|loan closed|normal close|part of the debt/);
});

test("a third party's liquidation says what the liquidator received from the amounts stated", opts, async () => {
  const told = async (data) => {
    const { ctx, page } = await open(REAL, "0");
    const words = await drawn(page, { ...LIQUIDATION, ...data });
    await ctx.close();
    return words;
  };
  const equal = await told({ convertedTaken: "3000" });
  assert.match(equal, /Realized premium [+−\d]/);
  assert.match(
    equal,
    /The converted crvUSD covered the debt; the liquidator paid nothing toward it and received the 2(\.0+)? WETH\./,
  );
  assert.match(
    await told({ convertedTaken: "3500" }),
    /the liquidator paid nothing toward it and received the 2(\.0+)? WETH and the 500(\.0+)? crvUSD above it\./,
  );
  assert.match(
    await told({ convertedTaken: "1200" }),
    /the liquidator paid the other 1,800(\.0+)? crvUSD and received/,
  );
  for (const gap of [{ debtDelta: undefined }, { convertedTaken: undefined }, { collateralDelta: undefined }]) {
    const words = await told({ convertedTaken: "1200", ...gap });
    assert.doesNotMatch(
      words,
      /covered the debt|liquidator paid|liquidator received the|above it/,
      JSON.stringify(gap),
    );
    assert.match(words, /The owner receives nothing from a hard liquidation/);
    assert.doesNotMatch(words, /Realized premium [+−\d]/);
  }
});

test("the liquidator's own row names what the liquidator paid", opts, async () => {
  const told = async (data) => {
    const { ctx, page } = await open(REAL, "0");
    const words = await drawn(page, { ...LIQUIDATION, role: "liquidator", collateralDelta: "2", ...data });
    await ctx.close();
    return words;
  };
  const short = await told({ convertedTaken: "1200" });
  assert.match(
    short,
    /liquidator of another position: 3,000(\.0+)? crvUSD of its debt cleared and 2(\.0+)? WETH taken\./,
  );
  assert.match(short, /the liquidator paid the other 1,800(\.0+)? crvUSD and received the 2(\.0+)? WETH\./);
  assert.match(
    await told({ convertedTaken: "3500" }),
    /paid nothing toward it and received the 2(\.0+)? WETH and the 500(\.0+)? crvUSD above it\./,
  );
  assert.match(await told({ convertedTaken: "0" }), /The liquidator paid the debt and received the 2(\.0+)? WETH\./);
  for (const gap of [{ debtDelta: undefined }, { convertedTaken: undefined }, { collateralDelta: undefined }]) {
    const words = await told({ convertedTaken: "1200", ...gap });
    assert.doesNotMatch(words, /liquidator paid|NaN/, JSON.stringify(gap));
    assert.match(words, /Acted as the liquidator of another position/);
  }
});

const legsOf = (data) =>
  llamalendSpineLegs({ ...LIQUIDATION, ...data }).map(
    (l) => `${l.token} ${l.to} ${l.value}${l.verb ? ` ${l.verb}` : ""}`,
  );
test("the spine's borrowed leg is what was paid in, or what was left over", () => {
  for (const collateralDelta of ["-2", "2"]) {
    const at = (convertedTaken, more) => legsOf({ collateralDelta, convertedTaken, ...more });
    const out = "collateral wallet 2";
    assert.deepEqual(at("1200"), [out, "borrowed position 1800 paid in"], "shortfall");
    assert.deepEqual(at("0"), [out, "borrowed position 3000 paid in"], "nothing converted");
    assert.deepEqual(at("3000"), [out], "full cover");
    assert.deepEqual(at("3500"), [out, "borrowed wallet 500"], "leftover");
    assert.deepEqual(at(undefined), [out], "converted amount missing");
    assert.deepEqual(at("1200", { debtDelta: undefined }), [out], "debt missing");
  }
  assert.deepEqual(legsOf({ ...REPAY, collateralDelta: "-2" }), ["collateral wallet 2", "borrowed position 1000"]);
  assert.deepEqual(legsOf({ eventType: "borrow", collateralDelta: "2", debtDelta: "1000" }), [
    "collateral position 2",
    "borrowed wallet 1000",
  ]);
});

test("the card's spine draws those legs", opts, async () => {
  const flanks = async (data) => {
    const { ctx, page } = await open(REAL, "0", NO_LOAN);
    await page.evaluate((d) => window.t.event(d, "row"), { ...LIQUIDATION, ...data });
    const text = await page
      .locator("[data-spine-node]")
      .first()
      .evaluate((n) => n.parentElement.textContent);
    await ctx.close();
    return text;
  };
  for (const who of [SELF, { role: "liquidator", collateralDelta: "2" }]) {
    const short = await flanks({ ...who, convertedTaken: "1200" });
    assert.match(short, /1\.8K|1,800/, who.role);
    assert.doesNotMatch(short, /3K|3,000/, who.role);
    assert.match(await flanks({ ...who, convertedTaken: "3500" }), /500/, who.role);
    assert.doesNotMatch(await flanks({ ...who, convertedTaken: undefined }), /3K|3,000/, who.role);
  }
});

test("a liquidation's stated 0 of converted token stays apart from an amount the row is missing", () => {
  const taken = (borrowed_amount) =>
    buildLlamalendTimeline(
      [
        {
          tx_hash: `0x${"2c".repeat(32)}`,
          log_index: 1,
          block_number: "20000044",
          block_timestamp: "1750002640",
          action: "liquidation",
          leg: "self",
          self_liquidation: true,
          controller: "0x5a7e00000000000000000000000000000000c0de",
          collateral_amount: "2000000000000000000",
          borrowed_amount,
          debt_repaid: "3000000000000000000000",
        },
      ],
      "0x5a7e00000000000000000000000000000000c0de",
      "0x2222222222222222222222222222222222222222",
      new Map([
        [
          "0x5a7e00000000000000000000000000000000c0de",
          { collateralSymbol: "WETH", collateralDecimals: 18, borrowedSymbol: "crvUSD", borrowedDecimals: 18 },
        ],
      ]),
    ).events[0].context.data.convertedTaken;
  assert.equal(Number(taken("0")), 0);
  assert.equal(Number(taken("1500000000000000000000")), 1500);
  assert.equal(taken(null), undefined);
});

test("the converted figure's receipt agrees with its row", () => {
  const said = (data) => liquidationConvertedProv("crvUSD", {}, data).summary;
  const self = said({ role: "self", convertedTaken: "20631.162", debtDelta: "-16485.475" });
  assert.match(self, /taken out in the self-liquidation/);
  assert.match(
    self,
    /16,485\.475 crvUSD of it went toward the debt cleared, and the other 4,145\.687 crvUSD went to the borrower\./,
  );
  assert.doesNotMatch(self, /hard liquidation/);
  const hard = said({ role: "borrower", convertedTaken: "3500", debtDelta: "-3000" });
  assert.match(hard, /taken in the hard liquidation/);
  assert.match(hard, /the other 500 crvUSD went to the liquidator\./);
  for (const taken of ["1200", "3000"])
    assert.match(said({ convertedTaken: taken, debtDelta: "-3000" }), /All of it went toward the debt cleared\./);
  assert.match(
    said({ convertedTaken: "1200" }),
    /toward the debt cleared first, and any above that goes to the liquid/,
  );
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
