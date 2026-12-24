// A market's total that leaves out a reserve with no oracle price names it
// beside the figure, in the receipt and in the export, on Ethereum's Aave V3
// and SparkLend (lib/aave-family/product.tsx, lib/shared/aave-market-view.ts).
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("market-total.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

const WETH = ["WETH", 1000, 500, 3000];
const USDC = ["USDC", 1_000_000, 400_000, 1];
const show = async (market, rows) => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const said = await page.evaluate(([m, r]) => window.t.mount(m, r), [market, rows]);
  await page.getByText("Supplied").first().waitFor();
  const beside = await page.$$eval("[data-total-unpriced]", (a) => a.map((e) => e.textContent));
  const text = await page.evaluate(() => document.body.innerText);
  await ctx.close();
  return { ...said, beside, text };
};

for (const market of ["aave-v3", "spark"])
  test(`${market}: the total stays, and names the reserve it leaves out`, opts, async () => {
    const got = await show(market, [WETH, USDC, ["OLD", 50, 0, null]]);
    // OLD is supplied and not borrowed, so the borrowed total is whole.
    assert.deepEqual(got.beside, ["without OLD"]);
    assert.match(got.text, /\$4\.0M/);
    assert.match(got.markdown, /- Supplied: \$4\.0M \(without OLD: no oracle price\)\n- Borrowed: \$1\.9M\n/);
    assert.match(got.supplied, /over each reserve with an oracle price, of its supplied/);
    assert.match(got.supplied, /No oracle price was read for OLD, so the dollar total leaves it out\./);
    assert.doesNotMatch(got.supplied, /every reserve/);
    assert.match(got.borrowed, /over every reserve on the Pool/);
  });

test("a market whose reserves all have a price says nothing more", opts, async () => {
  // A reserve with nothing in it leaves nothing out.
  const got = await show("aave-v3", [WETH, USDC, ["EMPTY", 0, 0, null]]);
  assert.deepEqual(got.beside, []);
  assert.match(got.supplied, /over every reserve on the Pool/);
  assert.doesNotMatch(got.supplied + got.text, /No oracle price/);
});

test("more than three are counted beside the figure and named in the receipt", opts, async () => {
  const out = ["A1", "A2", "A3", "A4"].map((s) => [s, 5, 5, null]);
  const got = await show("aave-v3", [WETH, ...out]);
  assert.deepEqual(got.beside, Array(3).fill("without A1, A2 and 2 more"));
  assert.match(got.supplied, /A1, A2, A3 and A4, so the dollar total leaves them out/);
});

test("with no price read at all there is no dollar total", opts, async () => {
  const got = await show("aave-v3", [["WETH", 1000, 500, null]]);
  assert.deepEqual(got.beside, ["without WETH", "without WETH"]);
  assert.doesNotMatch(got.text, /\$/);
  assert.match(got.markdown, /- Supplied: — \(without WETH: no oracle price\)/);
});

test("Base's market reads as it did", opts, async () => {
  const got = await show("aave-v3-base", [WETH, ["OLD", 50, 0, null]]);
  assert.deepEqual(got.beside, []);
  assert.match(got.supplied, /over every reserve on the Pool.*no price for one reserve, so it adds \$0/s);
});

test("utilization is stated where both totals leave out the same reserves", opts, async () => {
  const usage = (g) => /Utili[sz]ation\s+(—|\d+%)/i.exec(g.text)?.[1];
  const whole = await show("aave-v3", [WETH, USDC]);
  assert.equal(usage(whole), "48%");
  const both = await show("aave-v3", [WETH, USDC, ["OLD", 50, 20, null]]);
  assert.equal(usage(both), "48%");
  assert.deepEqual(both.beside, ["without OLD", "without OLD", "without OLD"]);
  assert.match(both.markdown, /Utili[sz]ation: 48% \(without OLD\)/);
  // Left out of the supply alone, of the debt alone, and one of each under
  // one symbol.
  for (const old of [
    [[50, 0]],
    [[0, 20]],
    [
      [50, 0],
      [0, 20],
    ],
  ]) {
    const got = await show("aave-v3", [WETH, USDC, ...old.map((a) => ["OLD", ...a, null])]);
    assert.equal(usage(got), "—");
    assert.match(got.markdown, /Utili[sz]ation: — \(not stated: a reserve with no oracle price is left out of one/);
    assert.doesNotMatch(got.text, /share of the supply on loan/);
  }
});

test("utilization is not stated beside a side with no dollar total", opts, async () => {
  // Nothing priced is borrowed; then nothing priced is supplied.
  for (const rows of [
    [
      ["WETH", 1000, 0, 3000],
      ["OLD", 50, 20, null],
    ],
    [["OLD", 50, 20, null]],
  ]) {
    const got = await show("aave-v3", rows);
    assert.match(got.text, /Utili[sz]ation\s+—/i);
    assert.match(
      got.markdown,
      /Borrowed: — .*\n- Utili[sz]ation: — \(not stated: it needs a dollar total on both sides/,
    );
    assert.doesNotMatch(got.text, /share of the supply on loan/);
  }
  // Nothing is borrowed at all: that is 0%.
  const idle = await show("aave-v3", [["WETH", 1000, 0, 3000]]);
  assert.match(idle.text, /Utili[sz]ation\s+0%/i);
});

test("two reserves of one symbol are named once", opts, async () => {
  const got = await show("aave-v3", [WETH, ["OLD", 5, 0, null], ["OLD", 7, 0, null]]);
  assert.deepEqual(got.beside, ["without OLD"]);
  assert.match(got.supplied, /was read for OLD, so the dollar total leaves it out/);
});
