#!/usr/bin/env node
// The resting view is the middle path: a bare directory shows the positions that
// are still open; a search that names a holder (address or ENS) or a position id
// shows every status (Miles, 2026-09-10 — the roster rule, landing on Liquity V2
// and Polaris first).
// ---------------------------------------------------------------------------
// One section per explorer — the two pilots longhand, then the 20 the sweep of
// 2026-09-20 (web `4894a3aa`) put the rule on, driven off one spec table, then
// PWN longhand again because the in-memory tier answers differently. Each
// section asserts the same six things, in the explorer's own vocabulary:
//
//   1  the bare directory's stated total equals the API's own `pagination.total`
//      for the open params — the count is never read off the page under test;
//   2  every card on the bare directory carries an open lifecycle pill (OPEN, or
//      DORMANT on Liquity V2, which is an open trove redeemed below the floor);
//   3  the bare directory's Status pill (N1.10) is the locked default "Status
//      Open", nothing is set and no reset is offered (the resting view is a
//      contextual default that nobody selected); the count line under the
//      results says "open";
//   4  the bare directory's URL stays clean: no `status=` param;
//   5  a search that names a holder relaxes the view to All without touching
//      the Status facet — the holder's closed position renders, the row count
//      matches the API's total for that holder unfiltered, and no Status pill
//      is drawn (All rests on nothing). Same for a position-id search;
//   6  Status is one choice of Open / Closed / All (ui-jobs 805): the resting
//      pill's editor draws no "Reset to default"; picking Closed sets the
//      pill, writes `?status=closed` and shows the API's closed set (closed
//      and liquidated together), and the count line says "closed"; picking
//      Open again returns to the resting set and the clean URL.
//
// PWN keeps its own multi-choice Status, and its section ticks Repaid and
// resets as before.
//
// Every fixture is read from the API at run time (the holder of a closed
// position, the ids, the totals). Nothing is pinned: the live index moves by the
// minute, and an expected value taken from the thing under test would prove
// nothing.
//
// claude-in-chrome cannot reach localhost — this script is the check.
// Run:  BASE=http://localhost:3414 node scripts/verify/verify-listing-resting-view.mjs
//       FIXTURES=morpho,pwn node scripts/verify/verify-listing-resting-view.mjs
//
// ── PROVED IT CAN FAIL, 2026-09-10 ──────────────────────────────────────────
//   `defaultStatuses` in lib/liquity-v2/listing-visibility.ts flipped back to
//   the full set (the pre-change rule) → V2 checks 1 and 2 went red: the bare
//   directory answered 952 rows against the API's 216 open, and the first page
//   carried CLOSED and LIQUIDATED pills. Reverted; the run below is the
//   reverted tree.
//
//   Same flip in lib/polaris/listing-visibility.ts → Polaris check 1 went red:
//   the bare directory answered 5,442 rows against the API's 5,390 open. Check 2
//   stayed green there, and that is the shape of this explorer rather than a
//   weak assertion: Polaris rests on recent activity and its newest CDPs are all
//   opens, so a first page can be open-only while the set behind it is not — the
//   COUNT is what carries check 1's weight on Polaris. Reverted.
//
// ── PROVED IT CAN FAIL, 2026-09-20 — the swept roster, three tiers ──────────
//   SparkLend (the pilot shape, server tier): `defaultStatuses` in
//   lib/spark/listing-visibility.ts flipped to the full set → Spark checks 1, 2,
//   6b, 6c and 6e went red. Check 1 answered 11,807 rows against the index's
//   4,945 open. Reverted.
//
//   PWN (the in-memory tier): lib/shared/list-filter.ts put back to treating a
//   selection EQUAL TO `defaultValues` as no constraint — the pre-sweep rule
//   that would have left PWN showing every loan → PWN checks 1, 2 and 6e went
//   red, check 1 rendering all 35 loans against the index's 1 open. That is the
//   regression this file exists to hold; reverted.
//
//   Seamless (a Base lane inheriting the rule): `parseAaveV3Search` made never
//   to recognise an address → the relax stopped on ALL THREE lanes off
//   `aaveV3ListDimensions`. Seamless 5a/5b/5d, Aave V3 5a/5b/5d/6c and Aave V3
//   Base 5a/5b/5d/6e went red (the wallet's closed position: 0 rows rendered
//   against the index's 1). Which also settles that the three lanes are not
//   redundant copies of one section — they are three routes through one
//   registry, and the section for each is what says so. Reverted.

import { chromium } from "./lib/browser.mjs";
import { hostFetch } from "./lib/host.mjs";
import { openListingSearch } from "./lib/listing-toolbar.mjs";
import { shownRoute, pausedReason } from "./lib/shown-chains.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";

let failures = 0;
let checked = 0;
const check = (name, cond, detail = "") => {
  checked++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
  return cond;
};
const info = (name, detail) => console.log(`INFO  ${name} — ${detail}`);

/** `FIXTURES=morpho,pwn` runs only the sections whose explorer name matches
 *  (substring, case-insensitive) — the runner's own `FIXTURES=` passes through
 *  to here. Unset runs all 22. A selection that matches nothing would reach a
 *  verdict over zero checks, which run-all.mjs reports as a CRASH, so the
 *  filter states what it selected. */
