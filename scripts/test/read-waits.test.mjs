// A read a page makes one of (lib/shared/waited-read.ts): a Compound V2 life's
// sum, the account at an event, and the event before the ones held. Each says
// after 15 s that it is not read yet and why, lands if its answer comes, and is
// asked for again by the reader, never before the time the server gave. Run in
// Chromium with no network; without it the tests are skipped. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const browser = await launch();
const js = browser ? await bundle("read-waits.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
after(() => browser?.close());

const LATER = (s) => ({ status: 429, headers: { "Retry-After": String(s) }, json: { error: "wait" } });
const READS = {
  Sum: { lands: null, not: "The position’s summary is not read yet." },
  Account: { lands: null, not: "The account." },
  Before: { lands: "the event before", not: "The event before this one is not read yet" },
};

/** The page with its read asked for, each ask answered by hand. */
const opened = async (name) => {
  const asked = [];
  const { page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate(() => {
    const set = window.setTimeout.bind(window);
    window.setTimeout = (f, t, ...a) => set(f, t === 15_000 ? 200 : t, ...a);
  });
  await page.route("**/api/**", (r) => asked.push(r));
  await page.evaluate((n) => window.t.mount(n), name);
  await page.getByRole("button", { name: "open" }).click();
  const asks = async (n) => {
    for (let i = 0; i < 100 && asked.length < n; i++) await page.waitForTimeout(20);
    assert.equal(asked.length, n, `${name}: asks`);
  };
  await asks(1);
  return { page, asked, asks, text: () => page.locator("#root").innerText() };
};

for (const [name, { lands, not }] of Object.entries(READS)) {
  test(`${name}: a slow read says so, and a press asks in its place`, opts, async () => {
    const { page, asked, asks, text } = await opened(name);
    assert.ok(!(await text()).includes("Try again"), "nothing to press at first");
    const again = page.getByRole("button", { name: "Try again" });
    await again.waitFor();
    assert.ok((await text()).includes(not), await text());
    assert.match(await text(), /The server is slow to answer\./);
    await again.click();
    await asks(2);
    assert.ok(!(await text()).includes("Try again"), "a new ask is out");
    if (lands) {
      await asked[1].fulfill({ json: await page.evaluate(() => window.t.wire(76, 81)) });
      await page.getByText(lands, { exact: true }).waitFor();
    }
    await page.context().close();
  });

  test(`${name}: reads used up for the day say until when, with nothing to press`, opts, async () => {
    const { page, asked, asks, text } = await opened(name);
    await asked[0].fulfill(LATER(3600));
    await page.getByText(/Rails has used up its reads until \d\d:\d\d UTC\./).waitFor();
    assert.ok((await text()).includes(not), await text());
    assert.equal(await page.getByRole("button", { name: /Try again/ }).count(), 0);
    await page.waitForTimeout(300);
    await asks(1);
    await page.context().close();
  });

  test(`${name}: leaving the page stops it`, opts, async () => {
    const { page } = await opened(name);
    const stopped = page.waitForEvent("requestfailed", { timeout: 2000 });
    await page.evaluate(() => window.t.leave());
    await stopped;
    await page.context().close();
  });

  test(`${name}: an error is said as one, and can be asked for again`, opts, async () => {
    const { page, asked, asks, text } = await opened(name);
    await asked[0].fulfill({ status: 500, json: {} });
    await page.getByRole("button", { name: "Try again" }).click();
    assert.ok(!(await text()).includes("not read yet"));
    await asks(2);
    await page.context().close();
  });
}

test("a slow sum that comes is drawn", opts, async () => {
  const { page, asked } = await opened("Sum");
  await page.getByText(/The server is slow to answer/).waitFor();
  await asked[0].fulfill({ json: { peaks: [] } });
  await page.getByText("the sum", { exact: true }).waitFor();
  await page.context().close();
});
