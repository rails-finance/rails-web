// Market notes as collapsed rows (rails-ops TO-DO-ui-jobs items 118, 399), on a
// MakerDAO vault with stability-fee notes.
// ----------------------------------------------------------------------------
// Every note draws its collapsed row whenever Display's "Market notes" is on
// (Miles, 20 Oct 2026: the collapsed row is the view; the bare spine marker
// went). The row's node is the rate's chart line; a rate note's head names its
// kind in words and its rate after stands in the pink pill on the spine's
// flank. The whole row, or Enter/Space on its header, opens the panel in
// place and closes it again. Display carries "Market notes" alone; the
// toolbar's "Market notes · N" pill is gone. A note stays when a Types of
// event filter hides every event, and the notes that then share one gap draw
// as one group row per kind.
//
// The vault is 28699 of verify-makerdao-rate-step.mjs, which pins what its
// notes state; this script holds the rows. The note count is read off the
// page (`data-market-notes`), never pinned, and a run that finds no note says
// so rather than passing.
//
// Run: BASE=http://localhost:3471 node scripts/verify/verify-market-note-rows.mjs
// SAMPLE=1 runs every check on the Aave V3 sample `notes-groups` in place of
// the two live pages, and fails on any /api request.

import { axisOptions, closeAxis, openAxis } from "./lib/timeline-pills.mjs";
import { chromium } from "./lib/browser.mjs";
import { drawsPane, standsPane } from "./lib/event-pane.mjs";
import { BASE } from "./lib/host.mjs";
import { marketNoteCount, openedNote } from "./lib/market-notes.mjs";
import { notChecked, passExit } from "./lib/shown-chains.mjs";

const SAMPLE = process.env.SAMPLE === "1";
const SAMPLE_URL = `${BASE}/ethereum/aave-v3/0x1111111111111111111111111111111111111111?market=prime&fixture=notes-groups`;
const VAULT_A = "28699";
const URL_A = SAMPLE ? SAMPLE_URL : `${BASE}/ethereum/makerdao/${VAULT_A}`;
const KIND = SAMPLE
  ? "[A-Za-z0-9-]+ (borrow|supply) rate (increased|decreased|adjusted)"
  : "Stability fee (increased|decreased|adjusted)";
/** The /api requests a sample page made, each refused. */
const asked = [];

let failures = 0;
let checked = 0;
const check = (name, ok, detail = "") => {
  checked++;
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  return ok;
};

const browser = await chromium.launch();
async function open(width, url = URL_A) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  if (SAMPLE)
    await page.route(/\/api\//, (route) => {
      asked.push(new URL(route.request().url()).pathname);
      return route.abort();
    });
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.locator("[data-timeline-rows-drawn]").first().waitFor({ state: "attached", timeout: 120000 });
  await page.locator("[data-event-id]").first().waitFor({ state: "visible", timeout: 120000 });
  // A fee note exists only once the ilk's rate log has landed, after the
  // timeline names the ilk: wait for a note rather than a fixed delay.
  await page
    .locator("[data-market-note], [data-market-note-run]")
    .first()
    .waitFor({ state: "attached", timeout: 60000 })
    .catch(() => {});
  await page.waitForTimeout(1500);
  return { ctx, page };
}
/** The notes the drawn rows stand for: a lone row is one, a run row its
 *  count chip's; a live card's lines are rows of their own, or, drawn in the
 *  pane, the card's count. */
const rowNotes = (page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll("[data-market-note]")].filter(
        (e) => !e.closest("[data-market-note-run], [data-pane-body]"),
      ).length +
      [...document.querySelectorAll("[data-note-lines]")].reduce((n, e) => n + Number(e.dataset.noteLines), 0) +
      [...document.querySelectorAll("[data-market-note-run] [data-group-count]")].reduce(
        (n, e) => n + Number(e.getAttribute("data-group-count")),
        0,
      ),
  );
/** The market note rows beside a pane, and the ones that no mark under the bars
 *  names on their day. A day's one mark can be another kind's (a fee change is a
 *  protocol change too), so the tip is read and not the mark's shape. */
