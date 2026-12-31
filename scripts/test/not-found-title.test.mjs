// The tab of a missing page (components/shared/not-found-title.tsx): named by
// the 404 body, whenever the page's title lands, and given back when the body
// goes. A page that could not be read keeps its title.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("not-found-title.dom.tsx")]);
after(() => browser?.close());
const skip = browser ? false : "no Chromium to launch";

const MISSING = "Rails | Page not found";
const PAGE = "Rails | MakerDAO · Vault 7";
const NEXT = "Rails | About MakerDAO";

/** The tab after each `[path, title, body]` is drawn. */
async function tabs(...steps) {
  const { ctx, page } = await openPage(browser, { html: shell(""), js });
  const seen = [];
  for (const step of steps) {
    await page.evaluate((s) => window.t.draw(...s), step);
    // The title's observer answers after the drawing.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r))));
    seen.push(await page.title());
  }
  const heading = await page.evaluate(() => window.t.heading());
  await ctx.close();
  return { seen, heading };
}

test("both 404 bodies name the tab", { skip }, async () => {
  const [route, general] = await Promise.all([tabs(["/a", PAGE, "missing"]), tabs(["/a", PAGE, "general"])]);
  assert.deepEqual(route, { seen: [MISSING], heading: "A heading" });
  assert.deepEqual(general, { seen: [MISSING], heading: "Page not found" });
});

test("a title that lands after the body does not take the tab", { skip }, async () => {
  const { seen } = await tabs(["/a", null, "missing"], ["/a", PAGE, "missing"]);
  assert.deepEqual(seen, [MISSING, MISSING]);
});

test("a page that comes to exist at the address has its title back", { skip }, async () => {
  const { seen } = await tabs(["/a", PAGE, "missing"], ["/a", PAGE, null]);
  assert.deepEqual(seen, [MISSING, PAGE]);
});

test("the next page has its title, with the 404 body gone or going", { skip }, async () => {
  const [together, after] = await Promise.all([
    tabs(["/a", PAGE, "missing"], ["/b", NEXT, null]),
    tabs(["/a", PAGE, "missing"], ["/b", NEXT, "missing"], ["/b", NEXT, null]),
  ]);
  assert.deepEqual(together.seen, [MISSING, NEXT]);
  assert.deepEqual(after.seen, [MISSING, NEXT, NEXT]);
});

test("a page that could not be read keeps its title", { skip }, async () => {
  const { seen, heading } = await tabs(["/a", PAGE, "unread"]);
  assert.deepEqual(seen, [PAGE]);
  assert.equal(heading, "A heading");
});