const FIXTURES = (process.env.FIXTURES ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
/** A sample by default, so a pass against a deployment does not spend its read
 *  budget here (the whole file took 172 hostFetch reads on 24 Dec 2026):
 *  Liquity V2, the reference, and about one section in five, a different set
 *  each UTC day, with READS_MAX API reads in all. FULL=1 runs every section and
 *  `FIXTURES=` the ones it names; the sections a sample left out are printed
 *  at the end. */
const FULL = process.env.FULL === "1";
const READS_MAX = FULL || FIXTURES.length > 0 ? Infinity : 40;
const DAY = Math.floor(Date.now() / 86_400_000);
const nameHash = (name) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const leftOut = new Set();
// Liquity V2, the reference, and Ebisu, whose listing check 3c stands
// (overnight-session, 24 Dec 2026), run every day.
const ALWAYS = new Set(["Liquity V2", "Ebisu"]);
const sampled = (name) => ALWAYS.has(name) || (nameHash(name) + DAY) % 5 === 0;
const wants = (name) => {
  if (FIXTURES.length > 0) return FIXTURES.some((f) => name.toLowerCase().includes(f));
  if (FULL || sampled(name)) return true;
  leftOut.add(name);
  return false;
};
if (FIXTURES.length > 0) console.log(`FIXTURES=${FIXTURES.join(",")} — only the matching sections run\n`);
else if (!FULL)
  console.log(
    `A sample: Liquity V2 and today's share of the sections, ${READS_MAX} API reads at most (FULL=1 runs all)\n`,
  );
let reads = 0;

/** One API read, retried — the dev server compiles a route on first hit. */
async function api(path_, tries = 4) {
  let last;
  for (let i = 0; i < tries; i += 1) {
    if (reads >= READS_MAX) {
      console.log(`INCOMPLETE — the sample's ${READS_MAX} API reads are spent; ${path_} was not read`);
      if (leftOut.size) console.log(`SAMPLED: not run today: ${[...leftOut].join(", ")}`);
      process.exit(2);
    }
    reads += 1;
    const res = await hostFetch(`${BASE}${path_}`, { cache: "no-store" }).catch((e) => {
      last = e;
      return null;
    });
    if (res?.ok) return res.json();
    if (res) last = new Error(`${res.status} ${path_}`);
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  throw last ?? new Error(`failed ${path_}`);
}

// ── page helpers, shared by every explorer section ──────────────────────────

const OPEN_PILLS = new Set(["OPEN", "DORMANT"]);
const ALL_PILLS = new Set(["OPEN", "DORMANT", "CLOSED", "LIQUIDATED"]);

/** Open a listing URL and wait for the toolbar to come alive. The strip carries
 *  `aria-busy` until its handlers are attached (ui-grammar's ctrlWaking); a
 *  click landing before that is swallowed. */
async function openListing(context, url) {
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page
    .locator('[data-skel-section="listing-toolbar"]:not([aria-busy="true"])')
    .first()
    .waitFor({ state: "visible", timeout: 120000 })
    .catch(() => {});
  await page.waitForTimeout(400);
  return page;
}

/** The lifecycle word of every listing row, in order. `rowSel` is the CSS
 *  selector for the row anchors into the explorer's detail routes (Polaris takes
 *  two, one per market). Since ui-jobs 856 the pill is a status dot
 *  (`[data-card-status-dot]`, C6) whose `title` is the word in Title case; it
 *  is read upper-cased, so the sets below keep the pill's spelling. */
async function readPills(page, rowSel) {
  return page.evaluate((sel) => {
    // NOT LOADED is a listing row whose account has not been read from the chain
    // yet — no state recorded, and never "closed" (rails-ops decision 0018).
    // It is a lifecycle word like the rest, so it is read as one; which sections
    // accept it is each section's own business.
    const words = [
      "OPEN",
      "DORMANT",
      "CLOSED",
      "LIQUIDATED",
      // A Frankencoin position the hub refused.
      "DENIED",
      "NOT LOADED",
      "DEFAULTED · UNCLAIMED",
      "REPAID",
      "DEFAULTED",
      // An open position's caution words, drawn in place of OPEN: Maple's
      // shares in the withdrawal queue, LlamaLend's loan in soft-liquidation
      // (the shared card's status tag, maple- and llamalend-position-card.tsx).
      "IN WITHDRAWAL QUEUE",
      "IN SOFT-LIQUIDATION",
    ];
    const rows = [...document.querySelectorAll(sel)];
    return rows.map((row) => {
      const t = row.querySelector("[data-card-status-dot]")?.getAttribute("title")?.trim().toUpperCase();
      return t && words.includes(t) ? t : null;
    });
  }, rowSel);
}

/** What the page says its result set is. The pagination strip states the total
 *  ("Showing 1–20 of 216 Troves"); a single-page view draws the count alone
 *  ("12 Troves"), and there the rendered row count IS the total. */
async function readTotal(page, rowSel, itemsPerPage) {
  const stated = await page.evaluate(() => {
    const m = /Showing\s+[\d,]+[-–][\d,]+\s+of\s+([\d,]+)\s+/.exec(document.body.innerText ?? "");
    return m ? Number(m[1].replace(/,/g, "")) : null;
  });
  if (stated != null) return { total: stated, from: "the pagination strip" };
  const rows = await page.locator(rowSel).count();
  return {
    total: rows < itemsPerPage ? rows : null,
    from: `the ${rows} rendered rows (no pagination strip)`,
  };
}

/** Wait for the stated total to stop being what it was — the same stance
 *  `search()` takes on the row set, for the same reason: a fixed sleep races the
 *  refetch, and what that produces is a stale READ rather than a broken rule.
 *  Measured 2026-09-20: ticking Closed on /base/aave-v3 asks the index for
 *  703,964 rows and the answer lands well past the 1.5s a fixed wait allowed, so
 *  the check read the 384,271 that was still on screen and called the rule
 *  broken. Waiting for "not what was there a moment ago" never waits for the
 *  value the check is about to assert.
 *
 *  Bounded, because a selection need not move the count — a family whose ended
 *  set is empty ticks Closed onto the same rows. The poll gives up and the check
 *  is asserted against the total that stood, which is then the right answer. (It
 *  was Aave V4 that put the bound here, on a count that did not move because the
 *  request was never sent — §47, fixed 2026-09-20. The bound outlived the
 *  defect; a check that waits forever for a change is not the way to catch one.) */
async function waitForTotalChange(page, rowSel, itemsPerPage, previous, tries = 30) {
  for (let i = 0; i < tries; i += 1) {
    const now = await readTotal(page, rowSel, itemsPerPage);
    if (now.total !== previous) return now;
    await page.waitForTimeout(750);
  }
  return readTotal(page, rowSel, itemsPerPage);
}

/** The Status pill (N1.10, ui-jobs 681) in its main button's accessible name:
 *  the SELECTION ("Status Closed" while the pill is set), the DEFAULT ("Status
 *  Open" while it rests on a default that narrows the list), and whether a
 *  reset is offered at all — the toolbar's Clear all / Reset
 *  (`data-pill-clear`), drawn whenever any group is off its default (from sm
 *  it is hidden by CSS until two are, so this reads its presence, not its
 *  visibility). An unset group draws no pill, and both words read null. */
async function readChips(page) {
  return page.evaluate(() => {
    const toolbar = document.querySelector('[data-skel-section="listing-toolbar"]');
    const pill = toolbar?.querySelector('[data-filter-pill="Status"]');
    const state = pill?.getAttribute("data-pill-state") ?? null;
    const words = pill?.querySelector("[data-pill-open]")?.getAttribute("aria-label") ?? null;
    return {
      statusChip: state === "set" ? words : null,
      defaultChip: state === "default" ? words : null,
      reset: toolbar?.querySelector("[data-pill-clear]") != null,
    };
  });
}

/** The resting view and nothing selected: the Status pill is the locked
 *  default "Status Open", nothing is set, no reset is offered. */
const restsOnOpen = (chips) => chips.defaultChip === "Status Open" && chips.statusChip == null && !chips.reset;
/** A search's resting choice is All: no Status pill at all, no reset. */
const drawsNoStatus = (chips) => chips.defaultChip == null && chips.statusChip == null && !chips.reset;
const describeChips = (chips) =>
  `${chips.defaultChip ? `default "${chips.defaultChip}"` : "no default pill"}, ${chips.statusChip ? `set "${chips.statusChip}"` : "nothing set"}${chips.reset ? ", reset offered" : ""}`;

/** The count line's noun under the results (N3): "open positions" in
 *  "Showing 1–20 of 216 open positions", or in "12 open positions" where one
 *  page carries the count alone. Null where no line is drawn. */
async function readCountNoun(page) {
  return page.evaluate(() => {
    const el = document.querySelector('[data-anatomy="N3"]');
    if (!el) return null;
    const line = (el.hasAttribute("data-result-line") ? el : (el.firstElementChild ?? el)).textContent ?? "";
    const m = /^(?:Showing\s+[\d,]+[-–][\d,]+\s+of\s+)?[\d,]+\s+([^·]+)/.exec(line.replace(/\s+/g, " ").trim());
    return m ? m[1].trim() : null;
  });
}
/** Does the count line name the choice ("open …", "closed …")? */
const nounNames = (noun, word) => noun != null && new RegExp(`^${word}\\b`, "i").test(noun);

/** Type into the listing's search box and let the driver's 300 ms debounce push
 *  the URL. Given `rowSel`, wait for the row set to CHANGE before reading it: a
 *  fixed sleep races the index read on a busy dev server, and waiting for "not
 *  what was on screen a moment ago" waits for a change, never for the value the
 *  check is about to assert. */
async function search(page, text, rowSel) {
  const before = rowSel ? await page.locator(rowSel).count() : null;
  // The search rests as an icon until pressed (N1.1, ui-jobs 801).
  const box = await openListingSearch(page, page.locator('[data-skel-section="listing-toolbar"]'));
  await box.click();
  await box.fill(text);
  await page.waitForTimeout(1600);
  if (rowSel) {
    // 30s, not the 13.5s this waited when it held two sections. The file now
    // runs 22 of them against one dev server, and under that load Polaris's
    // holder search came back after the old bound gave up — which reads as "the
    // directory did not relax" and is really "the answer had not arrived".
    for (let i = 0; i < 40 && (await page.locator(rowSel).count()) === before; i += 1) {
      await page.waitForTimeout(750);
    }
    await page.waitForTimeout(500);
  }
}

/** Open the Status pill's editor. The pills are drawn after the toolbar's own
 *  skeleton clears (Aave V4 waits on its asset universe before the row renders
 *  at all), so wait for the control rather than for a fixed interval — a click
 *  landing on the skeleton is swallowed. */
async function openStatus(page) {
  const statusBtn = page.locator('[data-skel-section="listing-toolbar"] [data-filter-pill="Status"] [data-pill-open]');
  await statusBtn.first().waitFor({ state: "visible", timeout: 60000 });
  await statusBtn.first().click();
  await page.locator('[data-pill-editor="Status"]').first().waitFor({ state: "visible", timeout: 10000 });
}

/** Pick one choice (open / closed / all) in the Status pill's editor and
 *  apply it. Returns whether the editor drew a "Reset to default" while open
 *  (a locked single choice draws none: the way back is picking Open). */
async function pickStatus(page, value) {
  await openStatus(page);
  const editor = page.locator('[data-pill-editor="Status"]').first();
  const reset = (await editor.locator("[data-pill-editor-remove]").count()) > 0;
  await editor.locator(`[data-pill-option="${value}"]`).first().click();
  await editor.locator("[data-pill-editor-apply]").first().click();
  await page.waitForTimeout(1200);
  return { reset };
}

/** The `status` URL value, or null where none is written. */
const statusParam = (search) => new URLSearchParams(search).get("status");

/** Tick one option in a multi-choice Status editor (PWN) and apply it. */
async function tickStatus(page, label) {
  await openStatus(page);
  await page
    .locator('[data-pill-editor="Status"] [data-pill-option]')
    .filter({ hasText: new RegExp(`^${label}$`) })
    .first()
    .click();
  await page.locator('[data-pill-editor="Status"] [data-pill-editor-apply]').first().click();
  await page.waitForTimeout(1200);
}

/** A multi-choice Status pill's way back (PWN): its editor's "Reset to
 *  default" (a default pill draws no ×). */
async function resetStatus(page) {
  await openStatus(page);
  await page.locator('[data-pill-editor="Status"] [data-pill-editor-remove]').first().click();
}

/** Check 6 on a listing whose Status is the choice of Open / Closed / All:
 *  pick Closed from the resting view, then Open again. `closedTotal` and
 *  `openTotal` read the index's totals for the two choices; each is read
 *  before and after the page so a moving index brackets the page's total. */
async function checkStatusChoice({ url, label, rows, perPage, closedTotal, openTotal, closedQuery }) {
  const picked = await openListing(context, url);
  await waitForRows(picked, rows);
  const resting = await readTotal(picked, rows, perPage);
  const { reset } = await pickStatus(picked, "closed");
  const closedBefore = await closedTotal();
  const pickedTotal = await waitForTotalChange(picked, rows, perPage, resting.total);
  const closedAfter = await closedTotal();
  const pickedUrl = await picked.evaluate(() => window.location.search);
  const pickedChips = await readChips(picked);
  const pickedNoun = await readCountNoun(picked);
  check(
    label("6a. the resting Status editor draws no Reset to default"),
    !reset,
    reset ? "data-pill-editor-remove drawn" : "none drawn",
  );
  check(
    label("6b. picking Closed sets the Status pill"),
    pickedChips.statusChip === "Status Closed" && pickedChips.reset,
    `${pickedChips.statusChip ?? "nothing set"}${pickedChips.reset ? " + reset offered" : " + no reset"}`,
  );
  check(
    label("6c. picking Closed writes status=closed"),
    statusParam(pickedUrl) === "closed",
    `location.search "${pickedUrl}"`,
  );
  check(
    label("6d. the Closed view's total is the index's closed set"),
    withinIndex(pickedTotal.total, closedBefore, closedAfter),
    `page ${pickedTotal.total} vs index ${closedBefore}→${closedAfter} for ${closedQuery}`,
  );
  check(label('6e. the count line says "closed"'), nounNames(pickedNoun, "closed"), `"${pickedNoun}"`);

  // The way back is picking Open.
  const openBefore = await openTotal();
  await pickStatus(picked, "open");
  const clearedTotal = await waitForTotalChange(picked, rows, perPage, pickedTotal.total);
  const openAfter = await openTotal();
  const clearedUrl = await picked.evaluate(() => window.location.search);
  const clearedChips = await readChips(picked);
  check(
    label("6f. picking Open returns to the clean URL"),
    statusParam(clearedUrl) == null,
    `location.search "${clearedUrl}"`,
  );
  check(
    label("6g. picking Open returns to the open resting set"),
    restsOnOpen(clearedChips) && withinIndex(clearedTotal.total, openBefore, openAfter),
    `${describeChips(clearedChips)}, page ${clearedTotal.total} vs index ${openBefore}→${openAfter}`,
  );
  await picked.close();
}

/** Check 3b: the bare directory's count line names the resting choice. */
async function checkOpenNoun(page, label) {
  const noun = await readCountNoun(page);
  check(label('3b. the count line says "open"'), nounNames(noun, "open"), `"${noun}"`);
}

/** Check 3c: the table draws stored dollars. An api that sends none leaves every
 *  row at "—", so at least one open row has to carry a figure whose title names
 *  the time or the block it was valued at. A fork that was shut down stores no
 *  recent price, so there an open row's "—" names the shutdown's day. */
async function checkStoredUsd(page, label, { shutDown = false } = {}) {
  const cells = await page.$$eval("tr[data-position-row] [data-stored-usd]", (els) =>
    els.map((el) => ({ usd: Number(el.getAttribute("data-stored-usd")), title: el.getAttribute("title") ?? "" })),
  );
  if (shutDown) {
    const said = cells.filter((c) =>
      /was shut down on \d{1,2} \w{3} \d{4}, so Rails has no recent price for this branch/.test(c.title),
    );
    check(
      label("3c. an open row with no stored dollar value says when the fork was shut down"),
      said.length > 0,
      `${said.length} of ${cells.length} cells; first title "${cells[0]?.title ?? "none"}"`,
    );
    return;
  }
  const dated = cells.filter((c) => Number.isFinite(c.usd) && /block [\d,]+|\d{1,2}:\d{2}/.test(c.title));
  check(
    label("3c. an open row has a stored dollar value that names its time or block"),
    dated.length > 0,
    `${dated.length} of ${cells.length} figures; ${dated[0] ? `$${dated[0].usd}, "${dated[0].title}"` : `first title "${cells[0]?.title ?? "none"}"`}`,
  );
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1400, height: 1600 } });

