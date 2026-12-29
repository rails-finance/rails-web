// A SparkLend position's copy carries its page's overview (ui-jobs 1298) and
// notice and its newest events' sentences (ui-jobs 1300), and stays under the
// size of a copy, its table and market notes cut to the newest (ui-jobs 1291).
// That an event's words equal its card's is spark-export-words.test.mjs's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { copies, longer, section, told } from "./export-page.mjs";

registerAppResolver();
const { fitExportPage } = await import("../../lib/shared/export-page.ts");
const { sparkPositionToMarkdown } = await import("../../lib/spark/position-to-markdown.ts");
const { sparkFixtureStates } = await import("../../lib/spark/position-page-fixture.ts");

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
async function copyOf(name, history = (events) => events) {
  const { wallet, positions, events: read, chain, flows } = fixture(name);
  const events = history(read);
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
  const before = await page.evaluate(() => window.probe.asked.length);
  await page.getByRole("button", { name: "Share and export" }).first().click();
  await page.getByText("Copy as Markdown for LLMs").first().click();
  await page.waitForFunction(() => window.probe.copied.length > 0);
  const [md, asked] = await page.evaluate((n) => [window.probe.copied.pop(), window.probe.asked.slice(n)], before);
  assert.deepEqual(asked, [], "nothing is asked for at the press");
  if (process.env.OUT) writeFileSync(`${process.env.OUT}/spark-${name}-${events.length}.md`, md);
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
    assert.match(md, /Every event listed carries its sentences from the page/);
    assert.equal(told(md).length, fixture(name).events.length);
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

test(
  "a long history: the newest 20 events told and 50 listed, and the copy says how many of how many",
  opts,
  async () => {
    const { md } = await copyOf("sample", (events) => longer(events, 120));
    assert.equal(told(md).length, 20);
    assert.match(told(md)[0], /^### 101 · /);
    assert.match(md, /The newest 20 events carry their sentences from the page; the table lists 50 of 120\./);
    assert.match(md, /^\| 71 \| /m);
    assert.doesNotMatch(md, /^\| 70 \| /m);
    assert.ok(Buffer.byteLength(md) < 40_000, `${Buffer.byteLength(md)} bytes`);
    assert.match(section(md, "What each event did"), /^- /m);
  },
);

const event = await copies("spark-export.dom.tsx", "spark");
test.after(event.close);

/** The copy of the sample's `at`th event, its position reads answered or failed. */
async function eventAt(at, read = true) {
  const { wallet, positions, events, chain, flows } = fixture("sample");
  const [initialPosition] = positions.data;
  const none = { cutoffBlock: null, opening: null, grouped: null, place: null, whole: null, earlier: null };
  const saved = {
    ...{ wallet, initialPosition, fixtureChain: chain, fixtureFlows: flows },
    seed: { events, ...none, positionsFailed: false, sinceZero: null, lastLife: null, tooLong: false },
    positionStates: read ? sparkFixtureStates({ events, flows, position: initialPosition }) : {},
  };
  return event.eventCopyOf(`${at}${read ? "" : "-unread"}`, saved, events[at].id);
}

test("one event's copy states both of its debts, and waits for the reads Figures makes", opts, async () => {
  const { md, waited } = await eventAt(9);
  assert.ok(waited);
  assert.doesNotMatch(md, /failed|not answered|could not/);
  const coll = section(md, "Figures").split("### Collateral")[1].split("### ")[0];
  for (const sym of ["wstETH", "USDC", "cbBTC"]) assert.match(coll, new RegExp(`\\*\\*${sym}:\\*\\* [\\d,.]+ ${sym}`));
  const debt = section(md, "Figures").split("### Debt")[1].split("### ")[0];
  assert.match(debt, /\*\*DAI:\*\* [\d,.]+ DAI/);
  assert.match(debt, /\*\*USDS:\*\* [\d,.]+ USDS/);
});

test("one event whose position reads failed names them", opts, async () => {
  const { md } = await eventAt(9, false);
  assert.match(md, /The read of the account's position at this event failed/);
  assert.match(md, /The read of the account's position at the previous event failed/);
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

test("a copy with room for less lists fewer rows, and says how many", () => {
  const notes = Array.from({ length: 60 }, (_, i) => note(i));
  const said = long
    .slice(-20)
    .map((e, i) => ({ n: 71 + i, timestamp: e.timestamp, title: "Supply", sentences: ["x".repeat(1_100)] }));
  const page = {
    ...{ url: "https://dom.test/", overview: [], more: ["x".repeat(4_000)], notes: [], rows: long, told: said },
    ...{ numberOf: (e) => long.indexOf(e) + 1, carried: { events: 20, last: 90 }, missing: null, most: 50 },
  };
  const md = fitExportPage(page, (held) => sparkPositionToMarkdown({ ...args, notes, page: held }));
  const rows = Number(/last (\d+) of 90 events/.exec(md)[1]);
  assert.ok(rows < 50, `${rows} rows`);
  assert.match(
    md,
    new RegExp(`The newest 20 events carry their sentences from the page; the table lists ${rows} of 90\\.`),
  );
  assert.match(md, /The newest 6 of 60 notes are listed\./);
  assert.ok(Buffer.byteLength(md) < 40_000, `${Buffer.byteLength(md)} bytes`);
  const all = sparkPositionToMarkdown({ ...args, notes: notes.slice(0, 5), page });
  assert.match(all, /^## Market notes$/m);
  assert.doesNotMatch(all, /notes are listed/);
});