async function notesUnmarked(page) {
  const rows = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        "[data-pane-card]:is([data-market-note], [data-market-note-run], [data-live-note-group])",
      ),
    ].map((e) => {
      const at = new Date(e.dataset.noteAt ? Number(e.dataset.noteAt) * 1000 : Date.now());
      const month = at.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
      const day = `${at.getUTCDate()} ${month} '${String(at.getUTCFullYear()).slice(-2)}`;
      return `${e.querySelector("[data-spine-toggle]").getAttribute("aria-label")}, ${day}`;
    }),
  );
  const named = new Set();
  for (const mark of await page.locator("[data-flow-mark-line] [data-flow-change-button]").all()) {
    await mark.focus();
    const tip = page.locator(`[id="${await mark.getAttribute("aria-describedby")}"]`);
    for (const words of await tip.locator("[data-flow-mark-words]").allTextContents()) named.add(words.trim());
  }
  await page.evaluate(() => document.activeElement?.blur());
  return { rows: rows.length, missing: rows.filter((r) => !named.has(r)) };
}
const displayTrigger = (page) =>
  page
    .locator(
      'button[aria-label="Display"]:is([title="Choose what each timeline row shows"], [title="Choose what the timeline shows"])',
    )
    .first();
const menuItem = (page, text) => page.locator("button.overlay-item", { hasText: new RegExp(`^${text}$`, "i") }).first();
const isTicked = async (item) => (await item.locator(".bg-rb-500").count()) > 0;

console.log(`Market notes — against ${BASE}\n`);

