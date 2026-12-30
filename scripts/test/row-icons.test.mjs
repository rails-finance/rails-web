// A press on the token's icon that opens a linked row's first cell opens the
// row's page, whatever ring, badge or second mark it wears, and its title still
// shows (ui-jobs 1364). In Chromium and WebKit, on tokens from the saved pages.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [chromium, webkit] = await Promise.all([launch("chromium"), launch("webkit")]);
const [js, css] =
  chromium || webkit
    ? await Promise.all([bundle("row-icons.dom.tsx"), stylesheet(["../components", "../app", "../lib"])])
    : [];
const html = css && shell(css).replace("<head>", '<head><meta name="viewport" content="width=device-width">');
after(() => Promise.all([chromium?.close(), webkit?.close()]));

const ROWS = {
  "a market's reserves": 3,
  "the vaults": 3,
  "a vault's assets": 3,
  "a vault's assets, as the index draws them": 3,
  "a protocol's assets": 3,
  "markets in groups": 2,
  "a token over its protocol": 1,
  "Pendle's markets": 1,
};

for (const [name, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
])
  test(
    `${name}: every point of a linked row's icon opens the row's page`,
    { skip: browser ? false : "the browser did not start" },
    async (t) => {
      const wrong = [];
      const titles = new Set();
      for (const width of [390, 1280]) {
        const { ctx, page } = await openPage(browser, {
          html,
          js,
          viewport: { width, height: 900 },
          hasTouch: width < 640,
        });
        assert.deepEqual(await page.evaluate(() => window.t.names), Object.keys(ROWS));
        // A press goes no further than the link it lands in.
        await page.evaluate(() => {
          window.pressed = [];
          addEventListener(
            "click",
            (e) => {
              e.preventDefault();
              e.stopImmediatePropagation();
              window.pressed.push(e.target.closest("a")?.getAttribute("href") ?? null);
            },
            true,
          );
        });
        for (const [table, count] of Object.entries(ROWS)) {
          await page.evaluate((n) => window.t.draw(n), table);
          // No file is served: each icon settles on its token's letter.
          await page.waitForFunction(() => !document.querySelector("table.dt img"));
          const rows = await page.evaluate(() =>
            [...document.querySelectorAll('table.dt tbody > tr[data-anatomy~="D4"]')].map((tr) => {
              const link = tr.querySelector("[data-row-link]");
              const href = link.getAttribute("href");
              const [cell, name] = [link.closest("th").getBoundingClientRect(), link.getBoundingClientRect()];
              // On a phone a market's pills, with tips of their own, stand under the icon.
              const pills = [...tr.querySelectorAll("th [data-pill]")].map((p) => p.getBoundingClientRect());
              const end = Math.min(cell.bottom, ...pills.filter((p) => p.left < name.left).map((p) => p.top));
              const seen = { opens: 0, not: 0, titles: [] };
              for (let y = cell.top + 1; y < end - 1; y += 3)
                for (let x = cell.left + 1; x < name.left - 1; x += 3) {
                  const el = document.elementFromPoint(x, y);
                  if (el?.closest("a")?.getAttribute("href") === href) seen.opens++;
                  else seen.not++;
                  const title = tr.contains(el) && el.closest("[title]")?.title;
                  if (title && !seen.titles.includes(title)) seen.titles.push(title);
                }
              const icon = link
                .closest("th")
                .querySelector('svg, [role="img"][title], [role="img"]')
                .getBoundingClientRect();
              return { href, ...seen, x: icon.left + icon.width / 2, y: icon.top + icon.height / 2 };
            }),
          );
          assert.equal(rows.length, count, `${table} at ${width}`);
          for (const r of rows) {
            r.titles.forEach((w) => titles.add(w));
            t.diagnostic(`${table} at ${width}, ${r.href}: ${r.opens} points open it, ${r.not} do not`);
            assert.ok(r.opens > 20, `${table} at ${width}: an icon stands before the name`);
            await (width < 640 ? page.touchscreen.tap(r.x, r.y) : page.mouse.click(r.x, r.y));
            const pressed = await page.evaluate(() => window.pressed.splice(0));
            if (pressed.join() !== r.href) wrong.push(`${table} at ${width}, ${r.href}: a press opened ${pressed}`);
            if (r.not) wrong.push(`${table} at ${width}, ${r.href}: ${r.not} points`);
          }
          assert.equal(await page.locator("a a, button a").count(), 0, `${table}: no link inside a link or a button`);
        }
        await ctx.close();
      }
      t.diagnostic(`titles: ${[...titles].join(" | ")}`);
      assert.deepEqual(wrong, []);
      assert.ok(
        [...titles].some((w) => /principal token/i.test(w)),
        "a principal token's icon still says what it is",
      );
      assert.ok(
        [...titles].some((w) => w.startsWith("vpETH, ")),
        "a Polaris token's icon still says what it is",
      );
    },
  );
