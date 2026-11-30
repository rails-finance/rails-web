// The Lifetime flows panel (F1) draws and collapses as it did before its
// header and collapse state moved to components/shared/section-collapse.tsx
// (ui-jobs 924). fixtures/lifetime-flows/f1-before.json holds what this file
// collected at origin/preview 01b61ad58: each case's server markup
// (lifetime-flows-panel.cases.tsx), and in a browser (the cases bundled with
// esbuild, loaded from memory, no network) the markup, aria-expanded, the
// body's visibility and the stored value at each step of a toggle closed and
// open, the stored-closed restore, a card's "View on chart" on a closed
// panel, and the pre-paint script with nothing but the server markup and
// globals.css's rule. Here the same is collected at HEAD and must match.
// "chart, key from the route" renders under a trove route (ROUTES in the
// cases file), so its key comes from `usePathname()` as on a page.
// Apart from the recording, a stored-closed panel mounted as a page mounts it
// must draw closed at its first commit (ui-jobs 925; the base drew it open
// for a frame).
// Without a launchable Chromium the browser half is skipped. To make that skip
// a failure, run with REQUIRE_BROWSER=1 (npm test, or node --test
// scripts/test/lifetime-flows-panel.test.mjs).
// Record from another tree: F1_RECORD=<out.json> node scripts/test/lifetime-flows-panel.test.mjs,
// then Prettier the file.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { REPO, bundle, collapseRule, launch, openPage, shell as pageShell } from "./dom-harness.mjs";

const STORAGE_KEY = "rails-flows-collapsed-v1";

function serverMarkup() {
  return JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/lifetime-flows-panel.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    ),
  );
}

async function browserSteps(ssr) {
  const browser = await launch();
  if (!browser) return null;
  const rule = collapseRule();
  const js = await bundle("lifetime-flows-panel.dom.tsx");
  const steps = {};
  const open = (html, stored) => openPage(browser, { html, js, stored });
  const shell = pageShell(rule);
  const read = async (page) => ({
    html: await page.locator("#root").innerHTML(),
    expanded: await page
      .locator("[data-flows-toggle]")
      .getAttribute("aria-expanded")
      .catch(() => null),
    bodyHidden: await page
      .locator("[data-flows-body]")
      .isHidden()
      .catch(() => null),
    stored: await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY),
  });

  for (const name of ["chart, keyed", "no chart, reading, keyed", "chart, no key", "chart, key from the route"]) {
    const { ctx, page } = await open(shell);
    await page.evaluate((n) => window.f1.mount(n), name);
    steps[`${name}: mounted`] = await read(page);
    if (await page.locator("[data-flows-toggle]").count()) {
      await page.locator("[data-flows-toggle]").click();
      steps[`${name}: closed`] = await read(page);
      await page.locator("[data-flows-toggle]").focus();
      await page.keyboard.press("Enter");
      steps[`${name}: opened by Enter`] = await read(page);
      await page.locator("[data-flows-toggle]").click();
      await page.evaluate(() => window.f1.viewOnChart());
      // "View on chart" opens the panel on the store's next render.
      await page.waitForFunction(
        () => document.querySelector("[data-flows-toggle]")?.getAttribute("aria-expanded") === "true",
        null,
        { timeout: 2000 },
      );
      steps[`${name}: closed, then View on chart`] = await read(page);
    }
    await ctx.close();
  }
  {
    const { ctx, page } = await open(shell, JSON.stringify({ "liquity-v2": true }));
    await page.evaluate(() => window.f1.mount("chart, keyed"));
    steps["stored closed: mounted"] = await read(page);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(shell, JSON.stringify({ liquity: true }));
    await page.evaluate(() => window.f1.mount("chart, key from the route"));
    steps["stored closed, key from the route: mounted"] = await read(page);
    await ctx.close();
  }
  let firstFrame;
  {
    const { ctx, page } = await open(shell, JSON.stringify({ "liquity-v2": true }));
    firstFrame = await page.evaluate(() => window.f1.mountWatched("chart, keyed"));
    await ctx.close();
  }
  {
    // The pre-paint script alone: the server markup, no React.
    const html = `<!doctype html><html><head><style>${rule}</style></head><body><div id="root">${ssr["chart, keyed"]}</div></body></html>`;
    const { ctx, page } = await open(html, JSON.stringify({ "liquity-v2": true }));
    steps["pre-paint script, stored closed"] = {
      collapsed: await page.locator("[data-flows-collapse-key]").getAttribute("data-flows-collapsed"),
      key: await page.locator("[data-flows-collapse-key]").getAttribute("data-flows-collapse-key"),
      bodyHidden: await page.locator("[data-flows-body]").isHidden(),
    };
    await ctx.close();
  }
  await browser.close();
  return { rule, steps, firstFrame };
}

