// The share menu's rows stand where they will stay from the first frame it is
// drawn in, so a press made at once lands on the row it was aimed at.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const browser = await launch();
const opts = { skip: browser ? false : "Chromium did not start" };
const js = browser ? await bundle("liquity-v1-export.dom.tsx") : "";
const css = browser ? await stylesheet(["../components", "../lib"]) : "";
const saved = JSON.parse(
  readFileSync(new URL("../fixtures/liquity-v1-trove-page/sample.json", import.meta.url), "utf8"),
);
test.after(() => browser?.close());

test("the share menu opens with every row in its place", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(css), js });
  await page.evaluate((x) => window.probe.mount(x), saved);
  const button = page.getByRole("button", { name: "Share and export" }).first();
  await button.waitFor();
  await page.waitForTimeout(500);
  const [first, last] = await button.evaluate((el) => {
    const rows = () =>
      [...document.querySelectorAll("[role=menuitem]")].map((r) => {
        const { left, top } = r.getBoundingClientRect();
        return `${r.textContent} at ${Math.round(left)}, ${Math.round(top)}`;
      });
    return new Promise((done) => {
      el.click();
      requestAnimationFrame(() => {
        const first = rows();
        setTimeout(() => done([first, rows()]), 600);
      });
    });
  });
  await ctx.close();
  assert.ok(first.some((r) => r.startsWith("Save ")));
  assert.deepEqual(first, last);
});
