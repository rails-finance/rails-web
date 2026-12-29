// The lines under an event's figures start where the figures do, beside a
// timeline: a sheet with tabs, one without, and cells (ui-jobs 1327). Skipped
// without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("event-notes-edge.dom.tsx"),
  stylesheet([
    "../components/shared/event-*.tsx",
    "../components/shared/chain-truth-cells.tsx",
    "../lib/shared/ui-grammar.ts",
  ]),
]);
after(() => browser?.close());

test("the lines start under the figures", { skip: browser ? false : "Chromium did not start" }, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(css), js, viewport: { width: 1280, height: 800 } });
  await page.evaluate(() => window.t.mount());
  await page.waitForFunction(() => document.querySelectorAll("[data-pane-card]").length === 3, null, {
    timeout: 5000,
  });
  for (const [i, name, tabs] of [
    [0, "a sheet of one side", false],
    [1, "a sheet with tabs", true],
    [2, "cells", false],
  ]) {
    const at = await page.evaluate(([i, tabs]) => window.t.select(i, tabs), [i, tabs]);
    assert.equal(at.framed, tabs, `${name}: ${JSON.stringify(at)}`);
    assert.ok(at.line != null, `${name}: the line is drawn`);
    assert.equal(at.line, at.figures, `${name}: ${JSON.stringify(at)}`);
  }
  await ctx.close();
});
