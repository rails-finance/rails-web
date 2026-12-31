// The wallet page's Trades row (wallet-view.tsx, `Trades`; ui-jobs 1363): its lead
// is plain, since the protocol's tint marks a position; on a phone nothing is drawn
// over its words, and a tap anywhere on the card opens the wallet's CoW page. The
// page is drawn from its saved sample with the app's stylesheet, in Chromium and
// WebKit (dom-harness.mjs); skipped where neither starts, a failure with
// REQUIRE_BROWSER=1.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [chromium, webkit] = await Promise.all([launch("chromium"), launch("webkit")]);
const some = chromium ?? webkit;
const js = some ? await bundle("wallet-bare-panel.dom.tsx") : null;
const html = some
  ? shell(await stylesheet(["../components", "../app", "../lib"])).replace(
      "<head>",
      '<head><meta name="viewport" content="width=device-width">',
    )
  : null;
after(() => Promise.all([chromium?.close(), webkit?.close()]));

const HREF = `/ethereum/cow/0x${"2".repeat(40)}`;

const open = async (browser, width) => {
  const { ctx, page } = await openPage(browser, {
    html,
    js,
    json: {},
    viewport: { width, height: 900 },
    hasTouch: width < 640,
  });
  page.setDefaultTimeout(8000);
  await page.evaluate(() => window.probe.page("trades", { wallet: "2" }));
  await page.locator("[data-wallet-trades-row=cow]").waitFor();
  // A link's press, kept before the router hears it.
  await page.evaluate(() => {
    window.opened = [];
    document.addEventListener(
      "click",
      (e) => {
        const link = e.target.closest("a");
        if (!link) return;
        e.preventDefault();
        e.stopPropagation();
        window.opened.push(link.getAttribute("href"));
      },
      true,
    );
  });
  return { page, done: () => ctx.close() };
};

for (const [name, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const opts = { skip: browser ? false : "the browser did not start" };

  test(`${name}: the Trades row's lead is plain on a phone and on a wide screen`, opts, async () => {
    for (const width of [390, 1280]) {
      const { page, done } = await open(browser, width);
      const row = page.locator("[data-wallet-trades-row=cow]");
      const drawn = await row.evaluate((tr) => {
        const shown = (el) => Boolean(el) && el.getClientRects().length > 0;
        // The words alone: the link's cover and a figure's receipt box start before them.
        const wordsLeft = (cell) => {
          const words = document.createRange();
          words.selectNodeContents(document.createTreeWalker(cell, NodeFilter.SHOW_TEXT).nextNode());
          return words.getBoundingClientRect().left;
        };
        const [lead, name, count] = tr.children;
        const mark = name.querySelector(".dt-lead-mark");
        return {
          card: getComputedStyle(tr).display !== "table-row",
          tinted: tr.querySelectorAll("[data-closed-zone]").length,
          lead: shown(lead),
          leadPlain: lead.hasAttribute("data-lead-plain"),
          mark: shown(mark),
          count: count.textContent,
          lefts: [mark.getBoundingClientRect().left, wordsLeft(count)].map(Math.round),
          link: tr.querySelector("[data-row-link]").getAttribute("aria-label"),
        };
      });
      const phone = width === 390;
      assert.equal(drawn.card, phone);
      assert.equal(drawn.tinted, 0, `${width}: no tint`);
      assert.equal(drawn.leadPlain, true);
      assert.equal(drawn.lead, !phone, `${width}: the lead cell`);
      assert.equal(drawn.mark, phone, `${width}: the marks on the card's first line`);
      assert.equal(drawn.count, "17,287 trades");
      if (phone) assert.equal(drawn.lefts[0], drawn.lefts[1], "the marks and the count start at one edge");
      assert.equal(drawn.link, "CoW Protocol on Ethereum, 17,287 trades");
      await done();
    }
  });

  test(`${name}: on a phone, a tap anywhere on the Trades row opens the wallet's CoW page`, opts, async () => {
    const { page, done } = await open(browser, 390);
    const row = page.locator("[data-wallet-trades-row=cow]");
    await row.scrollIntoViewIfNeeded();
    const missed = await row.evaluate((tr, href) => {
      const r = tr.getBoundingClientRect();
      const out = [];
      // The hairline under the card is its border.
      for (let y = r.top + 0.5; y < r.top + tr.clientHeight; y += 2)
        for (let x = r.left + 0.5; x < r.right; x += 2) {
          const el = document.elementFromPoint(x, y);
          if (el?.closest("[data-row-cover], [data-row-link]")?.getAttribute("href") !== href)
            out.push([Math.round(x - r.left), Math.round(y - r.top), el?.tagName]);
        }
      return out;
    }, HREF);
    assert.deepEqual(missed.slice(0, 8), [], `${missed.length} points open nothing`);
    const box = await row.boundingBox();
    const middle = async (cell) => {
      const b = await row.locator(`:scope > *:nth-child(${cell})`).boundingBox();
      return [b.x - box.x + b.width / 2, b.y - box.y + b.height / 2];
    };
    for (const [what, [x, y]] of [
      ["the name", await middle(2)],
      ["the count", await middle(3)],
      ["the dates", await middle(4)],
      ["the top edge", [box.width / 2, 2]],
      ["the left edge", [2, box.height / 2]],
      ["the foot", [box.width - 3, box.height - 4]],
      ["between the cells", [box.width / 2, box.height / 2]],
    ]) {
      await page.touchscreen.tap(box.x + x, box.y + y);
      assert.deepEqual(await page.evaluate(() => window.opened.splice(0)), [HREF], what);
    }
    await done();
  });
}