// ═══════════════════════════════════════════════════════════════════════════
// Liquity V2  —  /ethereum/liquity-v2
// ═══════════════════════════════════════════════════════════════════════════
// Resting set: active + zombie. A zombie trove has been redeemed below the
// minimum debt — still on chain, still the holder's — so it belongs with the
// open troves, and `?status=active,zombie` is the API's own name for that set.
if (wants("Liquity V2")) {
  const ROWS = "tr[data-position-row]";
  const PER_PAGE = 50;
  const label = (s) => `V2 ${s}`;

  // ── fixtures, read from the API ───────────────────────────────────────────
  const openApi = await api("/api/troves?status=active,zombie&limit=1");
  const allApi = await api("/api/troves?limit=1");
  const closedApi = await api("/api/troves?status=closed&limit=50");
  const openTotal = openApi.pagination?.total;
  info(label("fixtures"), `open total ${openTotal}, every status ${allApi.pagination?.total}`);

  // A closed trove's NFT is burned, so `owner` is null and `lastOwner` names who
  // held it — that is the holder to search for. The holder's whole set has to
  // fit on the first page, so the rendered rows ARE the answer (5a counts ended
  // pills on the page against the API's count for the holder); the newest
  // closed trove's holder had 28 on 20 Oct 2026, more than one page draws.
  let holder = null;
  let closedId = null;
  let holderTotal = 0;
  let holderClosed = 0;
  for (const row of closedApi.data ?? []) {
    const addr = row.lastOwner ?? row.owner ?? null;
    if (!addr) continue;
    const held = await api(`/api/troves?ownerAddress=${addr}&limit=100`);
    const total = held.pagination?.total ?? 0;
    const ended = (held.data ?? []).filter((r) => r.status === "closed" || r.status === "liquidated").length;
    if (total > 0 && total <= PER_PAGE && ended > 0) {
      holder = addr;
      closedId = row.id ?? null;
      holderTotal = total;
      holderClosed = ended;
      break;
    }
  }
  info(label("fixtures"), `closed trove ${closedId?.slice(0, 12)}… held by ${holder}`);
  info(label("fixtures"), `that holder has ${holderTotal} trove(s), ${holderClosed} of them ended`);

  // ── 1-4. the bare directory ──────────────────────────────────────────────
  const bare = await openListing(context, `${BASE}/ethereum/liquity-v2`);
  const bareSearchOnLoad = await bare.evaluate(() => window.location.search);
  const bareTotal = await readTotal(bare, ROWS, PER_PAGE);
  const barePills = await readPills(bare, ROWS);
  const bareChips = await readChips(bare);

  // The index moves while the page loads: bracket the page's total between the
  // API's total before and after, as the roster sections do (withinIndex).
  const openAfterBare = (await api("/api/troves?status=active,zombie&limit=1")).pagination?.total;
  check(
    label("1. the bare directory's total is the API's open total"),
    withinIndex(bareTotal.total, openTotal, openAfterBare),
    `page ${bareTotal.total} (${bareTotal.from}) vs API ${openTotal}→${openAfterBare} for status=active,zombie`,
  );
  check(
    label("2. every card on the bare directory is open or dormant"),
    barePills.length > 0 && barePills.every((p) => p != null && OPEN_PILLS.has(p)),
    `${barePills.length} rows: ${[...new Set(barePills)].join(", ") || "none"}`,
  );
  check(
    label("3. the bare directory names its resting view in the locked Status Open pill and offers no reset"),
    restsOnOpen(bareChips),
    describeChips(bareChips),
  );
  await checkOpenNoun(bare, label);
  check(
    label("4. the bare directory's URL carries no status param"),
    bareSearchOnLoad === "",
    `location.search "${bareSearchOnLoad}"`,
  );

  // ── 5. a search that names a holder relaxes the view ─────────────────────
  if (holder) {
    await search(bare, holder, ROWS);
    // The search opens the holder's wallet page (5c), whose rows are wallet
    // cards (components/wallet/wallet-position-card.tsx), not the listing
    // table's: the holder's Liquity V2 positions are read there.
    const WALLET_ROWS = '[data-wallet-position][data-family="liquity-v2"]';
    await bare
      .locator(WALLET_ROWS)
      .first()
      .waitFor({ state: "attached", timeout: 30000 })
      .catch(() => {});
    const searchUrl = await bare.evaluate(() => window.location.search);
    const searchPills = await readPills(bare, WALLET_ROWS);
    const searchChips = await readChips(bare);
    const searchTotal = await readTotal(bare, WALLET_ROWS, PER_PAGE);
    info(label("5. after typing the holder"), `location.search "${searchUrl}"`);
    check(
      label("5a. the holder's ended trove renders"),
      searchPills.filter((p) => p === "CLOSED" || p === "LIQUIDATED").length === holderClosed && holderClosed > 0,
      `${searchPills.filter((p) => p === "CLOSED" || p === "LIQUIDATED").length} ended of ${searchPills.length} rows vs API ${holderClosed}`,
    );
    check(
      label("5b. the holder's row count is the API's unfiltered total"),
      searchTotal.total === holderTotal,
      `page ${searchTotal.total} (${searchTotal.from}) vs API ${holderTotal}`,
    );
    // A wallet search on the Liquity V2 listing opens the wallet page with its
    // Protocol pill set (ui-jobs 738); that pill is the reset it offers.
    const walletView = await bare.evaluate(() => ({
      path: window.location.pathname,
      protocol: new URLSearchParams(window.location.search).get("protocol"),
      pill: document.querySelector('[data-filter-pill="Protocol"]')?.getAttribute("data-pill-state") ?? null,
    }));
    // The Protocol pill is drawn only for a wallet holding more than one
    // protocol (wallet-filter-bar.tsx, `held.length > 1`). Where none is drawn,
    // the wallet's counts must name one protocol, keyed by family with no chain
    // as heldOf keys `held` (read-wallet.ts). The summary leaves out the
    // families read at visit, which `held` adds; this fixture holds none.
    let protocolsHeld = null;
    let summaryError = null;
    if (walletView.pill == null) {
      const counts = await api(`/api/chain/wallet/${holder}/summary`).catch((e) => {
        summaryError = e?.message ?? String(e);
        return null;
      });
      protocolsHeld = counts ? new Set(counts.positions.map((p) => p.family)).size : null;
    }
    check(
      label(
        "5c. a wallet search opens /wallet with its Protocol pill set to Liquity V2 (none on a one-protocol wallet) and no Status pill set",
      ),
      walletView.path.startsWith("/wallet/") &&
        walletView.protocol === "liquity-v2" &&
        (walletView.pill === "set" || (walletView.pill == null && protocolsHeld === 1)) &&
        searchChips.statusChip == null,
      `${JSON.stringify(walletView)}${protocolsHeld != null ? `; protocols held ${protocolsHeld}` : ""}${summaryError ? `; summary unread: ${summaryError}` : ""}; ${describeChips(searchChips)}`,
    );
    // An unread open card on the wallet page draws no status dot (its "Not
    // read" stamp stands alone), so a row with none reads as open.
    const walletPills = searchPills.map((p) => p ?? "OPEN");
    check(
      label("5d. every rendered pill is a real lifecycle word, a row with none read as open"),
      walletPills.length > 0 && walletPills.every((p) => ALL_PILLS.has(p)),
      [...new Set(searchPills.map((p) => p ?? "(none: open)"))].join(", ") || "none",
    );
  } else {
    check(label("5. holder fixture"), false, "no closed trove with a lastOwner in the API answer");
  }

  // ── 5e-f. a position-id search relaxes it too ────────────────────────────
  if (closedId) {
    const byId = await openListing(context, `${BASE}/ethereum/liquity-v2?q=${closedId}`);
    const idPills = await readPills(byId, ROWS);
    const idChips = await readChips(byId);
    check(
      label("5e. a trove-id search finds the closed trove"),
      idPills.length === 1 && idPills[0] === "CLOSED",
      `${idPills.length} row(s): ${idPills.join(", ") || "none"}`,
    );
    check(label("5f. the id search sets nothing either"), drawsNoStatus(idChips), describeChips(idChips));
    await byId.close();
  } else {
    check(label("5e. trove-id fixture"), false, "no closed trove id in the API answer");
  }

  // ── 6. Status is one choice: Closed, then Open again ─────────────────────
  // Closed asks the troves route for closed and liquidated together.
  const troveTotal = async (q) => (await api(`/api/troves?${q}&limit=1`)).pagination?.total;
  await checkStatusChoice({
    url: `${BASE}/ethereum/liquity-v2`,
    label,
    rows: ROWS,
    perPage: PER_PAGE,
    closedTotal: () => troveTotal("status=closed,liquidated"),
    openTotal: () => troveTotal("status=active,zombie"),
    closedQuery: "status=closed,liquidated",
  });

  await bare.close();
}

