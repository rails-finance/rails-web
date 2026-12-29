// A market's total that leaves out a reserve with no oracle price names it
// beside the figure, in the receipt and in the export, on Ethereum's Aave V3
// and SparkLend (lib/aave-family/product.tsx, lib/shared/aave-market-view.ts),
// Dolomite (lib/dolomite/product.tsx), Compound V2 and Moonwell
// (lib/comptroller/product.tsx).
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
    const got = await show(market, [WETH, USDC, ["OLD", 50, 0, null, "zero"]]);
    // OLD is supplied and not borrowed, so the borrowed total is whole.
    assert.deepEqual(got.beside, ["without OLD"]);
    assert.match(got.text, /\$4\.0M/);
    assert.match(
      got.markdown,
      /- Supplied: \$4\.0M, without 1 reserve whose oracle price is 0 \(OLD\)\n- Borrowed: \$1\.9M\n/,
    );
    assert.match(got.supplied, /over each reserve with an oracle price, of its supplied/);
    assert.match(got.supplied, /The dollar total leaves out 1 reserve whose oracle price is 0 \(OLD\)\./);
    assert.doesNotMatch(got.supplied, /every reserve/);
    assert.match(got.borrowed, /over every reserve on the Pool/);
  });

test("a market whose reserves all have a price says nothing more", opts, async () => {
  // A reserve with nothing in it leaves nothing out.
  const got = await show("aave-v3", [WETH, USDC, ["EMPTY", 0, 0, null]]);
  assert.deepEqual(got.beside, []);
  assert.match(got.supplied, /over every reserve on the Pool/);
  assert.doesNotMatch(got.supplied + got.text, /leaves out/);
});

test("more than three are counted beside the figure and named in the receipt", opts, async () => {
  const out = ["A1", "A2", "A3", "A4"].map((s) => [s, 5, 5, null]);
  const got = await show("aave-v3", [WETH, ...out]);
  assert.deepEqual(got.beside, Array(3).fill("without A1, A2 and 2 more"));
  assert.match(got.supplied, /leaves out 4 reserves with no usable oracle price \(A1, A2, A3 and A4\)\./);
});

test("with no price read at all there is no dollar total", opts, async () => {
  const got = await show("aave-v3", [["WETH", 1000, 500, null, "unread"]]);
  assert.deepEqual(got.beside, ["without WETH", "without WETH"]);
  assert.doesNotMatch(got.text, /\$/);
  assert.match(got.markdown, /- Supplied: —, without 1 reserve whose oracle price was not read \(WETH\)/);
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
    assert.match(
      got.markdown,
      /Utili[sz]ation: — \(not stated: a reserve with no usable oracle price is left out of one/,
    );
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
      /Borrowed: —.*\n- Utili[sz]ation: — \(not stated: it needs a dollar total on both sides/,
    );
    assert.doesNotMatch(got.text, /share of the supply on loan/);
  }
  // Nothing is borrowed at all: that is 0%.
  const idle = await show("aave-v3", [["WETH", 1000, 0, 3000]]);
  assert.match(idle.text, /Utili[sz]ation\s+0%/i);
});

test("a price of 0 and one that was not read are counted apart", opts, async () => {
  const got = await show("aave-v3", [
    WETH,
    ["A", 7, 7, null, "zero"],
    ["B", 6, 0, null, "unread"],
    ["C", 5, 0, null, "zero"],
  ]);
  const words = "2 reserves whose oracle price is 0 (A and C) and 1 whose oracle price was not read (B)";
  assert.ok(got.supplied.includes(`The dollar total leaves out ${words}.`));
  assert.ok(got.markdown.includes(`, without ${words}\n`));
  assert.match(got.borrowed, /leaves out 1 reserve whose oracle price is 0 \(A\)\./);
});

test("two reserves of one symbol are both counted and named once", opts, async () => {
  const got = await show("aave-v3", [WETH, ["OLD", 5, 0, null], ["OLD", 7, 0, null]]);
  assert.deepEqual(got.beside, ["without OLD"]);
  assert.match(got.supplied, /leaves out 2 reserves with no usable oracle price \(OLD\)\./);
});

const showPool = async (family, rows, out = []) => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const said = await page.evaluate(([f, r, o]) => window.t.mountPool(f, r, o), [family, rows, out]);
  await page.getByText("Supplied").first().waitFor();
  const beside = await page.$$eval("[data-total-unpriced]", (a) => a.map((e) => e.textContent));
  const text = await page.evaluate(() => document.body.innerText);
  await ctx.close();
  return { ...said, beside, text };
};
const said = (got, label) => new RegExp(`- ${label}: (.*)`).exec(got.markdown)[1];