// ── Desktop ────────────────────────────────────────────────────────────────
{
  const { ctx, page } = await open(1280);
  if (drawsPane(URL_A)) check("0a. the vault's page stands a pane beside its timeline", await standsPane(page));
  const total = await marketNoteCount(page);
  if (!check("0. the vault has notes to draw", total > 0, `data-market-notes ${total}`)) {
    await browser.close();
    process.exit(1);
  }
  const drawn = await rowNotes(page);
  check("1. every note draws its collapsed row at rest", drawn === total, `${drawn} of ${total}`);
  check("1b. no row's panel is open at rest", (await page.locator("[data-market-note-open]").count()) === 0);
  check("1c. no spine marker stands", (await page.locator("[data-note-marker]").count()) === 0);
  check(
    '1d. the toolbar carries no "Market notes · N" pill',
    (await page.getByRole("button", { name: /^Market notes ·/i }).count()) === 0,
  );

  // A lone fee note: the T1 head, the chart line, the pink pill on the flank.
  const row = page.locator("[data-market-note]:not([data-market-note-run] [data-market-note])").first();
  const id = await row.getAttribute("data-market-note");
  const head = ((await row.locator("[data-head-kind]").first().textContent()) ?? "").trim();
  check("2. the row's head names its kind in words", new RegExp(`^${KIND}$`).test(head), head);
  const flank = await row.evaluate((el) => {
    const r = el.querySelector("[data-spine-rate]");
    return { dir: r?.getAttribute("data-spine-rate") ?? null, text: r?.textContent?.trim() ?? "" };
  });
  check(
    "2b. the rate after stands in the pill on the spine's flank, with its arrow",
    /^\d+\.\d{2}%$/.test(flank.text) && ["up", "down", "both"].includes(flank.dir ?? ""),
    `${flank.text} ${flank.dir}`,
  );
  check(
    "2c. the row's node is the rate's chart line",
    (await row.locator('[data-spine-node] svg[data-spine-note-glyph="rate"]').count()) >= 1,
  );

  // The row is a card of the list: chosen as an event is, its panel in the
  // pane, and the row as tall as before.
  const tall = () => row.evaluate((e) => Math.round(e.getBoundingClientRect().height));
  const rest = await tall();
  await row.locator("[data-spine-toggle]").focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  check("3. Enter on the row chooses it", (await row.getAttribute("data-pane-at")) !== null, id ?? "");
  const text = await openedNote(row);
  check(
    "3b. the pane states the fee before and after",
    text.includes(flank.text) && (text.match(/\d+\.\d{2}%/g) ?? []).length >= 3,
    text.slice(0, 160),
  );
  check("3c. the row stays as it was", (await tall()) === rest, `${rest}px, then ${await tall()}px`);
  const unmarked = await notesUnmarked(page);
  check(
    "3d. each note's day has a mark under the bars, whose tip names the note",
    unmarked.rows > 0 && unmarked.missing.length === 0,
    unmarked.missing.length ? `not named: ${unmarked.missing.join(" | ")}` : `${unmarked.rows} rows`,
  );

  await displayTrigger(page).click();
  const notesItem = menuItem(page, "Market Notes");
  check(
    '4. Display offers "Market notes", ticked, and no "Open all market notes"',
    (await notesItem.count()) === 1 &&
      (await isTicked(notesItem)) &&
      (await menuItem(page, "Open All Market Notes").count()) === 0,
  );
  await notesItem.click();
  await page.waitForTimeout(400);
  check(
    "5. Market notes off hides every note",
    (await page.locator("[data-market-note], [data-market-note-run]").count()) === 0,
  );
  await notesItem.click();
  await page.waitForTimeout(400);
  check("5b. turning them back on restores every row", (await rowNotes(page)) === total);
  await displayTrigger(page).click();

  // Every event type filtered out: the notes share one gap, so each kind's
  // run is one group row that counts its changes.
  const countBefore = (await page.locator("[data-event-id]").count()) > 0;
  // The Type pill's editor cannot hide every type (ticking none is "all",
  // ui-jobs 735), so the view comes in through the URL the toolbar writes.
  await openAxis(page, "Type");
  const keys = [...new Set((await axisOptions(page)).map((o) => o.key))];
  await closeAxis(page, "Type");
  await page.goto(`${URL_A}${SAMPLE ? "&" : "?"}hide=${encodeURIComponent(keys.join(","))}`, {
    waitUntil: "domcontentloaded",
    timeout: 180000,
  });
  await page.locator("[data-timeline-rows-drawn]").first().waitFor({ state: "attached", timeout: 120000 });
  await page
    .locator("[data-market-note], [data-market-note-run]")
    .first()
    .waitFor({ state: "attached", timeout: 60000 })
    .catch(() => {});
  await page.waitForTimeout(1500);
  const left = await rowNotes(page);
  check(
    "6. with every event type filtered out, every note keeps its row",
    countBefore && (await page.locator("[data-event-id]").count()) === 0 && left === total,
    `${left} of ${total}`,
  );
  const run = page.locator("[data-market-note-run]").first();
  if ((await run.count()) > 0) {
    const runHead = ((await run.locator("[data-head-kind]").first().textContent()) ?? "").trim();
    check("6b. a run's head names the kind and its count", new RegExp(`^${KIND}\\d+$`).test(runHead), runHead);
    await run.locator('[role="button"][aria-expanded]').first().click();
    await page.waitForTimeout(400);
    const lines = run.locator("[data-market-note]");
    const n = await lines.count();
    check(
      "6c. the run opens to one line per change",
      n === Number(await run.locator("[data-group-count]").first().getAttribute("data-group-count")),
      `${n} lines`,
    );
    await lines.first().locator('[role="button"]').first().click();
    await page.waitForTimeout(300);
    check("6d. a line opens to its own panel", (await run.locator("[data-market-note-open]").count()) === 1);
    await run.locator('[role="button"][aria-expanded]').first().click();
    await page.waitForTimeout(300);
    check("6e. the run closes from its head", (await run.locator("[data-market-note]").count()) === 0);
  }
  await ctx.close();
}