// ═══════════════════════════════════════════════════════════════════════════
// Polaris  —  /sepolia/polaris
// ═══════════════════════════════════════════════════════════════════════════
// Resting set: OPEN alone — Polaris has no zombie bucket, and `?status=open` is
// the index's own name for that set.
//
// Two vocabulary notes this section works to:
//   • the row anchor is TWO segments (/sepolia/polaris/<market>/<id>), and the
//     page also links to /sepolia/polaris/markets and /info, so the row selector
//     names the two markets rather than the bare base path;
//   • every ended CDP — closed or liquidated — draws the shared grey/red CLOSED
//     badge and names the outcome in its own column (closed-position-stats.tsx),
//     so "ended" on this explorer means the CLOSED pill, and a liquidation is
//     read from the Outcome word beside it.
//
// The "Liquidated before" facet (`history=liquidated`) is a server no-op today
// and a separate card covers it — nothing here asserts on it.
if (wants("Polaris")) {
  const ROWS = "tr[data-position-row]";
  const PER_PAGE = 50;
  const label = (s) => `Polaris ${s}`;
  const ENDED_PILLS = new Set(["CLOSED", "LIQUIDATED"]);
  const POLARIS_PILLS = new Set(["OPEN", "CLOSED", "LIQUIDATED"]);

  /** Every row's href + its rendered text, for the outcome-word reads. */
  const readRows = (page) =>
    page.evaluate(
      (sel) =>
        [...document.querySelectorAll(sel)].map((tr) => ({
          href: tr.querySelector("a[data-row-link]")?.getAttribute("href"),
          text: (tr.innerText ?? "").replace(/\s+/g, " ").trim(),
        })),
      ROWS,
    );

  // ── fixtures, read from the API ───────────────────────────────────────────
  const openApi = await api("/api/polaris/positions?deployment=sepolia-2026-08&status=open&limit=1");
  const allApi = await api("/api/polaris/positions?deployment=sepolia-2026-08&limit=1");
  const openTotal = openApi.pagination?.total;
  info(label("fixtures"), `open total ${openTotal}, every status ${allApi.pagination?.total}`);

  /** A holder to prove the search rule on: one whose positions include an ended one
   *  and whose whole set fits on the first page, so the rendered rows ARE the
   *  answer. Candidates come from the index (never from the page under test);
   *  a closed CDP keeps its owner here, but `lastOwner` is the fallback. */
  async function pickHolder(statusPath) {
    const candidates = await api(statusPath);
    for (const row of candidates.data ?? []) {
      const addr = row.owner ?? row.lastOwner ?? null;
      if (!addr) continue;
      const held = await api(`/api/polaris/positions?deployment=sepolia-2026-08&wallet=${addr}&limit=100`);
      const total = held.pagination?.total ?? 0;
      const ended = (held.data ?? []).filter((r) => r.status === "closed" || r.status === "liquidated");
      if (total > 0 && total <= PER_PAGE && ended.length > 0) {
        return { addr, total, ended, row };
      }
    }
    return null;
  }

  const closedHolder = await pickHolder(
    "/api/polaris/positions?deployment=sepolia-2026-08&market=usdp&status=closed&limit=50",
  );
  const liqHolder = await pickHolder(
    "/api/polaris/positions?deployment=sepolia-2026-08&market=usdp&status=liquidated&limit=50",
  );

  // ── 1-4. the bare directory ──────────────────────────────────────────────
  const bare = await openListing(context, `${BASE}/sepolia/polaris`);
  const bareSearchOnLoad = await bare.evaluate(() => window.location.search);
  const bareTotal = await readTotal(bare, ROWS, PER_PAGE);
  const barePills = await readPills(bare, ROWS);
  const bareChips = await readChips(bare);

  const openAfterBare = (await api("/api/polaris/positions?deployment=sepolia-2026-08&status=open&limit=1")).pagination
    ?.total;
  check(
    label("1. the bare directory's total is the API's open total"),
    withinIndex(bareTotal.total, openTotal, openAfterBare),
    `page ${bareTotal.total} (${bareTotal.from}) vs API ${openTotal}→${openAfterBare} for status=open`,
  );
  check(
    label("2. every card on the bare directory is open"),
    barePills.length > 0 && barePills.every((p) => p === "OPEN"),
    `${barePills.length} rows: ${[...new Set(barePills)].join(", ") || "none"}`,
  );
  check(
    label("3. the bare directory names its resting view in the locked Status Open pill and offers no reset"),
    restsOnOpen(bareChips),
    describeChips(bareChips),
  );
  await checkOpenNoun(bare, label);
  check(
    label("4. the bare directory's URL carries no status param"),
    bareSearchOnLoad === "",
    `location.search "${bareSearchOnLoad}"`,
  );

  // ── 5. a search that names a holder relaxes the view ─────────────────────
  if (closedHolder) {
    info(
      label("fixtures"),
      `holder ${closedHolder.addr} holds ${closedHolder.total} position(s), ${closedHolder.ended.length} of them ended`,
    );
    await search(bare, closedHolder.addr, ROWS);
    const searchUrl = await bare.evaluate(() => window.location.search);
    const searchPills = await readPills(bare, ROWS);
    const searchChips = await readChips(bare);
    const searchTotal = await readTotal(bare, ROWS, PER_PAGE);
    info(label("5. after typing the holder"), `location.search "${searchUrl}"`);
    check(
      label("5a. the holder's ended position renders"),
      searchPills.filter((p) => ENDED_PILLS.has(p)).length === closedHolder.ended.length,
      `${searchPills.filter((p) => ENDED_PILLS.has(p)).length} ended of ${searchPills.length} rows vs API ${closedHolder.ended.length}`,
    );
    check(
      label("5b. the holder's row count is the API's unfiltered total"),
      searchTotal.total === closedHolder.total,
      `page ${searchTotal.total} (${searchTotal.from}) vs API ${closedHolder.total}`,
    );
    check(
      label("5c. relaxing on a search selects nothing — All draws no Status pill and no reset"),
      drawsNoStatus(searchChips),
      describeChips(searchChips),
    );
    check(
      label("5d. every rendered pill is a real lifecycle word"),
      searchPills.length > 0 && searchPills.every((p) => p != null && POLARIS_PILLS.has(p)),
      [...new Set(searchPills)].join(", ") || "none",
    );
  } else {
    check(label("5. holder fixture"), false, "no closed position with a single-page holder in the API answer");
  }

  // ── 5e-g. a CDP-number search relaxes it too ─────────────────────────────
  const closedId = closedHolder?.row?.cdpId ?? null;
  if (closedId) {
    const idApi = await api(`/api/polaris/positions?deployment=sepolia-2026-08&id=${closedId}`);
    const idTotal = idApi.pagination?.total ?? 0;
    const byId = await openListing(context, `${BASE}/sepolia/polaris?q=${closedId}`);
    const idRows = await readRows(byId);
    const idPills = await readPills(byId, ROWS);
    const idChips = await readChips(byId);
    // A bare id names the number in BOTH markets — the index fans it out (one
    // call, measured 2026-09-10), so the page shows every market's CDP with that
    // number, and the closed one among them carries the ended pill.
    info(label("5e. id fixtures"), `id ${closedId} → API ${idTotal} row(s) across the markets`);
    check(
      label("5e. a position-number search answers the index's own row set"),
      idRows.length === idTotal && idTotal > 0,
      `${idRows.length} row(s) rendered vs API ${idTotal}: ${idRows.map((r) => r.href).join(", ") || "none"}`,
    );
    const endedIdx = idRows.findIndex((r) => r.href === `/sepolia/polaris/usdp/${closedId}`);
    check(
      label("5f. the closed position of that number renders, ended"),
      endedIdx >= 0 && ENDED_PILLS.has(idPills[endedIdx]),
      `usdp/${closedId} pill ${idPills[endedIdx] ?? "not rendered"}`,
    );
    check(label("5g. the id search sets nothing either"), drawsNoStatus(idChips), describeChips(idChips));
    await byId.close();
  } else {
    check(label("5e. position-number fixture"), false, "no closed position id in the API answer");
  }

  // ── 5h. a liquidation reaches its holder's search, named as one ──────────
  if (liqHolder) {
    const liq = liqHolder.ended.filter((r) => r.status === "liquidated");
    const page = await openListing(context, `${BASE}/sepolia/polaris?q=${liqHolder.addr}`);
    const rows = await readRows(page);
    const named = rows.filter((r) => /\bLiquidated\b/.test(r.text)).length;
    info(
      label("fixtures"),
      `liquidated holder ${liqHolder.addr} holds ${liqHolder.total} position(s), ${liq.length} liquidated`,
    );
    check(
      label("5h. the holder's liquidated position renders and says so"),
      rows.length === liqHolder.total && named === liq.length && liq.length > 0,
      `${rows.length} rows vs API ${liqHolder.total}; ${named} say Liquidated vs API ${liq.length}`,
    );
    await page.close();
  } else {
    check(
      label("5h. liquidated-holder fixture"),
      false,
      "no liquidated position with a single-page holder in the API answer",
    );
  }

  // ── 6. Status is one choice: Closed, then Open again ─────────────────────
  // Closed asks the route for closed and liquidated together.
  const polarisTotal = async (q) =>
    (await api(`/api/polaris/positions?deployment=sepolia-2026-08&${q}&limit=1`)).pagination?.total;
  await checkStatusChoice({
    url: `${BASE}/sepolia/polaris`,
    label,
    rows: ROWS,
    perPage: PER_PAGE,
    closedTotal: () => polarisTotal("status=closed,liquidated"),
    openTotal: () => polarisTotal("status=open"),
    closedQuery: "status=closed,liquidated",
  });

  await bare.close();
}

