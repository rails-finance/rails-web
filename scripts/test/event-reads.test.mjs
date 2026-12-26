// An event's chain read waits for the reader (hooks/usePageRead.ts): passing
// over rows starts none, a second's rest starts one, and an answer is kept.
// A queued Aave V3 read whose card the reader has left never starts
// (hooks/useAaveV3PositionState.ts).
// Run: npm test
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("event-reads.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

const CSS = `body{margin:0}
[data-pane-strip]{position:sticky;top:0;height:100px;z-index:2}
[data-event-pane]{position:fixed;right:0;top:120px;width:300px;height:300px}
[data-pane-list]{padding-bottom:var(--pane-tail,0px)}
[data-pane-list]::before{content:"";display:block;height:72px}
.pane-row{height:90px}`;

const RATE = { utilization: 0.5, supply: 0.01, borrow: 0.02 };
const ANSWERS = {
  "health-factor": { before: { block: 1, wad: null }, after: { block: 2, wad: null } },
  "at-block": { prev: {}, at: {}, priceRaw: "1" },
  rates: { rates: new Proxy({}, { get: () => RATE }) },
  "position-state": { reserves: [] },
};

/** The page for one family, its reads answered after `ms`. */
async function open(family, ms = 20) {
  const { page } = await openPage(browser, { html: shell(CSS), js });
  const reads = [];
  await page.route("**/api/**", async (r) => {
    const url = new URL(r.request().url());
    const leaf = url.pathname.split("/").at(-1);
    reads.push(url.pathname + url.search);
    await new Promise((go) => setTimeout(go, ms));
    const blocks = url.searchParams.get("blocks")?.split(",") ?? [];
    const json = leaf === "rates" ? { rates: Object.fromEntries(blocks.map((b) => [b, RATE])) } : ANSWERS[leaf];
    return r.fulfill({ json }).catch(() => {});
  });
  await page.evaluate((f) => window.t.mount(f), family);
  // The page opens on its first event, whose own read is set aside here.
  await page.waitForTimeout(300 + ms);
  await page.evaluate(() => window.t.show(null));
  await page.waitForTimeout(100);
  reads.length = 0;
  const show = (id) => page.evaluate((id) => window.t.show(id), id);
  return { page, reads, show, wait: (t) => page.waitForTimeout(t) };
}

describe("a read waits for the reader to rest", opts, () => {
  for (const family of ["aave-v4", "morpho", "lido-lend"]) {
    test(`${family}: rows passed over read nothing, a rest reads once, a return reads nothing`, async () => {
      const p = await open(family);
      for (const id of ["e1", "e2", "e3", "e4"]) {
        await p.show(id);
        await p.wait(250);
      }
      assert.deepEqual(p.reads, []);
      assert.equal(await p.page.evaluate(() => window.t.read("e4")), "loading");
      await p.wait(1100);
      assert.equal(p.reads.length, 1);
      assert.match(p.reads[0], /block=996/);
      assert.equal(await p.page.evaluate(() => window.t.read("e4")), "ok");
      await p.show("e5");
      await p.wait(300);
      await p.show("e4");
      assert.equal(await p.page.evaluate(() => window.t.read("e4")), "ok");
      await p.wait(1200);
      assert.equal(p.reads.length, 1);
      await p.page.close();
    });
  }

  test("the chart in the card's place starts no read, and coming back waits again", async () => {
    const p = await open("aave-v4");
    await p.show("e2");
    await p.page.evaluate(() => window.t.seen(false));
    await p.wait(1300);
    assert.deepEqual(p.reads, []);
    await p.page.evaluate(() => window.t.seen(true));
    await p.wait(1200);
    assert.equal(p.reads.length, 1);
    await p.page.close();
  });

  test("a scroll through the list starts no read until it stops", async () => {
    const p = await open("morpho");
    await p.page.evaluate(() => window.t.press("e2"));
    await p.wait(500);
    for (let i = 0; i < 12; i++) {
      await p.page.mouse.wheel(0, 45);
      await p.wait(80);
    }
    assert.deepEqual(p.reads, []);
    await p.wait(1600);
    assert.equal(p.reads.length, 1);
    await p.page.close();
  });
});

test("compound: a row read once is kept, and a read under way outlives its card", opts, async () => {
  const p = await open("compound", 200);
  await p.show("e1");
  await p.wait(50);
  await p.show("e2");
  await p.wait(400);
  await p.show("e1");
  await p.wait(300);
  assert.equal(p.reads.length, 2);
  assert.equal(await p.page.locator("[data-rate-note]").count(), 1);
  await p.page.close();
});

test("aave-v3: a queued read is dropped with its card, and asked for again on a return", opts, async () => {
  const p = await open("aave-v3", 600);
  for (const id of ["e1", "e2", "e3", "e4", "e5", "e6"]) {
    await p.show(id);
    await p.wait(30);
  }
  await p.wait(1500);
  const blocks = () => p.reads.map((r) => new URLSearchParams(r.split("?")[1]).get("block"));
  assert.deepEqual(blocks(), ["999", "998", "997", "994"]);
  await p.show("e5");
  await p.wait(900);
  assert.deepEqual(blocks(), ["999", "998", "997", "994", "995"]);
  assert.equal(await p.page.evaluate(() => window.t.read("e5")), "ready");
  await p.page.close();
});

test("aave-v3: after an event whose read failed, the next one waits and draws its answer alone", opts, async () => {
  const { page } = await openPage(browser, { html: shell(CSS), js });
  await page.route("**/api/**", (r) => {
    const failed = new URL(r.request().url()).searchParams.get("block") === "999";
    return r.fulfill(failed ? { status: 404, json: {} } : { json: ANSWERS["position-state"] });
  });
  const until = (said) => page.waitForFunction((s) => window.t.drawn().at(-1) === s, said, { timeout: 15_000 });
  await page.evaluate(() => window.t.inTurn());
  await until("e1 unavailable");
  await page.evaluate(() => window.t.turnTo("e2"));
  await until("e2 ready");
  await page.evaluate(() => window.t.turnTo("e1"));
  await until("e1 unavailable");
  await page.evaluate(() => window.t.turnTo("e2"));
  await until("e2 ready");
  const drawn = await page.evaluate(() => window.t.drawn());
  assert.ok(!drawn.includes("e2 unavailable"), drawn.join(", "));
  await page.close();
});

test("a sheet draws its stored figures while the read is out, a bar for each figure it gives", opts, async () => {
  const { page } = await openPage(browser, { html: shell(CSS), js });
  await page.evaluate(() => window.t.overview());
  const top = page.locator("[data-sheet-topline]");
  const text = await top.innerText();
  assert.match(text, /6,000/);
  assert.match(text, /1,500/);
  assert.match(text, /25\.00%/);
  assert.equal(await top.locator("[data-pending-bar]").count(), 1);
  await page.close();
});

for (const n of [2, 20])
  test(`aave-v4: a group of ${n} reads its newest member alone, its sums drawn from what is stored`, opts, async () => {
    const { page } = await openPage(browser, { html: shell(CSS), js });
    const reads = [];
    let answer;
    const held = new Promise((go) => (answer = go));
    await page.route("**/api/**", async (r) => {
      reads.push(new URL(r.request().url()).searchParams.get("block"));
      await held;
      return r.fulfill({ json: ANSWERS["health-factor"] }).catch(() => {});
    });
    await page.evaluate((n) => window.t.group(n), n);
    const top = page.locator("[data-sheet-topline]");
    await top.waitFor();
    await page.waitForTimeout(300);
    assert.deepEqual(reads, [String(1000 + n - 1)]);
    assert.match(await top.innerText(), /\d/);
    assert.equal(await top.locator("[data-pending-bar]").count(), 1);
    answer();
    await top.locator("[data-pending-bar]").waitFor({ state: "detached" });
    assert.equal(reads.length, 1);
    await page.close();
  });

test("the overview's totals and their icons never overlap or leave the card", opts, async () => {
  const css = await stylesheet([
    "../components/shared/event-sheet-topline.tsx",
    "../components/shared/first-view/first-view.tsx",
    "../components/shared/inline-asset-cluster.tsx",
    "../components/shared/token-chip-icon.tsx",
  ]);
  for (const totals of [
    ["$1,234", "$666"],
    ["$12,345,678.90", "$9,876,543.21"],
  ])
    for (const width of [250, 290, 330, 390, 640]) {
      const { page } = await openPage(browser, { html: shell(css), js });
      await page.evaluate(([w, t]) => window.t.wide(w, t), [width, totals]);
      const faults = await page.evaluate((width) => {
        const parts = [...document.querySelectorAll("[data-topline-headline] .font-bold")].flatMap((v) => [
          v.getBoundingClientRect(),
          v.nextElementSibling.getBoundingClientRect(),
        ]);
        const hits = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        return {
          parts: parts.length,
          over: parts.filter((r) => r.right > width + 0.5).length,
          crossed: parts.filter((a, i) => parts.some((b, j) => j > i && hits(a, b))).length,
        };
      }, width);
      assert.deepEqual(faults, { parts: 4, over: 0, crossed: 0 }, `${totals} at ${width}px`);
      await page.close();
    }
});

test("a group's profit or loss is its members' summed, a receipt line for each", opts, async () => {
  const { page } = await openPage(browser, { html: shell(CSS), js });
  const of = (m) => page.evaluate((m) => window.t.groupPl(m), m);
  const pl = await of([
    [22, 100],
    [-5.5, 200],
  ]);
  assert.equal(pl.usd, 16.5);
  assert.equal(pl.value, "16.5");
  assert.deepEqual(
    pl.info.inputs.map((i) => [i.label, i.value]),
    [
      ["event at block 100", "$22"],
      ["event at block 200", "−$5.5"],
    ],
  );
  assert.equal((await of([[22, 100]])).info.source.block, 100);
  assert.equal(await of([]), null);
  await page.close();
});
