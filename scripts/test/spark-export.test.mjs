// A SparkLend position's copy carries its page's overview (ui-jobs 1298) and
// notice, and stays under the size of a copy, its table and market notes cut to
// the newest (ui-jobs 1291).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { fitRows } = await import("../../lib/shared/export-sentences.ts");
const { sparkPositionToMarkdown } = await import("../../lib/spark/position-to-markdown.ts");

const fixture = (name) => {
  const read = JSON.parse(
    readFileSync(new URL(`../fixtures/spark-position-page/${name}.json`, import.meta.url), "utf8"),
  );
  return { ...read, events: [...read.timeline.events].sort((a, b) => a.timestamp - b.timestamp) };
};
const { wallet, positions, events } = fixture("sample");
const browser = await launch();
test.after(() => browser?.close());

const opts = { skip: browser ? false : "Chromium did not start" };
let js;

/** The copy of a fixture's page, and what the page says at the press. */
async function copyOf(name) {
  const { wallet, positions, events, chain, flows } = fixture(name);
  js ??= await bundle("spark-export.dom.tsx");
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const none = { cutoffBlock: null, opening: null, grouped: null, place: null, whole: null, earlier: null };
  const seed = { events, ...none, positionsFailed: false, sinceZero: null, lastLife: null, tooLong: false };
  const [initialPosition] = positions.data;
  await page.evaluate((x) => window.probe.mount(x), {
    ...{ wallet, initialPosition, seed, fixtureChain: chain, fixtureFlows: flows },
  });
  await page.locator("[data-first-view-stack] [data-first-view-headline]").first().waitFor();
  await page.waitForTimeout(500);
  const said = await page.evaluate(() => ({
    notice: document.querySelector("[data-spark-account-notice]")?.firstChild.textContent.trim() ?? null,
    // The label's tip says the label again before its words.
    labels: [...document.querySelectorAll("[data-first-view-headline]")].map(
      (el) => /^(.+?)\1/.exec(el.children[0].textContent)?.[1] ?? "",
    ),
  }));
  await page.getByRole("button", { name: "Share and export" }).first().click();
  await page.getByText("Copy as Markdown for LLMs").first().click();
  await page.waitForFunction(() => window.probe.copied.length > 0);
  const md = await page.evaluate(() => window.probe.copied.pop());
  await ctx.close();
  return { md, ...said };
}

for (const [name, opening] of [
  ["sample", "This position on SparkLend holds $206.5K of collateral and 84.9K USDS of debt."],
  ["reopened-open", "This position on SparkLend holds 5.00 WETH of collateral and 4.0K DAI of debt."],
  ["reopened-closed", "This account on SparkLend was closed on 13 Sep 2026, 31 days after it was last opened."],
  ["liquidated-last", "This account on SparkLend was liquidated on 22 Sep 2026, 40 days after it was last opened."],
])
  test(`${name}: the copy opens with the page's overview, and states no figure of it again`, opts, async () => {
    const { md, notice, labels } = await copyOf(name);
    const overview = md.slice(md.indexOf("## Overview"), md.indexOf("## Lifetime"));
    assert.ok(overview.includes(opening), overview);
    assert.equal(labels.length, 2);
    for (const label of labels) assert.ok(overview.includes(`- **${label}:** `), label);
    if (notice) assert.equal(md.split(notice).length, 2, notice);
    assert.doesNotMatch(md, /^## (Headlines|Outcome|Peak balances)/m);
    assert.equal(
      md.match(/\*\*(Borrow APY|Health factor|Room to borrow|Available to borrow):/g)?.length ?? 0,
      notice ? 3 : 0,
    );
    assert.ok(Buffer.byteLength(md) < 40_000);
  });

const point = (e) => ({
  block: e.blockNumber,
  timestamp: e.timestamp,
  value: 5,
  txHash: e.txHash,
  logIndex: 1,
  wallet,
  kind: "supply",
});
const note = (i) => ({
  ...{
    id: `n${i}`,
    kind: "rate-step",
    side: "supply",
    protocol: "spark",
    marketSymbol: "WETH",
    marketAddress: "0xe",
  },
  ...{ unitLabel: "% per year", from: point(events[0]), to: { ...point(events[1]), value: 6 }, observed: {} },
});
const view = { ...positions.data[0], status: "closed", peakSupplies: [], peakBorrows: [], priceByAddress: {} };
const long = Array.from({ length: 90 }, (_, i) => ({ ...events[i % events.length], id: `e${i}` }));
const args = { wallet, view, chain: null, captions: null, events: long, generatedAt: new Date(0) };

test("a copy with room for less lists the newest rows and notes, and says how many", () => {
  const notes = Array.from({ length: 60 }, (_, i) => note(i));
  const md = fitRows(50, (most) =>
    sparkPositionToMarkdown({ ...args, notes, page: { overview: [], more: ["x".repeat(22_000)] }, most }),
  );
  const rows = Number(/last (\d+) of 90 events/.exec(md)[1]);
  assert.ok(rows < 50, `${rows} rows`);
  assert.match(md, new RegExp(`The newest ${rows} of 60 notes are listed\\.`));
  assert.ok(Buffer.byteLength(md) < 40_000, `${Buffer.byteLength(md)} bytes`);
  const all = sparkPositionToMarkdown({ ...args, notes: notes.slice(0, 5), most: 50 });
  assert.match(all, /^## Market notes$/m);
  assert.doesNotMatch(all, /notes are listed/);
});
