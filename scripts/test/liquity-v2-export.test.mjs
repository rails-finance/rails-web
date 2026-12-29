// A Liquity V2 Trove's copy (ui-jobs 1244): the page's overview and what is
// under it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press. That an event's words equal its card's is
// liquity-v2-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { readTroveFixture } = await import("../../lib/liquity/trove-page-fixture.ts");
const { readFileSync } = await import("node:fs");

const CEILING = 40_000;
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/liquity-v2-trove-page");
const browser = await launch();
const js = browser ? await bundle("liquity-v2-export.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

async function open(name, cut, history, surplus) {
  const file = path.join(DIR, `${name}.json`);
  const { collateralType, troveId } = JSON.parse(readFileSync(file, "utf8"));
  const tail = { ...(await readTroveFixture(file, collateralType, troveId)), ...cut };
  const { ctx, page } = await openPage(browser, { html: shell('<meta charset="utf-8">'), js });
  await page.evaluate((x) => window.probe.mount(x), { collateralType, troveId, tail, history, surplus });
  await page.locator("[data-event-id]").first().waitFor();
  await page.waitForTimeout(1500);
  return { ctx, page, tail };
}

async function copyOf(name, cut = {}) {
  const { ctx, page, tail } = await open(name, cut);
  const notice = await page.locator("[data-trove-position-notice] p").allTextContents();
  const summary = await page
    .locator("[data-first-view-summary]")
    .evaluate((el) => el.firstChild.textContent)
    .catch(() => null);
  const before = await page.evaluate(() => window.probe.asked.length);
  await page.getByRole("button", { name: /share/i }).first().click();
  await page.getByText("Copy as Markdown for LLMs").first().click();
  await page.waitForFunction(() => window.probe.copied.length > 0);
  const [md, asked] = await page.evaluate((n) => [window.probe.copied.pop(), window.probe.asked.slice(n)], before);
  await ctx.close();
  return { md, asked, summary, notice, events: tail.events };
}

const section = (md, heading) => md.split(/^(?=## )/m).find((s) => s.startsWith(`## ${heading}`)) ?? "";
const told = (md) =>
  section(md, "What each event did")
    .split(/^(?=### )/m)
    .slice(1);

test(
  "a long history: the newest 20 events carry sentences, the newest 50 are listed, and nothing is asked for",
  opts,
  async () => {
    const { md, asked, summary } = await copyOf("redemptions");
    assert.deepEqual(asked, []);
    assert.match(
      md,
      /The newest 20 events carry their sentences from the page; the table lists 50 of [\d,]+\. The rest of the history is left out here; the CSV holds every event\./,
    );
    assert.equal(told(md).length, 20);
    assert.ok(told(md).every((e) => /^- \S/m.test(e)));
    assert.match(md, /^## Recent activity \(last 50 of 149 events, oldest first\)$/m);
    assert.match(told(md).at(-1), /^### 149 · /);
    assert.match(md, /^\| 100 \| /m);
    assert.match(md, /^\| 149 \| /m);
    assert.ok(summary && md.includes("## Overview"));
    assert.ok(Buffer.byteLength(md) < CEILING, `${Buffer.byteLength(md)} bytes`);
  },
);

test("a short history: every event carries its sentences", opts, async () => {
  const { md, events } = await copyOf("sample2");
  assert.match(md, /Every event listed carries its sentences from the page\./);
  assert.equal(told(md).length, events.length);
});

test("a dormant Trove's notice stands under its overview, and a table never lists a 0", opts, async () => {
  const { md, notice } = await copyOf("dormant");
  assert.ok(notice.length > 0);
  const [first] = notice[0].match(/[A-Z][\w ’']{15,}/);
  assert.ok(section(md, "Overview").includes(first), first);
  assert.ok(!/^\| 0 \||^### 0 /m.test(md));
});

test("a history the page holds the newest part of keeps the timeline's numbers", opts, async () => {
  const { md } = await copyOf("sample2", { hasMore: true, totalEvents: 1000 });
  assert.match(told(md).at(-1), /^### 1,000 · /);
  assert.match(md, /^\| 1,000 \| /m);
  assert.match(md, /of 1,000 events, oldest first\)$/m);
  assert.match(
    md,
    /the table lists \d+ of 1,000\. The rest of the history is left out here; the CSV holds every event\./,
  );
  assert.match(md, /^- \*\*Events:\*\* 1,000$/m);
});

test("the CSV holds every event where the page holds the newest part; unread, the press says so", opts, async () => {
  const all = (await copyOf("redemptions")).events;
  const { ctx, page } = await open("redemptions", { events: all.slice(-30), hasMore: true, totalEvents: all.length });
  const press = async () => {
    if (!(await page.getByText("Download CSV").first().isVisible()))
      await page.getByRole("button", { name: /share/i }).first().click();
    const saved = page.waitForEvent("download", { timeout: 3000 }).catch(() => null);
    await page.getByText("Download CSV").first().click();
    const file = await saved;
    return (
      file &&
      readFileSync(await file.path(), "utf8")
        .trim()
        .split("\n").length - 1
    );
  };
  const said = page.getByText("The whole history could not be loaded, so nothing was downloaded. Try again.");
  assert.equal(await press(), null, "the read failed");
  assert.equal(await said.isVisible(), true);
  await page.evaluate((x) => window.probe.answer(x), all);
  // The press after a failure takes the read that failure started.
  await press();
  assert.equal(await press(), all.length);
  assert.equal(await said.count(), 0);
  await ctx.close();
});

/** The CSV a press writes. */
async function csvOf(page) {
  const saved = page.waitForEvent("download", { timeout: 5000 });
  await page.getByRole("button", { name: /share/i }).first().click();
  await page.getByText("Download CSV").first().click();
  return readFileSync(await (await saved).path(), "utf8");
}

test("the CSV of a page that holds the newest part has the rows of the page that holds them all", opts, async () => {
  const all = [...(await copyOf("liquidated")).events].sort((a, b) => a.blockNumber - b.blockNumber);
  const last = all.at(-1);
  // The surplus claimed after the liquidation, which the index does not carry.
  const surplus = {
    pool: `0x${"8".repeat(40)}`,
    decimals: 18,
    surplusRaw: "4220300000000000000",
    claimableRaw: "0",
    blockNumber: last.blockNumber + 200,
    claimed: {
      txHash: `0x${"c".repeat(64)}`,
      logIndex: 3,
      block: last.blockNumber + 100,
      timestamp: last.timestamp + 1200,
      paidRaw: "4220300000000000000",
    },
  };
  // A row of another kind, which the timeline does not draw.
  const other = { ...last, id: "0xother_1", context: { protocol: "other", data: {} } };

  const held = await open("liquidated", {}, undefined, surplus);
  const drawn = await csvOf(held.page);
  const ids = await held.page
    .locator("[data-event-id]")
    .evaluateAll((rows) => [...new Set(rows.map((r) => r.getAttribute("data-event-id")))]);
  await held.ctx.close();
  const lines = drawn.trim().split("\n");
  assert.equal(lines.length - 1, all.length + 1);
  assert.match(lines.at(-1), /Claim collateral/);
  for (const id of ids) assert.ok(drawn.includes(id.split("_")[0]), id);

  const part = await open(
    "liquidated",
    { events: all.slice(-3), hasMore: true, totalEvents: all.length },
    [other, ...all].reverse(),
    surplus,
  );
  assert.equal(await csvOf(part.page), drawn);
  await part.ctx.close();
});

test("a V1 or fork Trove's claim is in both its files, once", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  for (const fork of [false, true])
    for (const whole of [
      ["a", "b", "c"],
      ["a", "b", "c", "claim"],
    ])
      assert.deepEqual(await page.evaluate((x) => window.probe.claimFiles(...x), [fork, whole]), [
        ["c", "claim"],
        ["a", "b", "c", "claim"],
      ]);
  await ctx.close();
});

for (const name of ["sample", "closed", "liquidated", "redeemed", "shutdown"])
  test(`${name}: the copy stays under the ceiling and states its events`, opts, async () => {
    const { md, asked } = await copyOf(name);
    assert.deepEqual(asked, []);
    assert.ok(told(md).length > 0);
    assert.ok(!/undefined|NaN|\[object|•/.test(md));
    // The overview states the position once.
    assert.equal(section(md, "Headlines"), "");
    assert.ok(Buffer.byteLength(md) < CEILING, `${Buffer.byteLength(md)} bytes`);
    if (process.env.OUT) (await import("node:fs")).writeFileSync(`${process.env.OUT}/v2-${name}.md`, md);
  });
