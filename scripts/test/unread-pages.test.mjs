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
async function read(family, how, more = {}) {
  const { ctx, page } = await openPage(browser, { html: shell(css), js, viewport: { width: 1440, height: 950 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.evaluate(([f, r, m]) => window.t.mount(f, r, m), [family, how, more]);
  const said = [];
  const top = await page.locator("[data-first-view-stack]").first().textContent();
  // A later event is said in the overview, a plain refusal by the account's notice.
  const notice = await page.locator("[data-spark-account-notice], [data-first-view-notice]").allTextContents();
  const tab = async (name) => {
    await page.getByRole("tab", { name, exact: true }).first().click();
    said.push(await page.evaluate(() => window.t.text()));
  };
  await tab("Chart");
  const tags = page.locator("[data-value-readout]");
  await tags.first().waitFor({ state: "visible", timeout: 20_000 });
  const shown = await tags.allTextContents();
  // Each side's tag: its middle, from the value pane's top (0) to its foot (1).
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[data-flow-scale-labels="value"] > div')].every(
      (e) => e.style.visibility !== "hidden",
    ),
  );
  const { heights, dots } = await page.evaluate(() => {
    const pane = document.querySelector('[data-flow-scale-labels="value"]').getBoundingClientRect().top;
    const at = (e) => e.getBoundingClientRect();
    // The chart's first canvas is the value pane's, whose height the card sets.
    const tall = at(document.querySelector("[data-flow-lw-box] canvas")).height;
    return {
      dots: window.t.dots(),
      heights: Object.fromEntries(
        [...document.querySelectorAll("[data-flow-scale-label]")]
          .filter((e) => ["collateral", "debt"].includes(e.dataset.flowScaleLabel))
          .map((e) => [
            e.dataset.flowScaleLabel,
            getComputedStyle(e).visibility === "hidden" ? null : (at(e).top + at(e).height / 2 - pane) / tall,
          ]),
      ),
    };
  });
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
  return { top, notice, tags: shown, heights, dots, receipts, markdown, all: [...said, ...receipts, markdown] };
}
const HUE = { collateral: "#3b82f6", debt: "#4ade80" };
/** A side with no figure draws no dot, and its tag stands at its last one:
 *  about level with `near`, the same page's tag where the read answered (an
 *  older last figure sits a little apart from today's). */
const placed = (p, near) => {
  for (const [i, side] of ["collateral", "debt"].entries()) {
    const none = p.tags[i].endsWith("—");
    assert.equal(p.dots.includes(HUE[side]), !none, `${side} reads "${p.tags[i]}"; dots ${p.dots}`);
    const off = Math.abs(p.heights[side] - near.heights[side]);
    assert.ok(off < 0.12, `${side}'s tag is ${off.toFixed(2)} of the pane from its last figure`);
  }
};
const noNaN = (all) => {
  for (const t of all)
    assert.equal(/NaN|Infinity/.exec(t)?.index ?? null, null, t.match(/.{0,60}(NaN|Infinity).{0,60}/)?.[0]);
};

/** The line an event's page draws for an event it does not hold. */
async function notHeld(family, how) {
  const { ctx, page } = await openPage(browser, { html: shell(css), js, viewport: { width: 1440, height: 950 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.evaluate(([f, l]) => window.t.mount(f, "read", l), [family, how]);
  const line = await page.locator("[data-event-not-found]").textContent({ timeout: 20_000 });
  await ctx.close();
  assert.deepEqual(errors, []);
  return line;
}

test("an event page says the event is not among those loaded only where the history is too long", opts, async () => {
  const eventId = `supply:0x${"ab".repeat(32)}:1`;
  for (const family of ["aave-v3", "spark", "compound-v2"]) {
    const line = await notHeld(family, { tooLong: true, eventId });
    assert.match(line, /^This account has too many events to load in full, and this event isn’t among those loaded\./);
    assert.match(line, /View the transaction on/);
    const plain = await notHeld(family, { eventId });
    assert.match(plain, /^This event isn’t among the events Rails has served for this position\./);
  }
});

test("Morpho, its live read refused: the collateral has no figure, and its receipt says why", opts, async () => {
  const p = await read("morpho", "refused");
  noNaN(p.all);
  placed(p, await read("morpho", "read"));
  assert.match(p.tags[0], /^Collateral —$/);
  assert.match(p.tags[1], /^Debt 15K USDC$/);
  assert.ok(
    p.receipts.some((r) => /No USDC figure: wstETH's current price was not read\./.test(r)),
    "no receipt says the current price was not read",
  );
});

test("a side with no figure on its line: no dot, its tag at the pane's top", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(css), js, viewport: { width: 800, height: 400 } });
  assert.deepEqual(await page.evaluate(() => window.t.mark()), { heights: [0, 40, 40], drawn: ["shown"] });
  await ctx.close();
});

test("the zeros before a side holds anything are not its last figure", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(css), js, viewport: { width: 800, height: 400 } });
  const last = (debt) => page.evaluate((d) => window.t.last(d), debt);
  assert.equal(await last([0, 0, null]), null);
  assert.equal(await last([0, null, 0, null]), null);
  assert.equal(await last([0, 8, null]), 8);
  assert.equal(await last([8, 0, null]), 0);
  await ctx.close();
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
      placed(p, how === "read" ? p : await read(family, "read"));
      const none = { "compound-v2 refused": [true, true], "compound-v2 balance": [true, false] }[`${family} ${how}`];
      assert.deepEqual(
        p.tags.map((t) => t.endsWith("—")),
        none ?? [false, false],
      );
    },
  );

test(
  "SparkLend, a borrow after the index row and the Pool refused: the page says its balances leave it out",
  opts,
  async () => {
    const p = await read("spark", "refused", { behind: true });
    noNaN(p.all);
    const said =
      /account's events up to block [\d,]+\. It has a later one, at block 26,542,510, and the Pool was not read, so what it holds and owes may differ/;
    assert.equal(p.notice.length, 1);
    assert.match(p.notice[0], said);
    assert.match(p.markdown, said);
    assert.equal(p.markdown.split("a later one").length, 2);
    // With no later event the plain words stand.
    const level = await read("spark", "refused");
    assert.deepEqual(level.notice, ["The account was not read from the Pool. Reload to try again."]);
    assert.doesNotMatch(level.markdown, /a later one/);
  },
);

test("SparkLend, the same borrow and the Pool read: the debt is the Pool's, the borrow in it", opts, async () => {
  const p = await read("spark", "read", { behind: true });
  assert.match(p.top, /84\.9K|84,860|85K/, p.top);
  assert.match(p.markdown, /\*\*Debt:\*\* 84,860[\d.]* USDS/);
  assert.doesNotMatch(p.markdown, /a later one/);
  assert.ok(p.receipts.some((r) => /What this wallet owes, as the reserve's variable debt token gives it/.test(r)));
});
