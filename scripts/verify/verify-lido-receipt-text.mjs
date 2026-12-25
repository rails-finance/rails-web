#!/usr/bin/env node
// Lido's ETH worth receipt (lib/lido/provenance.ts `transferProv("eth")`): a
// transfer valued at an oracle report lists the shares and the report's
// totals, postTotalPooledEther and postTotalShares, under its formula "shares ×
// postTotalPooledEther ÷ postTotalShares". The totals come with the api's
// `inputs=1` answer (lib/api/fetch-lido.ts); a backend that predates them
// leaves the one derived row "worth in ETH (wei)".
//
// §1 opens the sample fixture's event pages (`?fixture=sample`, nothing read
// live) and holds each receipt to the fixture's figures: two rows with totals.
// §2 opens a live wallet: the first on the Lido listing (or WALLET=), then its
// event pages until one has a worth receipt with a formula, at most EVENTS of
// them; that receipt must list the totals, so the api's answer carries them.
//
// Reads: §1 none. §2 one listing view, one wallet view and up to EVENTS (3)
// event views, each the page's own /api reads; LIVE=0 skips §2.
//
// Usage: BASE=http://localhost:3000 [LIVE=0] [WALLET=0x…] [EVENTS=3] node scripts/verify/verify-lido-receipt-text.mjs
import { readFileSync } from "node:fs";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { inspectorState, receiptIn, restoreInspector } from "./lib/prov-inspector.mjs";

const FIXTURE = JSON.parse(readFileSync(new URL("../fixtures/lido-history/sample.json", import.meta.url), "utf8"));
const LIVE = process.env.LIVE !== "0";
const EVENTS = Number(process.env.EVENTS ?? 3);
const FORMULA = "shares × postTotalPooledEther ÷ postTotalShares";

let passed = 0;
let failed = 0;
let notChecked = 0;
function check(label, ok, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "  ✓" : "  ✗ FAIL"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  return ok;
}
function skip(label, why) {
  notChecked++;
  console.log(`  · NOT CHECKED ${label} — ${why}`);
}

const digits = (s) => s.replace(/[\s,]/g, "");
const eventId = (r) => `${r.token}-${r.block}-${r.txIndex}-${r.logIndex}`;
const eventPath = (wallet, id, fixture) =>
  `/ethereum/lido/${wallet.toLowerCase()}/event/${encodeURIComponent(id)}${fixture ? "?fixture=sample" : ""}`;

/** The text of every receipt on the page whose summary opens "Worth in ETH". */
async function worthReceipts(page) {
  const main = page.locator("main");
  const found = await inspectorState(page);
  const out = [];
  try {
    const boxes = main.locator("span.prov-locate-box");
    const n = Math.min(await boxes.count(), 12);
    for (let i = 0; i < n; i++) {
      const text = await receiptIn(main, boxes.nth(i), { keep: true });
      if (text && /Worth in ETH/.test(text)) out.push(text);
    }
  } finally {
    await restoreInspector(page, found);
  }
  return out;
}

async function open(ctx, path) {
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page
    .locator("main span.prov-locate-box")
    .first()
    .waitFor({ timeout: 60_000 })
    .catch(() => {});
  await page.waitForTimeout(800);
  return page;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1400 } });

// ── §1 the sample fixture ──
console.log("§1 the sample fixture's transfers valued at a report");
const rows = FIXTURE.history.rows.filter((r) => r.postTotalPooledEther && r.postTotalShares).slice(0, 2);
check("1.0 the fixture holds rows with a report's totals", rows.length === 2, `${rows.length}`);
for (const row of rows) {
  const tag = `${row.token} at ${row.block}`;
  const page = await open(ctx, eventPath(FIXTURE.address, eventId(row), true));
  const [text] = await worthReceipts(page);
  if (!text) {
    skip(`1.1 ${tag}: the worth receipt`, 'no receipt opened whose summary is "Worth in ETH"');
    await page.close();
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
  await page.close();
}

// ── §2 a live wallet ──
if (LIVE) {
  console.log("\n§2 a live wallet: the api's answer carries the report's totals");
  let wallet = process.env.WALLET ?? null;
  if (!wallet) {
    const listing = await open(ctx, "/ethereum/lido");
    wallet = await listing
      .locator("a[href^='/ethereum/lido/0x']")
      .first()
      .getAttribute("href")
      .then((h) => h?.match(/0x[0-9a-fA-F]{40}/)?.[0] ?? null)
      .catch(() => null);
    await listing.close();
  }
  if (!wallet) skip("2.0 a wallet to open", "the listing linked none");
  else {
    const wp = await open(ctx, `/ethereum/lido/${wallet.toLowerCase()}`);
    const events = await wp
      .locator("a[href*='/event/']")
      .evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")))]);
    await wp.close();
    let held = null;
    for (const href of events.slice(0, EVENTS)) {
      const page = await open(ctx, href);
      const withFormula = (await worthReceipts(page)).find((t) => t.includes(FORMULA));
      await page.close();
      if (withFormula) {
        held = { href, text: withFormula };
        break;
      }
    }
    if (!held)
      skip(
        `2.1 ${wallet}: a transfer valued at a report`,
        `none in its first ${Math.min(EVENTS, events.length)} of ${events.length} event page(s)`,
      );
    else {
      console.log(`  · ${held.href}`);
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
console.log(`\n${passed} passed, ${failed} failed${notChecked ? `, ${notChecked} not checked` : ""}`);
process.exit(failed ? 1 : passed === 0 || notChecked ? 2 : 0);
