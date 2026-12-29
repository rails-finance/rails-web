// What Maple's page asks for on opening where its history holds a large group,
// and the figures that wait for it (lib/maple/row-times.ts `MAPLE_READ_MOST`),
// on the made-up histories of maple-large-group.mjs.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { SAMPLES, WALLET } = await import("./maple-large-group.mjs");

const browser = await launch();
const js = browser ? await bundle("first-read-pages.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
after(() => browser?.close());

/** The page on a history, with each read it made. `chartFails`: the whole history the flows panel reads does not load. */
async function open(history, { hold = false, chartFails = false } = {}) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport: { width: 1280, height: 900 } });
  const reads = [];
  const held = {};
  held.go = new Promise((r) => (held.release = r));
  await page.route("**/api/maple/**", async (r) => {
    const url = new URL(r.request().url());
    const path = url.pathname.replace("/api/maple/", "");
    const q = url.searchParams;
    const body = history.answer(path, q);
    const what =
      path === "timeline" ? (q.get("group") ? "timeline" : "whole history") : path.replace("timeline/folder", "group");
    reads.push(what);
    if (hold && what === "group") await held.go;
    if (chartFails && what === "whole history") return r.fulfill({ status: 502, body: "" });
    return r.fulfill({ contentType: "application/json", body }).catch(() => {});
  });
  await page.evaluate((w) => window.t.mount("maple", w), WALLET);
  await page.locator("[data-group-frame]").first().waitFor({ timeout: 10_000 });
  await page.waitForTimeout(500);
  return {
    ctx,
    page,
    held,
    asked: () => [...reads].sort(),
    text: () => page.evaluate(() => document.body.innerText.replace(/\s+/g, " ")),
    /** Turns "Group like events" off and presses the large group's Load. */
    loadGroup: async () => {
      await page.evaluate(() => window.t.group(false));
      await page.locator("[data-group-load] button").first().click();
    },
  };
}

test(
  "a deposit router's page asks for its one group only when the reader presses for it, and says its size as it loads",
  opts,
  async () => {
    const p = await open(SAMPLES.router(1_100), { hold: true });
    assert.deepEqual(p.asked(), ["positions", "timeline"]);
    assert.match(await p.text(), /2,200/);
    // With the grouping off it is still one row, and nothing is read for it.
    await p.page.evaluate(() => window.t.group(false));
    await p.page.waitForTimeout(600);
    assert.match(await p.text(), /Load 2,200 events/);
    assert.deepEqual(p.asked(), ["positions", "timeline"]);
    await p.loadGroup();
    await p.page.locator('[data-group-wait][data-group-page="reading"]').waitFor();
    assert.match(await p.text(), /Loading events 1 to 2,200…/);
    p.held.release();
    await p.page.locator("[data-event-id]").first().waitFor();
    assert.equal(await p.page.locator("[data-group-load], [data-group-wait]").count(), 0);
    assert.deepEqual(p.asked(), ["group", "positions", "timeline"]);
    await p.ctx.close();
  },
);

const waits = (p, figure) => p.page.locator(`[data-maple-waits='${figure}']`).count();

test("a lender's figures come from the whole history the flows panel reads, and no group is read", opts, async () => {
  const p = await open(SAMPLES.lender(501));
  assert.deepEqual(p.asked(), ["positions", "timeline", "whole history"]);
  const text = await p.text();
  assert.match(text, /Since its last event ?\+[\d,.]+ USDC/);
  assert.match(text, /It has earned [\d.]+K USDC since 1 Mar 2025\./);
  assert.match(text, /over [\d,]+ days, the pool’s rate rose 12\.00%: about [\d.]+% a year/);
  assert.deepEqual([await waits(p, "since-last"), await waits(p, "yield")], [0, 0]);
  await p.ctx.close();
});

test("where that read failed, they wait for the large group and are stated once it is loaded", opts, async () => {
  const p = await open(SAMPLES.lender(501), { chartFails: true });
  assert.deepEqual(p.asked(), ["positions", "timeline", "whole history"]);
  assert.deepEqual([await waits(p, "since-last"), await waits(p, "yield")], [1, 1]);
  const before = await p.text();
  assert.match(before, /Since its last event ?— USDC/);
  assert.match(before, /worked out once the group of 501 events is loaded/);
  assert.match(before, /It has earned [\d.]+K USDC since 1 Mar 2025\./);
  assert.match(before, /1 Mar 2025 time in the pool not read/);
  await p.loadGroup();
  await p.page.locator("[data-event-id]").first().waitFor();
  await p.page.waitForTimeout(300);
  const text = await p.text();
  assert.deepEqual([await waits(p, "since-last"), await waits(p, "yield")], [0, 0]);
  assert.match(text, /Since its last event ?\+[\d,.]+ USDC/);
  assert.match(text, /1 Mar 2025 [\d,]+ days in the pool/);
  assert.match(text, /It has earned [\d.]+K USDC since 1 Mar 2025\./);
  assert.match(text, /over [\d,]+ days, the pool’s rate rose 12\.00%: about [\d.]+% a year/);
  await p.ctx.close();
});

test("and a group of 500 is read by the page, as it was", opts, async () => {
  const p = await open(SAMPLES.lender(500), { chartFails: true });
  assert.deepEqual(p.asked(), ["group", "positions", "timeline", "whole history"]);
  assert.deepEqual([await waits(p, "since-last"), await waits(p, "yield")], [0, 0]);
  assert.match(await p.text(), /Since its last event ?\+[\d,.]+ USDC/);
  await p.ctx.close();
});

test("a group whose header shows it left some of the holding keeps no yield waiting", opts, async () => {
  const p = await open(SAMPLES.queue(501), { chartFails: true });
  assert.deepEqual(p.asked(), ["positions", "timeline", "whole history"]);
  assert.deepEqual([await waits(p, "since-last"), await waits(p, "yield")], [1, 0]);
  assert.match(await p.text(), /It has earned [\d.]+K USDC since 1 Mar 2025\./);
  await p.ctx.close();
});

test(
  "a whole history cut short by the index's row ceiling counts as not read, and the figures wait",
  opts,
  async () => {
    const p = await open(SAMPLES.lender(900, { ceiling: 600 }));
    assert.deepEqual(p.asked(), ["positions", "timeline", "whole history"]);
    assert.deepEqual([await waits(p, "since-last"), await waits(p, "yield")], [1, 1]);
    await p.ctx.close();
  },
);

test("the yield waits for a group of the last days where the holding is older", opts, async () => {
  const p = await open(SAMPLES.late(300), { chartFails: true });
  assert.deepEqual([await waits(p, "since-last"), await waits(p, "yield")], [1, 1]);
  await p.ctx.close();
});
