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

test("with no stored prices they wait for the button, and on the older panel they go", opts, async () => {
  const { page } = await open();
  const ask = (...a) => page.evaluate((x) => window.t.health(...x), a);
  await ask(false, { bare: true });
  assert.deepEqual(await ask(false, { bare: true }), []);
  await ask(false, { bare: true, chartsByPanel: true });
  assert.deepEqual(await ask(false, { bare: true, chartsByPanel: true }), [10, 20, 30]);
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

const text = (page, id, want) =>
  page.waitForFunction(([i, w]) => document.getElementById(i)?.textContent === w, [id, want]);

test("a name whose call failed is asked for again while its pill waits, three calls at most", opts, async () => {
  const addr = `0x${"ab".repeat(20)}`;
  for (const failures of [1, 9]) {
    const { page } = await open();
    await page.clock.install();
    let asks = 0;
    await page.route("**/api/ens/reverse?**", (r) =>
      ++asks <= failures
        ? r.fulfill({ status: 502, json: {} })
        : r.fulfill({ json: { names: { [addr]: "rails.eth" } } }),
    );
    await page.evaluate((a) => window.t.name(a), addr);
    for (let i = 0; i < 6; i++) {
      await page.clock.runFor(3_100);
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(asks, failures === 1 ? 2 : 3);
    await text(page, "name", failures === 1 ? "rails.eth" : "none");
  }
});

test(
  "the page's holder takes the name and label the page came with, and what is missing is not asked for",
  opts,
  async () => {
    const addr = `0x${"cd".repeat(20)}`;
    const other = `0x${"ce".repeat(20)}`;
    const { page } = await open();
    const asks = [];
    await page.route("**/api/**", (r) => {
      asks.push(new URL(r.request().url()).pathname);
      return r.fulfill({ json: { names: { [other]: "other.eth" }, vaults: {} } });
    });
    const facts = { address: addr, chainId: 1, name: "rails.eth", kind: undefined, ipor: { name: "Vault" } };
    await page.evaluate(([a, f]) => window.t.holder(a, f), [addr, facts]);
    await text(page, "holder", "rails.eth Vault");
    await page.evaluate(([a, f]) => window.t.holder(a, f), [addr, { ...facts, name: undefined, ipor: null }]);
    await page.waitForTimeout(300);
    await text(page, "holder", "none none");
    assert.deepEqual(asks, []);
    // Another address on the page is asked for as before.
    await page.evaluate(([a, f]) => window.t.holder(a, f), [other, facts]);
    await text(page, "holder", "other.eth none");
    assert.deepEqual(asks.sort(), ["/api/ens/reverse", "/api/ipor-fusion/vaults"]);
  },
);

test("a LlamaLend card joins the read the Lifetime flows made, and asks again where it failed", opts, async () => {
  for (const failures of [0, 1]) {
    const { page } = await open();
    let asks = 0;
    await page.route("**/api/chain/llamalend/event-state?**", (r) =>
      ++asks <= failures ? r.fulfill({ status: 502, json: {} }) : r.fulfill({ json: { before: null, after: {} } }),
    );
    await page.evaluate(() => window.t.llamaFlowThenCard());
    await text(page, "llama", "read");
    assert.equal(asks, failures + 1);
  }
});

test("MakerDAO's inner spans are cut from the whole-life read, and read alone where it failed", opts, async () => {
  const at = (block) => ({ block, timestamp: 1, txHash: "0x", mat: 1.5 });
  for (const wholeFails of [false, true]) {
    const { page } = await open();
    await page.clock.install();
    const spans = [];
    await page.route("**/api/chain/makerdao/mat-changes?**", (r) => {
      const q = new URL(r.request().url()).searchParams;
      const [from, to] = [Number(q.get("from")), Number(q.get("to"))];
      spans.push(`${from}-${to}`);
      if (wholeFails && to - from === 800) return r.fulfill({ status: 502, json: {} });
      const changes = [100, 200, 250, 900].filter((b) => b >= from && b <= to).map(at);
      return r.fulfill({ json: { ilk: "ETH-A", fromBlock: from, toBlock: to, changes } });
    });
    await page.evaluate(() => window.t.mat(false));
    await page.evaluate(() => window.t.mat(true));
    for (let i = 0; i < 6; i++) {
      await page.clock.runFor(1_600);
      await new Promise((r) => setTimeout(r, 150));
    }
    await text(page, "mat", JSON.stringify({ whole: !wholeFails, blocks: [[100, 200], [900]] }));
    assert.deepEqual([...new Set(spans)].sort(), wholeFails ? ["100-200", "100-900", "300-900"] : ["100-900"]);
  }
});

test("spans asked for before the vault's life are cut from its one read", opts, async () => {
  for (const fails of [false, true]) {
    const { page } = await open();
    const spans = [];
    await page.route("**/api/chain/makerdao/mat-changes?**", (r) => {
      const q = new URL(r.request().url()).searchParams;
      const [from, to] = [Number(q.get("from")), Number(q.get("to"))];
      spans.push(`${from}-${to}`);
      if (fails && to - from === 800) return r.fulfill({ status: 400, json: {} });
      const changes = [100, 200, 250, 900]
        .filter((b) => b >= from && b <= to)
        .map((block) => ({ block, timestamp: 1, txHash: "0x", mat: 1.5 }));
      return r.fulfill({ json: { ilk: "ETH-A", fromBlock: from, toBlock: to, changes } });
    });
    await page.evaluate(() => window.t.matParts(false));
    await text(page, "mat", JSON.stringify([[100, 200], [900]]));
    if (fails) assert.deepEqual([...new Set(spans)].sort(), ["100-200", "100-900", "300-900"]);
    else {
      await page.evaluate(() => window.t.matParts(true));
      await page.waitForTimeout(100);
      assert.deepEqual(spans, ["100-900"]);
    }
  }
});

test("the live block arriving late reads only the blocks after the vault's life", opts, async () => {
  const { page } = await open();
  const spans = [];
  await page.route("**/api/chain/makerdao/mat-changes?**", (r) => {
    const q = new URL(r.request().url()).searchParams;
    const [from, to] = [Number(q.get("from")), Number(q.get("to"))];
    spans.push(`${from}-${to}`);
    const changes = [100, 200, 250, 900, 950]
      .filter((b) => b >= from && b <= to)
      .map((block) => ({ block, timestamp: 1, txHash: "0x", mat: 1.5 }));
    return r.fulfill({ json: { ilk: "ETH-A", fromBlock: from, toBlock: to, changes } });
  });
  const blocks = [[100, 200], [900]];
  await page.evaluate(() => window.t.matLive(900));
  await text(page, "mat", JSON.stringify({ life: [100, 200, 250, 900], blocks }));
  await page.evaluate(() => window.t.matLive(1000));
  await text(page, "mat", JSON.stringify({ life: [100, 200, 250, 900, 950], blocks }));
  assert.deepEqual(spans, ["100-900", "901-1000"]);
});

test("a whole-life answer that stops short is not cut: each span is read alone", opts, async () => {
  const { page } = await open();
  const spans = [];
  await page.route("**/api/chain/makerdao/mat-changes?**", (r) => {
    const q = new URL(r.request().url()).searchParams;
    const [from, to] = [Number(q.get("from")), Number(q.get("to"))];
    spans.push(`${from}-${to}`);
    const end = to - from === 800 ? 500 : to;
    const changes = [100, 200, 250, 900]
      .filter((b) => b >= from && b <= end)
      .map((block) => ({ block, timestamp: 1, txHash: "0x", mat: 1.5 }));
    return r.fulfill({ json: { ilk: "ETH-A", fromBlock: from, toBlock: end, changes } });
  });
  await page.evaluate(() => window.t.matParts(false));
  await text(page, "mat", JSON.stringify([[100, 200], [900]]));
  assert.deepEqual([...new Set(spans)].sort(), ["100-200", "100-900", "300-900"]);
});

async function open() {
  return openPage(browser, { html: shell(""), js });
}
