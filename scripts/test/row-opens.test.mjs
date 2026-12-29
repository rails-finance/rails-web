// On a phone a row that opens a page draws an arrow after its name, in every
// table: the positions tables that scroll sideways and the rosters' cards. The
// name is whole, a row with no page has no arrow, and from 640px none is drawn
// (ui-jobs 1337). Skipped without a launchable Chromium, a failure with
// REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, stylesheet } from "./dom-harness.mjs";

const ENS = "the-longest-name-a-wallet-could-reasonably-carry.eth";
const WALLETS = ["0x1111111111111111111111111111111111111111", "0x2222222222222222222222222222222222222222"];

const read = () =>
  [...document.querySelectorAll("tbody > tr")].map((tr) => {
    const arrows = [...tr.querySelectorAll("[data-row-opens]")].filter((e) => e.checkVisibility());
    const walk = document.createTreeWalker(tr, NodeFilter.SHOW_TEXT);
    // The last of the name's words, and the boxes that would cut them.
    const link = arrows[0]?.parentElement;
    let last = null;
    while (link && walk.nextNode())
      if (link.contains(walk.currentNode) && walk.currentNode.data.trim()) last = walk.currentNode;
    const range = document.createRange();
    if (last) range.selectNodeContents(last);
    const end = last ? [...range.getClientRects()].at(-1) : null;
    const a = arrows[0]?.getBoundingClientRect();
    const cut = [];
    for (let e = last?.parentElement; e && e !== tr; e = e.parentElement)
      if (getComputedStyle(e).overflowX !== "visible" && e.scrollWidth > e.clientWidth + 1) cut.push(e.className);
    return {
      name: last?.data ?? tr.innerText,
      linked: !!tr.querySelector("a"),
      arrows: arrows.length,
      gap: a && end ? Math.round(a.left - end.right) : null,
      level: a && end ? Math.abs(a.top + a.height / 2 - (end.top + end.height / 2)) : null,
      out: a ? Math.max(0, a.right - innerWidth) : 0,
      cut,
    };
  });

test("a row that opens a page draws an arrow after its whole name on a phone", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([
    stylesheet(["../components/shared", "../scripts/test/row-opens.dom.tsx"]),
    bundle("row-opens.dom.tsx"),
  ]);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const json = Object.fromEntries(
    [WALLETS, [...WALLETS].reverse()].map((w) => [
      `/api/ens/reverse?addresses=${w.join(",")}`,
      { names: { [WALLETS[0]]: ENS } },
    ]),
  );
  const { page } = await openPage(browser, { html, js, json, viewport: { width: 390, height: 844 } });
  const names = await page.evaluate(() => window.probe.names);
  for (const name of names) {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate((n) => window.probe.render(n), name);
      if (name === "holders" || name === "positions")
        await page.waitForFunction((ens) => document.querySelector("tbody")?.textContent.includes(ens), ENS);
      else await page.waitForSelector("[data-name]");
      if (process.env.ROW_SHOTS) await page.screenshot({ path: `${process.env.ROW_SHOTS}/${name}-${width}.png` });
      const rows = await page.evaluate(read);
      assert.ok(rows.length >= 2, name);
      for (const r of rows) {
        const at = `${name} ${width}: ${r.name}`;
        assert.equal(r.arrows, r.linked ? 1 : 0, `${at}: arrows`);
        if (!r.linked) continue;
        assert.deepEqual(r.cut, [], `${at}: the name is whole`);
        // After the last word, or on the next line where the words fill theirs.
        if (r.level < 8) assert.ok(r.gap >= 0 && r.gap <= 24, `${at}: ${r.gap}px after the name`);
        if (name !== "positions") assert.equal(r.out, 0, `${at}: on the screen`);
      }
      if (name === "holders" || name === "positions") assert.equal(rows[0].name, ENS);
      else assert.equal(rows[2].arrows, 0);
      if (name === "positions") assert.deepEqual([rows[1].linked, rows[1].arrows], [false, 0]);
    }
    await page.setViewportSize({ width: 1280, height: 844 });
    assert.ok(
      (await page.evaluate(read)).every((r) => r.arrows === 0),
      `${name}: none from 640px`,
    );
  }
});
