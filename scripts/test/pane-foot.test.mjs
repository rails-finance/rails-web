// The foot of the pane beside the timeline (event-pane.tsx, `PaneFoot`): Copy
// for LLM at the left, one value at the right that a press steps through, the
// choice held from event to event, and the ⋮ in one place whichever shows.
// Over fx-export.dom.tsx, an f(x) position's page.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const FLOWS = JSON.parse(readFileSync(new URL("../verify/fixtures/fx-flows.json", import.meta.url), "utf8")).fixtures;
const { terms } = JSON.parse(
  readFileSync(new URL("../fixtures/fx-position-page/open.json", import.meta.url), "utf8"),
).reads;

const browser = await launch();
const js = browser ? await bundle("fx-export.dom.tsx") : null;
const css = browser ? await stylesheet(["../components", "../lib", "../app"]) : "";
const skip = browser ? false : "Chromium did not start";
test.after(() => browser?.close());

async function opened(width) {
  const f = FLOWS.find((x) => x.name === "open") ?? FLOWS[0];
  const { ctx, page } = await openPage(browser, { html: shell(css), js });
  await page.setViewportSize({ width, height: 844 });
  await page.evaluate((x) => window.probe.mount(x), {
    slug: `${f.pool}-${f.id}`,
    resp: f.resp,
    reads: f.reads,
    terms,
  });
  await page.locator("[data-event-id]").first().waitFor();
  await page.waitForTimeout(1500);
  return { ctx, page };
}
/** Each lone event's row, pressed in turn: the foot shows its transaction. */
const lone = (page) => page.locator("[data-event-id] [data-pane-card]");
const foot = (page) => page.locator("[data-pane-foot][data-event-tx-hash]:visible").last();
const value = (page) => foot(page).locator("[data-foot-value]");

test("a press steps from the number to the block, the hash and round again", { skip }, async () => {
  const { ctx, page } = await opened(1280);
  await lone(page).first().click();
  const tx = await foot(page).getAttribute("data-event-tx-hash");
  const block = await foot(page).getAttribute("data-event-block");
  const menu = foot(page).locator("[data-event-menu] > button");
  const at = (await menu.boundingBox()).x;
  await foot(page).getByRole("button", { name: "Copy event for LLM", exact: true }).waitFor();
  assert.match(await value(page).innerText(), /^\d+ of \d+$/);
  assert.match(await value(page).getAttribute("aria-label"), /^Event \d+ of \d+\. Press to show the block number\.$/);
  await value(page).click();
  assert.equal(await value(page).innerText(), block);
  assert.equal(await value(page).getAttribute("title"), `Block ${block}. Press to show the transaction hash.`);
  assert.equal((await menu.boundingBox()).x, at);
  await value(page).click();
  assert.equal(await value(page).innerText(), `${tx.slice(0, 6)}…${tx.slice(-4)}`);
  assert.equal(await value(page).getAttribute("title"), `Transaction ${tx}. Press to show the event number.`);
  assert.equal((await menu.boundingBox()).x, at);
  await value(page).click();
  assert.match(await value(page).innerText(), /^\d+ of \d+$/);
  await ctx.close();
});

test("the choice holds from event to event, and the menu copies the event shown", { skip }, async () => {
  const { ctx, page } = await opened(1280);
  await lone(page).first().click();
  const one = await foot(page).getAttribute("data-event-tx-hash");
  await value(page).click();
  await lone(page).nth(1).click();
  await page.waitForFunction(
    (tx) => document.querySelector("[data-pane-foot]")?.getAttribute("data-event-tx-hash") !== tx,
    one,
  );
  const block = await foot(page).getAttribute("data-event-block");
  assert.equal(await value(page).innerText(), block);
  await foot(page).locator("[data-event-menu] > button").click();
  const items = foot(page).locator("[data-menu-item]");
  assert.deepEqual(await items.evaluateAll((all) => all.map((el) => el.dataset.menuItem)), [
    "copy-hash",
    "copy-block",
    "view-explorer",
    "share-event",
  ]);
  const copied = async (item) => {
    await foot(page).locator(`[data-menu-item="${item}"]`).click();
    await foot(page).locator(`[data-menu-item="${item}"][data-copied]`).waitFor();
    return page.evaluate(() => window.probe.copied.pop());
  };
  assert.equal(await copied("copy-hash"), await foot(page).getAttribute("data-event-tx-hash"));
  assert.equal(await copied("copy-block"), block);
  assert.equal(new URL(await copied("share-event")).pathname, await foot(page).getAttribute("data-event-share"));
  await ctx.close();
});

