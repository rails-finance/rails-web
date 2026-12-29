// A part of a position page that throws leaves the rest standing: its place
// says so (components/shared/part-fault.tsx), an event's row keeps its place,
// date and transaction (fault-row.tsx), and the part is drawn again over
// another event or new data. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("part-faults.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

const LINE = "This part could not be shown.";
const TX = `0x${"3".repeat(64)}`;

async function open(how, bad, viewport = { width: 1280, height: 900 }) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport });
  const thrown = [];
  const said = [];
  page.on("pageerror", (e) => thrown.push(e.message));
  page.on("console", (m) => m.text().startsWith(LINE) && said.push(m.text().split("\n")[0]));
  const t = async (fn, ...args) => {
    const got = await page.evaluate(([f, a]) => window.t[f](...a), [fn, args]);
    await page.waitForTimeout(200);
    return got;
  };
  const set = (names) => page.evaluate((b) => void (window.bad = b), names);
  await set(bad);
  await t(how);
  const seen = () =>
    page.evaluate(() => ({
      parts: [...document.querySelectorAll("[data-part]")].map((e) => e.dataset.part),
      lines: [...document.querySelectorAll("[data-part-fault]")].length,
      rows: [...document.querySelectorAll("[data-event-id]")].map((e) => e.dataset.eventId),
      heading: document.querySelector("h1")?.textContent,
    }));
  const done = async () => {
    assert.deepEqual(thrown, [], "nothing reached the page");
    await ctx.close();
  };
  return { page, t, set, seen, said, done };
}
const ROWS = ["e3", "e2", "e1"];

for (const name of ["overview", "notice"])
  test(`the ${name} throws: its place says so and the rest stands`, opts, async () => {
    const { seen, said, done } = await open("mount", [name]);
    const at = await seen();
    assert.equal(at.lines, 1);
    assert.deepEqual(at.rows, ROWS);
    assert.equal(at.heading, "Heading");
    for (const other of ["overview", "notice"]) assert.equal(at.parts.includes(other), other !== name);
    assert.ok(!at.parts.includes(name));
    assert.ok(said[0].startsWith(`${LINE} ${name}: Error: thrown in ${name}`), said[0]);
    await done();
  });

test("the activity's figures throw: its tab says so", opts, async () => {
  // The tab goes with the chart, which this life has.
  const { page, t, seen, done } = await open("mount", ["activity", "charts"]);
  await t("tab", "activity");
  assert.equal(await page.locator("[data-part-fault]").count(), 2, "the strip's and the tab's");
  assert.deepEqual((await seen()).rows, ROWS);
  await done();
});

test("the map throws: its tab says so, and the figures stand", opts, async () => {
  const { page, t, seen, done } = await open("mount", ["map"], { width: 390, height: 844 });
  await t("seen");
  await t("tab", "map");
  assert.equal(await page.locator("#event-pane-panel [data-part-fault]").innerText(), LINE);
  assert.deepEqual((await seen()).rows, ROWS);
  await t("tab", "figures");
  assert.match(await t("figures"), /today figure/);
  await done();
});

test("a chart over a history it cannot read: the overview, its text and the list stand", opts, async () => {
  const { page, seen, done } = await open("mount", ["charts"]);
  const at = await seen();
  assert.ok(at.parts.includes("overview") && at.parts.includes("text"), at.parts.join());
  assert.deepEqual(at.rows, ROWS);
  assert.match(await page.locator("[data-pane-none]").first().innerText(), new RegExp(LINE));
  await done();
});

test("a chart that throws once is drawn by Try again; one that throws again has no button", opts, async () => {
  const again = await open("charts", ["chart"]);
  assert.deepEqual((await again.seen()).parts, ["text"]);
  // The strip states it, and the Chart tab has the button.
  assert.equal(await again.page.locator("[data-pane-strip] button").count(), 0);
  await again.set([]);
  await again.page.locator("[data-pane-none] button").first().dispatchEvent("click");
  await again.page.waitForTimeout(200);
  assert.deepEqual((await again.seen()).parts.sort(), ["chart", "text"]);
  assert.equal(await again.page.locator("[data-pane-none]").count(), 0);
  await again.done();

  const still = await open("charts", ["chart"]);
  await still.page.locator("[data-pane-none] button").first().dispatchEvent("click");
  await still.page.waitForTimeout(200);
  assert.equal(await still.page.locator("[data-pane-none] button").count(), 0);
  assert.match(await still.page.locator("[data-pane-none]").first().innerText(), new RegExp(`^${LINE}$`));
  await still.done();
});

