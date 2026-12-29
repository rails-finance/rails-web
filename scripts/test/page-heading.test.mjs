// The heading every explorer page but a position's draws (ui-jobs 1285): the
// protocol's name and chain, the open section under them, and the explorer's
// pages in a panel the name opens, on a page of each kind and on a paused
// chain's; and a table row's border, drawn for a key's focus and not for a
// touch. Skipped without a launchable Chromium, a failure with
// REQUIRE_BROWSER=1.
// Run: npm test
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const browser = await launch();
const skip = browser ? false : "no launchable Chromium";
after(() => browser?.close());
const [js, css] = browser
  ? await Promise.all([
      bundle("page-heading.dom.tsx"),
      stylesheet(["../components/shared/*.tsx", "../lib/shared/ui-grammar.ts"]),
    ])
  : [];
const PHONE = { width: 390, height: 844 };
const WIDE = { width: 1280, height: 860 };
const MENU = '[role="menu"][data-sections-menu]';

async function on(name, viewport, run) {
  const { ctx, page } = await openPage(browser, { html: shell(css), js, viewport, hasTouch: viewport === PHONE });
  try {
    await page.evaluate((n) => window.probe.render(n), name);
    await run(page);
  } finally {
    await ctx.close();
  }
}

const read = (page) =>
  page.evaluate(() => {
    const text = (e) => e?.textContent.replace(/\s+/g, " ").trim() ?? null;
    const head = document.querySelector("[data-protocol-heading]");
    const name = head.querySelector("[data-rail-identity]");
    return {
      name: text(name.querySelector("[data-sections-trigger], a")).replace(/: its pages$/, ""),
      opens: name.querySelector("[data-sections-trigger]") != null,
      chain: head.querySelector("[data-chain-label]").getAttribute("aria-label"),
      line: text(head.querySelector("[data-position-heading]")),
      pages: [...head.querySelectorAll("[data-sections-menu] a:not([data-sections-chain])")].map(text),
      chains: [...head.querySelectorAll("[data-sections-chain]")].map(text),
      current: text(head.querySelector("[data-sections-menu] a[aria-current='page']")),
      h1: [...document.querySelectorAll("h1")].map((e) => [text(e), e.classList.contains("sr-only")]),
      wide: document.documentElement.scrollWidth > window.innerWidth,
    };
  });

const FLUID = ["Positions", "Vaults", "About"];
const KINDS = {
  listing: { name: "Fluid", line: "Positions2 min", pages: FLUID, current: "Positions", h1: ["Fluid Positions", true] },
  vaults: { name: "Fluid", line: "Vaults", pages: FLUID, current: "Vaults", h1: ["Vaults", true] },
  vault: { name: "Fluid", line: "Vaults", pages: FLUID, current: "Vaults", h1: ["ETH / USDC", false] },
  info: { name: "Fluid", line: "About", pages: FLUID, current: "About", h1: ["About this explorer", true] },
  assets: { name: "Aave V3", line: "Assets", current: "Assets", h1: ["Aave V3 assets", true] },
  branches: { name: "Liquity V2", current: "Branches", h1: ["Branches & how redemption reaches them", true] },
  unread: { name: "Liquity V2", line: "Branches", h1: ["Branches", true] },
  noSection: { name: "Polaris", line: "Testnet2 min", h1: ["Another page", true] },
  testnet: { name: "Polaris", line: "PositionsTestnet", h1: ["Polaris positions", true] },
};
for (const [kind, want] of Object.entries(KINDS))
  test(`${kind}: the protocol, the section under it, and one h1`, { skip }, async () => {
    for (const size of [PHONE, WIDE])
      await on(kind, size, async (page) => {
        const got = await read(page);
        assert.deepEqual(got.h1, [want.h1]);
        assert.equal(got.opens, true);
        assert.equal(got.wide, false);
        for (const k of ["name", "line", "pages", "current"]) if (want[k]) assert.deepEqual(got[k], want[k], k);
      });
  });

test("a section read at a block says which; one with no answer says none", { skip }, async () => {
  await on("branches", PHONE, async (page) => {
    assert.match((await read(page)).line, /^Branches.*26,000,000/);
    assert.equal(await page.locator("[data-position-heading] a[href*='/block/26000000']").count(), 1);
  });
  await on("unread", PHONE, async (page) =>
    assert.equal(await page.locator("[data-position-heading] a[href*='/block/']").count(), 0),
  );
});

