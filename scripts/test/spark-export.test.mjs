// A SparkLend position's copy carries its page's notice and stays under the
// size of a copy, its table and market notes cut to the newest (ui-jobs 1291).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { fitRows } = await import("../../lib/shared/export-sentences.ts");
const { sparkPositionToMarkdown } = await import("../../lib/spark/position-to-markdown.ts");

const { wallet, positions, timeline, chain, flows } = JSON.parse(
  readFileSync(new URL("../fixtures/spark-position-page/sample.json", import.meta.url), "utf8"),
);
const events = [...timeline.events].sort((a, b) => a.timestamp - b.timestamp);
const browser = await launch();
test.after(() => browser?.close());

test("the page's notice is in the copy", { skip: browser ? false : "Chromium did not start" }, async () => {
  const js = await bundle("spark-export.dom.tsx");
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const none = { cutoffBlock: null, opening: null, grouped: null, place: null, whole: null, earlier: null };
  const seed = { events, ...none, positionsFailed: false, sinceZero: null, lastLife: null, tooLong: false };
  const [initialPosition] = positions.data;
  await page.evaluate((x) => window.probe.mount(x), {
    ...{ wallet, initialPosition, seed, fixtureChain: chain, fixtureFlows: flows },
  });
  const notice = page.locator("[data-spark-account-notice]").first();
  await notice.waitFor();
  const first = (await notice.evaluate((el) => el.firstChild.textContent)).trim();
  await page.getByRole("button", { name: "Share and export" }).first().click();
  await page.getByText("Copy as Markdown for LLMs").first().click();
  await page.waitForFunction(() => window.probe.copied.length > 0);
  const md = await page.evaluate(() => window.probe.copied.pop());
  await ctx.close();
  assert.ok(first.length > 10 && md.slice(0, md.indexOf("- **Status:**")).includes(first), first);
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
  const md = fitRows(50, (most) => sparkPositionToMarkdown({ ...args, notes, notice: ["x".repeat(22_000)], most }));
  const rows = Number(/last (\d+) of 90 events/.exec(md)[1]);
  assert.ok(rows < 50, `${rows} rows`);
  assert.match(md, new RegExp(`The newest ${rows} of 60 notes are listed\\.`));
  assert.ok(Buffer.byteLength(md) < 40_000, `${Buffer.byteLength(md)} bytes`);
  const all = sparkPositionToMarkdown({ ...args, notes: notes.slice(0, 5), most: 50 });
  assert.match(all, /^## Market notes$/m);
  assert.doesNotMatch(all, /notes are listed/);
});