// ═══════════════════════════════════════════════════════════════════════════
// The swept roster  —  the 20 explorers the rule landed on after the pilots
// ═══════════════════════════════════════════════════════════════════════════
// Sixteen took the pilot shape in web `4894a3aa` (a `lib/<proto>/search.ts`
// holding the parse, a `lib/<proto>/listing-visibility.ts` holding
// `defaultStatuses(f)`, the registry resolving through both). Moonwell on Base
// is in by inheritance — its registry maps over Ethereum's dimensions and
// `MOONWELL_BASE_LIST_DEFAULTS` spreads `MOONWELL_LIST_DEFAULTS`. Three more
// Base lanes inherit it for free and the rails-ops entry names none of them:
// aave-v3-base and seamless (both reuse `aaveV3ListDimensions` +
// `AAVE_V3_LIST_DEFAULTS`) and compound-base (reuses Compound's).
//
// One spec per family below, and one runner over them — the assertions are the
// pilots' six, in each explorer's own vocabulary. PWN is written out longhand
// after the loop: it is the only non-fork explorer on the in-memory tier and
// what its section has to catch is a shared-driver regression, not a registry
// one.
//
// ── what carries the weight ─────────────────────────────────────────────────
// THE COUNT, against the index's own total — never the pills alone. Flipping
// Polaris's default back to the full set left "every card is open" GREEN (its
// newest CDPs are all opens) and only the count caught it. So every section
// asserts the bare directory's stated total against `pagination.total` for the
// index's OPEN set, and check 0 first asserts that the index can tell the two
// sets apart at all — a family whose open set equalled its whole set would make
// check 1 pass vacuously, which is the failure this whole file exists to
// prevent.
//
// ── the tolerance, and why there is one ─────────────────────────────────────
// These indexes move while the page renders: /ethereum/morpho answered 12,527
// open one minute and 12,529 the next. So the index is read BEFORE and AFTER
// the page, and the page's total has to land in that bracket plus a 0.1% floor
// (min 3 rows). The gap the check is actually about is never that small — the
// narrowest separation on this roster is Compound V2's 283k open against 418k
// all — so the slack cannot hide a broken default.

// 0018: an open row not yet chain-read. The two caution words are open positions.
const OPEN_PILLS_ROSTER = new Set(["OPEN", "NOT LOADED", "IN WITHDRAWAL QUEUE", "IN SOFT-LIQUIDATION"]);
const ENDED_PILLS_ROSTER = new Set(["CLOSED", "LIQUIDATED", "DENIED"]);
const ALL_PILLS_ROSTER = new Set(["OPEN", "NOT LOADED", "CLOSED", "LIQUIDATED", "DENIED"]);

const rowsOf = (j) => j.rows ?? j.data ?? [];
const totalOf = (j) => j.pagination?.total ?? j.total ?? null;
const joinQs = (...parts) => parts.filter(Boolean).join("&");

/** `pagination.total` for one index query. Both envelopes are in use across the
 *  roster — `{ rows, total }` (the Aave lanes) and `{ data, pagination }`
 *  (everything else) — so the read is normalised here. */
async function indexTotal(base, query) {
  return totalOf(await api(`${base}?${joinQs(query, "limit=1")}`));
}

/** Did the page's total land where the index was while it rendered? See the
 *  tolerance note above. */
function withinIndex(pageTotal, before, after) {
  if (pageTotal == null || before == null || after == null) return false;
  const lo = Math.min(before, after);
  const hi = Math.max(before, after);
  // A non-empty index may never read as an empty page. That is a page that has
  // not painted yet, and no slack should absorb it — measured 2026-09-20 on
  // PWN, where the index holds one open loan, a 3-row floor swallowed the whole
  // signal and check 1 passed over zero rendered rows.
  if (hi > 0 && pageTotal === 0) return false;
  // The bracket already absorbs whatever the index moved between the two reads;
  // the slack is only for the page having rendered just outside it. One row, or
  // 0.05% on the big Base indexes.
  const slack = Math.max(1, Math.ceil(hi * 0.0005));
  return pageTotal >= lo - slack && pageTotal <= hi + slack;
}

/** Wait for the first row to paint. The in-memory tier fetches its whole set in
 *  the browser, so the toolbar can come alive a beat before any card exists —
 *  and reading pills off that beat reports "no open cards" when the truth is
 *  "no cards yet". Bounded, because an empty answer is a legitimate view. */
async function waitForRows(page, rowSel, tries = 40) {
  for (let i = 0; i < tries && (await page.locator(rowSel).count()) === 0; i += 1) {
    await page.waitForTimeout(500);
  }
}

/** A holder to prove the search rule on: one whose whole set fits on the first
 *  page (so the rendered rows ARE the answer, and so `search()`'s wait for the
 *  row set to change can never be waiting for 20 → 20) and whose positions
 *  include one that has ended. Candidates come from the index, never from the
 *  page under test. A holder with activity in the last two hours is passed
 *  over: the index's status can lag a position minutes old (Aave V4, 6 Nov
 *  2026: a one-supply position read "closed" while the card drew OPEN). */
const FRESH_S = 2 * 3600;
const isFresh = (r) => {
  const t = Number(r?.lastActivityAt);
  return Number.isFinite(t) && t > 0 && Date.now() / 1000 - (t > 1e12 ? t / 1000 : t) < FRESH_S;
};
async function pickRosterHolder(spec) {
  for (const st of spec.ended) {
    const seed = await api(`${spec.api}?status=${st}&limit=60`);
    for (const row of rowsOf(seed)) {
      const addr = spec.holder(row);
      if (!addr || isFresh(row)) continue;
      const held = await api(`${spec.api}?${spec.holderParam}=${addr}&limit=100`);
      if (rowsOf(held).some(isFresh)) continue;
      const total = totalOf(held) ?? 0;
      const ended = rowsOf(held).filter((r) => spec.ended.includes(r.status)).length;
      if (total > 0 && total < spec.perPage && ended > 0) return { addr, total, ended, row };
    }
  }
  return null;
}

