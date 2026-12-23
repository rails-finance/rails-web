#!/usr/bin/env node
// The borrow-capacity readout past its own ceiling — a stated multiple, not
// a fourteen-digit percentage.
// ----------------------------------------------------------------------------
// The Moonwell position card's headline "Credit remaining" (C10,
// `data-card-head="credit-remaining"`, ui-jobs 632) states the share of the
// credit limit still unborrowed, Moonwell's docs' form: "10.2%". Until ui-jobs
// 632 the card stated the complement, "Debt against the liquidation line"
// (C18), with the same floor. When the collateral
// left is dust against the debt — the 2026-08-27 MAMO exploiter holds $9.3M of
// debt against a capacity line worth under a cent — that share printed as
// "19070621780048.1% of the liquidation line" (and the Explanation sentence
// "The debt stands at 19070621780048.1% of the liquidation line"). Since
// 2026-09-03 `capacityShare` (lib/shared/capacity-share.ts) stops the
// percentage at 1,000× and states the floor instead; the credit remaining
// headline states it as "below −99,900%" (debt over 1,000× the credit limit).
// The receipt behind the figure is the same division.
//
// Fixture: the exploiter wallet (the ratio is ~1.9e11 today and only grows
// as interest accrues on a debt nothing backs) is a permanent chain fact —
// pinned outright. The control is QUERIED, not pinned (rebuilt 2026-09-27,
// rails-ops TO-DO-infra-and-backend.md §8): a hardcoded second-largest-debt
// wallet is exactly the kind of pin a position closing under it breaks
// silently, and did — `0x70c1997c…` now answers `debtValueUsd 0`, `ratio
// NaN`, no strip. `findControl()` reads the Base roster sorted by debt and
// checks each candidate's own live ratio (the same read check 0 already
// makes), so the control is always whichever wallet is CURRENTLY the largest
// well-behaved debt — the intent "well inside the ceiling" stated as a query
// instead of a snapshot of one day's roster. Check 0 still asserts the shape
// this file needs before trusting it.
//
// Checks:
//   0. Precondition — EXPLOITER's debt ÷ capacity is above the ceiling; the
//      queried CONTROL's sits between 0 and the ceiling.
//   1. EXPLOITER page — the card's "Credit remaining" headline reads
//      "below −99,900%".
//   2. EXPLOITER page — no seven-digit-plus percentage anywhere in the
//      document (the Explanation stays mounted while hidden, so this
//      covers its sentence too).
//   3. CONTROL page — the same stat still reads "N.N%".
//
// Proved it can fail 2026-09-03: against the deployed site before the fix
// (BASE=https://rails-web-onboarding.vercel.app), checks 1 and 2 FAIL while
// 0 and 3 PASS. Against a dev server on the fix: ALL PASS.
//
// Run:
//   BASE=http://localhost:3000 node scripts/verify/verify-capacity-share-floor.mjs

import { chromium } from "./lib/browser.mjs";
import { hostFetch } from "./lib/host.mjs";
import { openPositionCards } from "./lib/position-card.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";
const NAV = { waitUntil: "domcontentloaded", timeout: 300000 };
const STRIP_TIMEOUT_MS = 240000;
const CEILING = 1000;

const EXPLOITER = "0x719eae70d4a83f35bf82a2740699f5db84be919d";
// The card's "Credit remaining" headline (C10), label and value. Until ui-jobs
// 632 the stat was "Debt against the liquidation line" (C18); the heading-row
// strip read "Borrow capacity: …" until 2 Oct 2026.
const STAT = '[data-card-head="credit-remaining"]';
const FLOOR_TEXT = "below −99,900%";
const SHARE_RE = /−?\d+\.\d%$/;
const GIANT_PCT_RE = /\d{7,}\.\d%/;

let failures = 0;
const check = (name, cond, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
  return cond;
};

async function waitForBase() {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    try {
      const res = await hostFetch(`${BASE}/`, { redirect: "manual" });
      if (res.status > 0) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`${BASE} did not answer within 120s`);
}

async function ratioOf(wallet) {
  const res = await hostFetch(`${BASE}/api/chain/moonwell-base/position?wallet=${wallet}`);
  if (!res.ok) throw new Error(`position route ${res.status} for ${wallet}`);
  const d = await res.json();
  return { ratio: d.debtValueUsd / d.collateralCapacityUsd, debt: d.debtValueUsd, cap: d.collateralCapacityUsd };
}

/** The control: the largest-debt wallet on the Base roster whose live ratio
 *  sits inside the ceiling (0 < ratio < CEILING) — never NaN or Infinity,
 *  which a fully-repaid or fully-uncollateralised wallet answers. Queried
 *  fresh each run off the debt-sorted listing rather than pinned, because a
 *  pinned wallet's own position can close (it did — see the header). Several
 *  wallets near the top of this roster carry the same bad-debt shape as
 *  EXPLOITER (the same incident), so this walks past every one of those too,
 *  not just the first candidate. */
async function findControl() {
  const res = await hostFetch(`${BASE}/api/moonwell-base/positions?sortBy=debt&sortOrder=desc&hasDebt=true&limit=25`);
  if (!res.ok) throw new Error(`positions listing ${res.status}`);
  const { data } = await res.json();
  for (const row of data ?? []) {
    if (row.wallet === EXPLOITER) continue;
    const r = await ratioOf(row.wallet);
    if (r.ratio > 0 && r.ratio < CEILING) return { wallet: row.wallet, ...r };
  }
  throw new Error("no candidate on the debt-sorted Base roster sits inside the ceiling");
}

await waitForBase();

// ── 0. Precondition: the fixtures straddle the ceiling ────────────────────
const ex = await ratioOf(EXPLOITER);
const control = await findControl();
const CONTROL = control.wallet;
check("0a EXPLOITER is past the ceiling", ex.ratio > CEILING, `debt ${ex.debt} ÷ capacity ${ex.cap} = ${ex.ratio}`);
check(
  "0b CONTROL is inside the ceiling",
  control.ratio > 0 && control.ratio < CEILING,
  `${CONTROL} ratio ${control.ratio}`,
);

const browser = await chromium.launch();

async function stripText(wallet) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/base/moonwell/${wallet}`, NAV);
  let strip = "";
  try {
    // The card draws the stat once opened; the stats grid holds it.
    await page.locator('[data-anatomy^="P1"]').first().waitFor({ timeout: STRIP_TIMEOUT_MS });
    await openPositionCards(page);
    const el = page.locator(STAT).first();
    await el.waitFor({ timeout: STRIP_TIMEOUT_MS });
    strip = (await el.textContent()) ?? "";
  } catch {
    strip = "";
  }
  const body = await page.evaluate(() => document.body.textContent ?? "");
  await ctx.close();
  return { strip: strip.replace(/\s+/g, " ").trim(), body };
}

// ── 1/2. The exploiter page ───────────────────────────────────────────────
{
  const { strip, body } = await stripText(EXPLOITER);
  check("1  EXPLOITER strip states the floor", strip.includes(FLOOR_TEXT), strip || "(strip not found)");
  const giant = GIANT_PCT_RE.exec(body)?.[0];
  check("2  EXPLOITER page carries no seven-digit percentage", giant == null, giant ?? "");
}

// ── 3. The control page ───────────────────────────────────────────────────
{
  const { strip } = await stripText(CONTROL);
  check("3  CONTROL strip still states a share", SHARE_RE.test(strip), strip || "(strip not found)");
}

await browser.close();
console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
