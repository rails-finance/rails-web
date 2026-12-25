// The saved position pages of Morpho, Compound V2 and SparkLend with their live
// read refused, and Compound V2's with one balance not read: a figure with no
// value reads "—" on the chart's tag, and "NaN" stands nowhere in the page's
// text, its receipts or its Markdown.
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { formatFlowToken, formatFlowUsd, spokenUsd } = await import("../../lib/shared/flows-timeline.ts");

const USDC = { symbol: "USDC", scale: 2 };

test('a chart tag\'s value that is not a number reads "—", in dollars and in a token', () => {
  for (const v of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.deepEqual(
      [formatFlowUsd(v), formatFlowUsd(v, USDC), formatFlowToken(v, USDC, false)],
      ["—", "—", "—"],
      String(v),
    );
    assert.deepEqual([spokenUsd(v), spokenUsd(v, USDC)], ["no figure", "no figure"], String(v));
  }
  assert.deepEqual([formatFlowUsd(0, USDC), formatFlowUsd(1_500_000, USDC)], ["0 USDC", "15K USDC"]);
});

const browser = await launch();
const js = browser ? await bundle("unread-pages.dom.tsx") : null;
const css = browser ? await stylesheet(["../components", "../app", "../lib"]) : "";
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

/** The page's tags, and all it says: each tab's text, the receipts, the Markdown. */
async function read(family, how) {
  const { ctx, page } = await openPage(browser, { html: shell(css), js, viewport: { width: 1440, height: 950 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.evaluate(([f, r]) => window.t.mount(f, r), [family, how]);
  const said = [];
  const tab = async (name) => {
    await page.getByRole("tab", { name, exact: true }).first().click();
    said.push(await page.evaluate(() => window.t.text()));
  };
  await tab("Chart");
  const tags = page.locator("[data-value-readout]");
  await tags.first().waitFor({ state: "visible", timeout: 20_000 });
  const shown = await tags.allTextContents();
  said.push(await page.evaluate(() => window.t.text()));
  const receipts = await page.evaluate(() => window.t.receipts());
  await tab("Figures");
  receipts.push(...(await page.evaluate(() => window.t.receipts())));
  await page.locator("#menu button").first().click();
  await page.getByText(/^Copy (position|account|loan|market)$/).click();
  const [markdown] = await page.evaluate(() => window.t.copied());
  await ctx.close();
  assert.deepEqual(errors, []);
  assert.ok(receipts.length > 10, `${receipts.length} receipts`);
  assert.ok(markdown.length > 500, `${markdown.length} characters of Markdown`);
  return { tags: shown, receipts, markdown, all: [...said, ...receipts, markdown] };
}
const noNaN = (all) => {
  for (const t of all)
    assert.equal(/NaN|Infinity/.exec(t)?.index ?? null, null, t.match(/.{0,60}(NaN|Infinity).{0,60}/)?.[0]);
};

test("Morpho, its live read refused: the collateral has no figure, and its receipt says why", opts, async () => {
  const p = await read("morpho", "refused");
  noNaN(p.all);
  assert.match(p.tags[0], /^Collateral —$/);
  assert.match(p.tags[1], /^Debt 15K USDC$/);
  assert.ok(
    p.receipts.some((r) => /No USDC figure: wstETH's current price was not read\./.test(r)),
    "no receipt says the current price was not read",
  );
});

for (const [family, how] of [
  ["morpho", "read"],
  ["compound-v2", "refused"],
  ["compound-v2", "balance"],
  ["spark", "refused"],
])
  test(
    `${family}, ${{ read: "read whole", refused: "its live read refused", balance: "one balance not read" }[how]}: no NaN`,
    opts,
    async () => {
      const p = await read(family, how);
      noNaN(p.all);
      if (how === "balance") assert.match(p.tags[0], /—$/);
      else assert.ok(p.tags.length > 0);
    },
  );
