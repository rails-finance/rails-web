// A Sky Savings position's copy (ui-jobs 1244): the page's overview and what is
// under it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press. That an event's words equal its card's is
// sky-savings-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copies } from "./export-page.mjs";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { readSkyFixture } = await import("../../lib/sky-savings/position-page-fixture.ts");

const CEILING = 40 * 1024;
const FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures/sky-savings-position-page/sample.json",
);
const browser = await launch();
const js = browser ? await bundle("sky-savings-export.dom.tsx") : null;
// Styled, since a figure's parts are told apart by how they are laid out.
const css = browser ? await stylesheet(["../components", "../lib"]) : "";
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

/** Each run of words the page holds under "More", figures aside, is in the copy. */
const missing = (md, pane) => {
  const plain = (s) =>
    s
      .replace(/[^a-zA-Z’' ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const under = plain(md);
  return pane.map(plain).filter((s) => s.split(" ").length > 3 && !under.includes(s));
};
/** The text nodes under "More", its buttons and marks aside. */
const underMore = (page) =>
  page.locator("[data-more-pane]").evaluate((pane) => {
    const walk = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT);
    const out = [];
    while (walk.nextNode())
      if (!walk.currentNode.parentElement.closest("button,svg,.sr-only,[role=tooltip],[data-prov-hidden]"))
        out.push(walk.currentNode.textContent);
    return out;
  });

/** The copy of the fixture's page. `cut` changes what the page was served. */
async function copyOf(name, cut = (d) => d) {
  const { holder } = JSON.parse(readFileSync(FILE, "utf8"));
  const data = cut(await readSkyFixture(FILE, holder.toLowerCase()));
  const { ctx, page } = await openPage(browser, { html: shell(css), js });
  page.setDefaultTimeout(10_000);
  await page.evaluate((x) => window.probe.mount(x), data);
  await page.locator("[data-event-id]").first().waitFor();
  await page.waitForTimeout(1000);
  const pane = await underMore(page);
  const before = await page.evaluate(() => window.probe.asked.length);
  await page.getByRole("button", { name: "Share and export" }).first().click();
  await page.getByText("Copy as Markdown for LLMs").first().click();
  await page.waitForFunction(() => window.probe.copied.length > 0);
  const [md, asked] = await page.evaluate((n) => [window.probe.copied.pop(), window.probe.asked.slice(n)], before);
  await ctx.close();
  if (process.env.OUT) writeFileSync(`${process.env.OUT}/sky-${name}.md`, md);
  assert.deepEqual(asked, [], "nothing is asked for at the press");
  assert.ok(!/undefined|NaN|\[object|•|^- ,/m.test(md));
  assert.ok(pane.length > 10);
  assert.deepEqual(missing(md, pane), []);
  assert.ok(Buffer.byteLength(md) < CEILING, `${Buffer.byteLength(md)} bytes`);
  return { md, total: data.timeline.total, saved: data };
}

const section = (md, heading) => md.split(/^(?=## )/m).find((s) => s.startsWith(`## ${heading}`)) ?? "";
const told = (md) =>
  section(md, "What each event did")
    .split(/^(?=### )/m)
    .slice(1);
const numbers = (md) => told(md).map((e) => Number(/^### ([\d,]+)/.exec(e)[1].replace(/,/g, "")));

test("a short history: every event carries its sentences, under the overview", opts, async () => {
  const { md, total } = await copyOf("whole");
  assert.match(md, /Every event listed carries its sentences from the page\./);
  assert.deepEqual(
    numbers(md),
    Array.from({ length: total }, (_, i) => i + 1),
  );
  assert.ok(told(md).every((e) => /^- \S/m.test(e)));
  assert.ok(section(md, "Overview").length > 80);
  assert.ok(md.indexOf("## What each event did") < md.indexOf("## Events (all"));
  // A deposit adds on the position's side, and a withdrawal takes away.
  assert.match(md, /\[Deposit\]\([^)]+\) \| \+30,000,000 USDS; \+28,093,728\.\d+ sUSDS \|/);
  assert.match(md, /\[Withdrawal\]\([^)]+\) \| −2,716,431\.\d+ sUSDS; −3,000,000 USDS \|/);
  assert.match(md, /This is the address’s first event, so no interest had built up before it\./);
});

/** The page served its newest 60 of 1,000 events. */
const longer = (d) => {
  const [e] = d.timeline.events;
  const events = Array.from({ length: 60 }, (_, i) => ({
    ...d.timeline.events[i % d.timeline.events.length],
    id: `${e.txHash}:${i}`,
    blockNumber: e.blockNumber - i,
    timestamp: e.timestamp - i * 3600,
  }));
  return { ...d, timeline: { ...d.timeline, events, total: 1000 } };
};

test("a long history: the newest 20 carry sentences, and the head says what is left out", opts, async () => {
  const { md } = await copyOf("long", longer);
  assert.match(
    md,
    /The newest 20 events carry their sentences from the page; the table lists 50 of 1,000\. The rest of the history is left out here\./,
  );
  assert.doesNotMatch(md, /CSV holds every event/);
  assert.match(md, /The list holds 60 of 1,000 events, .* Earlier events are left out\./);
  assert.deepEqual(
    numbers(md),
    Array.from({ length: 20 }, (_, i) => 981 + i),
  );
  assert.match(md, /^\| 1000 \| /m);
});

const family = await copies("sky-savings-export.dom.tsx", "sky");
test.after(family.close);

test(
  "an event's copy has its words and, under Figures, what the page's copy says in full (ui-jobs 1322)",
  opts,
  async () => {
    const { md, saved } = await copyOf("whole");
    const pages = new Map(told(md).map((p) => [/^### ([\d,]+)/.exec(p)[1], p]));
    const got = (await family.eventCopies("whole", saved)).filter(({ n }) => pages.has(n));
    assert.ok(got.length > 0);
    for (const { n, md: one } of got) {
      const page = pages.get(n);
      assert.ok(one.startsWith(`# ${page.split("\n")[0].split(" · ").slice(2).join(" · ")}, `), one);
      const [, total] = /(?:makes|stood at) (\S+) USDS/.exec(page);
      assert.match(one, /### sUSDS and interest/);
      assert.ok(one.includes(`**Interest earned since the first event:** ${total} USDS`), `${total}\n${one}`);
    }
  },
);