for (const [family, supplied, borrowed] of [
  ["dolomite", "$4,000,000", "$1,900,000"],
  ["compound-v2", "$4.0M", "$1.9M"],
  ["moonwell", "$4.0M", "$1.9M"],
]) {
  const usage = "Utili[sz]ation";

  test(`${family}: a total names the market it leaves out, and a whole one says nothing more`, opts, async () => {
    const whole = await showPool(family, [WETH, USDC, ["EMPTY", 0, 0, null]]);
    assert.deepEqual(
      [whole.beside, said(whole, "Supplied"), said(whole, usage)],
      [[], supplied, whole.markdown.match(/tion: (4\S+)/)[1]],
    );
    assert.match(whole.receipt, /every market\b/);
    assert.doesNotMatch(whole.receipt + whole.text + whole.tips, /leaves? out|left out/);

    const both = await showPool(
      family,
      [WETH, USDC, ["OLD", 50, 20, null, "zero"]],
      [{ key: "2", symbol: "OLD", why: "zero" }],
    );
    assert.deepEqual(both.beside, Array(3).fill("without OLD"));
    assert.deepEqual(
      [said(both, "Supplied"), said(both, "Borrowed")],
      [supplied, borrowed].map((x) => `${x}, without 1 market whose oracle price is 0 (OLD)`),
    );
    assert.equal(said(both, usage), `${said(whole, usage)} (without OLD)`);
    const words = "The dollar total leaves out 1 market whose oracle price is 0 (OLD).";
    assert.ok(
      both.text.includes(words) &&
        both.receipt.endsWith(words) &&
        both.tips.filter((t) => t.includes(words)).length === 3,
    );
    assert.match(both.receipt, /each market with an oracle price/);
  });

  test(`${family}: a price of 0 and one that was not read are counted apart`, opts, async () => {
    const got = await showPool(family, [
      WETH,
      ["A", 5, 5, null, "zero"],
      ["C", 5, 5, null, "unread"],
      ["B", 5, 5, null, "zero"],
    ]);
    const words = "2 markets whose oracle price is 0 (A and B) and 1 whose oracle price was not read (C)";
    assert.ok(got.text.includes(`The dollar total leaves out ${words}.`));
    assert.ok(said(got, "Supplied").endsWith(`, without ${words}`));
    assert.equal(got.tips.filter((t) => t.includes(words)).length, 3);
  });

  test(`${family}: utilization is not stated where the two totals leave out different markets`, opts, async () => {
    const got = await showPool(family, [WETH, USDC, ["OLD", 50, 0, null]]);
    assert.deepEqual(got.beside, ["without OLD"]);
    assert.equal(said(got, "Borrowed"), borrowed);
    assert.equal(
      said(got, usage),
      "— (not stated: a market with no usable oracle price is left out of one of the two totals and not the other)",
    );
    assert.doesNotMatch(got.text, /share of the supply on loan/);
  });

  test(`${family}: with nothing priced there is no dollar total`, opts, async () => {
    const got = await showPool(family, [["WETH", 1000, 500, null, "unread"]]);
    assert.doesNotMatch(got.text, /\$/);
    assert.deepEqual(
      [said(got, "Supplied"), said(got, usage)],
      [
        "—, without 1 market whose oracle price was not read (WETH)",
        "— (not stated: it needs a dollar total on both sides)",
      ],
    );
  });

  test(`${family}: an amount that was not read leaves no total, and is not put down to a price`, opts, async () => {
    const got = await showPool(family, [WETH, ["USDC", null, 5, 1], ["OLD", 50, 20, null]]);
    assert.equal(said(got, "Supplied"), "—");
    assert.equal(said(got, usage), "—");
    assert.deepEqual(got.beside, ["without OLD"], "the borrowed total names it");
    // One with neither read may hold something, so it is named.
    const unread = await showPool(family, [WETH, ["OLD", null, 0, null]]);
    assert.deepEqual(unread.beside, ["without OLD"]);
  });
}

test("Moonwell's page on Base reads as it did", opts, async () => {
  const got = await showPool("moonwell-base", [WETH, ["OLD", 50, 0, null]]);
  assert.deepEqual(got.beside, []);
  assert.deepEqual([said(got, "Supplied"), said(got, "Utilization")], ["$3.0M", "50%"]);
  assert.match(got.receipt, /every priced market .*A market the oracle prices at zero is left out of the sum/);
});
