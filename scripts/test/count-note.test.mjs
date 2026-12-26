// The line for a failed e-mode read stands under the timeline's count
// (components/shared/timeline-toolbar.tsx, CountNote): nothing below the
// count's row is covered or moves, and the button is pressed inside that row.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("count-note.dom.tsx"),
  stylesheet([
    "../components/shared/timeline-toolbar.tsx",
    "../components/shared/try-again.tsx",
    "../components/shared/event-pane.tsx",
    "../components/shared/lifetime-flows-*.tsx",
    "../components/shared/section-*.tsx",
    "../components/shared/timeline-*.tsx",
    "../components/shared/filter-*.tsx",
    "../components/shared/filter-bar/*.tsx",
    "../components/shared/pill*.tsx",
    "../lib/shared/ui-grammar.ts",
    "../components/protocol/aave-v3/emode-read-line.tsx",
    "../scripts/test/count-note.dom.tsx",
  ]),
]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

const WIDTHS = [
  [1440, false],
  [768, false],
  [768, true],
  [390, true],
  [320, true],
];
for (const [width, hasTouch] of WIDTHS)
  for (const how of [{}, { set: true }, { free: true }, { free: true, set: true }])
    test(
      `${width}px${hasTouch ? " by touch" : ""}, ${how.free ? "no pane" : "beside a pane"}${how.set ? ", filtered" : ""}: the line keeps to the count's row`,
      opts,
      async () => {
        const { ctx, page } = await openPage(browser, {
          html: shell(css),
          js: `window.how = ${JSON.stringify(how)};\n${js}`,
          viewport: { width, height: 800 },
          hasTouch,
        });
        await page.locator("[data-timeline-total]").waitFor({ state: "attached" });
        await page.waitForTimeout(100);
        const box = (sel) =>
          page.evaluate((s) => {
            const { left, top, right, bottom } = document.querySelector(s).getBoundingClientRect();
            return { left, top, right, bottom };
          }, sel);
        const places = async () => [
          await box(how.free ? "[data-pill-row]" : "[data-filter-sheet-open]"),
          await box("#under"),
          await box("#list"),
        ];
        const was = await places();
        const says = async (words) => {
          await page.getByRole("status").getByText(words).waitFor();
          const [note, count, [, under]] = [
            await box("[data-count-note]"),
            await box("[data-timeline-total]"),
            await places(),
          ];
          // The count's row comes with the line where the count was not shown.
          assert.deepEqual((await places()).slice(1), was.slice(1), `something moved at "${words}"`);
          assert.ok(count.right - count.left > 20, `the count is hidden at "${words}"`);
          assert.ok(note.bottom <= under.top, `"${words}" covers ${note.bottom - under.top}px of what is below`);
          assert.ok(note.left >= 0 && note.right <= width - 16, `"${words}" runs from ${note.left} to ${note.right}`);
          assert.ok(note.top >= count.bottom - 2, `"${words}" is over the count`);
          if (how.free) return;
          // The settings' button stays where it was, its word clear of the line.
          assert.deepEqual((await places())[0], was[0], `the settings' button moved at "${words}"`);
          const word = await box("[data-filter-sheet-open] > span");
          assert.ok(
            note.left >= word.right || note.top >= word.bottom - 2,
            `"${words}" is over the settings' button's word: ${JSON.stringify({ note, word })}`,
          );
          const pill = how.set ? await box("[data-pill-row] button") : null;
          assert.ok(
            !pill || note.bottom <= pill.top || note.left >= pill.right || pill.left >= note.right,
            `"${words}" is over a pill: ${JSON.stringify({ note, pill })}`,
          );
        };
        await page.evaluate(() => window.set("failed"));
        await says("were not read");
        // Every point that presses the button, by the page's own hit test.
        const hit = await page.evaluate(() => {
          const button = document.querySelector("[data-count-note] button");
          const { left, right, top, bottom } = button.getBoundingClientRect();
          const x = (left + right) / 2;
          const ys = [];
          for (let y = Math.floor(top) - 40; y < bottom + 40; y++)
            if (document.elementFromPoint(x, y + 0.5) === button) ys.push(y);
          return { top: ys[0], bottom: ys.at(-1) + 1 };
        });
        const under = await box("#under");
        assert.ok(hit.bottom <= under.top, `the press reaches ${hit.bottom - under.top}px into what is below`);
        assert.ok(hit.bottom - hit.top >= (hasTouch ? 38 : 24), `the press is ${hit.bottom - hit.top}px high`);
        await page.getByRole("button", { name: "Try again" }).click();
        await says("Reading");
        await page.evaluate(() => window.set("done"));
        await says("in the list");
        await page.evaluate(() => window.rows(0));
        await says("has made no e-mode changes");
        await ctx.close();
      },
    );

