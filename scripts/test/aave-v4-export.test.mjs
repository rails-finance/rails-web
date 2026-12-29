// An Aave V4 position's copy (ui-jobs 1244): the page's overview and what is
// under it, the newest events in the page's sentences, one numbered table, and
// nothing asked for at the press. That an event's words equal its card's is
// aave-v4-export-words.test.mjs's.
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
const { readAaveV4PageFixture } = await import("../../lib/aave-v4/position-page-fixture.ts");

const CEILING = 40_000;
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/aave-v4-position-page");
const browser = await launch();
const js = browser ? await bundle("aave-v4-export.dom.tsx") : null;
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
/** The text nodes under "More", its buttons and marks aside; none where the page has no "More". */
const underMore = (page) =>
  page.locator("body").evaluate((body) => {
    const pane = body.querySelector("[data-more-pane]");
    if (!pane) return [];
    const walk = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT);
    const out = [];
    while (walk.nextNode())
      if (!walk.currentNode.parentElement.closest("button,svg,.sr-only,[role=tooltip],[data-prov-hidden]"))
        out.push(walk.currentNode.textContent);
    return out;
  });

/** The copy of a fixture's page. `cut` changes what the page was served. */
async function copyOf(name, { cut, base } = {}) {
  const file = path.join(DIR, `${name}.json`);
  const { wallet } = JSON.parse(readFileSync(file, "utf8"));
  const read = await readAaveV4PageFixture(file, wallet, "Main");
  const tail = { ...read, ...cut?.(read) };
  const { ctx, page } = await openPage(browser, { html: shell(css), js });
  page.setDefaultTimeout(10_000);
  await page.evaluate((x) => window.probe.mount(x), { wallet, tail, base });
  await page.locator("[data-event-id]").first().waitFor();
  await page.waitForTimeout(1500);
  const summary = await page
    .locator("[data-first-view-summary]")
    .evaluate((el) => el.textContent)
    .catch(() => null);
  const pane = await underMore(page);
  const before = await page.evaluate(() => window.probe.asked.length);
  await page.getByRole("button", { name: "Share and export" }).first().click();
  await page.getByText("Copy as Markdown for LLMs").first().click();
  await page.waitForFunction(() => window.probe.copied.length > 0);
  const [md, asked] = await page.evaluate((n) => [window.probe.copied.pop(), window.probe.asked.slice(n)], before);
  await ctx.close();
  if (process.env.OUT) writeFileSync(`${process.env.OUT}/v4-${name}${base ? "-base" : ""}.md`, md);
  assert.deepEqual(asked, [], "nothing is asked for at the press");
  assert.ok(!/undefined|NaN|\[object|•|^- ,/m.test(md));
  assert.deepEqual(missing(md, pane), []);
  assert.ok(Buffer.byteLength(md) < CEILING, `${Buffer.byteLength(md)} bytes`);
  return { md, summary, tail, saved: { wallet, tail, base } };
}

const section = (md, heading) => md.split(/^(?=## )/m).find((s) => s.startsWith(`## ${heading}`)) ?? "";
const told = (md) =>
  section(md, "What each event did")
    .split(/^(?=### )/m)
    .slice(1);

for (const name of ["sample", "past-line", "closed", "two-hubs", "one-hub-repaid"])
  test(`${name}: every event carries its sentences, under the overview`, opts, async () => {
    const { md, tail } = await copyOf(name);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(told(md).length, tail.events.length);
    assert.ok(told(md).every((e) => /^- \S/m.test(e)));
    const overview = section(md, "Overview");
    assert.ok(overview.length > 80);
    // Two figures, or a figure and its reason, never run together.
    assert.doesNotMatch(overview, /\d[KMBT]?[+$]|—[A-Z]/);
    // The overview states the position once.
    assert.equal(section(md, "Headlines"), "");
    assert.match(md, new RegExp(`^- \\*\\*Events:\\*\\* ${tail.events.length}$`, "m"));
  });

test("a swap is one row, given then received", opts, async () => {
  const { md } = await copyOf("sample");
  assert.match(md, /^\| \d+ \| .*WETH → wstETH \| 5 → 4\.02 \|/m);
});

const longer = (n) => (t) => ({
  events: Array.from({ length: n }, (_, i) => {
    const e = t.events[i % t.events.length];
    const at = { blockNumber: 25_000_000 + i, timestamp: 1_787_000_000 + i * 3600 };
    return { ...e, ...at, id: `0x${String(i).padStart(64, "0")}-1`, txHash: `0x${String(i).padStart(64, "0")}` };
  }),
});

test("a long history the page holds the newest part of keeps the timeline's numbers", opts, async () => {
  const { md } = await copyOf("windowed", { cut: (t) => ({ ...longer(70)(t), spokeTotalEvents: 1200 }) });
  assert.match(
    md,
    /The newest 20 events carry their sentences from the page; the table lists 50 of 1,200\. The rest of the history is left out here; the CSV holds every event\./,
  );
  assert.equal(told(md).length, 20);
  assert.match(told(md).at(-1), /^### 1,200 · /);
  assert.match(md, /^## Recent activity \(last 50 of 1,200 events, oldest first\)$/m);
  assert.match(md, /^\| 1,151 \| /m);
  assert.match(md, /^- \*\*Events:\*\* 1,200$/m);
  // The first row held is not the position's first event.
  assert.doesNotMatch(md, /\*\*Opened:\*\*/);
});

test("events left out and not counted: the copy gives no total and offers no whole file", opts, async () => {
  const { md, tail } = await copyOf("uncounted");
  assert.match(md, /Earlier events are left out here\. Balances/);
  assert.doesNotMatch(md, /CSV holds every event/);
  assert.match(md, /^- \*\*Peak collateral:\*\* not read — The page has not read/m);
  assert.match(
    md,
    new RegExp(
      `^- \\*\\*Events:\\*\\* ${tail.events.length} read; older ones are left out, and how many is not known$`,
      "m",
    ),
  );
});

test("another account's event names it, and the copy says the CSV does not hold it", opts, async () => {
  const other = `0x${"8".repeat(40)}`;
  const { md } = await copyOf("closed", {
    cut: (t) => ({
      events: t.events.map((e, i) =>
        i === 1
          ? {
              ...e,
              context: {
                ...e.context,
                data: {
                  ...e.context.data,
                  owner: other,
                  otherPosition: true,
                  allSupplies: undefined,
                  allDebts: undefined,
                },
              },
            }
          : e,
      ),
    }),
  });
  assert.match(md, /^### 2 · .* · for 0x8888/m);
  assert.match(md, /An action marked "for" an address moved that account's position\. The CSV does not hold it\./);
});

test("Base's page draws no overview: its headlines stand, and say what they cover", opts, async () => {
  const { md } = await copyOf("windowed", { base: true });
  assert.ok(section(md, "Headlines").length > 40);
  assert.ok(told(md).length > 0);
  assert.match(
    md,
    /The counts and peaks cover the newest 14 events alone, and the interest is left out because it needs every event\./,
  );
  // Its older deposits would read as a balance that came with no event.
  assert.doesNotMatch(md, /interest carry|Interest over its life|swap aggregator/);
});

const family = await copies("aave-v4-export.dom.tsx", "aave-v4");
test.after(family.close);

test("an event's copy has the words the page's copy gives it, and its figures", opts, async () => {
  await family.sameEvents("sample", await copyOf("sample"));
});
