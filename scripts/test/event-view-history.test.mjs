// The event view's entry in the browser's history (components/shared/event-view.tsx):
// Back closes the view, and the entry goes with a view taken off the page while open.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("event-view-history.dom.tsx")]);
after(() => browser?.close());
const skip = browser ? false : "no Chromium to launch";

const state = (page) =>
  page.evaluate(() => ({
    hash: location.hash,
    own: history.state?.eventView === true,
    restore: history.scrollRestoration,
    view: document.querySelector("[data-event-view]")?.getAttribute("data-event-view") ?? null,
  }));
/** The page at #b, with #a an entry behind it, and the view open over it. */
async function opened() {
  const { page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate(() => {
    location.hash = "a";
    location.hash = "b";
    window.t.set(false);
  });
  await page.waitForSelector('[data-event-view="shut"]', { state: "attached" });
  await page.evaluate(() => window.t.set(true));
  await page.waitForFunction(() => history.state?.eventView === true);
  assert.deepEqual(await state(page), { hash: "#b", own: true, restore: "manual", view: "open" });
  return page;
}
const back = (page) => page.evaluate(() => history.back());

test("Back closes the view and stays on the page", { skip }, async () => {
  const page = await opened();
  await back(page);
  await page.waitForSelector('[data-event-view="shut"]', { state: "attached" });
  assert.deepEqual(await state(page), { hash: "#b", own: false, restore: "auto", view: "shut" });
  await page.close();
});

test("a view taken off the page while open leaves no entry behind", { skip }, async () => {
  const page = await opened();
  await page.evaluate(() => window.t.remove());
  await page.waitForFunction(() => !history.state?.eventView, null, { timeout: 3000 });
  await page.waitForFunction(() => history.scrollRestoration === "auto", null, { timeout: 3000 });
  assert.deepEqual(await state(page), { hash: "#b", own: false, restore: "auto", view: null });
  // The next Back leaves for the entry before the page's.
  await back(page);
  await page.waitForFunction(() => location.hash === "#a", null, { timeout: 3000 });
  await page.close();
});

test("a view taken off after a link away leaves the new entry alone", { skip }, async () => {
  const page = await opened();
  await page.evaluate(() => {
    history.pushState(null, "", "#c");
    window.t.remove();
  });
  await page.waitForFunction(() => history.scrollRestoration === "auto", null, { timeout: 3000 });
  await page.waitForTimeout(200);
  assert.equal((await state(page)).hash, "#c");
  await page.close();
});

test("a view opened by an event's address has that address, over the position's", { skip }, async () => {
  const { page } = await openPage(browser, { html: shell(""), js });
  const path = await page.evaluate(() => {
    const at = "/ethereum/aave-v3/0x11/event/0xab-1?market=prime";
    history.replaceState({ kept: 1 }, "", at);
    window.t.set(true);
    return at;
  });
  await page.waitForFunction(() => history.state?.eventView === true);
  const now = () => page.evaluate(() => ({ at: location.pathname + location.search, kept: history.state?.kept }));
  assert.deepEqual(await now(), { at: path, kept: 1 });
  await back(page);
  await page.waitForSelector('[data-event-view="shut"]', { state: "attached" });
  assert.deepEqual(await now(), { at: "/ethereum/aave-v3/0x11?market=prime", kept: 1 });
  await page.close();
});
