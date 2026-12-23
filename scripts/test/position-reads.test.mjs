// The position pages' reads go out when something draws them: the health view's
// block reads once the price chart can be seen (hooks/useFlowsHealth.ts), a
// MakerDAO transaction's when its card opens (lib/makerdao/vault-history.tsx),
// BOLD's price while the tab is in view (lib/liquity-v2/use-bold-price.ts). And
// one query string in two spellings is one question
// (lib/shared/use-url-search-params.ts). The hooks run in Chromium with no
// network; without it they are skipped (REQUIRE_BROWSER=1 makes that a failure).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";
import { sameParams } from "../../lib/shared/use-url-search-params.ts";

test("a list's commas written %2C or plain are the same params; another value is not", () => {
  assert.equal(sameParams("assets=a%2Cb&page=2", "assets=a,b&page=2"), true);
  assert.equal(sameParams("", ""), true);
  assert.equal(sameParams("assets=a%2Cb", "assets=a"), false);
  assert.equal(sameParams("", "page=2"), false);
});

const browser = await launch();
const js = browser ? await bundle("position-reads.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

test("health reads wait for the charts, then go once", opts, async () => {
  const { page } = await open();
  assert.deepEqual(await page.evaluate(() => window.t.health(false)), []);
  await page.evaluate(() => window.t.health(true));
  assert.deepEqual(await page.evaluate(() => window.t.health(true)), [10, 20, 30]);
  assert.deepEqual(await page.evaluate(() => window.t.health(false)), [10, 20, 30]);
});

test("a page that does not say reads at once", opts, async () => {
  const { page } = await open();
  await page.evaluate(() => window.t.health());
  assert.deepEqual(await page.evaluate(() => window.t.health()), [10, 20, 30]);
});

test(
  "an opened MakerDAO card reads its own transaction, not an ownership one or one the page lacks",
  opts,
  async () => {
    const { page } = await open();
    const of = (types) => page.evaluate((t) => window.t.makerTx(t), types);
    assert.equal(await of(["frob"]), "0xtx");
    assert.equal(await of(["frob", "give"]), null);
    assert.equal(await of(["grab"]), null);
    assert.equal(await of(null), null);
  },
);

test("BOLD's price is not asked for in a hidden tab, and is on the return to view", opts, async () => {
  const { page } = await open();
  await page.clock.install();
  let asks = 0;
  await page.route("**/api/chain/liquity-v2/bold-price", (r) => {
    asks++;
    return r.fulfill({ status: 502, json: {} });
  });
  await page.evaluate(() => window.t.bold());
  await page.waitForFunction(() => document.getElementById("bold")?.textContent === "failed");
  assert.equal(asks, 1);
  // A request reaches the route a moment after the timer that sent it.
  const asksAfter = async (ms) => {
    await page.clock.runFor(ms);
    await new Promise((r) => setTimeout(r, 200));
    return asks;
  };
  assert.equal(await asksAfter(30_000), 2);
  const view = (state) =>
    page.evaluate((s) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await view("hidden");
  assert.equal(await asksAfter(120_000), 2);
  await view("visible");
  assert.equal(await asksAfter(0), 3);
});

async function open() {
  return openPage(browser, { html: shell(""), js });
}
