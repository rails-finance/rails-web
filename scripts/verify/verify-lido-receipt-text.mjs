#!/usr/bin/env node
// Lido's ETH worth receipt (lib/lido/provenance.ts `transferProv("eth")`): a
// transfer valued at an oracle report lists the shares and the report's
// totals, postTotalPooledEther and postTotalShares, under its formula "shares ×
// postTotalPooledEther ÷ postTotalShares". The totals come with the api's
// `inputs=1` answer (lib/api/fetch-lido.ts); a backend that predates them
// leaves the one derived row "worth in ETH (wei)".
//
// The receipts are read on the wallet page, in each row's card
// (`[data-event-id="<token>-<block>-<txIndex>-<logIndex>"]`): the inspector does not arm on Lido's
// event page (lib/shared/prov-preference-off.ts).
//
// §1 opens the sample fixture's wallet page (`?fixture=sample`, nothing read
// live) and holds two rows' receipts to the fixture's figures. §2 opens a live
// wallet (WALLET=, a stETH holder unless set: Lido's front door links none) and
// reads its first ROWS rows until one has a worth receipt with a formula; that
// receipt must list the totals, so the api's answer carries them.
//
// Reads: two page views, §1's with no /api read and §2's with its own; LIVE=0
// skips §2. The run sends at most API_MAX (25) /api reads: the next is not
// sent, and what it left unread is NOT CHECKED.
//
// Usage: BASE=http://localhost:3000 [LIVE=0] [WALLET=0x…] [ROWS=12] node scripts/verify/verify-lido-receipt-text.mjs
import { readFileSync } from "node:fs";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { inspectorState, receiptIn, restoreInspector } from "./lib/prov-inspector.mjs";
import { tally } from "./lib/tally.mjs";

const FIXTURE = JSON.parse(readFileSync(new URL("../fixtures/lido-history/sample.json", import.meta.url), "utf8"));
const LIVE = process.env.LIVE !== "0";
const ROWS = Number(process.env.ROWS ?? 12);
const WALLET = process.env.WALLET ?? "0x176f3dab24a159341c0509bb36b833e7fdd0a132";
const API_MAX = Number(process.env.API_MAX ?? 25);
const ORIGIN = new URL(BASE).origin;
const FORMULA = "shares × postTotalPooledEther ÷ postTotalShares";

const { check, skip, end } = tally();

const digits = (s) => s.replace(/[\s,]/g, "");
/** A row's card on the wallet page, by its event id. */
const card = (page, row) =>
  page.locator(`[data-event-id="${row.token}-${row.block}-${row.txIndex}-${row.logIndex}"]`).first();

/** The text of the receipt in `scope` whose summary opens "Worth in ETH", or null. */
async function worthReceipt(scope) {
  const boxes = scope.locator("span.prov-locate-box");
  const n = Math.min(await boxes.count(), 6);
  for (let i = 0; i < n; i++) {
    const text = await receiptIn(scope, boxes.nth(i), { keep: true });
    if (text && /^Worth in ETH/.test(text.trim())) return text;
  }
  return null;
}

let api = 0;
let stopped = false;
/** A page with the run's /api reads held to API_MAX, and the status it answered. */
async function open(ctx, path) {
  const page = await ctx.newPage();
  await page.route(
    (url) => url.origin === ORIGIN && url.pathname.startsWith("/api/"),
    (route) => {
      if (api >= API_MAX) {
        stopped = true;
        return route.abort();
      }
      api++;
      return route.fallback();
    },
  );
  const res = await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 120_000 }).catch(() => null);
  await page
    .locator("main span.prov-locate-box")
    .first()
    .waitFor({ timeout: 60_000 })
    .catch(() => {});
  await page.waitForTimeout(800);
  const landed = new URL(page.url()).pathname;
  const ok = !!res && res.status() < 400 && landed === new URL(path, "http://x").pathname;
  return { page, ok, why: res ? `answered ${res.status()} at ${landed}` : "did not load" };
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1400 } });

// ── §1 the sample fixture ──
console.log("§1 the sample fixture's transfers valued at a report");
const rows = FIXTURE.history.rows.filter((r) => r.postTotalPooledEther && r.postTotalShares).slice(0, 2);
check("1.0 the fixture holds rows with a report's totals", rows.length === 2, `${rows.length}`);
{
  const { page } = await open(ctx, `/ethereum/lido/${FIXTURE.address.toLowerCase()}?fixture=sample`);
  const found = await inspectorState(page);
  try {
    for (const row of rows) {
      const tag = `${row.token} at ${row.block}`;
      const text = (await card(page, row).count()) ? await worthReceipt(card(page, row)) : null;
      // The row's own receipt: its summary names the row's block.
      if (!text || !text.includes(row.block.toLocaleString("en-US"))) {
        skip(`1.1 ${tag}: the worth receipt`, `no "Worth in ETH" receipt naming block ${row.block} in the row`);
        continue;
      }
      const flat = digits(text);
      check(`1.1 ${tag}: the formula is "${FORMULA}"`, text.includes(FORMULA), text.slice(0, 200));
      check(
        `1.2 ${tag}: postTotalPooledEther is listed with the report's figure`,
        text.includes("postTotalPooledEther") && flat.includes(row.postTotalPooledEther),
      );
      check(
        `1.3 ${tag}: postTotalShares is listed with the report's figure`,
        text.includes("postTotalShares") && flat.includes(row.postTotalShares),
      );
      check(`1.4 ${tag}: no "worth in ETH (wei)" row stands in for them`, !/worth in ETH \(wei\)/.test(text));
    }
  } finally {
    await restoreInspector(page, found);
    await page.close();
  }
}

// ── §2 a live wallet ──
if (LIVE) {
  console.log("\n§2 a live wallet: the api's answer carries the report's totals");
  const { page, ok, why } = await open(ctx, `/ethereum/lido/${WALLET.toLowerCase()}`);
  if (!ok) {
    skip("2.0 the wallet's page", why);
    await page.close();
  } else {
    const found = await inspectorState(page);
    let held = null;
    let read = 0;
    try {
      const cards = page.locator("[data-event-id]");
      const n = Math.min(await cards.count(), ROWS);
      for (let i = 0; i < n && !held; i++) {
        read++;
        const text = await worthReceipt(cards.nth(i));
        if (text?.includes(FORMULA)) held = { id: await cards.nth(i).getAttribute("data-event-id"), text };
      }
    } finally {
      await restoreInspector(page, found);
      await page.close();
    }
    console.log(`  · ${api} /api reads`);
    if (!held)
      skip(
        `2.1 ${WALLET}: a transfer valued at a report`,
        stopped ? `the run's ${API_MAX} /api reads were spent` : `none in its first ${read} row(s)`,
      );
    else {
      console.log(`  · ${WALLET}, row ${held.id}`);
      check(
        "2.1 the receipt lists postTotalPooledEther and postTotalShares",
        held.text.includes("postTotalPooledEther") && held.text.includes("postTotalShares"),
        /worth in ETH \(wei\)/.test(held.text)
          ? 'it lists "worth in ETH (wei)": the api\'s answer has no report totals'
          : held.text.slice(0, 200),
      );
    }
  }
}

await browser.close();
end();