// ── Phone ──────────────────────────────────────────────────────────────────
{
  const { ctx, page } = await open(390);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  check("7. no horizontal scroll at 390", sw <= 390, `scrollWidth ${sw}`);
  const total = await marketNoteCount(page);
  const drawn = await rowNotes(page);
  check("7b. at rest the phone draws every note's row", total > 0 && drawn === total, `${drawn} of ${total}`);
  const row = page.locator("[data-market-note]").first();
  // A card of the list beside a pane or over its sheet; elsewhere it opens in place.
  const card = (await row.getAttribute("data-pane-card")) !== null;
  await (card ? row.locator(".pane-row-title") : row.getByRole("button", { expanded: false }).first()).click();
  await page.waitForTimeout(400);
  const swOpen = await page.evaluate(() => document.documentElement.scrollWidth);
  check(
    `7d. a tap ${card ? "chooses" : "opens"} the row, still no horizontal scroll`,
    (await row.getAttribute(card ? "data-pane-at" : "data-market-note-open")) !== null && swOpen <= 390,
    `scrollWidth ${swOpen}`,
  );
  await ctx.close();
}

// ── Several live notes: one card ───────────────────────────────────────────
// An Aave V3 Core wallet with one supply and two debts, quiet since October
// 2023, carries one live rate note per side. They stand in the head slot as ONE
// card: one spine node, one line per note, each line opening to that note's
// panel. The number of lines is read off the page, never pinned.
const URL_GROUP = SAMPLE
  ? SAMPLE_URL
  : `${BASE}/ethereum/aave-v3/0xf2e7fd6c7ac39165a428245f15da6487ce04270a?market=core`;
for (const width of [1280, 390]) {
  const { ctx, page } = await open(width, URL_GROUP);
  const card = page.locator("[data-live-note-group]");
  await card
    .first()
    .waitFor({ state: "attached", timeout: 60000 })
    .catch(() => {});
  if (drawsPane(URL_GROUP)) check(`8. (${width}) the page stands a pane beside its timeline`, await standsPane(page));
  if (await card.count()) await openedNote(card.first());
  const lines = page.locator('[data-pane-body] [data-market-note$="-head"]');
  const n = await lines.count();
  const headRows = await page.locator('[data-market-note$="-head"]').count();
  if (!check(`8a. (${width}) the wallet's page draws its live notes`, headRows > 0, `${headRows}`) || headRows === 1) {
    // One live note keeps its lone row, so there is no card to read.
    if (headRows === 1) notChecked(`8–9c. (${width}) the live notes' card`, "the wallet has one live note now");
    await ctx.close();
    continue;
  }
  check(
    `8. (${width}) the live notes stand as one card at rest, one line per note`,
    (await card.count()) === 1 && n >= 2 && headRows === n,
    `${await card.count()} card(s), ${n} lines, ${headRows} live rows on the page`,
  );
  check(
    `8b. (${width}) the card is headed "Market since the last event"`,
    /^Market since the last event/.test((await card.innerText()).trim()),
  );
  const first = lines.first();
  await first.getByRole("button", { expanded: false }).first().click();
  await page.waitForTimeout(300);
  check(
    `9. (${width}) a line opens to its note's panel, the other lines stay closed`,
    (await first.getAttribute("data-market-note-open")) !== null &&
      (await page.locator("[data-pane-body] [data-market-note-open]").count()) === 1,
  );
  const how = first.locator("[data-note-explanation]");
  const said = (await how.count()) === 1 ? (await how.innerText()).trim() : "";
  check(
    `9b. (${width}) the open line says how its note was derived, with no (i) to press`,
    said.length > 40 && (await first.getByRole("button", { name: /how this note was derived/i }).count()) === 0,
    said.slice(0, 120),
  );
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  check(`9c. (${width}) no horizontal scroll`, sw <= width, `scrollWidth ${sw}`);
  await ctx.close();
}

if (SAMPLE) check("10. the sample page asked for nothing", asked.length === 0, [...new Set(asked)].join(", "));
await browser.close();
const code = failures ? 1 : passExit(checked);
if (code === 1) console.log(`\n${failures} CHECK(S) FAILED of ${checked}`);
if (code === 0) console.log(`\nALL ${checked} CHECKS PASS`);
process.exit(code);
