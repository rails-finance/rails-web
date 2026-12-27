// "Sync timeline" turned on, or a window widened past the phone's layout with it
// on, keeps the event chosen and puts its row at the line
// (components/shared/pane-scroll.tsx, event-pane.tsx `PaneSplit`; ui-jobs 1201).
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("pane-sync-on.dom.tsx"),
  stylesheet(["../components/shared/*.tsx"]),
]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

const open = async (width) => {
  const { ctx, page } = await openPage(browser, { html: shell(css), js, viewport: { width, height: 900 } });
  await page.evaluate(() => window.t.mount());
  await page.waitForTimeout(200);
  return { ctx, page, read: () => page.evaluate(() => window.t.read()) };
};

for (const width of [1440, 800])
  for (const id of ["37", "30", "12"])
    test(`event ${id} stays chosen as Sync timeline goes on, at ${width}`, opts, async () => {
      const { ctx, page, read } = await open(width);
      await page.evaluate((i) => window.t.choose(i), id);
      await page.waitForTimeout(600);
      assert.deepEqual([(await read()).at, (await read()).list], [id, "free"]);
      await page.click("#sync");
      await page.waitForTimeout(1000);
      assert.deepEqual(await read(), { at: id, list: "sync", past: 0 });
      await ctx.close();
    });

test("a window widened with Sync timeline on keeps the event chosen on the narrow one", opts, async () => {
  const { ctx, page, read } = await open(390);
  await page.click("#sync");
  await page.evaluate(() => window.t.choose("30"));
  await page.waitForTimeout(600);
  assert.deepEqual([(await read()).at, (await read()).list], ["30", "free"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(1200);
  assert.deepEqual(await read(), { at: "30", list: "sync", past: 0 });
  await ctx.close();
});
