// Fluid and Morpho order their list by an amount only while it is filtered to
// one token's address on that side (ui-jobs 1318): the Sort menu, the headings,
// the address bar and the request agree, and a line in the menu says how.
// PICTURES=<folder> writes both menus at 390 and 1280.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, stylesheet } from "./dom-harness.mjs";

const a = (c) => `0x${c.repeat(40)}`;
const browser = await launch();
const opts = { skip: browser ? false : "Chromium does not start here" };
test.after(() => browser?.close());
const js = browser && (await bundle("one-token-sorts.dom.tsx"));
const css = browser && (await stylesheet(["../components", "../lib", "."]));
const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;

async function open(family, search, { width = 1280, down = false } = {}) {
  const { ctx, page } = await openPage(browser, { html, js, viewport: { width, height: 900 } });
  await page.evaluate((args) => window.probe.mount(...args), [family, search, down]);
  await settled(page);
  return { ctx, page };
}
const settled = async (page) => {
  let last = -1;
  for (;;) {
    await page.waitForTimeout(400);
    const n = await page.evaluate(() => window.probe.asked.length);
    if (n === last) return;
    last = n;
  }
};
/** The last page of positions asked for: its sort and order. */
const lastAsked = (page) =>
  page.evaluate(() => {
    const url = window.probe.asked.filter((u) => u.includes("/positions?")).at(-1);
    const q = new URLSearchParams(url.split("?")[1]);
    return [q.get("sortBy"), q.get("sortOrder")].join(" ");
  });
const asks = (page, sort) =>
  page.evaluate((s) => window.probe.asked.filter((u) => u.includes(`sortBy=${s}`)).length, sort);
const address = (page) => page.evaluate(() => decodeURIComponent(location.search));
async function menu(page) {
  await page.locator('[data-anatomy="N1.3"] button').first().click();
  await page.waitForSelector("[data-sort-option]");
  const read = await page.evaluate(() => ({
    sorts: [...document.querySelectorAll("[data-sort-option]")].map((e) => e.dataset.sortOption),
    note: document.querySelector("[data-sort-note]")?.textContent ?? null,
  }));
  await page.keyboard.press("Escape");
  return read;
}
/** The words of the headings that sort, once each: the table is drawn wide and
 *  for a phone. */
const headings = (page) =>
  page.evaluate(() => [
    ...new Set(
      [...document.querySelectorAll("thead th button")]
        .map((e) => e.textContent.replace(/[▲▼]/g, "").trim())
        .filter(Boolean),
    ),
  ]);

const NONE = "Filter to one token to sort by amount";
const FAMILIES = {
  fluid: {
    coll: "collateral",
    rest: "events",
    debtPick: "borrow=USDC",
    collPick: "supply=ETH",
    two: "borrow=USDC,USDT",
  },
  morpho: { coll: "coll", rest: "created", debtPick: "loan=USDT", collPick: "coll=WETH", two: "loan=USDT,USDC" },
};

