// A marked term's note (components/shared/term.tsx): opened and closed by
// pointer and keyboard, and left out of the copied text. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { TERM_NOTES } from "../../lib/shared/term-notes.ts";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("term.dom.tsx"),
  stylesheet(["../components/shared", "../lib/shared"]),
]);
after(() => browser?.close());
const skip = browser ? false : "no Chromium to launch";
const html = shell(css).replace("<head>", '<head><meta charset="utf-8">');

/** Until the note holds the focus, so it is read out. */
const inNote = (page) =>
  page.waitForFunction(() => document.activeElement?.matches("[data-term-note=popover]"), null, { timeout: 2000 });

async function open(size) {
  const { page } = await openPage(browser, { html, js });
  if (size) await page.setViewportSize(size);
  const term = page.getByRole("button", { name: "Price moves, open note" }).first();
  await term.waitFor();
  return { page, term, focused: () => term.evaluate((el) => document.activeElement === el) };
}

test("a press opens the note in a popover; Escape closes it and focus returns", { skip }, async () => {
  const { page, term, focused } = await open({ width: 1280, height: 800 });
  assert.equal(await term.getAttribute("aria-expanded"), "false");
  await term.focus();
  await page.keyboard.press("Enter");
  const note = page.locator("[data-term-note=popover]");
  await note.getByText("What the tokens gained or lost").waitFor();
  assert.equal(await term.getAttribute("aria-expanded"), "true");
  await inNote(page);
  await page.keyboard.press("Escape");
  await note.waitFor({ state: "detached" });
  assert.equal(await focused(), true);
});

test("a second press, a press elsewhere and Tab each close it; Tab goes on from the term", { skip }, async () => {
  const { page, term, focused } = await open({ width: 1280, height: 800 });
  const note = page.locator("[data-term-note=popover]");
  await term.click();
  await note.waitFor();
  await term.click();
  await note.waitFor({ state: "detached" });
  await term.click();
  await note.waitFor();
  await page.mouse.click(900, 600);
  await note.waitFor({ state: "detached" });
  await term.click();
  await inNote(page);
  await page.keyboard.press("Tab");
  await note.waitFor({ state: "detached" });
  assert.equal(await focused(), false);
  assert.equal(await page.locator("[data-copy-prose]").evaluate((el) => document.activeElement === el), true);
});

test("on a phone the note is a sheet, and closing it gives the term its focus", { skip }, async () => {
  const { page, term, focused } = await open({ width: 390, height: 844 });
  await term.click();
  const note = page.locator("[data-term-note=sheet]");
  await note.getByText("What the tokens gained or lost").waitFor();
  await page.keyboard.press("Escape");
  await note.waitFor({ state: "detached" });
  assert.equal(await focused(), true);
});

test("the copied text has the term and not its note", { skip }, async () => {
  const { page } = await open({ width: 1280, height: 800 });
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (t) => void (window.copied = t) },
    }),
  );
  await page.locator("[data-copy-prose]").click();
  await page.locator("[data-copy-prose-said]", { hasText: "Copied" }).waitFor();
  assert.equal(
    await page.evaluate(() => window.copied),
    "Supplied $10K and earned $300 of interest.\nPrice moves added $500, leaving $10.8K supplied.",
  );
});

test("Aave V3: each side's sum ends in its price move, and a term is marked once", { skip }, async () => {
  const { page } = await open({ width: 390, height: 844 });
  const text = page.locator("#aave");
  assert.deepEqual((await text.innerText()).replace(/•\s*/g, "").split("\n").filter(Boolean), [
    "Over its lifetime, this position supplied $10K and earned $300 of interest; $2.0K withdrawn. Price moves added $4.5K, leaving $13K supplied.",
    "Borrowed $5.0K, then $500 repaid. Price moves took away $300, leaving $4.2K owed.",
  ]);
  assert.deepEqual(await text.locator("[data-term]").allInnerTexts(), ["lifetime", "Price moves"]);
});

test(
  "text of sixty words or fewer stands open with no More, longer text has it: chosen once the read is in, and kept",
  { skip },
  async () => {
    const { page } = await open({ width: 1280, height: 800 });
    const pane = page.locator("#standing [data-more-pane]");
    const more = page.locator("#standing [data-more-toggle]");
    const words = (n) => page.evaluate((n) => window.words(n), n);
    const reading = (on) => page.evaluate((on) => window.reading(on), on);
    const waits = page.locator("#standing [data-more-wait]");
    const seen = async () => ({ open: await pane.isVisible(), more: await more.count(), waits: await waits.count() });
    await waits.waitFor();
    assert.deepEqual(await seen(), { open: false, more: 0, waits: 1 });
    await reading(false);
    await page.locator('#standing [data-more-pane="shown"]').waitFor();
    assert.deepEqual(await seen(), { open: true, more: 0, waits: 0 });
    await words(61);
    await pane.getByText(Array(61).fill("word").join(" "), { exact: true }).waitFor();
    assert.deepEqual(await seen(), { open: true, more: 0, waits: 0 });
    await reading(true);
    await waits.waitFor();
    await reading(false);
    await more.waitFor();
    await words(60);
    await page.waitForFunction(
      () => document.querySelector("#standing [data-more-pane]").textContent.split(" ").length === 60,
    );
    assert.deepEqual(await seen(), { open: false, more: 1, waits: 0 });
  },
);

// The type refuses a mark with no note; this finds a note nothing marks.
test("every note in the list is marked somewhere, and holds words", () => {
  const root = new URL("../../", import.meta.url);
  const marked = new Set();
  for (const dir of ["components", "lib", "app"])
    for (const f of readdirSync(new URL(dir, root), { recursive: true }))
      if (f.endsWith(".tsx"))
        // In a tag, or in a line's words (flows-text.tsx): "[words|note]", or
        // "[words]" for its first note.
        for (const m of readFileSync(new URL(`${dir}/${f}`, root), "utf8").matchAll(
          /<Term note="([^"]+)"|, note = "([^"]+)"\]|\{\}[^"]*\[[a-z' ]+\|([a-z-]+)\]/g,
        ))
          marked.add(m[1] ?? m[2] ?? m[3]);
  assert.deepEqual([...marked].sort(), Object.keys(TERM_NOTES).sort());
  for (const { title, text } of Object.values(TERM_NOTES)) assert.ok(title && text.length > 0 && text.every(Boolean));
});