for (const width of [390, 320])
  test(`the foot is one line at ${width}, with every value`, { skip }, async () => {
    const { ctx, page } = await opened(width);
    await lone(page).first().click();
    await value(page).waitFor();
    for (let i = 0; i < 3; i++) {
      const [box, wide, room, tops, cut] = await foot(page).evaluate((el) => [
        el.getBoundingClientRect().height,
        // The menu's button and its press area stand past the foot's end, in the
        // sheet's side room: what counts is that no box round it scrolls sideways.
        (() => {
          let most = document.scrollingElement.scrollWidth - innerWidth;
          for (let up = el.parentElement; up; up = up.parentElement)
            if (/auto|scroll|hidden|clip/.test(getComputedStyle(up).overflowX))
              most = Math.max(most, up.scrollWidth - up.clientWidth);
          for (const b of el.querySelectorAll("button")) {
            const at = b.getBoundingClientRect();
            most = Math.max(most, Math.ceil(at.right - innerWidth), Math.ceil(-at.left));
          }
          return most;
        })(),
        el.querySelector("[data-foot-value]").getBoundingClientRect().left -
          el.querySelector("[data-copy-llm]").getBoundingClientRect().right,
        [...el.querySelectorAll("button")].map((b) => {
          const r = b.getBoundingClientRect();
          return Math.round(r.top + r.height / 2);
        }),
        // Every word and icon drawn in the foot, inside each box that clips.
        (() => {
          const drawn = [...el.querySelectorAll("svg")].map((x) => [x.tagName, x.getBoundingClientRect()]);
          const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let t = words.nextNode(); t; t = words.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(t);
            const at = range.getBoundingClientRect();
            if (at.width > 0) drawn.push([t.nodeValue, at]);
          }
          const boxes = [new DOMRect(0, 0, innerWidth, innerHeight)];
          for (let up = el; up; up = up.parentElement)
            if (getComputedStyle(up).overflowX !== "visible") boxes.push(up.getBoundingClientRect());
          return drawn
            .filter(([, at]) => at.width > 0 && boxes.some((b) => at.left < b.left - 0.5 || at.right > b.right + 0.5))
            .map(([name]) => name);
        })(),
      ]);
      assert.equal(box, 48);
      assert.ok(wide <= 0, `${wide}px too wide`);
      assert.deepEqual(cut, []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.ok(room >= 12, `${room}px between the button and the value`);
      assert.equal(tops.length, 3);
      assert.ok(Math.max(...tops) - Math.min(...tops) <= 1, `on one line: ${tops}`);
      await value(page).click();
    }
    await ctx.close();
  });

// The longest a foot holds at 320, its words put in place of the sample's: a
// transaction of several events drawn as one, and a copy the browser refused.
for (const [name, count, refused] of [
  ["a transaction's range of numbers", "1,234–1,236 of 12,345", false],
  ["a copy that failed", "12,345 of 12,345", true],
])
  test(`at 320 the value is cut before the button or the menu: ${name}`, { skip }, async () => {
    const { ctx, page } = await opened(320);
    await lone(page).first().click();
    await value(page).waitFor();
    const button = foot(page).locator("[data-copy-llm]");
    if (refused) {
      await page.evaluate(() => {
        navigator.clipboard.writeText = () => Promise.reject(new Error("refused"));
      });
      await button.click();
    }
    const words = refused ? "Not copied. Press again." : "Copy event for LLM";
    await button.getByText(words, { exact: true }).waitFor();
    const seen = await foot(page).evaluate((el, text) => {
      const at = el.querySelector("[data-place-count]");
      at.textContent = text;
      const said = el.querySelector("[data-copy-llm]");
      const range = document.createRange();
      range.selectNodeContents(said);
      const wide = (x) => x.getBoundingClientRect();
      const end = wide(el.querySelector("[data-foot-value]")).right;
      return {
        words: range.getBoundingClientRect().width <= wide(said).width + 0.5,
        apart: wide(el.querySelector("[data-foot-value]")).left - wide(said).right,
        menuAfter: wide(el.querySelector("[data-event-menu] > button")).left >= end,
        menuPast: wide(el.querySelector("[data-event-menu] svg")).right - wide(el).right,
        cut: [at, at.parentElement].some((x) => x.scrollWidth > x.clientWidth),
        page: document.documentElement.scrollWidth,
      };
    }, count);
    assert.equal(await button.innerText(), words);
    assert.ok(seen.words, "the button's words are whole");
    assert.ok(seen.apart >= 12, `${seen.apart}px between the button and the value`);
    assert.ok(seen.menuAfter, "the menu stands after the value");
    assert.ok(seen.menuPast <= 0.5, `the menu's dots ${seen.menuPast}px past the foot`);
    assert.ok(seen.cut, "the value is cut");
    assert.equal(seen.page, 320);
    await ctx.close();
  });