for (const [family, f] of Object.entries(FAMILIES)) {
  test(
    `${family}: each amount is offered with one token on its side, and a line says what the rest wait for`,
    opts,
    async () => {
      for (const [search, amounts, note] of [
        ["", [], NONE],
        [f.two, [], NONE],
        [f.debtPick, ["debt"], "Filter to one collateral token to sort by collateral"],
        [f.collPick, [f.coll], "Filter to one debt token to sort by debt"],
        [`${f.debtPick}&${f.collPick}`, ["debt", f.coll], null],
      ]) {
        const { ctx, page } = await open(family, search);
        const m = await menu(page);
        assert.deepEqual(
          m.sorts.filter((s) => s === "debt" || s === f.coll),
          amounts,
          search,
        );
        assert.ok(m.sorts.includes("lastActivity") && m.sorts.includes(f.rest));
        assert.equal(m.note, note, search);
        await ctx.close();
      }
    },
  );

  test(`${family}: an old link's amount sort with no token opens by recent activity`, opts, async () => {
    for (const sort of ["debt", f.coll]) {
      const { ctx, page } = await open(family, `sortBy=${sort}&sortOrder=asc`);
      assert.equal(await lastAsked(page), "lastActivity desc");
      assert.equal(await asks(page, `${sort}&`), 0, "it is never asked for");
      assert.equal(await address(page), "");
      await ctx.close();
    }
  });

  test(
    `${family}: clearing the token returns the list to recent activity, and Back returns to the sort`,
    opts,
    async () => {
      const { ctx, page } = await open(family, `${f.debtPick}&sortBy=debt`);
      assert.equal(await lastAsked(page), "debt desc");
      const pill = page.locator('button[aria-label^="Remove"], button[aria-label^="Clear"]').first();
      await pill.click();
      await settled(page);
      assert.equal(await lastAsked(page), "lastActivity desc");
      assert.equal(await address(page), "");
      await page.goBack();
      await settled(page);
      const back = new URLSearchParams(await address(page));
      assert.deepEqual([back.get("sortBy"), `${[...back.keys()][0]}=${[...back.values()][0]}`], ["debt", f.debtPick]);
      assert.equal(await lastAsked(page), "debt desc");
      await ctx.close();
    },
  );

  test(`${family}: without the token list there is no amount sort and no line`, opts, async () => {
    const { ctx, page } = await open(family, "sortBy=debt", { down: true });
    const m = await menu(page);
    assert.ok(!m.sorts.includes("debt"));
    assert.equal(m.note, null);
    assert.equal(await lastAsked(page), "lastActivity desc");
    await ctx.close();
  });
}

for (const [family, f] of Object.entries(FAMILIES))
  test(`${family}: a heading sorts while the menu offers its sort, and the columns stay`, opts, async () => {
    const columns = [];
    for (const [search, sorting] of [
      ["", ["Last activity"]],
      [f.debtPick, ["Debt", "Last activity"]],
      [`${f.debtPick}&${f.collPick}`, ["Collateral", "Debt", "Last activity"]],
    ]) {
      const { ctx, page } = await open(family, search);
      assert.deepEqual(await headings(page), sorting, search);
      columns.push(await page.evaluate(() => document.querySelectorAll("thead th").length));
      await ctx.close();
    }
    assert.equal(new Set(columns).size, 1);
  });

test("fluid: a symbol two contracts share is two tokens", opts, async () => {
  const { ctx, page } = await open("fluid", "supply=DUP&sortBy=collateral");
  assert.equal(await lastAsked(page), "lastActivity desc");
  assert.equal((await menu(page)).note, NONE);
  await ctx.close();
});

test("morpho: contracts sharing a symbol are options of their own, and one of them is one token", opts, async () => {
  // The bare symbol is every contract on that side.
  const both = await open("morpho", "loan=USDC&sortBy=debt");
  assert.equal(await lastAsked(both.page), "lastActivity desc");
  assert.ok(
    await both.page.evaluate(
      (s) => window.probe.asked.some((u) => decodeURIComponent(u).includes(s)),
      `loan=${a("1")},${a("2")}`,
    ),
  );
  await both.ctx.close();
  const one = await open("morpho", `loan=${a("1")}&sortBy=debt`);
  assert.equal(await lastAsked(one.page), "debt desc");
  assert.ok(
    await one.page.evaluate(
      (s) => window.probe.asked.some((u) => decodeURIComponent(u).includes(s)),
      `loan=${a("1")}&`,
    ),
  );
  assert.match(await one.page.evaluate(() => document.body.innerText), /USDC 0x1111…1111/);
  await one.ctx.close();
});

test(
  "both menus' pictures",
  { skip: browser && process.env.PICTURES ? false : "asked for with PICTURES" },
  async () => {
    for (const [family, f] of Object.entries(FAMILIES))
      for (const width of [390, 1280])
        for (const [state, search] of [
          ["no-token", ""],
          ["one-token", f.debtPick],
        ]) {
          const { ctx, page } = await open(family, search, { width });
          await page.locator('[data-anatomy="N1.3"] button').first().click();
          await page.waitForSelector("[data-sort-option]");
          await page.waitForTimeout(500);
          await page.screenshot({ path: `${process.env.PICTURES}/${family}-${state}-${width}.png` });
          await ctx.close();
        }
  },
);