test("an explorer with one page has a link and nothing to open", { skip }, async () => {
  await on("onePage", PHONE, async (page) => {
    const got = await read(page);
    assert.deepEqual([got.name, got.opens, got.pages], ["Lido", false, []]);
    assert.equal(await page.locator("[data-rail-identity] > a[href='/ethereum/lido']").count(), 1);
    assert.equal(await page.locator("[data-rail-identity] .lucide-chevron-down").count(), 0);
  });
});

test("a paused chain's page still draws its heading", { skip }, async () => {
  for (const [kind, chain, section] of [
    ["base", "Base", "Positions"],
    ["arbitrum", "Arbitrum", "About"],
  ])
    await on(kind, PHONE, async (page) => {
      const got = await read(page);
      assert.deepEqual([got.name, got.chain, got.current], ["Aave V3", chain, section]);
      assert.equal(got.h1.length, 1);
      await page.locator("[data-sections-trigger]").tap();
      await page.locator(MENU).waitFor();
    });
});

test("a press opens the pages and a press elsewhere closes them", { skip }, async () => {
  await on("listing", WIDE, async (page) => {
    const trigger = page.locator("[data-sections-trigger]");
    await trigger.click();
    await page.locator(MENU).waitFor();
    assert.equal(await trigger.getAttribute("aria-expanded"), "true");
    assert.deepEqual(await page.locator(`${MENU} a`).allTextContents(), FLUID);
    await page.mouse.click(600, 700);
    await page.locator(MENU).waitFor({ state: "detached" });
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    await trigger.click();
    // The row's address, with the move to it held back.
    await page.evaluate(() =>
      document.addEventListener(
        "click",
        (e) => {
          e.preventDefault();
          window.pressed = e.target.closest("a")?.getAttribute("href");
        },
        true,
      ),
    );
    await page.locator(`${MENU} a`, { hasText: "Vaults" }).click();
    assert.equal(await page.evaluate(() => window.pressed), "/ethereum/fluid/vaults");
    await page.locator(MENU).waitFor({ state: "detached" });
  });
});

test("the keys: Enter opens on the first page, the arrows move, Escape closes and returns", { skip }, async () => {
  await on("vaults", WIDE, async (page) => {
    const at = () => page.evaluate(() => document.activeElement?.textContent);
    await page.locator("[data-sections-trigger]").focus();
    await page.keyboard.press("Enter");
    await page.locator(`${MENU} a:focus`).waitFor();
    assert.equal(await at(), "Positions");
    await page.keyboard.press("ArrowDown");
    assert.equal(await at(), "Vaults");
    await page.keyboard.press("End");
    assert.equal(await at(), "About");
    await page.keyboard.press("Escape");
    await page.locator(MENU).waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => document.activeElement.hasAttribute("data-sections-trigger")), true);
  });
});

test("a phone's Back closes the pages and stays where the reader was", { skip }, async () => {
  await on("listing", PHONE, async (page) => {
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
    await page.waitForTimeout(200);
    await page.locator("[data-sections-trigger]").tap();
    await page.locator(MENU).waitFor();
    await page.waitForTimeout(400);
    const from = await page.evaluate(() => Math.round(scrollY));
    assert.ok(from > 0);
    await page.goBack();
    await page.locator(MENU).waitFor({ state: "detached" });
    assert.equal(page.url(), "http://dom.test/");
    assert.equal(await page.evaluate(() => Math.round(scrollY)), from);
  });
});

test("a table row takes the blue border from a key's focus and not from a touch", { skip }, async () => {
  const ctx = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.setContent(shell(css).replace('<script src="/bundle.js"></script>', ""));
  await page.addScriptTag({ content: js });
  await page.evaluate(() => {
    window.probe.render("rows");
    document.addEventListener("click", (e) => e.preventDefault(), true);
  });
  const border = () =>
    page.evaluate(() => {
      const s = getComputedStyle(document.querySelector("#two > td"), "::after");
      return s.borderTopColor;
    });
  const rest = await border();
  await page.locator("#two-link").tap();
  assert.equal(await page.evaluate(() => document.activeElement.id), "two-link");
  await page.waitForTimeout(300);
  assert.equal(await border(), rest);
  await page.locator("#one-link").focus();
  await page.keyboard.press("Tab");
  await page.waitForTimeout(300);
  assert.notEqual(await border(), rest);
  await ctx.close();
});
