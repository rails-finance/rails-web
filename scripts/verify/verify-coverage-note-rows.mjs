/**
 * /coverage — cell-anchored popovers for column notes, essay under the name,
 * a one-word heading tip over each column for its capability's definition.
 *
 * Asserts the current interaction model: an info mark (ⓘ) beside each Protocol
 * views ✓ tick opens a POPOVER pinned to that cell showing the explorer's own
 * VIEW_NOTES one-liner; an info mark on each ⊘ ("can't provide") cell opens a
 * popover pinned to THAT cell showing its own `{ why }` string — two ⊘ cells
 * in the same row show two DIFFERENT strings, never a shared one. Separately,
 * EVERY protocol carrying a COVERAGE_NOTES entry (whether or not it also
 * carries a ⊘ cell) gets a "Why not deeper" trigger under its name that opens
 * the full essay as a push-down row. In `<thead>` each column heading is one
 * word (`CAPABILITIES[].word`), the house heading tip (`data-heading-tip`):
 * a press opens the full name over `CAPABILITIES[].detail`, sentence-cased
 * (ui-jobs 796). The page has no key: every cell's title names its state,
 * and a clock cell opens a popover with its state and reason.
 * Below lg, the definitions live one tap away instead: each
 * included-capability pill on a mobile card is its own trigger, opening a
 * bottom sheet with that capability's `detail` (capability-sheet.tsx) — see
 * mobile()'s own assertions. Single-open accordion across the cell and essay
 * grammars; one ground for every row (no stripes), full-bleed
 * colSpan and the house table's hairlines all still hold. The mobile card stack's own disclosure (protocol view
 * + structural note, unrelated to the capability sheet) is unchanged.
 *
 * Visibility is asserted with innerText / bounding boxes, never textContent —
 * textContent returns the text of `display:none` nodes, so a collapsed-panel
 * check written with it passes in every state and can never go red. A cell
 * popover and the essay drawer are always-mounted-and-hidden, so this
 * discipline is checked on one of each.
 *
 * Roster and trigger counts are derived from the source modules, never
 * hardcoded.
 *
 * ⚠️ Every trigger's open state reads through the ⓘ mark's COLOUR, never a
 * rotation — `23419cb7` retired the chevrons deliberately (one there reads as
 * table-sort). An assertion on `rotate` can only ever go red; two of them sat
 * here doing exactly that, alongside six comparing the raw `detail` source
 * against copy the page sentence-cases. Both were fixed 2026-08-30.
 *
 * The matrix also seats each `COMING_SOON` entry as its own row now (spliced
 * alphabetically by `lib/shared/coverage.ts`'s `coverageRows()`), and the
 * mobile card stack the same way — no more paragraph below either layout.
 * That row makes NO capability claims: an icon, a linked name, a neutral
 * "Coming soon" pill, and one muted note spanned across every capability
 * column, never a mark or a disclosure trigger of its own. Row order, pill
 * neutrality, the spanned colSpan and the absent marks/triggers are all
 * asserted below, with the row count and its
 * expected neighbours derived from the page's own `COMING_SOON` array (never
 * hardcoded to "LlamaLend V2" specifically).
 */
import fs from "node:fs";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { shownRoute, pausedReason } from "./lib/shown-chains.mjs";

let failures = 0;
function assert(cond, msg) {
  if (cond) {
    console.log("  ok:", msg);
  } else {
    failures++;
    console.log("  FAIL:", msg);
  }
}

