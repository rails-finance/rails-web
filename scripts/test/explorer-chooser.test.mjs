// The site menu's row for the protocol being read (components/nav/explorer-chooser.tsx, ui-jobs 1237): a link to the
// protocol's first page from every other page of it, a filtered listing included, and inactive on that page.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("explorer-chooser.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

const WALLET = "0x1111111111111111111111111111111111111111";

async function open(viewport) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport });
  /** The marked rows with the menu open at `path`, and where the focus is. */
  const at = async (path) => {
    await page.evaluate((p) => {
      window.t.close();
      window.t.at(p);
      window.t.open();
    }, path);
    await page.waitForTimeout(60);
    return page.evaluate(() =>
      [...document.querySelectorAll("[data-switcher-explorer][aria-current]")].map((a) => ({
        href: a.getAttribute("href"),
        current: a.getAttribute("aria-current"),
        pressed: !a.classList.contains("pointer-events-none"),
        strong: a.classList.contains("text-foreground") && a.classList.contains("font-semibold"),
        focused: document.activeElement === a,
      })),
    );
  };
  return { ctx, page, at };
}
const link = (href) => [{ href, current: "true", pressed: true, strong: true, focused: true }];
const still = (href) => [{ href, current: "page", pressed: false, strong: false, focused: true }];

for (const [size, viewport] of [
  ["desktop", { width: 1280, height: 900 }],
  ["phone", { width: 390, height: 844 }],
])
  test(`${size}: a link from anywhere in the protocol but its listing`, opts, async () => {
    const { ctx, at } = await open(viewport);
    for (const path of [
      "",
      `/${WALLET}`,
      `/${WALLET}/event/1-0`,
      "/assets",
      "/info",
      "/markets",
      `/vaults/0x1/${WALLET}`,
    ])
      assert.deepEqual(
        await at(`/ethereum/aave-v3${path}`),
        path ? link("/ethereum/aave-v3") : still("/ethereum/aave-v3"),
        path,
      );
    for (const search of [`?q=${WALLET}`, "?page=2", "?status=closed"])
      assert.deepEqual(await at(`/ethereum/aave-v3${search}`), link("/ethereum/aave-v3"), search);
    await ctx.close();
  });

test("a protocol whose first page is no listing: its row goes where it goes from any page", opts, async () => {
  const { ctx, at } = await open();
  for (const href of ["/ethereum/uniswap-v3", "/ethereum/uniswap-v4", "/ethereum/balancer-v3", "/ethereum/cow"]) {
    assert.deepEqual(await at(href), still(href));
    assert.deepEqual(await at(`${href}/${WALLET}`), link(href));
  }
  // Their own route opens on a sub-page.
  for (const [href, first] of [
    ["/ethereum/yearn", "/vaults"],
    ["/ethereum/pendle", "/markets"],
  ]) {
    assert.deepEqual(await at(`${href}${first}`), still(href));
    assert.deepEqual(await at(`${href}${first}?q=usdc`), link(href));
    assert.deepEqual(await at(`${href}/assets`), link(href));
  }
  await ctx.close();
});

test("a page outside the protocols marks none, and the focus opens on the first row", opts, async () => {
  const { ctx, page, at } = await open();
  assert.deepEqual(await at("/protocols"), []);
  assert.ok(await page.evaluate(() => document.activeElement === document.querySelector("[data-switcher-explorer]")));
  await ctx.close();
});

test("a press on the row closes the menu", opts, async () => {
  const { ctx, page, at } = await open();
  await at(`/ethereum/aave-v3/${WALLET}`);
  await page.evaluate(() => document.addEventListener("click", (e) => e.preventDefault(), true));
  await page.locator('[data-switcher-explorer][aria-current="true"]').click();
  assert.equal(await page.getAttribute("[data-search-launcher-panel]", "aria-hidden"), "true");
  await ctx.close();
});

test("a filtered listing reads its plain address once the link lands on it", opts, async () => {
  const { ctx, page, at } = await open();
  const read = () => page.locator("output").textContent();
  await at("/ethereum/aave-v3?status=closed");
  assert.equal(await read(), "status=closed");
  await at("/ethereum/aave-v3");
  assert.equal(await read(), "");
  await ctx.close();
});