async function runRestingViewSection(spec) {
  const label = (s) => `${spec.name} ${s}`;
  const ROWS = spec.rows;
  const PER_PAGE = spec.perPage;
  if (spec.note) info(label("note"), spec.note);

  // ── 0. the index can tell the two views apart ────────────────────────────
  const openBefore = await indexTotal(spec.api, spec.open);
  const allTotal = await indexTotal(spec.api, spec.all);
  info(label("fixtures"), `index: ${openBefore} open, ${allTotal} across every status`);
  check(
    label("0. the index's open set is smaller than its whole set"),
    openBefore != null && allTotal != null && allTotal > openBefore,
    `${openBefore} open vs ${allTotal} all — the count check below is vacuous unless these differ`,
  );

  // ── 0b. what an ABSENT status param means on this index ──────────────────
  // The client drops `status` when the selection is the whole set, on the rule
  // that a bare request is unfiltered. That rule is a property of each route,
  // not of the roster, and Aave V4 breaks it: unscoped, its index rests on the
  // OPEN set, so the dropped param made Closed a chip that changed the URL and
  // not the list (TO-DO-ui-jobs §47, fixed web-side 2026-09-20 by always
  // sending the three buckets). Every family states which it is, and this
  // check is what holds the statement to the route.
  const bareMeans = spec.bareMeans ?? "all";
  const bareIndex = await indexTotal(spec.api, "");
  const bareExpect = bareMeans === "open" ? openBefore : allTotal;
  const bareOther = bareMeans === "open" ? allTotal : openBefore;
  check(
    label(`0b. a bare index request answers the ${bareMeans === "open" ? "open" : "whole"} set`),
    withinIndex(bareIndex, bareExpect, bareExpect),
    `no status param → ${bareIndex}; declared ${bareMeans} (${bareExpect}), the other set is ${bareOther}`,
  );

  // ── 1-4. the bare directory ──────────────────────────────────────────────
  const bare = await openListing(context, `${BASE}${spec.route}`);
  await waitForRows(bare, ROWS);
  const bareSearchOnLoad = await bare.evaluate(() => window.location.search);
  const bareTotal = await readTotal(bare, ROWS, PER_PAGE);
  const barePills = await readPills(bare, ROWS);
  const bareChips = await readChips(bare);
  const openAfter = await indexTotal(spec.api, spec.open);

  check(
    label("1. the bare directory's total is the index's open total"),
    withinIndex(bareTotal.total, openBefore, openAfter),
    `page ${bareTotal.total} (${bareTotal.from}) vs index ${openBefore}→${openAfter} for ${spec.open || "no status param"}, whole set ${allTotal}`,
  );
  check(
    label("2. every card on the bare directory is still open"),
    barePills.length > 0 && barePills.every((p) => p != null && OPEN_PILLS_ROSTER.has(p)),
    `${barePills.length} rows: ${[...new Set(barePills)].join(", ") || "none"}`,
  );
  check(
    label("3. the bare directory names its resting view in the locked Status Open pill and offers no reset"),
    restsOnOpen(bareChips),
    describeChips(bareChips),
  );
  await checkOpenNoun(bare, label);
  if (spec.storedUsd) await checkStoredUsd(bare, label);
  check(
    label("4. the bare directory's URL carries no status param"),
    bareSearchOnLoad === "",
    `location.search "${bareSearchOnLoad}"`,
  );

  // ── 5. a search that names a holder relaxes the view ─────────────────────
  const holder = await pickRosterHolder(spec);
  if (holder) {
    info(label("fixtures"), `holder ${holder.addr} holds ${holder.total}, ${holder.ended} of them ended`);
    await search(bare, holder.addr, ROWS);
    const searchUrl = await bare.evaluate(() => window.location.search);
    const searchPills = await readPills(bare, ROWS);
    const searchChips = await readChips(bare);
    const searchTotal = await readTotal(bare, ROWS, PER_PAGE);
    info(label("5. after typing the holder"), `location.search "${searchUrl}"`);
    check(
      label("5a. the holder's ended position renders"),
      searchPills.filter((p) => ENDED_PILLS_ROSTER.has(p)).length === holder.ended && holder.ended > 0,
      `${searchPills.filter((p) => ENDED_PILLS_ROSTER.has(p)).length} ended of ${searchPills.length} rows vs index ${holder.ended}`,
    );
    check(
      label("5b. the holder's row count is the index's total for them, unfiltered"),
      searchTotal.total === holder.total,
      `page ${searchTotal.total} (${searchTotal.from}) vs index ${holder.total}`,
    );
    check(
      label("5c. relaxing on a search selects nothing — All draws no Status pill and no reset"),
      drawsNoStatus(searchChips),
      describeChips(searchChips),
    );
    check(
      label("5d. every rendered pill is a real lifecycle word"),
      searchPills.length > 0 && searchPills.every((p) => p != null && ALL_PILLS_ROSTER.has(p)),
      [...new Set(searchPills)].join(", ") || "none",
    );
  } else {
    check(label("5. holder fixture"), false, "no single-page holder with an ended position in the index's answer");
  }
  await bare.close();

  // ── 5e-g. a position-id search relaxes it too, where the box takes one ───
  if (spec.id && holder) {
    const v = spec.id.of(holder.row);
    if (v == null) {
      check(label("5e. position-id fixture"), false, `no ${spec.id.what} on the seeded ended row`);
    } else {
      const idTotal = await indexTotal(spec.api, spec.id.query(v));
      const byId = await openListing(context, `${BASE}${spec.route}?q=${encodeURIComponent(v)}`);
      const idPills = await readPills(byId, ROWS);
      const idChips = await readChips(byId);
      info(label("5e. id fixtures"), `${spec.id.what} ${v} → index ${idTotal} row(s), unfiltered`);
      check(
        label(`5e. a ${spec.id.what} search answers the index's own row set`),
        idPills.length === idTotal && idTotal > 0,
        `${idPills.length} row(s) rendered vs index ${idTotal}`,
      );
      check(
        label("5f. the ended position of that id renders, ended"),
        idPills.some((p) => ENDED_PILLS_ROSTER.has(p)),
        [...new Set(idPills)].join(", ") || "none",
      );
      check(label("5g. the id search sets nothing either"), drawsNoStatus(idChips), describeChips(idChips));
      await byId.close();
    }
  }

  // ── 5h. a search that names something which is NOT an identity holds ─────
  // Miles settled this on 2026-09-20 for Morpho and Morpho Base: a market id
  // names a slice of the directory, not a holder or a position, so the resting
  // view does NOT relax there. It is a ruling rather than a side effect, so it
  // is asserted — a future change would otherwise go unnoticed. Reversible in
  // one line in each `search.ts`.
  if (spec.notIdentity) {
    const fixture = await spec.notIdentity.pick(spec);
    if (!fixture) {
      check(
        label(`5h. ${spec.notIdentity.what} fixture`),
        false,
        `no ${spec.notIdentity.what} with both open and ended positions in the index's answer`,
      );
    } else {
      const page = await openListing(context, `${BASE}${spec.route}?q=${fixture.q}`);
      const pills = await readPills(page, ROWS);
      const total = await readTotal(page, ROWS, PER_PAGE);
      const openAgain = await indexTotal(spec.api, joinQs(fixture.scope, spec.open));
      info(
        label(`5h. ${spec.notIdentity.what} fixture`),
        `${fixture.q.slice(0, 14)}… holds ${fixture.open} open of ${fixture.all} across every status`,
      );
      check(
        label(`5h. a ${spec.notIdentity.what} search leaves the listing resting open-only`),
        withinIndex(total.total, fixture.open, openAgain),
        `page ${total.total} (${total.from}) vs index ${fixture.open}→${openAgain} open, ${fixture.all} all`,
      );
      check(
        label(`5i. every card under a ${spec.notIdentity.what} search is still open`),
        pills.length > 0 && pills.every((p) => p != null && OPEN_PILLS_ROSTER.has(p)),
        `${pills.length} rows: ${[...new Set(pills)].join(", ") || "none"}`,
      );
      await page.close();
    }
  }

  // ── 6. Status is one choice: Closed, then Open again ─────────────────────
  await checkStatusChoice({
    url: `${BASE}${spec.route}`,
    label,
    rows: ROWS,
    perPage: PER_PAGE,
    closedTotal: () => indexTotal(spec.api, spec.closed),
    openTotal: () => indexTotal(spec.api, spec.open),
    closedQuery: spec.closed,
  });
}

/** The market-id fixture for Morpho and Morpho Base: a market holding both open
 *  and ended positions, so "did the view relax?" has a visible answer. */
async function pickMarketFixture(spec) {
  for (const st of spec.ended) {
    const seed = await api(`${spec.api}?status=${st}&limit=40`);
    for (const row of rowsOf(seed)) {
      const id = row.marketId;
      if (!id) continue;
      const scope = `market=${id.replace(/^0x/, "")}`;
      const open = await indexTotal(spec.api, joinQs(scope, spec.open));
      const all = await indexTotal(spec.api, joinQs(scope, spec.all));
      // Not exactly one page of open rows: at PER_PAGE the pagination strip is
      // not drawn and the rendered rows cannot state the total.
      if (open > 0 && all > open && open !== spec.perPage) return { q: id, scope, open, all };
    }
  }
  return null;
}