/* ── Derive the expected counts from the data modules ─────────────────── */
const coverageSrc = fs.readFileSync("lib/shared/coverage.ts", "utf8");
// COVERAGE_NOTES is the last export in the file, so everything after its
// declaration is its own keys. VIEW_NOTES sits above it, so bound its slice
// at the record's closing `};` (mirroring the CAPABILITIES `];` bound below).
const ALL_NOTE_IDS = [...coverageSrc.split("export const COVERAGE_NOTES")[1].matchAll(/^ {2}("?[a-z0-9-]+"?):/gm)].map(
  (m) => m[1].replace(/"/g, ""),
);
const ALL_VIEW_IDS = [
  ...coverageSrc
    .split("export const VIEW_NOTES")[1]
    .split("};")[0]
    .matchAll(/^ {2}("?[a-z0-9-]+"?):/gm),
].map((m) => m[1].replace(/"/g, ""));
const protocolsSrc = fs.readFileSync("lib/shared/protocols.ts", "utf8");
const ALL_PROTO_IDS = [...protocolsSrc.matchAll(/^ {4}id: "([^"]+)"/gm)].map((m) => m[1]);
const ALL_PROTO_LABELS = [...protocolsSrc.matchAll(/^ {4}label: "([^"]+)"/gm)].map((m) => m[1]);
// The coverage surface is per-chain routes (/coverage/ethereum,
// /coverage/base) since the chain-directory retirement, so every derived
// expectation below is scoped to ONE chain's slice of the roster. The deep
// multi-theme desktop/mobile passes run against the Ethereum page (the larger
// slice, and the one carrying every disclosure grammar); base() at the end
// holds the Base page to its own roster.
const PROTO_CHAINS = [...protocolsSrc.matchAll(/^ {4}chainId: (\d+),/gm)].map((m) => Number(m[1]));
assert(
  PROTO_CHAINS.length === ALL_PROTO_IDS.length,
  `parsed a chainId for every roster id (${PROTO_CHAINS.length} vs ${ALL_PROTO_IDS.length})`,
);
// Which entries are UNLAUNCHED (lib/shared/protocols.ts `unlaunched`) — read
// per spec block, since the flag is optional and the parallel arrays above are
// index-aligned. An unlaunched explorer serves at its URL and is linked from
// nowhere, so it is not a matrix row on a LAUNCHED chain's coverage page.
const SPEC_BLOCKS = protocolsSrc.split(/^ {4}id: "/gm).slice(1);
const PROTO_UNLAUNCHED = SPEC_BLOCKS.map((b) => /^ {4}unlaunched: true,$/m.test(b));
assert(
  PROTO_UNLAUNCHED.length === ALL_PROTO_IDS.length,
  `parsed an unlaunched flag for every roster id (${PROTO_UNLAUNCHED.length} vs ${ALL_PROTO_IDS.length})`,
);
// The page's own rule (lib/shared/coverage.ts `coverageExplorers`): a chain
// with at least one launched explorer lists its launched ones; a chain with
// none is itself unlaunched, and its page lists the whole chain for whoever
// typed the URL.
const sliceForChain = (chainId) => {
  const all = ALL_PROTO_IDS.map((id, i) => ({
    id,
    label: ALL_PROTO_LABELS[i],
    chain: PROTO_CHAINS[i],
    unlaunched: PROTO_UNLAUNCHED[i],
  })).filter((e) => e.chain === chainId);
  const launched = all.filter((e) => !e.unlaunched);
  return launched.length > 0 ? launched : all;
};
const ETH_SLICE = sliceForChain(1);
const BASE_SLICE = sliceForChain(8453);
const PROTO_IDS = ETH_SLICE.map((e) => e.id);
const PROTO_LABELS = ETH_SLICE.map((e) => e.label);
const ETH_ID_SET = new Set(PROTO_IDS);
const NOTE_IDS = ALL_NOTE_IDS.filter((id) => ETH_ID_SET.has(id));
const VIEW_IDS = ALL_VIEW_IDS.filter((id) => ETH_ID_SET.has(id));

// The coming-soon roster, read from the page's own COMING_SOON array — never
// hardcoded, so a second entry (or a removed one) changes these counts with
// no edit here.
// The page component moved when /coverage split into per-chain routes — the
// two thin route files share components/coverage/coverage-page.tsx, and the
// COMING_SOON array lives there. (An entry may carry `chainId: 8453` to land
// on the Base page; this script's expectations assume the Ethereum page, the
// component's default for an entry without one.)
const pageSrc = fs.readFileSync("components/coverage/coverage-page.tsx", "utf8");
// ⚠️ Handle the EMPTY form. The list is currently `= [];` on one line, which has
// no "\n];" terminator — splitting on that alone would hand the rest of the FILE
// to the id/label regexes below and invent entries out of unrelated code.
const comingSoonTail = pageSrc.split("const COMING_SOON")[1] ?? "";
const comingSoonSrc = /^[^\n]*\[\s*\];/.test(comingSoonTail) ? "" : comingSoonTail.split("\n];")[0];
const COMING_SOON_IDS = [...comingSoonSrc.matchAll(/^ {4}id: "([^"]+)"/gm)].map((m) => m[1]);
const COMING_SOON_LABELS = [...comingSoonSrc.matchAll(/^ {4}label: "([^"]+)"/gm)].map((m) => m[1]);
// Note + href derived too, so the row's copy and link are asserted without this
// script naming any particular announced explorer (it used to hardcode
// "deployed but still empty" and "/llamalend-v2", both of which then had to be
// hand-edited when that entry retired).
const COMING_SOON_NOTES = [...comingSoonSrc.matchAll(/^ {4}note: "([^"]+)"/gm)].map((m) => m[1]);
const COMING_SOON_HREFS = [...comingSoonSrc.matchAll(/^ {4}href: "([^"]+)"/gm)].map((m) => m[1]);
assert(COMING_SOON_IDS.length === COMING_SOON_LABELS.length, "COMING_SOON ids and labels parse to the same count");

// Mirrors lib/shared/coverage.ts's coverageRows(): splice each coming-soon
// label into its alphabetical slot among the (already-alphabetical) protocol
// labels — insert, never re-sort. Lets the row-order assertions below check
// the WHOLE merged order end-to-end without hardcoding which two protocols
// end up as neighbours.
function deriveRowLabels(protoLabels, comingSoonLabels) {
  const rows = protoLabels.map((label) => ({ kind: "explorer", label }));
  for (const label of comingSoonLabels) {
    const at = rows.findIndex((r) => r.label.localeCompare(label) > 0);
    const row = { kind: "soon", label };
    if (at === -1) rows.push(row);
    else rows.splice(at, 0, row);
  }
  return rows;
}
const EXPECTED_ROWS = deriveRowLabels(PROTO_LABELS, COMING_SOON_LABELS);
const TOTAL_ROWS = EXPECTED_ROWS.length;
const SOON_IDX = EXPECTED_ROWS.findIndex((r) => r.kind === "soon");
const SOON_BEFORE = EXPECTED_ROWS[SOON_IDX - 1]?.label;
const SOON_AFTER = EXPECTED_ROWS[SOON_IDX + 1]?.label;
// COMING_SOON is EMPTY today: LlamaLend V2 shipped inside the llamalend
// explorer rather than as its own, so the announcement retired with it. The
// soon-specific assertions below are gated on this rather than deleted — the
// machinery still works and the next announced explorer must be checked, not
// silently unverified. ⚠️ Gate on it wherever `EXPECTED_ROWS[SOON_IDX]` is
// dereferenced: at SOON_IDX === -1 that is `undefined` and `.label` throws.
const HAS_SOON = SOON_IDX !== -1;

const CAP_BLOCK = coverageSrc.split("export const CAPABILITIES")[1].split("];")[0];
const CAP_COUNT = [...CAP_BLOCK.matchAll(/^ {4}key:/gm)].length;
// Per-capability { key, label, detail }, parsed off the same block — each
// entry's own "detail:" is matched non-greedily starting from its "key:", so
// it can't cross into a later entry's fields (the comment inside the
// `verification` entry contains neither literal, so it can't confuse this).
// Used for the header-popover assertions: derived expected copy, not
// hardcoded strings.
const CAP_ENTRIES = [
  ...CAP_BLOCK.matchAll(
    // key is camelCase (oracleUsd), not just lowercase — the WHY_CELLS regex
    // above only needs kebab-case protocol ids, but DepthKey mixes case.
    /key:\s*"([a-zA-Z0-9]+)"[\s\S]*?label:\s*"([^"]+)"[\s\S]*?detail:\s*\n?\s*"((?:[^"\\]|\\.)*)"/g,
  ),
].map(([, key, label, detail]) => ({ key, label, detail }));
// Each capability's one-word column heading, by key.
const CAP_WORDS = Object.fromEntries(
  [...CAP_BLOCK.matchAll(/key:\s*"([a-zA-Z0-9]+)"[\s\S]*?word:\s*"([^"]+)"/g)].map(([, key, word]) => [key, word]),
);

// Every popover body renders `sentenceCase(text)` — the page capitalises the
// first character of the raw `detail` / `why` / view one-liner for display
// (components/coverage/depth-matrix.tsx). Mirror it here rather than
// comparing case-insensitively, so the assertion still pins the exact string
// the reader sees. Six of the seven `detail` strings start lower-case, so
// comparing the raw source string went red on a correct page.
const sentenceCase = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const NOTED = PROTO_IDS.filter((id) => NOTE_IDS.includes(id));
// The mobile card stack (asserted by mobile(), untouched by this change) keeps
// ONE combined disclosure per card — the protocols with a protocol-view
// one-liner UNION the protocols with a structural note. Desktop's essay rows
// are a DIFFERENT, smaller census now (see NOTED below) — this one stays for
// mobile()'s own assertion.
const DRAWERED = PROTO_IDS.filter((id) => NOTE_IDS.includes(id) || VIEW_IDS.includes(id));

// Which capability keys carry a `{ why }` cell, per protocol — parsed off the
// DEPTH object's own source rather than imported (the file is TS, and this
// script stays a plain no-build .mjs). Each protocol entry reads
// `  <id>: explorerDepth({ ...cells... }),` at 2-space indent; a nested
// `{ why }` or `{ awaiting }` cell sits at 4-space indent, so a non-greedy
// match up to the next 2-space `}),` closes on the OUTER brace, never a
// nested one.
const depthSrc = coverageSrc.split("export const DEPTH")[1].split("\nexport function cellFor")[0];
const WHY_CELLS = Object.fromEntries(
  [...depthSrc.matchAll(/^ {2}"?([a-z0-9-]+)"?: explorerDepth\(\{([\s\S]*?)\n {2}\}\),/gm)].map(([, id, body]) => [
    id,
    // `\s*` already spans newlines, so this catches both the single-line
    // `key: { why: "…" }` cells (morpho) and the multi-line ones
    // (fluid, maple) alike.
    [...body.matchAll(/(\w+):\s*\{\s*why:/g)].map((m) => m[1]),
  ]),
);
// The protocols carrying at least one ⊘ ("can't provide") cell — each cell
// now opens its OWN popover, anchored to that cell. Ethereum-scoped like
// every other derived set: the passes below run against /coverage/ethereum.
const WHY_CELL_IDS = Object.keys(WHY_CELLS).filter((id) => WHY_CELLS[id]?.length > 0 && ETH_ID_SET.has(id));
// The 8 ⊘-cell popover triggers: one per {why} cell, wherever it sits.
const WHY_CELL_TRIGGER_COUNT = WHY_CELL_IDS.reduce((n, id) => n + WHY_CELLS[id].length, 0);
// The views-tick chevron popover: one per protocol with a VIEW_NOTES entry —
// the invariant in coverage.ts is that this coincides exactly with
// `views: true`.
const VIEWS_TRIGGER_COUNT = VIEW_IDS.length;
// The name-level "Why not deeper" essay trigger now shows for EVERY protocol
// with a COVERAGE_NOTES entry — `Boolean(note)`, no longer gated on whether
// the row also carries a ⊘ cell. So the roster IS NOTE_IDS; several of them
// (fluid, maple, morpho) carry BOTH a name trigger AND one
// or more ⊘-cell popovers of their own — the two disclosures coexist.
const NAME_TRIGGER_IDS = NOTE_IDS;

console.log(
  `derived: ${PROTO_IDS.length} protocols, ${VIEW_IDS.length} with a view one-liner, ${NOTED.length} with a structural note, ${CAP_COUNT} capabilities`,
);
console.log(
  `derived coming-soon: ${COMING_SOON_IDS.length} entries (${COMING_SOON_LABELS.join(", ")}) → ${TOTAL_ROWS} total matrix rows; "${EXPECTED_ROWS[SOON_IDX]?.label}" sits between "${SOON_BEFORE}" and "${SOON_AFTER}"`,
);
console.log(
  `derived triggers: ${VIEWS_TRIGGER_COUNT} views-tick popovers, ${WHY_CELL_TRIGGER_COUNT} ⊘-cell popovers (${WHY_CELL_IDS.join(", ")}), ${NAME_TRIGGER_IDS.length} name-level essay triggers (${NAME_TRIGGER_IDS.join(", ")})`,
);

// Derived invariants the new model depends on — asserted here (no browser
// needed yet) so a coverage.ts edit that breaks the shape goes red immediately,
// not just silently changes the derived counts below it.
const WHY_CELL_IDS_UNNOTED = WHY_CELL_IDS.filter((id) => !NOTE_IDS.includes(id));
assert(
  WHY_CELL_IDS_UNNOTED.length === 0,
  `every ⊘-cell protocol also carries a COVERAGE_NOTES entry (so it has a name trigger to reach the essay from)${WHY_CELL_IDS_UNNOTED.length ? ` — missing: ${WHY_CELL_IDS_UNNOTED.join(", ")}` : ""}`,
);
assert(
  WHY_CELL_IDS.some((id) => NAME_TRIGGER_IDS.includes(id)),
  "a ⊘-cell protocol is ALSO among the name-trigger roster — the old !hasWhyCell gate is gone",
);
assert(CAP_ENTRIES.length === CAP_COUNT, `parsed ${CAP_ENTRIES.length} capability entries, matching CAP_COUNT`);
assert(
  new Set(CAP_ENTRIES.map((c) => c.detail)).size === CAP_ENTRIES.length,
  "every capability's detail string is genuinely distinct from the others",
);

const browser = await chromium.launch();

/* ── Desktop ──────────────────────────────────────────────────────────── */
async function desktop(theme) {
  console.log(`\n== desktop 1280px · ${theme} ==`);
  const page = await browser.newPage({
    viewport: { width: 1280, height: 1800 },
    colorScheme: theme,
  });
  await page.goto(BASE + "/coverage/ethereum", { waitUntil: "networkidle" });
  await page.evaluate((t) => document.documentElement.classList.toggle("dark", t === "dark"), theme);
  await page.waitForTimeout(250);
  const viewportWidth = page.viewportSize().width;

  // Guard: the page really rendered. Without this every "does NOT contain"
  // assertion below would pass against an error page or an empty body.
  const h1 = await page.locator("h1").first().innerText();
  assert(/What Rails covers/.test(h1), `page loaded (h1 = ${JSON.stringify(h1)})`);

  const table = page.locator("table");
  assert((await table.count()) === 1, "one matrix table");

  // The old standalone prose section is gone.
  const headings = (await page.locator("h2").allTextContents()).map((s) => s.replace(/\s+/g, " ").trim());
  assert(
    !headings.some((h) => /can.t be captured from the chain/i.test(h)),
    "no standalone 'What can't be captured from the chain' section",
  );

  // The standalone `<dl>` legend retired for good (both viewports): desktop's
  // definitions live in the header popovers, mobile's in each capability
  // pill's own bottom sheet (capability-sheet.tsx) — asserted in mobile()
  // below. No `<dl>` should remain anywhere in the DOM.
  assert((await page.locator("dl").count()) === 0, "the old capability-definitions <dl> is gone from the DOM");

  // The section-level heading that used to sit above the legend read as
  // filler over a self-explanatory table — retired to an sr-only node, so
  // no visible "How deep each explorer goes" text renders anywhere.
  assert(
    !/how deep each explorer goes/i.test(await page.locator("body").innerText()),
    "the retired 'How deep each explorer goes' heading text is not visible anywhere",
  );

  // Width: max-w-7xl (80rem = 1280px) not max-w-5xl (64rem = 1024px). At a
  // 1280 viewport the shell is viewport-width; assert it beats the 5xl cap.
  const sectionBox = await table.locator("xpath=ancestor::section[1]").boundingBox();
  assert(sectionBox.width > 1100, `matrix section is wide (${Math.round(sectionBox.width)}px > 1100)`);

  // Rows: one per protocol PLUS one per coming-soon entry (both use
  // `<th scope="row">`, so both land in this census; the always-mounted essay
  // rows use only `<td>` and so add no extra rows here).
  const markRows = table.locator("tbody tr").filter({ has: page.locator("th[scope=row]") });
  assert(
    (await markRows.count()) === TOTAL_ROWS,
    `${TOTAL_ROWS} matrix rows (${PROTO_IDS.length} protocols + ${COMING_SOON_IDS.length} coming-soon)`,
  );

  // Placement: the merged row order matches the shared coverageRows() splice
  // end-to-end, derived from source rather than asserting two hardcoded
  // neighbour names — a second coming-soon entry (or a reordered roster)
  // moves the expectation with it.
  // The row's own link (D4): every cell also carries a hidden cover link.
  const rowLabels = (await table.locator("th[scope=row] a[data-row-link]").allTextContents()).map((s) =>
    s.replace(/\s+/g, " ").trim(),
  );
  assert(rowLabels.length === TOTAL_ROWS, `${TOTAL_ROWS} row-header labels found`);
  assert(
    rowLabels.every((label, idx) => label === EXPECTED_ROWS[idx].label),
    `row order matches the alphabetical splice end-to-end (first mismatch at index ${rowLabels.findIndex((l, idx) => l !== EXPECTED_ROWS[idx].label)})`,
  );
  if (HAS_SOON) {
    assert(
      SOON_IDX > 0 && rowLabels[SOON_IDX - 1] === SOON_BEFORE && rowLabels[SOON_IDX + 1] === SOON_AFTER,
      `soon row "${EXPECTED_ROWS[SOON_IDX]?.label}" sits between "${SOON_BEFORE}" and "${SOON_AFTER}" in document order`,
    );

    // The coming-soon row itself: an icon + linked label + a neutral "Coming
    // soon" pill, and ONE muted note cell spanning every capability column —
    // no capability marks, no essay/popover trigger of its own. That's what
    // keeps it unaudited: a matrix row makes an audited per-capability claim,
    // and this row makes none.
    const soonRow = markRows.filter({ hasText: EXPECTED_ROWS[SOON_IDX].label });
    assert((await soonRow.count()) === 1, "exactly one coming-soon row found");
    const soonPill = soonRow.locator("th span", { hasText: "Coming soon" });
    assert((await soonPill.count()) === 1, "the coming-soon row carries a 'Coming soon' pill");
    const soonPillClass = (await soonPill.first().getAttribute("class")) ?? "";
    assert(/\brb-/.test(soonPillClass), `the pill uses neutral rb tones (class: ${soonPillClass})`);
    assert(
      !/\bgreen\b|\bblue\b/.test(soonPillClass),
      "the pill carries NO green (marketing) or blue (interaction) tones — color grammar reserves those",
    );
    const soonNoteCell = soonRow.locator("td[colspan]");
    assert((await soonNoteCell.count()) === 1, "the coming-soon row has one spanned note cell");
    const soonColSpan = await soonNoteCell.getAttribute("colspan");
    assert(
      Number(soonColSpan) === CAP_COUNT,
      `the note cell spans all ${CAP_COUNT} capability columns (colspan=${soonColSpan})`,
    );
    assert((await soonNoteCell.innerText()).length > 0, "the coming-soon note text renders in the spanned cell");
    // The lead zone (D5) draws the protocol's and chain's marks; no other cell
    // carries one.
    assert(
      (await soonRow.locator("td:not([data-anatomy~='D5']) svg").count()) === 0,
      "the coming-soon row carries NO capability marks",
    );
    assert((await soonRow.locator("button").count()) === 0, "the coming-soon row has no essay or popover trigger");
  } else {
    // Empty list — assert the ABSENCE rather than skipping, or an accidental
    // stray row would sail through unnoticed. Every matrix row must be a real
    // audited explorer.
    assert(
      (await table.locator("th span", { hasText: "Coming soon" }).count()) === 0,
      "COMING_SOON is empty, so NO 'Coming soon' pill renders in the matrix",
    );
    // ⚠️ Do NOT assert `td[colspan] === 0` here: the essay push-down row uses a
    // spanned cell too, so that reads as a coming-soon row on every protocol
    // carrying a structural note. Assert the row COUNT instead — the derived
    // TOTAL_ROWS already excludes soon rows, so a stray one shows up as a row
    // the alphabetical splice did not predict.
    assert(
      rowLabels.length === PROTO_LABELS.length,
      `every matrix row is a real explorer (${rowLabels.length} rows vs ${PROTO_LABELS.length} protocols)`,
    );
  }

  // Three distinct trigger shapes, not one generic disclosure — the
  // affordance lives on the cell (or name) it describes.
  const viewsTriggers = table.locator('button[aria-label*="protocol view shows"]');
  const whyCellTriggers = table.locator('button[aria-label*="can\'t provide"]');
  const nameTriggers = table.locator('button[aria-label*="doesn\'t go deeper"]');
  assert((await viewsTriggers.count()) === VIEWS_TRIGGER_COUNT, `${VIEWS_TRIGGER_COUNT} views-tick popover triggers`);
  assert(
    (await whyCellTriggers.count()) === WHY_CELL_TRIGGER_COUNT,
    `${WHY_CELL_TRIGGER_COUNT} ⊘-cell popover triggers`,
  );
  assert(
    (await nameTriggers.count()) === NAME_TRIGGER_IDS.length,
    `${NAME_TRIGGER_IDS.length} name-level essay triggers (ALL protocols with a note, incl. ⊘-cell ones)`,
  );

  // One heading tip per capability column, each its one word.
  const headingTips = table.locator("thead [data-coverage-heading] [data-heading-tip]");
  assert((await headingTips.count()) === CAP_COUNT, `${CAP_COUNT} column heading tips`);
  const headingWords = await headingTips.allInnerTexts();
  assert(
    headingWords.every((w, i) => w.trim() === CAP_WORDS[CAP_ENTRIES[i].key] && !/\s/.test(w.trim())),
    `every column heading is its one word (${headingWords.join(", ")})`,
  );
  assert((await table.locator("thead svg").count()) === 0, "no ⓘ mark in the column headings");

  // A clock cell opens the house popover with its state and reason, and
  // carries no browser title (Miles, 21 Nov 2026).
  const awaitingCells = table.locator("td[data-cell-state='awaiting']");
  const awaitingCount = await awaitingCells.count();
  assert(awaitingCount > 0, `awaiting cells on /coverage/ethereum (${awaitingCount})`);
  const awaitingShape = await awaitingCells.evaluateAll((tds) =>
    tds.every((td) => !td.title && td.querySelectorAll("button[aria-controls^='coverage-cell-']").length === 1),
  );
  assert(awaitingShape, "every awaiting cell is one popover trigger with no title");
  const firstAwaiting = awaitingCells.first();
  await firstAwaiting.locator("button").click();
  await page.waitForTimeout(150);
  const awaitingNote = firstAwaiting.locator("[role=tooltip]");
  assert(await awaitingNote.isVisible(), "an awaiting cell's popover opens");
  assert(
    /^Awaiting the first on-chain instance: \S/.test(await awaitingNote.innerText()),
    "the awaiting popover names the state, then the reason",
  );
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  assert(!(await awaitingNote.isVisible()), "Escape closed the awaiting popover");

  // Every disclosure trigger controls a cell popover (`coverage-cell-`) or the
  // name-level essay (`coverage-details-`) — the id families are disjoint, so
  // this also proves no trigger controls an unaccounted shape.
  const allTriggers = table.locator("button[aria-controls^='coverage-']");
  assert(
    (await allTriggers.count()) ===
      VIEWS_TRIGGER_COUNT + WHY_CELL_TRIGGER_COUNT + awaitingCount + NAME_TRIGGER_IDS.length,
    "every disclosure trigger is one of the four known shapes",
  );

  // No key and no lead line (ui-jobs 796): every capability cell's title
  // names its state instead. The one legend line under the matrix for the
  // beta badge (BetaLegendTag, ui-jobs 1036) uses the same words and stays.
  const bodyText = await page.evaluate(() => {
    const legend = document.querySelector("[data-beta-legend]");
    return document.body.innerText.replace(legend?.innerText ?? "\u0000", "");
  });
  assert(!/not yet built|awaiting (the|its) first on-chain instance/i.test(bodyText), "no key above the matrix");
  assert(!/Details of the protocols we cover/.test(bodyText), "no lead line under the title");
  const cellTitles = await markRows.evaluateAll((trs) =>
    trs.flatMap((tr) =>
      [...tr.querySelectorAll("td:not([data-anatomy~='D5']):not([data-cell-state='awaiting'])")].map((td) => td.title),
    ),
  );
  assert(
    cellTitles.length > 0 && cellTitles.every((t) => /^(Included|Not yet built|The protocol can't provide it)/.test(t)),
    `every capability cell's title names its state (${cellTitles.length} cells)`,
  );

  // The page is one chain: the lead cell draws the protocol's mark alone.
  const leadMarks = await table
    .locator("[data-lead-plain]")
    .evaluateAll((tds) => tds.map((td) => td.querySelectorAll(":scope > span[aria-hidden] > *").length));
  assert(
    leadMarks.every((n) => n <= 1),
    "no chain glyph beside the protocol mark",
  );

  // Every protocol desc renders as an always-visible second line.
  const descs = await table.locator("th[scope=row] p").count();
  assert(descs >= PROTO_IDS.length, `desc line under every protocol name (${descs} >= ${PROTO_IDS.length})`);

  // Essay rows span the whole table, derived width — one per NOTED protocol,
  // not the old view∪note union (that union is still correct for mobile()'s
  // combined disclosure, just not for desktop's essay row anymore). Scoped to
  // `td`s that wrap an essay panel div — the coming-soon row's own spanned
  // `<td>` also carries a `colspan` (asserted separately above, at CAP_COUNT
  // not CAP_COUNT + 2) and must NOT be counted as an essay row here. The essay
  // cell spans the lead column, the name column and every capability.
  const spans = await table
    .locator("tbody tr td[colspan]")
    .filter({ has: page.locator("[id^='coverage-details-']") })
    .evaluateAll((tds) => tds.map((td) => Number(td.getAttribute("colspan"))));
  assert(spans.length === NOTED.length, `${NOTED.length} essay rows (one per protocol with a structural note)`);
  assert(
    spans.every((s) => s === CAP_COUNT + 2),
    `every essay row spans ${CAP_COUNT + 2} columns`,
  );

  // Rows part on a hairline (D1): the cells' bottom border, no gap and no
  // border on the row, on the page's ground (no stripes). A seam on the row
  // would fall between a row and its own drawer.
  const spacing = await table.evaluate((t) => getComputedStyle(t).borderSpacing);
  assert(/^0px( 0px)?$/.test(spacing), `rows sit flush, parted by a hairline (border-spacing ${spacing})`);
  const borders = await markRows.evaluateAll((trs) =>
    trs.map((tr) => getComputedStyle(tr).borderTopWidth !== "0px" || getComputedStyle(tr).borderBottomWidth !== "0px"),
  );
  assert(!borders.some(Boolean), "no row carries a top or bottom border");
  const hairline = await markRows
    .nth(0)
    .evaluate((tr) => getComputedStyle(tr.querySelector("th[scope=row]")).borderBottomWidth);
  assert(hairline === "1px", `a data row's cells draw a 1px hairline under it (${hairline})`);
  const grounds = await markRows.evaluateAll((trs) =>
    trs.map((tr) => getComputedStyle(tr.querySelector("th[scope=row]")).backgroundColor),
  );
  assert(
    new Set(grounds).size === 1,
    `every data row lies on one ground, no stripes (${[...new Set(grounds)].join(", ")})`,
  );
  if (HAS_SOON) {
    const soonIdx = (await markRows.allInnerTexts()).findIndex((t) => t.includes(EXPECTED_ROWS[SOON_IDX].label));
    assert(soonIdx !== -1, "the coming-soon row is found among the data rows");
  }

  /* Collapsed state — visibility asserted two independent ways, once for each
     always-mounted shape (the essay row, and a cell popover). Checked BEFORE
     any interaction below. */
  // The first protocol in the matrix with a structural note stands for them
  // all; its fragment is eight words from the middle of its note as served.
  const noted = NOTE_IDS[0];
  const notePanel = page.locator(`#coverage-details-${noted}`);
  assert((await notePanel.count()) === 1, `${noted} essay panel is in the DOM when collapsed`);
  const noteWords = ((await notePanel.textContent().catch(() => "")) ?? "").trim().split(/\s+/);
  const noteFragment = noteWords
    .slice(Math.floor(noteWords.length / 2) - 4, Math.floor(noteWords.length / 2) + 4)
    .join(" ");
  assert(
    noteWords.length >= 8,
    `${noted}'s structural note ships in the DOM by default (textContent: ${noteWords.length} words)`,
  );
  assert(!(await notePanel.isVisible()), `${noted} essay panel is NOT visible when collapsed (isVisible)`);
  assert((await notePanel.boundingBox()) === null, `${noted} essay panel has no bounding box when collapsed`);
  const bodyTextCollapsed = await page.locator("body").innerText();
  assert(
    !bodyTextCollapsed.includes(noteFragment),
    `${noted}'s structural note is NOT in body innerText when collapsed ("${noteFragment}")`,
  );
  // Sanity on the trap itself: textContent DOES contain it, so a textContent
  // check here would be unfalsifiable. Prove the two disagree.
  assert(
    noteWords.length >= 8 &&
      (await page.locator("body").textContent()).includes(noteFragment) &&
      !bodyTextCollapsed.includes(noteFragment),
    "textContent and innerText genuinely disagree (the check can go red)",
  );

  // Same trap, the cell-popover side: morpho's views-cell popover carries the
  // VIEW_NOTES one-liner ("immutable loan-to-value" — morpho's structural
  // note says "loan-to-value" but never "immutable"), collapsed by default.
  const viewFragment = "immutable loan-to-value";
  const morphoViewsPopover = page.locator("#coverage-cell-morpho-views");
  assert((await morphoViewsPopover.count()) === 1, "morpho's views-cell popover is in the DOM when collapsed");
  assert(
    (await morphoViewsPopover.textContent()).includes(viewFragment),
    "a protocol-view one-liner ships in the popover's DOM by default (textContent)",
  );
  assert(!(await morphoViewsPopover.isVisible()), "morpho's views popover is NOT visible when collapsed (isVisible)");
  assert(
    !bodyTextCollapsed.includes(viewFragment),
    "the protocol-view one-liner is NOT in body innerText when collapsed",
  );

  /* A protocol with two ⊘ cells and a structural note, the first in the
     matrix besides Maple (read below): each cell opens its OWN popover, never
     the shared essay, so its two cells show DIFFERENT text. The edge-clamp
     check reads its ⊘ cell drawn furthest right, and its views cell where it
     has one. */
  const two = WHY_CELL_IDS.find((id) => id !== "maple" && WHY_CELLS[id].length >= 2 && NOTE_IDS.includes(id));
  assert(!!two, `a protocol in the matrix carries two ⊘ cells and a structural note (${two ?? "none"})`);
  const [cellA, cellB] = two ? WHY_CELLS[two] : ["", ""];
  const cellTrigger = (key) => page.locator(`button[aria-controls='coverage-cell-${two}-${key}']`);
  const cellPopover = (key) => page.locator(`#coverage-cell-${two}-${key}`);
  // The ⊘ cell drawn furthest right, whatever order the matrix lists them in.
  let lastWhy = "";
  let lastAt = -Infinity;
  for (const key of two ? WHY_CELLS[two] : []) {
    const at = (await cellTrigger(key).count()) === 1 ? await cellTrigger(key).boundingBox() : null;
    if (at && at.x > lastAt) [lastWhy, lastAt] = [key, at.x];
  }
  assert(!!lastWhy, `${two} has a ⊘ cell with a place in the matrix, for the edge clamp`);
  const aTrigger = cellTrigger(cellA);
  const bTrigger = cellTrigger(cellB);
  const aPopover = cellPopover(cellA);
  const bPopover = cellPopover(cellB);
  const nameTrigger = page.locator(`button[aria-controls='coverage-details-${two}']`);
  const essay = page.locator(`#coverage-details-${two}`);
  assert((await aTrigger.count()) === 1, `${two} ${cellA} ⊘ trigger present`);
  assert((await bTrigger.count()) === 1, `${two} ${cellB} ⊘ trigger present`);
  assert((await nameTrigger.count()) === 1, `${two} (a ⊘-cell protocol) ALSO carries the name-level essay trigger`);

  await aTrigger.click();
  await page.waitForTimeout(150);
  assert(await aPopover.isVisible(), `${two} ${cellA} popover opens`);
  const aText = (await aPopover.innerText()).trim();
  assert(aText.length > 0, `${two} ${cellA} popover shows its why (innerText)`);
  assert((await aTrigger.getAttribute("aria-expanded")) === "true", `${two} ${cellA} aria-expanded flips true`);

  await bTrigger.click();
  await page.waitForTimeout(150);
  assert(await bPopover.isVisible(), `${two} ${cellB} popover opens`);
  assert(!(await aPopover.isVisible()), `opening a second ${two} cell closed the first (single-open across cells)`);
  assert(
    (await aTrigger.getAttribute("aria-expanded")) === "false",
    `${two} ${cellA} aria-expanded dropped back to false`,
  );
  const bText = (await bPopover.innerText()).trim();
  assert(bText.length > 0, `${two} ${cellB} popover shows its why (innerText)`);
  assert(aText !== bText, `${two}'s two ⊘ cells show DIFFERENT text`);

  // The edge clamp: a popover in a right-hand column stays in the window.
  for (const key of [...(VIEW_IDS.includes(two) ? ["views"] : []), lastWhy]) {
    const trigger = cellTrigger(key);
    const found = (await trigger.count()) === 1;
    assert(found, `${two} ${key} trigger is in the matrix, for the edge clamp`);
    if (!found) continue;
    if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
    await page.waitForTimeout(150);
    const pop = cellPopover(key);
    assert(await pop.isVisible(), `${two} ${key} popover opens`);
    const box = await pop.boundingBox();
    assert(
      !!box && box.x + box.width <= viewportWidth + 1,
      `${two} ${key} popover (a right-hand column) stays inside the viewport (right edge ${box ? Math.round(box.x + box.width) : "none"} <= ${viewportWidth})`,
    );
  }

  await nameTrigger.click();
  await page.waitForTimeout(150);
  assert(await essay.isVisible(), `${two}'s name-level essay drawer opens`);
  assert(
    !(await cellPopover(lastWhy).isVisible()),
    "opening the essay closed the previously-open cell popover (single-open across kinds)",
  );
  assert((await essay.innerText()).trim().length > 0, `${two} essay shows the protocol-level note`);

  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  assert(!(await essay.isVisible()), "Escape closed the open essay drawer");

  /* Dismissal: outside pointerdown closes an open CELL popover. */
  await bTrigger.click();
  await page.waitForTimeout(150);
  assert(await bPopover.isVisible(), `${two} ${cellB} popover reopened for the dismissal test`);
  await page.locator("h1").first().click();
  await page.waitForTimeout(150);
  assert(!(await bPopover.isVisible()), "outside pointerdown closed the open cell popover");
  assert(
    (await bTrigger.getAttribute("aria-expanded")) === "false",
    "aria-expanded dropped back to false after outside dismissal",
  );

  /* Maple: a views-tick popover, a ⊘-cell popover, and the name essay are
     THREE DISTINCT panels now (not one shared drawer multiplexing content). */
  const mapleViewsTrigger = page.locator("button[aria-controls='coverage-cell-maple-views']");
  const mapleViewsPopover = page.locator("#coverage-cell-maple-views");
  const mapleForensicsTrigger = page.locator("button[aria-controls='coverage-cell-maple-forensics']");
  const mapleForensicsPopover = page.locator("#coverage-cell-maple-forensics");
  const mapleNameTrigger = page.locator("button[aria-controls='coverage-details-maple']");
  const mapleEssay = page.locator("#coverage-details-maple");
  assert((await mapleViewsTrigger.count()) === 1, "maple has one views-tick popover trigger");
  assert((await mapleForensicsTrigger.count()) === 1, "maple has a forensics ⊘-cell popover trigger");
  assert((await mapleViewsTrigger.getAttribute("aria-expanded")) === "false", "maple views trigger starts collapsed");

  // ⚠️ The open-state affordance is the ⓘ mark's COLOUR, not a rotation. The
  // trigger carries a STATIC Info glyph beside the ✓ — `23419cb7` replaced the
  // chevron deliberately ("a chevron here reads as table-sort"), so `rotate`
  // reads "none" in both states and the rotation assertion this replaces could
  // only ever go red. Read the closed colour before opening, and compare.
  const mapleInfoGlyph = mapleViewsTrigger.locator("svg").last();
  const mapleInfoClosedColor = await mapleInfoGlyph.evaluate((el) => getComputedStyle(el).color);

  await mapleViewsTrigger.click();
  await page.waitForTimeout(150);
  assert(await mapleViewsPopover.isVisible(), "maple's views popover opens");
  const mapleViewsText = await mapleViewsPopover.innerText();
  assert(mapleViewsText.includes("syrup pools"), "maple's views popover shows the syrup-pools one-liner (innerText)");
  assert(!mapleViewsText.includes("tri-party"), "maple's views popover does NOT carry the essay's tri-party text");
  assert(!/Protocol view/i.test(mapleViewsText), "no 'Protocol view' header renders in the popover");
  assert(
    (await mapleViewsTrigger.getAttribute("aria-expanded")) === "true",
    "maple views trigger aria-expanded flips true",
  );
  // ⚠️⚠️ MOVE THE POINTER OFF FIRST. `TRIGGER_CLASS` carries
  // `hover:text-foreground`, and Playwright's click leaves the cursor parked on
  // the button — so a colour read straight after the click shows the HOVER
  // colour and this assertion passes with the open-state class deliberately
  // removed (it did, on the first draft). Park the pointer somewhere inert and
  // let the 150ms `transition-colors` settle, so open state is the only
  // difference between the two reads.
  await page.mouse.move(4, 4);
  await page.waitForTimeout(300);
  const mapleInfoOpenColor = await mapleInfoGlyph.evaluate((el) => getComputedStyle(el).color);
  assert(
    mapleInfoOpenColor !== mapleInfoClosedColor,
    `maple views ⓘ mark changes colour when open (${mapleInfoClosedColor} → ${mapleInfoOpenColor})`,
  );

  await mapleForensicsTrigger.click();
  await page.waitForTimeout(150);
  assert(await mapleForensicsPopover.isVisible(), "maple's forensics ⊘ popover opens");
  assert(
    !(await mapleViewsPopover.isVisible()),
    "opening the forensics popover closed the views popover (single-open across cells)",
  );
  assert(
    (await mapleViewsTrigger.getAttribute("aria-expanded")) === "false",
    "maple views trigger aria-expanded dropped back to false",
  );
  const mapleForensicsText = await mapleForensicsPopover.innerText();
  assert(mapleForensicsText.includes("off-chain custodians"), "maple forensics popover shows its OWN why (innerText)");
  assert(!/What the chain can.t say/i.test(mapleForensicsText), "no 'What the chain can't say' header renders");

  await mapleNameTrigger.click();
  await page.waitForTimeout(150);
  assert(await mapleEssay.isVisible(), "maple's name-level essay drawer opens");
  assert(
    !(await mapleForensicsPopover.isVisible()),
    "opening the essay closed the forensics popover (single-open across kinds)",
  );
  const mapleEssayText = await mapleEssay.innerText();
  assert(mapleEssayText.includes("tri-party"), "maple's name drawer shows the tri-party ESSAY (innerText)");
  assert(!mapleEssayText.includes("syrup pools"), "maple's essay does NOT carry the views popover's syrup-pools text");

  // Full-bleed: the essay cell is as wide as the table.
  const tableBox = await table.boundingBox();
  const mapleCellBox = await mapleEssay.locator("xpath=ancestor::td[1]").boundingBox();
  assert(Math.abs(mapleCellBox.width - tableBox.width) < 4, "essay panel cell spans the full table width");
  // The open essay row reads as its data row's block: the same ground, and
  // no hairline between them.
  const rowBgs = await mapleEssay.evaluate((el) => {
    const noteCell = el.closest("td");
    const dataCell = noteCell.closest("tr").previousElementSibling.querySelector("th[scope=row]");
    return {
      note: getComputedStyle(noteCell).backgroundColor,
      data: getComputedStyle(dataCell).backgroundColor,
      line: getComputedStyle(dataCell).borderBottomColor,
    };
  });
  assert(
    rowBgs.note === rowBgs.data,
    `open essay row shares its parent's background (${rowBgs.note} === ${rowBgs.data})`,
  );
  assert(
    /rgba\(0, 0, 0, 0\)|transparent/.test(rowBgs.line),
    `no hairline between a data row and its open essay (${rowBgs.line})`,
  );

  /* Single-open ACROSS ROWS, and across kinds: opening morpho's views popover
     closes maple's essay drawer entirely. */
  const morphoViewsTrigger = page.locator("button[aria-controls='coverage-cell-morpho-views']");
  await morphoViewsTrigger.click();
  await page.waitForTimeout(150);
  assert(await page.locator("#coverage-cell-morpho-views").isVisible(), "morpho's views popover opened");
  assert(
    !(await mapleEssay.isVisible()),
    "opening a popover on a different row CLOSED the essay drawer (single-open across rows AND kinds)",
  );

  /* Keyboard: Enter and Space both toggle a focused trigger. */
  await morphoViewsTrigger.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(120);
  assert(!(await page.locator("#coverage-cell-morpho-views").isVisible()), "Enter closed the popover");
  await page.keyboard.press("Space");
  await page.waitForTimeout(120);
  assert(await page.locator("#coverage-cell-morpho-views").isVisible(), "Space re-opened the popover");
  assert(await morphoViewsTrigger.evaluate((b) => document.activeElement === b), "focus stays on the trigger");

  /* Escape also closes a plain cell popover (not just the essay drawer). */
  await page.keyboard.press("Escape");
  await page.waitForTimeout(120);
  assert(!(await page.locator("#coverage-cell-morpho-views").isVisible()), "Escape closed the open cell popover");

  /* Clicking a lit trigger closes it (toggle-off), not just switches. */
  await morphoViewsTrigger.click();
  await page.waitForTimeout(120);
  assert(await page.locator("#coverage-cell-morpho-views").isVisible(), "re-opened for the toggle-off check");
  await morphoViewsTrigger.click();
  await page.waitForTimeout(120);
  assert(!(await page.locator("#coverage-cell-morpho-views").isVisible()), "clicking the open trigger again closes it");

  /* ── Column heading tips (ui-jobs 796) ──────────────────────────────── */

  // Each heading's tip opens on a press with the full name over the detail,
  // and names itself "<word>, explain" for a screen reader.
  for (const cap of CAP_ENTRIES) {
    const tip = page.locator(`thead [data-coverage-heading='${cap.key}'] [data-reveal-tip]`);
    assert(
      ((await tip.locator(".sr-only").textContent()) ?? "").trim() === `${CAP_WORDS[cap.key]}, explain`,
      `"${CAP_WORDS[cap.key]}" heading is named "${CAP_WORDS[cap.key]}, explain"`,
    );
    await tip.click();
    await page.waitForTimeout(150);
    const bubble = tip.locator("[role=tooltip]");
    assert(await bubble.isVisible(), `"${CAP_WORDS[cap.key]}" heading tip opens`);
    const text = await bubble.innerText();
    assert(
      text.includes(cap.label) && text.includes(sentenceCase(cap.detail)),
      `"${CAP_WORDS[cap.key]}" tip says "${cap.label}" and its detail`,
    );
    const box = await bubble.boundingBox();
    assert(
      box.x >= 0 && box.x + box.width <= viewportWidth + 1 && box.y >= 0,
      `"${CAP_WORDS[cap.key]}" tip stays inside the viewport (${Math.round(box.x)}–${Math.round(box.x + box.width)}, top ${Math.round(box.y)})`,
    );
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
    assert(!(await bubble.isVisible()), `Escape closed the "${CAP_WORDS[cap.key]}" tip`);
  }

  // A press elsewhere closes a heading tip.
  const viewsTip = page.locator("thead [data-coverage-heading='views'] [data-reveal-tip]");
  await viewsTip.click();
  await page.waitForTimeout(150);
  assert(await viewsTip.locator("[role=tooltip]").isVisible(), "views heading tip reopened for the dismissal test");
  await page.locator("h1").first().click();
  await page.waitForTimeout(150);
  assert(!(await viewsTip.locator("[role=tooltip]").isVisible()), "outside pointerdown closed the heading tip");

  /* Accessible names stay distinct across every trigger, and every popover /
     essay panel id is unique — two different cells never collide on either. */
  const labels = await allTriggers.evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")));
  assert(new Set(labels).size === labels.length, "all trigger accessible names are distinct across the table");
  const panelIds = await page
    .locator("[id^='coverage-cell-'], [id^='coverage-details-']")
    .evaluateAll((els) => els.map((e) => e.id));
  assert(new Set(panelIds).size === panelIds.length, "every popover/essay panel id is unique across the table");

  /* Theme sanity with a panel open: the hairline follows the theme. */
  const seam = await markRows
    .nth(3)
    .evaluate((tr) => getComputedStyle(tr.querySelector("th[scope=row]")).borderBottomColor);
  console.log(`  (${theme} hairline: ${seam})`);

  await page.close();
  return { seam, width: sectionBox.width };
}

/* ── Mobile ───────────────────────────────────────────────────────────── */
async function mobile(theme) {
  console.log(`\n== mobile 375px · ${theme} ==`);
  const page = await browser.newPage({
    viewport: { width: 375, height: 1400 },
    colorScheme: theme,
  });
  await page.goto(BASE + "/coverage/ethereum", { waitUntil: "networkidle" });
  await page.evaluate((t) => document.documentElement.classList.toggle("dark", t === "dark"), theme);
  await page.waitForTimeout(250);

  assert(/What Rails covers/.test(await page.locator("h1").first().innerText()), "page loaded");

  // The two sides of `lg` must be genuinely different layouts (the matrix
  // moved from md to lg beside the brand rail, ui-jobs 498). Only one
  // section carries `lg:hidden` now (the card stack; the old legend section
  // retired) — still scoped through a filter rather than a bare
  // `section.lg\\:hidden`, so a stray `lg:hidden` section added elsewhere
  // can't silently turn any single-element method below (.innerText() etc)
  // into a strict-mode violation.
  assert(!(await page.locator("table").isVisible()), "desktop matrix is hidden below md");
  const cardSection = page.locator("section.lg\\:hidden").filter({ has: page.locator("div.rounded-2xl.bg-raised") });
  assert((await cardSection.count()) === 1, "exactly one lg:hidden section holds the card stack");
  const cards = cardSection.locator("div.rounded-2xl.bg-raised");
  assert(await cards.first().isVisible(), "mobile card stack is visible below md");
  assert(
    (await cards.count()) === TOTAL_ROWS,
    `${TOTAL_ROWS} mobile cards (${PROTO_IDS.length} protocols + ${COMING_SOON_IDS.length} coming-soon)`,
  );

  // The capability-definitions <dl> legend retired for good — no top-of-page
  // block, mobile or otherwise. Each included-capability pill on a card is
  // now its own trigger: tap it and its `detail` slides up as a bottom sheet
  // (components/coverage/capability-sheet.tsx), the mobile-only equivalent of
  // desktop's header popovers.
  assert((await page.locator("dl").count()) === 0, "the old capability-definitions <dl> is gone from the DOM");
  // `:visible`: the wallet panel (rails-ops TO-DO-ui-jobs 431) is a second
  // modal dialog, mounted hidden on every page.
  const dialog = page.locator('div[role="dialog"][aria-modal="true"]:visible');
  assert(!(await dialog.isVisible().catch(() => false)), "no capability sheet is open by default");

  const firstPill = cards.first().locator("button[aria-haspopup='dialog']").first();
  assert((await firstPill.count()) === 1, "an included capability renders as a tappable pill (button)");
  const pillLabel = (await firstPill.innerText()).replace(/\s+/g, " ").trim();

  // Pre-hydration clicks are silently lost, not queued — poll for the open
  // state and re-click if the first tap landed before hydration finished.
  let sheetOpen = false;
  for (let i = 0; i < 5 && !sheetOpen; i++) {
    await firstPill.click();
    await page.waitForTimeout(250);
    sheetOpen = await dialog.isVisible().catch(() => false);
  }
  assert(sheetOpen, "tapping a capability pill opens its bottom sheet");
  assert((await dialog.getAttribute("aria-label")) === pillLabel, "sheet's aria-label matches the pill's capability");
  const dialogText = await dialog.innerText();
  assert(dialogText.includes(pillLabel), "sheet title shows the capability's own label");
  const capEntry = CAP_ENTRIES.find((c) => c.label === pillLabel);
  assert(Boolean(capEntry), `"${pillLabel}" matches a parsed CAPABILITIES entry`);
  if (capEntry) {
    assert(dialogText.includes(capEntry.detail), "sheet body carries the capability's own detail text (unmodified)");
  }

  // Backdrop tap closes it.
  const backdrop = dialog.locator("xpath=preceding-sibling::div[1]");
  await backdrop.click({ position: { x: 5, y: 5 } });
  await page.waitForTimeout(400);
  assert(!(await dialog.isVisible().catch(() => false)), "backdrop tap closes the capability sheet");

  // Escape closes it too.
  sheetOpen = false;
  for (let i = 0; i < 5 && !sheetOpen; i++) {
    await firstPill.click();
    await page.waitForTimeout(250);
    sheetOpen = await dialog.isVisible().catch(() => false);
  }
  assert(sheetOpen, "capability sheet reopens for the Escape check");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  assert(!(await dialog.isVisible().catch(() => false)), "Escape closes the capability sheet");

  assert(
    !/the deeper capabilities/i.test(await page.locator("body").innerText()),
    "the retired 'The deeper capabilities' heading text is not visible anywhere",
  );

  // Cards carry the desc line too (the coming-soon card's own note is a
  // `p.text-xs` direct child on the same shape, so it counts toward this floor).
  const cardDescs = await cardSection.locator("div.rounded-2xl.bg-raised > p.text-xs").count();
  assert(cardDescs >= TOTAL_ROWS, `desc/note under every mobile card (${cardDescs} >= ${TOTAL_ROWS})`);

  // Every drawered protocol has its drawer reachable on mobile — the
  // coming-soon card is deliberately NOT among them (no drawer at all).
  const discs = cardSection.locator("button[aria-label^='Show about']");
  assert((await discs.count()) === DRAWERED.length, `${DRAWERED.length} mobile drawer disclosures`);
  if (HAS_SOON) {
    const soonDisc = page.locator(`section.lg\\:hidden button[aria-label*='${EXPECTED_ROWS[SOON_IDX].label}']`);
    assert((await soonDisc.count()) === 0, "the coming-soon card carries no drawer disclosure trigger");
  }

  // Placement: the mobile card order matches the SAME alphabetical splice as
  // desktop — both read from the one shared coverageRows() helper, so a drift
  // between the two layouts would show up here.
  const mobileLabels = (
    await page.locator("section.lg\\:hidden div.rounded-2xl.bg-raised a > span.font-semibold").allTextContents()
  ).map((s) => s.trim());
  assert(mobileLabels.length === TOTAL_ROWS, `${TOTAL_ROWS} mobile card labels found`);
  assert(
    mobileLabels.every((label, idx) => label === EXPECTED_ROWS[idx].label),
    "mobile card order matches the same alphabetical splice as desktop",
  );

  // The coming-soon card itself: pill present, no capability pills (the
  // included-capability chip carries text-green-500 on its Check icon, so its
  // absence on this card proves no capability claim rides along).
  if (HAS_SOON) {
    const soonCard = cards.filter({ hasText: EXPECTED_ROWS[SOON_IDX].label });
    assert((await soonCard.count()) === 1, "exactly one coming-soon mobile card found");
    assert(
      (await soonCard.locator("span", { hasText: "Coming soon" }).count()) === 1,
      "the coming-soon card carries a 'Coming soon' pill",
    );
    assert(
      (await soonCard.locator("svg.text-green-500").count()) === 0,
      "the coming-soon card carries no included-capability pills",
    );
  } else {
    assert(
      (await cardSection.locator("span", { hasText: "Coming soon" }).count()) === 0,
      "COMING_SOON is empty, so no mobile card carries a 'Coming soon' pill",
    );
  }

  // Open one and read it — both blocks (view one-liner + structural note).
  const mapleDisc = cardSection.locator("button[aria-label*='Maple']");
  assert(!(await cardSection.innerText()).includes("tri-party"), "maple note closed on mobile");
  await mapleDisc.scrollIntoViewIfNeeded();
  await mapleDisc.click();
  await page.waitForTimeout(150);
  const mobileOpen = await cardSection.innerText();
  assert(mobileOpen.includes("tri-party"), "maple note opens on mobile (innerText)");
  assert(mobileOpen.includes("syrup pools"), "maple view one-liner opens on mobile (innerText)");

  await page.close();
}

/* ── COVERAGE_NOTES has exactly one consumer now ──────────────────────── */
// The listing intro drawer (InfoDisclosure) retired on 2026-09-01: the intro
// prose moved to each rail's /info page, and the structural notes render only
// on /coverage — the surface this whole script asserts. That the drawer is
// gone (and the (i) points at /info) is verify-polish-batch.mjs's check 2,
// so nothing is asserted here; this marker stays so the next reader doesn't
// reintroduce a "second consumer" check against a surface that no longer
// exists.

/* ── Coming-soon roster ───────────────────────────────────────────────── */
// Ported from the retired verify-coverage-glyph-stats, then reworked again
// when the coming-soon entry moved OFF the below-matrix paragraph and INTO
// the matrix as a real row (lib/shared/coverage.ts's coverageRows() splice,
// asserted end-to-end in desktop()/mobile() above). A coming-soon entry is not
// in protocols.ts/PROTO_IDS — it is read from the page own COMING_SOON array
// instead — but it IS now one of the derived TOTAL_ROWS matrix rows, not a
// standalone tile. This function's job narrows to: the note and link render
// exactly once, inside the table (desktop viewport here), and the OLD
// trailing-paragraph phrasing is gone for good.
async function comingSoon() {
  console.log("\n== /coverage coming-soon row (desktop viewport) ==");
  const page = await browser.newPage({ viewport: { width: 1280, height: 1800 } });
  await page.goto(BASE + "/coverage/ethereum", { waitUntil: "networkidle" });
  const body = await page.locator("body").innerText();

  if (!HAS_SOON) {
    // ⚠️ COMING_SOON is EMPTY today — LlamaLend V2 shipped inside the llamalend
    // explorer rather than as its own, so the announcement retired with it.
    // Assert the page says NOTHING of the kind, and specifically that the
    // retired entry is gone: a stale "coming soon" for something already built
    // is exactly the perishable launch-state claim this page must not carry.
    assert(!/Coming soon/i.test(body), "no 'Coming soon' pill renders anywhere on /coverage");
    assert(!/LlamaLend V2/.test(body), "the retired LlamaLend V2 announcement is gone");
    assert(!/deployed but still empty/.test(body), "the retired coming-soon note is gone");
    assert(!/is coming soon —/.test(body), "the old trailing-paragraph phrasing is still gone");
    await page.close();
    return;
  }

  assert(body.includes(EXPECTED_ROWS[SOON_IDX].label), "the coming-soon row advertises the announced explorer");
  assert(body.includes("Coming soon"), "the neutral 'Coming soon' pill text renders");

  // The old below-matrix paragraph read "<Label> is coming soon — <note>" as
  // a standalone <p> after the table. That phrasing is gone for good — the
  // note now lives ONLY inside a table `<td>`.
  assert(!/is coming soon —/.test(body), "the old trailing-paragraph phrasing ('… is coming soon — …') is gone");
  // Derived from the page's own array, not named here — see COMING_SOON_NOTES.
  const soonPos = COMING_SOON_LABELS.indexOf(EXPECTED_ROWS[SOON_IDX].label);
  const soonNote = COMING_SOON_NOTES[soonPos];
  const soonHref = COMING_SOON_HREFS[soonPos];
  assert(Boolean(soonNote && soonHref), "the announced entry parses a note and an href");
  const noteCell = page.locator("td", { hasText: soonNote });
  assert((await noteCell.count()) === 1, "the note text renders exactly once, inside a table cell");
  // The mobile card carries the SAME note in a `<p>` too, but it's CSS-hidden
  // at this desktop viewport (`lg:hidden`) — `count()` alone would still see
  // it in the DOM, so check visibility (offsetParent) per match rather than
  // presence, or the always-mounted mobile copy would false-positive this.
  const noteParagraphs = page.locator("p", { hasText: soonNote });
  const paragraphVisible = await noteParagraphs.evaluateAll((els) => els.map((el) => el.offsetParent !== null));
  assert(
    !paragraphVisible.some(Boolean),
    "no VISIBLE <p> (the old trailing-paragraph shape) carries the note at this viewport",
  );

  // Scoped to the table: the mobile card carries the same link, but it's
  // CSS-hidden (`lg:hidden`) at this desktop viewport — `a[href]` presence
  // alone doesn't tell hidden from shown, so this counts only the copy inside
  // the (visible) table.
  // The row's own link; the cells' hidden covers (D4) repeat its href.
  const tableLinks = await page.locator(`table a[data-row-link][href='${soonHref}']`).count();
  assert(tableLinks === 1, `exactly one ${soonHref} link renders in the table row (${tableLinks})`);
  await page.close();
}

/* ── The Base page — its own roster, nothing else's ───────────────────── */
// The deep passes above pin /coverage/ethereum; this holds /coverage/base to
// the Base slice of the roster: exactly its rows in roster order, the toggle's
// active side, no Ethereum row leaking across, and a Base essay opening if
// the notes roster has one.
async function base() {
  console.log("\n== /coverage/base (desktop viewport) ==");
  const page = await browser.newPage({ viewport: { width: 1280, height: 1800 } });
  await page.goto(BASE + "/coverage/base", { waitUntil: "networkidle" });
  assert(/What Rails covers/.test(await page.locator("h1").first().innerText()), "base page loaded");

  // Base is launched (rails-ops decision 0030, 2026-09-23), so the toggle
  // carries a Base segment marked active, and no work-in-progress strip.
  assert(
    (await page.locator('a[href="/coverage/base"][aria-current="page"]').count()) === 1,
    "the toggle's Base segment is the active one",
  );
  assert((await page.locator("[data-work-in-progress]").count()) === 0, "the Base page carries no strip");
  assert(
    (await page.locator('a[href="/coverage/ethereum"]').count()) >= 1,
    "the toggle's other side links /coverage/ethereum",
  );

  const rowLabels = await page.locator("table tbody th a > span").allInnerTexts();
  const expected = BASE_SLICE.map((e) => e.label);
  assert(
    rowLabels.length === expected.length && rowLabels.every((l, i) => l === expected[i]),
    `Base matrix rows are exactly the Base roster in order (${rowLabels.join(", ")})`,
  );
  // Label overlap between chains is real (Aave V3 on both) — leak-detect by
  // HREF, which is chain-qualified.
  const ethLeaks = await page.locator('table a[href^="/ethereum/"]').count();
  assert(ethLeaks === 0, `no Ethereum explorer link leaks into the Base matrix (${ethLeaks})`);

  const baseNoteIds = ALL_NOTE_IDS.filter((id) => BASE_SLICE.some((e) => e.id === id));
  if (baseNoteIds.length > 0) {
    const trigger = page.locator('table button[aria-label^="Show why"]').first();
    await trigger.click();
    const openPanel = page.locator('table [id^="coverage-details-"]:visible');
    assert((await openPanel.count()) === 1, `a Base essay opens (${baseNoteIds.length} noted Base explorers)`);
  } else {
    assert(
      (await page.locator('table button[aria-label^="Show why"]').count()) === 0,
      "no essay triggers on the Base page while no Base explorer carries a note",
    );
  }
  await page.close();
}

// The beta badge (app-anatomy H25, ui-jobs 1036): beside the name in a matrix row
// and on its phone card, for the same explorers the home directory badges; the
// legend's beta line (H23.1) stands where a badge does, and only there.
async function beta() {
  console.log("\n== beta badges (/coverage/ethereum, home) ==");
  const page = await browser.newPage({ viewport: { width: 1280, height: 1800 } });
  await page.goto(BASE + "/coverage/ethereum", { waitUntil: "networkidle" });
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('table tbody tr [data-beta-badge="coverage"]')].map((b) => ({
      href: b.closest("tr")?.querySelector("th a")?.getAttribute("href") ?? "",
      title: b.getAttribute("title") ?? "",
    })),
  );
  const legend = await page.locator("[data-beta-legend]").count();
  const legendTagTitle = await page
    .locator("[data-beta-legend] [data-beta-legend-tag]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("title")));
  assert(rows.length > 0, `the Ethereum matrix badges its beta explorers (${rows.length})`);
  assert(
    rows.every((r) => /^(Not yet built|Awaiting the first on-chain instance): /m.test(r.title)),
    "each badge's hover text names its gaps in the matrix's words",
  );
  assert(
    legend === 1 && legendTagTitle.length === 1 && legendTagTitle[0] === null,
    `one beta line in the legend, its sample pill with no hover text (${legend})`,
  );
  await page.setViewportSize({ width: 390, height: 900 });
  await page.reload({ waitUntil: "networkidle" });
  const cards = await page.locator('[data-beta-badge="coverage"]:visible').count();
  assert(cards === rows.length, `the phone cards badge the same explorers (${cards} of ${rows.length})`);
  await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 180000 });
  const home = await page.evaluate(() =>
    [...document.querySelectorAll('[data-home-tiles] a:has([data-beta-badge="directory"])')]
      .map((a) => a.getAttribute("href") ?? "")
      .filter((h) => h.startsWith("/ethereum/")),
  );
  const matrix = rows.map((r) => r.href);
  assert(
    home.length === matrix.length && home.every((h) => matrix.includes(h)),
    `the matrix badges the explorers the home directory badges (home ${home.length}, matrix ${matrix.length})`,
  );
  await page.close();
}

const light = await desktop("light");
const dark = await desktop("dark");
assert(light.seam !== dark.seam, `light and dark hairlines differ (${light.seam} vs ${dark.seam})`);
await mobile("light");
await comingSoon();
await beta();
// /coverage/base serves the paused page while Base is in PAUSED_CHAINS.
if (shownRoute("/coverage/base")) await base();
else console.log(pausedReason("section base() (/coverage/base)"));

await browser.close();
console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