test("a line too long for the pill beside the button puts the pill on its own line, which it keeps", opts, async () => {
  const { ctx, page } = await openPage(browser, {
    html: shell(css),
    js: `window.how = { set: true };\n${js}`,
    viewport: { width: 1440, height: 800 },
  });
  const box = (sel) => page.locator(sel).first().boundingBox();
  const [BUTTON, PILL, NOTE] = ["[data-filter-sheet-open]", "[data-pill-row] button", "[data-count-note]"];
  const isBeside = async () => {
    const [button, pill] = [await box(BUTTON), await box(PILL)];
    return pill.x > button.x + button.width && pill.y < button.y + button.height;
  };
  await page.locator(PILL).first().waitFor();
  assert.ok(await isBeside(), "no line under the count");
  await page.evaluate(() => window.set("failed"));
  await page.locator(NOTE).waitFor();
  assert.ok(await isBeside(), "a line that leaves room");
  await page.evaluate(() => window.words("All days shown. Load the older events to find every match, and then some."));
  await page.waitForTimeout(100);
  assert.ok(!(await isBeside()), "a line that does not");
  const [note, pill, under] = [await box(NOTE), await box(PILL), await box("#under")];
  assert.ok(note.y + note.height <= pill.y, JSON.stringify({ note, pill }));
  assert.ok(pill.y + pill.height <= under.y, JSON.stringify({ pill, under }));
  await page.evaluate(() => window.words("All days shown."));
  await page.waitForTimeout(100);
  assert.ok(!(await isBeside()), "the pill went back as the line got shorter");
  assert.deepEqual(await box("#under"), under, "the list moved as the line got shorter");
  await page.evaluate(() => (window.set("none"), window.words(null)));
  await page.locator(NOTE).waitFor({ state: "detached" });
  assert.deepEqual(await box("#under"), under, "the list moved as the line went");
  await ctx.close();
});

for (const width of [1440, 1280, 1024, 768, 390, 320])
  test(`${width}px, three types hidden: no line of a list held in part meets a pill`, opts, async () => {
    const { ctx, page } = await openPage(browser, {
      html: shell(css),
      js: `window.how = { types: true };\n${js}`,
      viewport: { width, height: 800 },
      hasTouch: width < 640,
    });
    await page.locator("[data-pill-row] button").first().waitFor();
    assert.match(await page.locator("[data-pill-row]").innerText(), /All but \w+ \+2/);
    const over = [];
    for (const line of await page.evaluate(() => window.LINES)) {
      await page.evaluate((w) => window.words(w), line);
      await page.waitForTimeout(60);
      over.push(
        ...(await page.evaluate((line) => {
          const box = (s) => document.querySelector(s).getBoundingClientRect();
          const note = box("[data-count-note]");
          const meets = (b, slack = 0) =>
            note.left < b.right && b.left < note.right && note.top < b.bottom - slack && b.top < note.bottom;
          const list = box("[data-filters-keep]");
          const said = [];
          if (meets(box("[data-pill-row]"))) said.push("pill");
          if (meets(box("[data-filter-sheet-open] > span"), 2)) said.push("button");
          if (meets(box("[data-timeline-total]"), 2)) said.push("count");
          // The settings' button stands 12px out of the list too.
          if (note.left < list.left - 12 || note.right > list.right) said.push(`list by ${list.left - note.left}`);
          if (note.bottom > box("#under").top) said.push("under");
          const count = document.querySelector("[data-timeline-total] > span");
          if (count.scrollHeight > count.clientHeight + 2) said.push("count cut short");
          return said.map((s) => `${line}: ${s}`);
        }, line)),
      );
    }
    assert.deepEqual(over, []);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/note-${width}.png` });
    await ctx.close();
  });