const ROSTER = [
  {
    name: "Aave V3",
    route: "/ethereum/aave-v3",
    api: "/api/aave-v3/positions",
    // One table (`table`), each row holding two links to its position.
    rows: "tr[data-position-row]",
    perPage: 50,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "wallet",
    holder: (r) => r.wallet,
    closed: "status=closed,liquidated",
  },
  {
    // Inherits the rule with no modules of its own: the Base lane builds its
    // registry from `aaveV3ListDimensions` + `AAVE_V3_LIST_DEFAULTS`.
    name: "Aave V3 Base",
    route: "/base/aave-v3",
    api: "/api/aave-v3-base/positions",
    rows: 'a[href^="/base/aave-v3/0x"]',
    perPage: 20,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "wallet",
    holder: (r) => r.wallet,
    closed: "status=closed,liquidated",
  },
  {
    // The other lane off Aave V3's registry.
    name: "Seamless",
    route: "/base/seamless",
    api: "/api/seamless/positions",
    rows: 'a[href^="/base/seamless/0x"]',
    perPage: 20,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "wallet",
    holder: (r) => r.wallet,
    closed: "status=closed,liquidated",
  },
  {
    name: "Aave V4",
    route: "/ethereum/aave-v4",
    api: "/api/aave-v4/spoke-positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    storedUsd: true,
    open: "status=open",
    all: "status=open,closed,liquidated",
    // The one family on the roster whose bare request is NOT unfiltered — see 0b.
    bareMeans: "open",
    ended: ["closed", "liquidated"],
    holderParam: "wallet",
    holder: (r) => r.wallet,
    // Check 1 cannot discriminate on its own here (a bare request is the open
    // set): the holder search (check 5) is what proves V4's relax, and it is a
    // real relax — scoped to a wallet the index answers every status.
    closed: "status=closed,liquidated",
    note: "V4 changed behaviour most — it rested on every status in both contexts and now rests open-only. Its parse moved to lib/aave-v4/search.ts because the registry imports visibility.",
  },
  {
    name: "Compound V3",
    route: "/ethereum/compound-v3",
    api: "/api/compound/positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    storedUsd: true,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "wallet",
    holder: (r) => r.account,
    closed: "status=closed,liquidated",
  },
  {
    // Inherits the rule from Compound's registry.
    name: "Compound V3 Base",
    route: "/base/compound-v3",
    api: "/api/compound-base/positions",
    rows: 'a[href^="/base/compound-v3/"][href*="/0x"]',
    perPage: 20,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "wallet",
    holder: (r) => r.account,
    closed: "status=closed,liquidated",
  },
  {
    name: "Compound V2",
    route: "/ethereum/compound-v2",
    api: "/api/compound-v2/positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    storedUsd: true,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "wallet",
    holder: (r) => r.wallet,
    closed: "status=closed,liquidated",
  },
  {
    name: "Dolomite",
    route: "/ethereum/dolomite",
    api: "/api/dolomite/positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    storedUsd: true,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "owner",
    holder: (r) => r.owner,
    closed: "status=closed,liquidated",
  },
  {
    name: "Fluid",
    route: "/ethereum/fluid",
    api: "/api/fluid/positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    open: "status=open",
    all: "status=open,closed",
    ended: ["closed"],
    holderParam: "wallet",
    holder: (r) => r.owner,
    // A Fluid position is an NFT, so the box takes an id as well as a holder.
    id: { what: "position NFT id", of: (r) => r.nftId, query: (v) => `nft=${v}` },
    // Two buckets: Closed is `closed` alone.
    closed: "status=closed",
    note: "Fluid parses the same search box twice — once in the registry's fetch dispatch (pre-existing, forwarding free text as a wallet) and once in search.ts for the identity test. Known, and left alone by the sweep.",
  },
  {
    name: "Frankencoin",
    route: "/ethereum/frankencoin",
    api: "/api/frankencoin/positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    open: "status=open",
    all: "status=open,closed,denied",
    // "denied" is Frankencoin's third terminal bucket — a position the hub
    // refused — and it draws the same terminal card as a closed one.
    ended: ["closed", "denied"],
    holderParam: "owner",
    holder: (r) => r.owner,
    closed: "status=closed,denied",
  },
  {
    name: "f(x)",
    route: "/ethereum/fx",
    api: "/api/fx/positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "owner",
    holder: (r) => r.owner,
    // A bare number names that position in BOTH pools — the index fans it out,
    // as Polaris's markets do — so the count is read from the index, not assumed
    // to be one row.
    id: { what: "position number", of: (r) => r.positionId, query: (v) => `positionId=${v}` },
    // The route has no row status: `closed` is a facet, and Closed sends it alone.
    closed: "status=closed",
    note: "f(x) parses the same search box twice (parseFxQuery in the registry, parseFxSearch for the identity test). Known, and left alone by the sweep.",
  },
  {
    name: "LlamaLend",
    route: "/ethereum/llamalend",
    api: "/api/llamalend/positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    storedUsd: true,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "user",
    holder: (r) => r.user,
    closed: "status=closed,liquidated",
  },
  {
    name: "MakerDAO",
    route: "/ethereum/makerdao",
    api: "/api/makerdao/vaults",
    rows: "tr[data-position-row]",
    perPage: 50,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "owner",
    holder: (r) => r.owner,
    id: { what: "vault number", of: (r) => r.cdpId, query: (v) => `cdpId=${v}` },
    closed: "status=closed,liquidated",
    note: "MakerDAO parses the same search box twice (makerSearchTarget in the registry, parseMakerSearch for the identity test). Known, and left alone by the sweep.",
  },
  {
    name: "Maple",
    route: "/ethereum/maple",
    api: "/api/maple/positions",
    rows: 'a[href^="/ethereum/maple/0x"]',
    perPage: 20,
    open: "status=open",
    all: "status=open,closed",
    ended: ["closed"],
    holderParam: "wallet",
    holder: (r) => r.wallet,
    // Two buckets again: Closed is `closed` alone.
    closed: "status=closed",
  },
  {
    name: "Moonwell",
    route: "/ethereum/moonwell",
    api: "/api/moonwell/positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    storedUsd: true,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "wallet",
    holder: (r) => r.wallet,
    closed: "status=closed,liquidated",
  },
  {
    // IN BY INHERITANCE, and the one the rails-ops entry asked to confirm: the
    // Base registry maps over Ethereum's dimensions and
    // `MOONWELL_BASE_LIST_DEFAULTS` spreads `MOONWELL_LIST_DEFAULTS`, so the
    // rule lands through Moonwell with no modules of its own.
    name: "Moonwell Base",
    route: "/base/moonwell",
    api: "/api/moonwell-base/positions",
    rows: 'a[href^="/base/moonwell/0x"]',
    perPage: 20,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "wallet",
    holder: (r) => r.wallet,
    closed: "status=closed,liquidated",
  },
  {
    name: "Morpho Blue",
    route: "/ethereum/morpho",
    api: "/api/morpho/positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "user",
    holder: (r) => r.owner,
    notIdentity: { what: "market id", pick: pickMarketFixture },
    closed: "status=closed,liquidated",
  },
  {
    name: "Morpho Base",
    route: "/base/morpho",
    api: "/api/morpho-base/positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "user",
    holder: (r) => r.owner,
    notIdentity: { what: "market id", pick: pickMarketFixture },
    closed: "status=closed,liquidated",
  },
  {
    name: "SparkLend",
    route: "/ethereum/spark",
    api: "/api/spark/positions",
    rows: "tr[data-position-row]",
    perPage: 50,
    storedUsd: true,
    open: "status=open",
    all: "status=open,closed,liquidated",
    ended: ["closed", "liquidated"],
    holderParam: "wallet",
    holder: (r) => r.wallet,
    closed: "status=closed,liquidated",
  },
];

// A section on a paused chain (PAUSED_CHAINS) serves the paused page, so it is skipped.
const pausedSpecs = ROSTER.filter((spec) => wants(spec.name) && !shownRoute(spec.route));
if (pausedSpecs.length)
  console.log(pausedReason(`skipped ${pausedSpecs.length} section(s) (${pausedSpecs.map((s) => s.name).join(", ")})`));
const SECTIONS = ["Liquity V2", "Polaris", ...ROSTER.map((spec) => spec.name), "Asymmetry", "Ebisu", "PWN"].filter(
  wants,
);
if (SECTIONS.length > 0 && SECTIONS.length === pausedSpecs.length) {
  await context.close();
  await browser.close();
  console.log("INCOMPLETE — every selected section is on a paused chain (PAUSED_CHAINS)");
  process.exit(2);
}

for (const spec of ROSTER) {
  if (!wants(spec.name)) continue;
  if (!shownRoute(spec.route)) continue;
  console.log(`\n── ${spec.name}  ${spec.route} ──────────────────────────────`);
  await runRestingViewSection(spec);
}

// The Liquity V2 forks take their resting view from Liquity V2's module, so
// their section reads the stored dollars alone.
for (const [name, route, opts] of [
  ["Asymmetry", "/ethereum/asymmetry"],
  ["Ebisu", "/ethereum/ebisu", { shutDown: true }],
]) {
  if (!wants(name)) continue;
  console.log(`\n── ${name}  ${route} ──────────────────────────────`);
  const page = await openListing(context, `${BASE}${route}`);
  await waitForRows(page, "tr[data-position-row]");
  await checkStoredUsd(page, (s) => `${name} ${s}`, opts);
  await page.close();
}