const ssr = serverMarkup();
const dom = await browserSteps(ssr);

if (process.env.F1_RECORD) {
  // The first frame is checked, not recorded: the base drew it open.
  const { firstFrame, ...recorded } = dom ?? {};
  writeFileSync(process.env.F1_RECORD, JSON.stringify({ ssr, dom: dom && recorded, firstFrame }, null, 1) + "\n");
} else {
  const before = JSON.parse(readFileSync(path.join(REPO, "scripts/fixtures/lifetime-flows/f1-before.json"), "utf8"));

  test("F1's server markup is byte-identical to the base's, case by case", () => {
    assert.deepEqual(Object.keys(ssr), Object.keys(before.ssr));
    for (const k of Object.keys(before.ssr)) assert.equal(ssr[k], before.ssr[k], k);
  });

  test("F1 in a browser: toggle, Enter, stored closed, View on chart and the pre-paint script as the base", (t) => {
    if (!dom) return t.skip("no Chromium to launch");
    assert.equal(dom.rule, before.dom.rule, "globals.css's rule");
    // Nothing recorded in the steps changes with the flash gone: each step
    // reads after the mount has settled.
    assert.deepEqual(Object.keys(dom.steps), Object.keys(before.dom.steps));
    for (const k of Object.keys(before.dom.steps)) assert.deepEqual(dom.steps[k], before.dom.steps[k], k);
  });

  test("the toggle closes, stores the explorer's key, and opens again", (t) => {
    if (!dom) return t.skip("no Chromium to launch");
    const s = dom.steps;
    assert.equal(s["chart, keyed: mounted"].expanded, "true");
    assert.equal(s["chart, keyed: mounted"].bodyHidden, false);
    assert.equal(s["chart, keyed: closed"].expanded, "false");
    assert.equal(s["chart, keyed: closed"].bodyHidden, true);
    assert.equal(s["chart, keyed: closed"].stored, JSON.stringify({ "liquity-v2": true }));
    assert.equal(s["chart, keyed: opened by Enter"].expanded, "true");
    assert.equal(s["chart, keyed: opened by Enter"].stored, "{}");
    assert.equal(s["chart, keyed: closed, then View on chart"].expanded, "true");
    assert.equal(s["stored closed: mounted"].expanded, "false");
    assert.equal(s["pre-paint script, stored closed"].collapsed, "1");
    assert.equal(s["pre-paint script, stored closed"].bodyHidden, true);
  });

  test("the route's explorer is the key: a stored-closed Liquity V2 route mounts closed", (t) => {
    if (!dom) return t.skip("no Chromium to launch");
    const s = dom.steps;
    assert.equal(s["chart, key from the route: closed"].stored, JSON.stringify({ liquity: true }));
    assert.equal(s["stored closed, key from the route: mounted"].expanded, "false");
    assert.equal(s["stored closed, key from the route: mounted"].bodyHidden, true);
  });

  test("a stored-closed panel mounted on the client is closed at its first commit", (t) => {
    if (!dom) return t.skip("no Chromium to launch");
    assert.deepEqual(dom.firstFrame, { expanded: "false", collapsed: "1" });
  });
}
