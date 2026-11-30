// components/shared/section-collapse.tsx's useOpenOnAsk: a closed section
// opens when the ask count rises, and a section that mounts again with a
// count it has already answered stays closed (the pETH page's map, whose
// fill can go and come back). In a browser (dom-harness.mjs); skipped
// without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, collapseRule, launch, openPage, shell } from "./dom-harness.mjs";

test("an ask opens a closed section once; a remount on the same count leaves it closed", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("section-collapse.dom.tsx");
    const { page } = await openPage(browser, { html: shell(collapseRule()), js, stored: JSON.stringify({ t: true }) });
    const state = async () => ({
      expanded: await page.locator("[data-flows-toggle]").getAttribute("aria-expanded"),
      bodyHidden: await page.locator("#probe-body").isHidden(),
      stored: await page.evaluate(() => localStorage.getItem("rails-flows-collapsed-v1")),
    });
    const render = async (asks) => {
      await page.evaluate((a) => window.probe.render(a), asks);
      await page.waitForTimeout(30);
    };

    await render(0);
    assert.deepEqual(await state(), { expanded: "false", bodyHidden: true, stored: '{"t":true}' }, "stored closed");
    await render(1);
    assert.deepEqual(await state(), { expanded: "true", bodyHidden: false, stored: "{}" }, "an ask opens it");
    await page.locator("[data-flows-toggle]").click();
    assert.equal((await state()).expanded, "false", "the reader closes it");
    await render(null);
    await render(1);
    assert.deepEqual(
      await state(),
      { expanded: "false", bodyHidden: true, stored: '{"t":true}' },
      "a remount on the same count stays closed",
    );
    await render(2);
    assert.equal((await state()).expanded, "true", "a new ask opens it");
  } finally {
    await browser.close();
  }
});