// ═══════════════════════════════════════════════════════════════════════════
// PWN  —  /ethereum/pwn
// ═══════════════════════════════════════════════════════════════════════════
// The only non-fork explorer on the IN-MEMORY tier (`memoryStrategy`): the page
// holds every loan and `applyListFilter` does the work, so there is no paged
// index answer to compare against and no pagination strip — the rendered rows
// ARE the result set, and the expected count is arithmetic over the index's own
// rows.
//
// What this section has to catch is a shared-driver regression, not a registry
// one. `applyListFilter` used to treat a selection EQUAL TO `defaultValues` as
// no constraint at all, so PWN's contextual default of ["open"] would have been
// silently ignored and the directory would have kept showing every loan.
// lib/shared/list-filter.ts now treats only an EMPTY selection as inactive.
// Check 1 below is what fails if that line is reverted: PWN's index carries 35
// loans and one of them is open, so the two views are a page apart.
//
// Vocabulary: PWN's buckets are open (running) / unclaimed / repaid / defaulted.
// The resting view is the index's open loans: running ones draw OPEN, and those
// past their deadline draw DEFAULTED · UNCLAIMED (lib/pwn/economics.ts
// `pwnLoanState`); the settled ones draw their own word, REPAID or DEFAULTED
// (pwn-position-card.tsx, the closed card).
if (wants("PWN")) {
  const ROWS = 'a[href^="/ethereum/pwn/0x"]';
  // The memory tier draws no pagination strip (the driver only builds one for
  // the server tier), so every matching row renders and the rendered count is
  // always the total — `readTotal` is told the page is unbounded.
  const PER_PAGE = Number.MAX_SAFE_INTEGER;
  const label = (s) => `PWN ${s}`;
  const ENDED = new Set(["repaid", "defaulted"]);
  const ENDED_PILLS_PWN = new Set(["REPAID", "DEFAULTED"]);

  /** Every loan the index has, read whole — the memory tier's own input. */
  const allLoans = async () => rowsOf(await api("/api/pwn/positions?limit=500"));

  const before = await allLoans();
  const openBefore = before.filter((r) => r.status === "open").length;
  info(label("fixtures"), `index: ${openBefore} open of ${before.length} loans`);
  check(
    label("0. the index's open set is smaller than its whole set"),
    before.length > openBefore && openBefore >= 0,
    `${openBefore} open vs ${before.length} loans — check 1 is vacuous unless these differ`,
  );

  // ── 1-4. the bare directory ──────────────────────────────────────────────
  const bare = await openListing(context, `${BASE}/ethereum/pwn`);
  await waitForRows(bare, ROWS);
  const bareSearchOnLoad = await bare.evaluate(() => window.location.search);
  const bareTotal = await readTotal(bare, ROWS, PER_PAGE);
  const barePills = await readPills(bare, ROWS);
  const bareChips = await readChips(bare);
  const openAfter = (await allLoans()).filter((r) => r.status === "open").length;

  check(
    label("1. the bare directory renders the index's open loans and no others"),
    withinIndex(bareTotal.total, openBefore, openAfter),
    `page ${bareTotal.total} (${bareTotal.from}) vs index ${openBefore}→${openAfter} open, ${before.length} loans in all`,
  );
  check(
    label("2. every card on the bare directory is unsettled (open, or defaulted and unclaimed)"),
    barePills.length > 0 &&
      barePills.every((p) => p != null && (OPEN_PILLS_ROSTER.has(p) || p === "DEFAULTED · UNCLAIMED")),
    `${barePills.length} rows: ${[...new Set(barePills)].join(", ") || "none"}`,
  );
  // The resting view names its default in the "Status in escrow" default pill (lib/pwn/list-filter-dimensions.tsx
  // `defaultChip`; N1.10 since ui-jobs 681): no selection, no reset offered, nothing in the URL.
  check(
    label('3. the bare directory draws the default "Status in escrow" pill and offers no reset'),
    bareChips.defaultChip === "Status in escrow" && bareChips.statusChip == null && !bareChips.reset,
    describeChips(bareChips),
  );
  check(
    label("4. the bare directory's URL carries no status param"),
    bareSearchOnLoad === "",
    `location.search "${bareSearchOnLoad}"`,
  );

  // ── 5. a party's address relaxes the view ────────────────────────────────
  // PWN's search is the in-memory predicate over loan id / lender / borrower
  // (PWN_APPLY.search), so the expected row set is that predicate over the
  // index's own rows — the same arithmetic, done here rather than read off the
  // page under test.
  const matches = (rows, q) =>
    rows.filter(
      (r) =>
        r.loanId.toLowerCase().includes(q) ||
        (r.lender?.toLowerCase().includes(q) ?? false) ||
        (r.borrower?.toLowerCase().includes(q) ?? false),
    );
  const party = before.find((r) => ENDED.has(r.status) && (r.borrower ?? r.lender));
  if (party) {
    const addr = (party.borrower ?? party.lender).toLowerCase();
    const theirs = matches(before, addr);
    const theirEnded = theirs.filter((r) => ENDED.has(r.status)).length;
    info(label("fixtures"), `party ${addr} is on ${theirs.length} loan(s), ${theirEnded} of them settled`);
    await search(bare, addr, ROWS);
    const searchUrl = await bare.evaluate(() => window.location.search);
    const searchPills = await readPills(bare, ROWS);
    const searchChips = await readChips(bare);
    info(label("5. after typing the party"), `location.search "${searchUrl}"`);
    check(
      label("5a. the party's settled loan renders"),
      searchPills.filter((p) => ENDED_PILLS_PWN.has(p)).length === theirEnded && theirEnded > 0,
      `${searchPills.filter((p) => ENDED_PILLS_PWN.has(p)).length} settled of ${searchPills.length} rows vs index ${theirEnded}`,
    );
    check(
      label("5b. the party's row count is every loan they are on"),
      searchPills.length === theirs.length,
      `page ${searchPills.length} vs index ${theirs.length}`,
    );
    check(
      label("5c. relaxing on a search selects nothing — no Status pill set, no reset"),
      searchChips.statusChip == null && !searchChips.reset,
      searchChips.statusChip ?? (searchChips.reset ? "reset offered" : "neither"),
    );
  } else {
    check(label("5. party fixture"), false, "no settled loan with a named party in the index's answer");
  }
  await bare.close();

  // ── 5d-f. a loan number relaxes it too ──────────────────────────────────
  const settled = before.find((r) => ENDED.has(r.status));
  if (settled) {
    // The in-memory predicate is a SUBSTRING match on the loan id, so "3" finds
    // 3, 13, 30…39 — the expected set is that same predicate, not one row.
    const expected = matches(before, settled.loanId.toLowerCase());
    const byId = await openListing(context, `${BASE}/ethereum/pwn?q=${settled.loanId}`);
    const idPills = await readPills(byId, ROWS);
    const idChips = await readChips(byId);
    info(label("5d. id fixtures"), `loan #${settled.loanId} → ${expected.length} loan(s) match that string`);
    check(
      label("5d. a loan-number search answers the index's own row set"),
      idPills.length === expected.length && expected.length > 0,
      `${idPills.length} row(s) rendered vs index ${expected.length}`,
    );
    check(
      label("5e. the settled loan of that number renders, settled"),
      idPills.some((p) => ENDED_PILLS_PWN.has(p)),
      [...new Set(idPills)].join(", ") || "none",
    );
    check(
      label("5f. the id search sets nothing either"),
      idChips.statusChip == null && !idChips.reset,
      idChips.statusChip ?? (idChips.reset ? "reset offered" : "neither"),
    );
    await byId.close();
  } else {
    check(label("5d. loan-number fixture"), false, "no settled loan in the index's answer");
  }

  // ── 6. ticking Repaid is a real selection ────────────────────────────────
  const picked = await openListing(context, `${BASE}/ethereum/pwn`);
  await waitForRows(picked, ROWS);
  const restingRows = await readTotal(picked, ROWS, PER_PAGE);
  await tickStatus(picked, "Repaid");
  await waitForTotalChange(picked, ROWS, PER_PAGE, restingRows.total);
  const pickedUrl = await picked.evaluate(() => window.location.search);
  const pickedChips = await readChips(picked);
  const pickedPills = await readPills(picked, ROWS);
  const now = await allLoans();
  const expectOpenRepaid = now.filter((r) => r.status === "open" || r.status === "repaid").length;
  check(
    label("6a. ticking Repaid sets the Status pill"),
    pickedChips.statusChip != null && pickedChips.reset,
    `${pickedChips.statusChip ?? "nothing set"}${pickedChips.reset ? " + reset offered" : " + no reset"}`,
  );
  check(
    label("6b. ticking Repaid writes the status param"),
    /(^|[?&])status=/.test(pickedUrl) && pickedUrl.includes("repaid"),
    `location.search "${pickedUrl}"`,
  );
  check(
    label("6c. the ticked view is the open loans plus the repaid ones"),
    pickedPills.length === expectOpenRepaid,
    `page ${pickedPills.length} vs index ${expectOpenRepaid} (open + repaid) of ${now.length} loans`,
  );

  await resetStatus(picked);
  await waitForTotalChange(picked, ROWS, PER_PAGE, pickedPills.length);
  const clearedUrl = await picked.evaluate(() => window.location.search);
  const clearedChips = await readChips(picked);
  const clearedPills = await readPills(picked, ROWS);
  check(
    label("6d. Reset to default returns to the clean URL"),
    !/(^|[?&])status=/.test(clearedUrl),
    `location.search "${clearedUrl}"`,
  );
  check(
    label("6e. Reset to default returns to the open resting set"),
    clearedChips.defaultChip === "Status in escrow" &&
      clearedChips.statusChip == null &&
      withinIndex(clearedPills.length, openAfter, now.filter((r) => r.status === "open").length),
    `${describeChips(clearedChips)}, page ${clearedPills.length} rows vs index ${openAfter} open`,
  );
  await picked.close();
}

if (leftOut.size)
  console.log(`SAMPLED: ${leftOut.size} section(s) not run today: ${[...leftOut].join(", ")} (FULL=1 runs them)`);
console.log(`${reads} API read(s)${READS_MAX === Infinity ? "" : ` of the sample's ${READS_MAX}`}`);
await context.close();
await browser.close();

console.log(
  failures
    ? `\n${failures} CHECK(S) FAILED of ${checked}`
    : `\nALL ${checked} CHECKS PASS — the resting view is open-only on a bare directory, everything on a search`,
);
process.exit(failures ? 1 : 0);
