// Maple's and PWN's position pages where the server answered nothing: the
// browser reads the position and its history once each, the page draws them,
// and a failed history offers a retry that reads it alone. Their page fixtures
// do not reach this, so the reads are answered here from recorded rows.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bundle, launch, openPage, REPO, shell } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { buildMapleTimeline } = await import("../../lib/sources/api/maple-timeline.ts");

const recorded = (family, name) =>
  JSON.parse(fs.readFileSync(path.join(REPO, "scripts/verify/fixtures", `${family}-flows.json`), "utf8")).fixtures.find(
    (f) => f.name === name,
  );
const maple = recorded("maple", "closed-queue");
const pwn = recorded("pwn", "repaid-fixed-extended");
const mapleEvents = buildMapleTimeline(maple.rows, maple.wallet).events;
const at = Number(maple.rows.at(-1).block_timestamp);

const PAGES = {
  maple: {
    wallet: maple.wallet,
    events: mapleEvents,
    row: {
      wallet: maple.wallet,
      status: "closed",
      inQueue: false,
      pools: [],
      peakPools: [],
      requestCount: 0,
      firstActivityAt: at,
      lastActivityAt: at,
      lastBlockNumber: Number(maple.rows.at(-1).block_number),
      lastTxHash: maple.rows.at(-1).tx_hash,
      txCount: 1,
      poolState: {},
    },
  },
  pwn: { wallet: pwn.wallet, events: pwn.events, row: pwn.summary },
};

const browser = await launch();
const js = browser ? await bundle("first-read-pages.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

/** The family's page, its history read failing `failures` times. */
async function open(family, failures = 0) {
  const { wallet, events, row } = PAGES[family];
  const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const reads = [];
  await page.route(`**/api/${family}/{positions,timeline}?**`, (r) => {
    const url = new URL(r.request().url());
    const leg = url.pathname.split("/").at(-1);
    reads.push(`${leg} ${url.searchParams.get("wallet")}`);
    if (leg === "positions") return r.fulfill({ json: { data: [row], poolState: {} } });
    if (failures-- > 0) return r.fulfill({ status: 502, body: "" });
    return r.fulfill({ json: { wallet, events, cutoffBlock: null, rowPlan: events.map(() => ({ kind: "event" })) } });
  });
  await page.evaluate(([f, w]) => window.t.mount(f, w), [family, wallet]);
  return { ctx, page, errors, reads, rows: page.locator("[data-event-id]") };
}

for (const [family, { wallet, events }] of Object.entries(PAGES)) {
  const both = [`positions ${wallet}`, `timeline ${wallet}`];

  test(`${family}: the browser reads both once and draws the history`, opts, async () => {
    const p = await open(family);
    await p.rows.first().waitFor({ timeout: 5000 });
    assert.ok(events.length > 1);
    assert.deepEqual(p.reads.sort(), both);
    assert.deepEqual(p.errors, []);
    await p.ctx.close();
  });

  test(`${family}: a failed history offers a retry, which reads it alone`, opts, async () => {
    const p = await open(family, 1);
    const retry = p.page.getByRole("button", { name: /retry|try again/i }).first();
    await retry.waitFor({ timeout: 5000 });
    assert.equal(await p.rows.count(), 0);
    assert.deepEqual(p.reads.sort(), both);
    await retry.click();
    await p.rows.first().waitFor({ timeout: 5000 });
    assert.deepEqual(p.reads.slice(2), [`timeline ${wallet}`]);
    assert.deepEqual(p.errors, []);
    await p.ctx.close();
  });
}
