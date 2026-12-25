// The liquidation price's reads in groups, on the page: the button's place says
// how far they are, the line is drawn once and whole, a block missed leaves a
// gap over the days it covers, and "Try again" asks for the missed ones alone
// (hooks/useFlowsHealth.ts, lib/shared/flows-health.ts,
// components/shared/lifetime-flows-combined.tsx). The parts run in Chromium
// with no network; without it they are skipped. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { healthView } = await import("../../lib/shared/flows-health.ts");
const { llamalendPriceView } = await import("../../lib/llamalend/flows-health.ts");

const browser = await launch();
const js = browser ? await bundle("level-reads.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
after(() => browser?.close());

const all = Array.from({ length: 24 }, (_, i) => i);
async function open(failing) {
  const { page } = await openPage(browser, { html: shell(""), js });
  await page.evaluate((f) => window.t.mount(f), failing);
  const get = (f, ...a) => page.evaluate(([f, a]) => window.t[f](...a), [f, a]);
  /** Answer the next request, once it is out. */
  const answer = async (n) => {
    await page.waitForFunction((n) => window.t.urls().length === n, n, { timeout: 5_000 });
    assert.equal(await get("answer"), 1);
  };
  const says = (text) => page.locator('[role="status"]', { hasText: text }).waitFor({ timeout: 5_000 });
  return { page, get, answer, says };
}

test("nothing is read before the press; then it counts the days, and the line comes whole", opts, async () => {
  const { page, get, answer, says } = await open([]);
  await page.waitForTimeout(100);
  assert.deepEqual(await get("urls"), []);
  await page.locator('[data-flow-level-toggle="ask"]').click();
  await says("Reading 0 of 24 days");
  const before = await get("redrawn");
  await answer(1);
  await says("Reading 12 of 24 days");
  assert.equal(await get("days"), null);
  assert.equal(await get("redrawn"), before);
  await answer(2);
  await page.locator('[data-flow-level-toggle="on"]').waitFor();
  assert.deepEqual(await get("days"), all);
  assert.equal(await get("redrawn"), before + 1);
  assert.equal(await page.locator("[data-flow-level-missed]").count(), 0);
  assert.equal(await page.getByRole("button", { name: "Try again" }).count(), 0);
});

test("a missed block is asked once more, then leaves a gap that Try again fills", opts, async () => {
  const { page, get, answer, says } = await open([1005, 1006, 1020]);
  await page.locator('[data-flow-level-toggle="ask"]').click();
  await answer(1);
  await answer(2);
  await answer(3);
  await says("3 of 24 days not read.");
  assert.deepEqual((await get("urls"))[2], [1005, 1006, 1020]);
  assert.deepEqual(
    await get("days"),
    all.filter((d) => ![5, 6, 20].includes(d)),
  );
  await get("mend");
  await page.getByRole("button", { name: "Try again" }).click();
  await says("Reading 0 of 3 days");
  assert.equal((await get("days")).length, 21);
  await answer(4);
  await page.locator("[data-flow-level-missed]").waitFor({ state: "detached" });
  assert.deepEqual((await get("urls"))[3], [1005, 1006, 1020]);
  assert.deepEqual(await get("days"), all);
});

test("with every block missed it says so, and never that there is no price to show", opts, async () => {
  const { page, get, answer, says } = await open(all.map((i) => 1000 + i));
  await page.locator('[data-flow-level-toggle="ask"]').click();
  for (let n = 1; n <= 4; n++) await answer(n);
  await says("24 of 24 days not read.");
  assert.equal(await page.locator("[data-flow-level-none]").count(), 0);
  assert.equal(await get("days"), null);
});

// ── The gap's days ──────────────────────────────────────────────────────────
const D = 20_000;
const read = (day, lt = 0.8) => ({ day: D + day, block: 100 + day, lt: { eth: lt, dai: 0 } });
const miss = (day) => ({ day: D + day, block: 100 + day });
const flows = {
  days: [
    {
      day: D,
      balances: [
        { side: "collateral", asset: "eth", amount: 10 },
        { side: "debt", asset: "dai", amount: 5000 },
      ],
    },
  ],
  dailyPrices: { eth: [[D, 2000]], dai: [[D, 1]] },
  today: D + 9,
};
const view = (reads, missed, o = {}) => {
  const v = healthView(flows, reads, { missed, ...o });
  const days = (pts) => (pts ?? []).map((p) => p[0] - D);
  return { health: days(v?.health.points), level: days(v?.marks.eth?.level?.points) };
};

test("a missed read's stretch runs to the next read, and the read before it is not carried", () => {
  assert.deepEqual(view([read(0), read(6)], [miss(3)]).level, [0, 1, 2, 6, 7, 8, 9]);
  assert.deepEqual(view([read(0)], [miss(3)]).level, [0, 1, 2]);
  assert.deepEqual(view([read(3)], [miss(0)]).level, [3, 4, 5, 6, 7, 8, 9]);
  // Days before the earliest read asked for take it only where it answered.
  assert.deepEqual(view([read(6)], [miss(3)]).level, [6, 7, 8, 9]);
  assert.deepEqual(view([read(3), read(6)], []).level.length, 10);
  // Two on one day: the later one stands for the day's end.
  assert.deepEqual(view([{ ...read(3), block: 103 }], [{ day: D + 3, block: 104 }]).level, [0, 1, 2]);
});

test("past a missed read, today is the card's health factor, and its level only where the card states one", () => {
  const today = (o) => view([read(0)], [miss(3)], { liveHf: 3.2, ...o });
  assert.deepEqual(today({}), { health: [0, 1, 2, 9], level: [0, 1, 2] });
  assert.deepEqual(today({ liveLevels: { eth: 625 } }), { health: [0, 1, 2, 9], level: [0, 1, 2, 9] });
});

test("LlamaLend: a missed read leaves the band and the health without the days it covers", () => {
  const rows = [0, 3, 6].map((d) => ({
    ts: (D + d) * 86_400 + 9,
    block: 100 + d,
    kind: "borrow",
    self: true,
    debtAfter: 5n,
    n1: 1n,
    n2: 4n,
  }));
  const band = { hasLoan: true, pUp: 2000, pDown: 1800, health: 0.4, basePriceRaw: 2_000n * 10n ** 18n };
  const reads = new Map([100, 106].map((block) => [block, { block, ...band }]));
  const drawn = (missed) => {
    const v = llamalendPriceView(rows, reads, {
      now: (D + 8) * 86_400,
      open: true,
      A: 100,
      live: null,
      collSymbol: "WETH",
      debtSymbol: "crvUSD",
      cap: 60,
      missed,
    });
    return [v.band, v.health].map((x) => x.points.map((p) => p[0] - D));
  };
  const gap = [0, 1, 2, 6, 7, 8];
  assert.deepEqual(drawn(new Set([103])), [gap, gap]);
  // A day past the latest ones asked for is worked from its ticks, as before.
  assert.deepEqual(drawn(new Set())[0], [0, 1, 2, 3, 4, 5, 6, 7, 8]);
});
