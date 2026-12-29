// What an f(x) position's two copies put on the clipboard (ui-jobs 1244), over
// recorded answers: the page's sentences, how many events carry them, no
// request at the press, and every note a marked word opens (1245). That each
// event's words equal its card's is fx-export-words.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TERM_NOTES } from "../../lib/shared/term-notes.ts";
import { copies } from "./export-page.mjs";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const FLOWS = JSON.parse(readFileSync(new URL("../verify/fixtures/fx-flows.json", import.meta.url), "utf8")).fixtures;
const { terms } = JSON.parse(
  readFileSync(new URL("../fixtures/fx-position-page/open.json", import.meta.url), "utf8"),
).reads;

/** An export stays under this, so an assistant takes it whole. */
const CEILING = 40 * 1024;

const browser = await launch();
const js = browser ? await bundle("fx-export.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

async function opened(name) {
  const f = FLOWS.find((x) => x.name === name);
  const { ctx, page } = await openPage(browser, { html: shell('<meta charset="utf-8">'), js });
  const saved = { slug: `${f.pool}-${f.id}`, resp: f.resp, reads: f.reads, terms };
  await page.evaluate((x) => window.probe.mount(x), saved);
  await page.locator("[data-event-id]").first().waitFor();
  await page.waitForTimeout(1500);
  /** The clipboard after a press, and what the press asked for. */
  const press = async (open, row) => {
    const before = await page.evaluate(() => window.probe.asked.length);
    await open.click();
    await row.first().click();
    await page.waitForFunction(() => window.probe.copied.length > 0);
    return page.evaluate((n) => [window.probe.copied.pop(), window.probe.asked.slice(n)], before);
  };
  return {
    ctx,
    page,
    saved,
    position: () =>
      press(page.getByRole("button", { name: /share/i }).first(), page.getByText("Copy as Markdown for LLMs")),
    event: () =>
      press(page.locator("[data-event-menu] button").last(), page.locator('[data-menu-item="copy-for-llm"]')),
  };
}

const section = (md, heading) => md.split(/^(?=## )/m).find((s) => s.startsWith(`## ${heading}`)) ?? "";
/** The text the page holds under "More", closed. */
const more = (page) =>
  page.locator("[data-more-pane]").evaluate((pane) =>
    [...pane.querySelectorAll("p,li,h4")].map((el) => {
      const at = el.cloneNode(true);
      for (const x of at.querySelectorAll("svg,.sr-only,[aria-hidden=true]:not([data-prov-exact])")) x.remove();
      return { text: at.textContent, chart: el.closest("[data-about-chart]") != null };
    }),
  );
const events = (md) =>
  section(md, "What each event did")
    .split(/^(?=### )/m)
    .slice(1);
/** A sentence with its figures and icons' tickers taken out. */
const wordsOf = (s) =>
  s
    .replace(/[\d.,]+[KMBT]?/g, "#")
    .replace(/\s+/g, " ")
    .trim();

test(
  "a short history: every event carries its sentences, the summary is the page's, and nothing is asked for",
  opts,
  async () => {
    const p = await opened("open-funding");
    const drawn = await p.page.locator("[data-first-view-summary]").evaluate((el) => el.firstChild.textContent);
    const [md, asked] = await p.position();
    assert.deepEqual(asked, []);
    assert.match(md, /Every event listed carries its sentences from the page\./);
    assert.equal(events(md).length, 17);
    assert.ok(events(md).every((e) => /^- \S/m.test(e)));
    const said = wordsOf(section(md, "Overview"));
    for (const s of drawn.split(/(?<=\.) (?=[A-Z])/)) assert.ok(said.includes(wordsOf(s)), s);
    // All of "More", and nothing on how to read the chart: that is the "?"'s.
    const under = section(md, "More");
    assert.ok(!under.includes("### Reading the chart"));
    const pane = await more(p.page);
    assert.ok(pane.length > 0 && pane.every((x) => !x.chart));
    for (const x of pane) assert.ok(wordsOf(under).includes(wordsOf(x.text.replace(/^•/, ""))), x.text);
    // The initial an asset without a mark draws is its icon.
    assert.match(md, /^- \*\*Collateral:\*\* 1\.990383677515562908 stETH;/m);
    // Six rebalances name the min price; its rule stands once, after the prose.
    assert.equal(events(md).filter((e) => e.includes("The pool judged the tick at the min price, $")).length, 6);
    const rule = TERM_NOTES["fx-min-price"].text[0];
    assert.equal(md.split(rule).length, 2);
    assert.ok(md.indexOf(rule) > md.indexOf("## What each event did"));
    assert.ok(Buffer.byteLength(md) < CEILING);
    // The overview states the position once.
    assert.equal(section(md, "Position"), "");
    assert.match(md, /read at block \d+\. Funding/);
    await p.ctx.close();
  },
);

test(
  "text that stands with no More follows the summary, with no heading and no mention of the button",
  opts,
  async () => {
    const under = await opened("open-funding");
    const [closed] = await under.position();
    await under.ctx.close();
    const p = await opened("open-funding");
    await p.page.locator("[data-more-pane]").evaluate((pane) => {
      pane.dataset.morePane = "shown";
      pane.classList.remove("hidden");
      for (const x of pane.children) x.classList.remove("hidden");
    });
    const [md] = await p.position();
    const line = "The page shows the text below when the reader presses More under the overview.";
    assert.ok(closed.includes(line));
    assert.ok(!/^## More/m.test(md));
    assert.ok(!md.includes(line));
    // The same text, once, and nothing else changed.
    // Each copy's own minute aside.
    const plain = (s) => s.replace(/ taken [\d: -]+ UTC/, "").replace(/\s+/g, " ");
    assert.equal(plain(md), plain(closed.replace("## More", "").replace(line, "")));
    await p.ctx.close();
  },
);

test("a long history: the newest 20 carry sentences, and the head says the table lists more", opts, async () => {
  const p = await opened("busiest");
  const [md, asked] = await p.position();
  assert.deepEqual(asked, []);
  assert.match(
    md,
    /The newest 20 events carry their sentences from the page; the table lists 50 of [\d,]+\. The rest of the history is left out here; the CSV holds every event\./,
  );
  const told = events(md).map((e) => Number(/^### ([\d,]+)/.exec(e)[1].replace(/,/g, "")));
  assert.deepEqual(
    told,
    Array.from({ length: 20 }, (_, i) => 241 + i),
  );
  assert.match(md, /^\| 260 \| /m);
  await p.ctx.close();
});

test("the most rebalanced history stays under the ceiling", opts, async () => {
  const p = await opened("redemptions");
  assert.ok(Buffer.byteLength((await p.position())[0]) < CEILING);
  await p.ctx.close();
});

test("one event's copy: its sentences, its place, and the \"?\" panel's text", opts, async () => {
  const p = await opened("open-funding");
  await p.page
    .locator("[data-event-id]")
    .first()
    .click({ position: { x: 300, y: 15 } });
  await p.page.locator("[data-event-menu] button").last().waitFor();
  await p.page.waitForTimeout(500);
  const whole = events((await p.position())[0]).at(-1);
  const [md, asked] = await p.event();
  // The press makes the read Figures makes.
  assert.ok(asked.length <= 1 && asked.every((url) => url.startsWith("/api/chain/fx/event-state?")), `${asked}`);
  assert.match(md, /^- \*\*Event:\*\* 17 of 17, counted from the first$/m);
  // The same sentences in both copies.
  const bullets = (s) => s.split("\n").filter((l) => l.startsWith("- "));
  assert.deepEqual(bullets(section(md, "What happened")), bullets(whole));
  assert.match(section(md, "Figures"), /\*\*After this event:\*\* 2,172\.719023128541019292 fxUSD/);
  assert.match(section(md, "How adjusting works"), /Positions are tick-tree shares/);
  // The family serves no page of the event as Markdown, so its menu offers the copy alone.
  assert.equal(await p.page.getByText("View as Markdown").count(), 0);
  await p.ctx.close();
});

test("every note of the page's list reaches an export under the words that open it", opts, async () => {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const notes = await page.evaluate(() => window.probe.notes());
  assert.ok(notes.length > 0);
  for (const n of notes) {
    assert.deepEqual(n.drawn, [n.key]);
    assert.deepEqual(n.met, [n.key]);
    assert.equal(n.said, "It says a marked word.");
    assert.ok(n.md.includes(`### ${n.note.title}`), n.key);
    for (const t of n.note.text) assert.ok(n.md.includes(t), n.key);
    assert.match(n.md, /do not suggest adding it to the text/);
  }
  await ctx.close();
});

const family = await copies("fx-export.dom.tsx", "fx");
test.after(family.close);

test("each kind of event's copy has the words the page's copy gives it", opts, async () => {
  const p = await opened("open-funding");
  const [md] = await p.position();
  await p.ctx.close();
  await family.sameEvents("open-funding", { saved: p.saved, md });
});