test("a phone's strip has the button, with no Chart tab beside it", opts, async () => {
  const { page, done } = await open("charts", ["chart"], { width: 390, height: 844 });
  assert.equal(await page.locator("[data-pane-strip] [data-part-fault] button").count(), 1);
  await done();
});

test("the text under the overview throws: the chart stands", opts, async () => {
  const { seen, done } = await open("charts", ["text"]);
  const at = await seen();
  assert.deepEqual([at.parts, at.lines], [["chart"], 1]);
  await done();
});

for (const [name, other] of [
  ["figures", "explanation"],
  ["explanation", "figures"],
])
  test(`an event's ${name} throw: the ${other} left, and another event is whole`, opts, async () => {
    const { page, t, seen, said, done } = await open("mount", [`${name} e3`]);
    await t("tab", "figures");
    await t("choose", "e3");
    await t("seen");
    assert.deepEqual((await seen()).parts.slice(-1), [`${other} e3`]);
    assert.equal(await page.locator(`[data-pane-slot="${name}"]`).innerText(), LINE);
    assert.ok(said[0].startsWith(`${LINE} event ${name}, transaction ${TX}: Error`), said[0]);
    await t("choose", "e2");
    await t("seen");
    const at = await seen();
    assert.equal(at.lines, 0);
    assert.ok(at.parts.includes("figures e2") && at.parts.includes("explanation e2"));
    await done();
  });

test("an event's card throws: its row keeps its place, date and transaction, and the pane says so", opts, async () => {
  const { page, t, set, seen, done } = await open("mount", []);
  await t("tab", "figures");
  await t("choose", "e2");
  await t("seen");
  assert.match(await t("figures"), /figures e2/);
  // New data, which the card of another event cannot draw.
  await set(["card e3"]);
  await t("again");
  assert.deepEqual((await seen()).rows, ROWS);
  const row = page.locator('[data-event-id="e3"] [data-fault-row]');
  assert.match(await row.innerText(), new RegExp(`${LINE.replace(".", "\\.")}[^]*17 Nov 2023[^]*0x3333`));
  assert.equal(await row.getAttribute("data-event-number"), "3");
  assert.match(await row.locator("a").getAttribute("href"), new RegExp(TX));
  assert.match(await t("figures"), /figures e2/, "the chosen event keeps its figures");
  await row.click({ position: { x: 5, y: 5 } });
  await page.waitForTimeout(400);
  assert.deepEqual([await t("title"), await t("figures")], ["Supply", LINE]);
  assert.ok(!(await seen()).parts.includes("explanation e2"));
  // Data it can draw again.
  await set([]);
  await t("again");
  await t("seen");
  assert.equal(await page.locator("[data-fault-row]").count(), 0);
  assert.match(await t("figures"), /figures e3/);
  await done();
});

test("today's figures throw: the pane says so, and an event's stand", opts, async () => {
  const { t, seen, done } = await open("mount", ["today figure"]);
  assert.deepEqual([await t("title"), await t("figures")], ["Latest reading", LINE]);
  await t("choose", "e3");
  await t("seen");
  assert.ok((await seen()).parts.includes("figures e3"));
  await done();
});

for (const [name, other] of [
  ["note words", "note figures"],
  ["note figures", "note words"],
])
  test(`a market note's ${name.slice(5)} throw: the rest of it stands`, opts, async () => {
    const { seen, done } = await open("note", [name]);
    const at = await seen();
    assert.deepEqual([at.parts, at.lines], [[other], 1]);
    await done();
  });

test("a part that throws on the server: the page is sent, and the browser draws the rest", opts, async () => {
  const { page, t, seen, done } = await open("serve", ["overview"]);
  assert.equal(await page.locator("h1").innerText(), "Heading");
  await t("hydrate");
  await page.waitForTimeout(300);
  const at = await seen();
  assert.deepEqual([at.lines, at.rows, at.parts], [1, ROWS, ["notice"]]);
  await done();
});
