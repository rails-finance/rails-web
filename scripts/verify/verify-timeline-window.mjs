// verify-timeline-window.mjs — the checkpoint model, on the page.
// ---------------------------------------------------------------------------
// A windowed position page fetches the most recent N events and an opening
// balance for everything older, then states figures that cover BOTH. This
// checks the page states the whole position rather than the window it drew.
//
// Every expectation below is anchored on the API's own two responses, fetched
// independently of the page, and on arithmetic between them — never on a value
// the page derived. That is deliberate: a check whose expected value comes from
// the thing under test cannot go red however wrong the thing is, which is how
// verify-timeline-wire.mjs once passed 139 assertions while reconstructing a
// transaction hash as the string "supply".
//
// Run from the repo root with a dev server on :3000 (claude-in-chrome cannot
// reach localhost, so this is the local verification path):
//
//   node scripts/verify/verify-timeline-window.mjs
//
// It is protocol-driven, so one script checks every windowed explorer. The
// protocol-specific part is only ever three strings: which parameters name the
// position, where its page lives, and what its lifetime layer is called.
//
//   PROTO=spark \
//   API_PARAMS='wallet=0x…' \
//   PAGE_PATH='/ethereum/spark/0x…' \
//     node scripts/verify/verify-timeline-window.mjs
//
// Env: BASE (default http://localhost:3000), PROTO, API_PARAMS, PAGE_PATH,
// RECENT, LIFETIME_RE (empty string skips that one check — pwn has no lifetime
// Σ to state), SHOT=path. Unset, it runs the Aave V3 pilot exactly as before.

import { chromium } from "./lib/browser.mjs";
import { countLineText, parseCountLine, NAMES_THE_CAP } from "../lib/timeline-draw.mjs";
import { enGb } from "./lib/date.mjs";
import { closeAxis, openAxis } from "./lib/timeline-pills.mjs";
import { drawsPane, paneEndNumbers } from "./lib/event-pane.mjs";
import { rowCensus } from "./lib/row-numbers.mjs";

import { BASE, hostFetch } from "./lib/host.mjs";
const WALLET = (process.env.WALLET ?? "0xee7ca610d896c53ffe716b801c05748efd902954").toLowerCase();
const MARKET = process.env.MARKET ?? "core";
// The window the page itself loads: TIMELINE_WINDOW_ROWS in
// lib/shared/timeline-opening-balance.ts, 2,500 since the preload raise of
// 2026-09-27 (1,000 before it). The count line's span is the page's window, so
// the rows read here must be the same window or the two spans cannot agree.
const RECENT = Number(process.env.RECENT ?? 2500);

// The three protocol-specific strings, defaulting to the pilot.
const PROTO = process.env.PROTO ?? "aave-v3";
const API_PARAMS = process.env.API_PARAMS ?? `wallet=${WALLET}&market=${MARKET}`;
// `folders=0` PINNED on the pilot: every check here reads the page against the
// FLAT `/timeline?recent=N` answer, and grouping became the Aave V3 and
// SparkLend default on 2026-09-12. A PAGE_PATH given by hand on either family
// should pin it too. The grouped page's agreement with this one is H1–H3 in
// verify-folder-reductions.mjs.
const PAGE_PATH = process.env.PAGE_PATH ?? `/ethereum/aave-v3/${WALLET}?market=${MARKET}&folders=0`;
// A protocol with no lifetime Σ (pwn) passes LIFETIME_RE="" and skips that check
// rather than asserting a surface it does not have.
const LIFETIME_RE = process.env.LIFETIME_RE ?? "Lifetime|Deposited|Withdrawn|Supplied";

let pass = 0;
let fail = 0;
const assert = (ok, label, detail) => {
  if (ok) {
    pass++;
    console.log(`PASS  ${label}`);
  } else {
    fail++;
    console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
};

async function api(path) {
  const res = await hostFetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`${path} → ${res.status} ${res.statusText}`);
  const json = await res.json();
  if (json && json.error) throw new Error(`${path} → ${json.error}`);
  return json;
}

const fmt = (n) => n.toLocaleString("en-US");

async function main() {
  // ── The two halves, fetched independently of the page ────────────────────
  let rows;
  let opening;
  try {
    rows = await api(`/api/${PROTO}/timeline?${API_PARAMS}&recent=${RECENT}`);
  } catch (err) {
    assert(false, "the windowed rows fetch answers", String(err.message));
    return;
  }

  const cutoff = rows.cutoffBlock;
  assert(
    typeof cutoff === "number" && cutoff > 0,
    "the rows response names the block its window opened at",
    `cutoffBlock = ${cutoff}`,
  );
  if (typeof cutoff !== "number") return;

  const loaded = rows.events.length;
  assert(loaded >= RECENT, `the window holds at least the ${fmt(RECENT)} events asked for`, `${fmt(loaded)}`);

  try {
    opening = await api(`/api/${PROTO}/timeline/summary?${API_PARAMS}&cutoffBlock=${cutoff}`);
  } catch (err) {
    assert(false, "the opening balance answers at that cutoff", String(err.message));
    return;
  }

  const older = opening.totalEvents;
  const whole = older + loaded;
  assert(older > 0, "the opening balance summarises events below the cut", `${fmt(older)}`);

  // The partition, checked against a THIRD source: the position's own count,
  // read from an unwindowed fetch's row ceiling rather than from either half.
  const unwindowed = await api(`/api/${PROTO}/timeline?${API_PARAMS}`);
  const indexTotal = unwindowed.rowCeiling ? unwindowed.rowCeiling.total : unwindowed.events.length;
  assert(
    whole === indexTotal,
    "opening balance + window is EXACTLY the position's event count",
    `${fmt(older)} + ${fmt(loaded)} = ${fmt(whole)}, index says ${fmt(indexTotal)}`,
  );

  // Every loaded row is at or after the cut; the two halves cannot overlap.
  const below = rows.events.filter((e) => Number(e.blockNumber) < cutoff).length;
  assert(below === 0, "no loaded row falls below the cut", `${below} did`);

  // ── The page ─────────────────────────────────────────────────────────────
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    const url = `${BASE}${PAGE_PATH}`;
    // A protocol whose deepest position is shallower than the page's own
    // TIMELINE_WINDOW_ROWS can never window in production, so the page's own
    // request would come back with `cutoffBlock: null` and the browser half of
    // this script would have nothing to check — the wiring would ship untested.
    // When RECENT is below that constant, the page's outgoing request is
    // rewritten to the same RECENT the API half used, so the page receives a
    // genuinely windowed response and makes its second request itself. Only the
    // window SIZE is synthetic; every code path below it is the real one. A
    // green run here is not evidence about a deep position — no such position
    // exists on these protocols — it is evidence the page wires up correctly.
    if (RECENT < 1000) {
      await page.route(/\/api\/[^?]+\/timeline\?/, (route) => {
        const u = new URL(route.request().url());
        if (u.searchParams.get("recent") === "1000") {
          u.searchParams.set("recent", String(RECENT));
          return route.continue({ url: u.toString() });
        }
        return route.continue();
      });
      console.log(`  (page requests rewritten to recent=${RECENT} — this protocol never windows at 1,000)`);
    }
    await page.goto(url, { waitUntil: "domcontentloaded" });

    // Wait for the OPENING BALANCE to have landed, not merely for the list:
    // the whole point is what the page says once both halves are in hand.
    //
    // ⚠️ WHERE THE PAGE SAYS IT MOVED TWICE. Until `c2eefc0b` a footer read
    // "balance brought forward" / "N events before it"; the boundary card
    // (decision 0019) replaced it, and on 2026-09-11 the card itself was
    // withheld at the cut — the spine's Layers glyph stands there alone
    // (components/shared/timeline-boundary-card.tsx, `TimelineBoundaryRow`).
    // The COUNT survives in exactly one place: the toolbar's count line
    // (`eventCountLine`).
    //
    // ⚠️ AND ITS FORM CHANGED ON 2026-09-24. Decision 0019's amendment retired
    // "Showing L of T events" — "the page states time, not the cap", and the
    // preload is "never stated to the reader as a number" (rule 2). The line
    // now reads "7,161 events · loaded 7 Apr 2026 to 24 Sept 2026": the life's
    // total, literally, beside the SPAN its loaded rows cover. The window's own
    // size has left the reader's face altogether, so the two assertions below
    // are re-pointed rather than dropped — the total is held to the opening
    // balance plus the window (which is what "T − L === older" was saying), and
    // the span is held to the timestamps of the very rows the window returned,
    // which is what "L === loaded" was for. Both expectations are still the
    // API's own, never the page's.
    //
    // ⚠️ AND IT IS READ WHOLE. This waited on a regex for the shape it was
    // about to assert, so from the day the form changed the wait ran its full
    // 90 s, the ready check failed on a page that was right, and the two
    // assertions inside `if (line != null)` judged nought and said nothing
    // (TO-DO-ui-jobs §58). The line has its own element; the ready state is the
    // page's own `data-timeline-total` marker, not a shape.
    const ready = await page
      .waitForFunction(
        () => {
          const el = document.querySelector("[data-timeline-total]");
          return el != null && el.getAttribute("data-timeline-total") !== "pending";
        },
        null,
        { timeout: 90_000 },
      )
      .then(() => true)
      .catch(() => false);
    const line = await countLineText(page);
    assert(
      ready,
      "the page reaches the opening-balance state",
      `data-timeline-total never left "pending" within 90 s; the line reads ${JSON.stringify(line)}`,
    );

    const text = await page.innerText("body");

    const parsed = parseCountLine(line);
    assert(
      parsed != null,
      "the count line is one of the forms the toolbar writes",
      `${JSON.stringify(line ?? "ABSENT")} matched none of them`,
    );
    if (ready && parsed != null) {
      // The whole life, literally, and nothing standing in for the cap.
      assert(
        parsed.total === whole,
        "the count line states the whole position — the opening balance and the window together",
        `${JSON.stringify(line)} states ${parsed.total == null ? "no total" : fmt(parsed.total)}, ` +
          `${fmt(older)} + ${fmt(loaded)} = ${fmt(whole)}`,
      );
      // The span the window covers, in the line's own register, from the
      // timestamps of the rows the API returned for it. `loaded` rows, oldest
      // and newest: one date where they sit inside a day.
      const day = (ts) =>
        enGb(new Date(ts * 1000), {
          timeZone: "UTC",
          day: "numeric",
          month: "short",
          year: "numeric",
        });
      const stamps = rows.events.map((e) => Number(e.timestamp)).filter(Number.isFinite);
      const a = day(Math.min(...stamps));
      const b = day(Math.max(...stamps));
      const wantSpan = a === b ? a : `${a} to ${b}`;
      assert(
        parsed.span === wantSpan,
        "the count line states the time the window it loaded covers",
        `${JSON.stringify(line)} → span ${JSON.stringify(parsed.span)}, the window's own rows run ${JSON.stringify(wantSpan)}`,
      );
      assert(
        !NAMES_THE_CAP.test(text),
        "and the page names the preload cap nowhere",
        NAMES_THE_CAP.exec(text)?.[0] ?? "",
      );
    }

    // Numbering runs over the WHOLE history. The oldest event on the page is
    // number `older + 1`, and that expectation comes from the API's own count
    // of the summarised half — nothing the page computed. Read from the badge's
    // `data-event-number` so a formatting change cannot make the check vacuous.
    //
    // ⚠️ WAIT FOR THEM. The count line is server-rendered, so it can reach its
    // ready form before the rows draw. The wait swallows its timeout so a page
    // that never draws them is still a red check, not a crash.
    //
    // Like events always settle into groups since 81662167 (12 Oct 2026), and a
    // closed group draws no member numbers: its pill carries the range
    // (`data-group-lo` and `data-group-hi`, group-frame.tsx). The newest event
    // is often a group's high end, so those ends are read with the rows'
    // numbers.
    // Beside a pane a row draws no number: the pane states the selected row's,
    // so the first and the last row drawn are selected and read.
    // Read off the rows once drawn, as well as the address, so a page that
    // gains a pane before `drawsPane` lists it still reads its ends.
    const pane = (await rowCensus(page)).paneRows > 0 || drawsPane(PAGE_PATH);
    if (!pane) await page.waitForSelector("[data-event-number]", { timeout: 30_000 }).catch(() => {});
    const badges = await page.evaluate(() => [
      ...[...document.querySelectorAll("[data-event-number]")].map((el) =>
        Number(el.getAttribute("data-event-number")),
      ),
      ...[...document.querySelectorAll('[data-group-pill="closed"][data-group-lo]')].flatMap((el) => [
        Number(el.getAttribute("data-group-lo")),
        Number(el.getAttribute("data-group-hi")),
      ]),
    ]);
    if (pane) {
      const ends = await paneEndNumbers(page);
      assert(
        ends.first != null && ends.last != null,
        "the pane states the number of the list's first row and of its last",
        JSON.stringify(ends),
      );
      for (const e of [ends.first, ends.last]) if (e) badges.push(e.lo, e.hi);
    }
    assert(badges.length > 0, "the chronological badges render", `${badges.length} found`);
    if (badges.length > 0) {
      const lowest = Math.min(...badges);
      const highest = Math.max(...badges);
      assert(
        lowest > older,
        "no card on the page is numbered inside the opening balance",
        `lowest badge ${fmt(lowest)}, opening balance ends at ${fmt(older)}`,
      );
      assert(
        highest === whole,
        "the newest card is numbered as the position's newest event",
        `highest badge ${fmt(highest)}, position holds ${fmt(whole)}`,
      );
    }

    // Tenure comes from the opening balance's first event, not the window's.
    if (opening.firstTimestamp) {
      // The heading's short year: "Active since 31 Jan '25".
      const year = `'${String(new Date(opening.firstTimestamp * 1000).getUTCFullYear()).slice(-2)}`;
      // Scoped to the eyebrow's own element, not the page body: a year string
      // appears in a dozen places on a three-year position, and a body-wide
      // `includes` would pass on any of them while the tenure said 2026.
      // Beside a pane no eyebrow is drawn: the strip's first button names the
      // day the life starts ("Alt-click: the opening, 4 Aug '26"), the day of the
      // position's first event.
      const eyebrow = pane
        ? ((await page
            .locator('[data-flow-step="back"]')
            .first()
            .getAttribute("aria-label", { timeout: 30_000 })
            .catch(() => null)) ?? "")
        : ((await page.locator("text=/^(Active since|Opened) /").first().textContent()) ?? "");
      assert(eyebrow.length > 0, "the tenure eyebrow renders", JSON.stringify(eyebrow));
      assert(
        eyebrow.includes(year),
        "the tenure names the year the position OPENED, not the year its window does",
        `eyebrow reads ${JSON.stringify(eyebrow)}, opening balance starts ${year}`,
      );
      if (pane) {
        const first = new Date(opening.firstTimestamp * 1000);
        const day = `${first.getUTCDate()} ${first.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })} ${year}`;
        assert(
          eyebrow.endsWith(`, ${day}`),
          "the strip's first button names the day of the position's first event",
          `${JSON.stringify(eyebrow)}, the first event is on ${day}`,
        );
      }
    }

    // The type-filter menu counts the POSITION, not the page. Two assertions
    // carry that generically, without either one knowing a protocol's verbs:
    // every row's count added together must be at LEAST the opening balance's
    // own event count (a menu built from the loaded window alone sums to about
    // `recent`, which is orders of magnitude short), and at MOST the whole
    // position (a double-seed would overshoot). Where the largest opening bucket
    // can also be matched to a row by name, its own count is checked too.
    const largest = [...opening.byAction].sort((a, b) => b.count - a.count)[0];
    if (largest && largest.count > 0) {
      // The Type pill's editor (ui-jobs 735), or the Filters sheet's Type
      // view while the axis hides nothing and draws no pill (ui-jobs 801).
      // Its rows are read on their hook; a leg nested under an umbrella type
      // is left out, the umbrella's row counting each of its events once.
      const opened = await openAxis(page, "Type");
      assert(opened, "the type filter control is on the page", 'looked for the "Type" pill or sheet row');
      if (opened) {
        await page.waitForTimeout(400);
        const menuRows = await page.evaluate(() =>
          [
            ...document.querySelectorAll(
              "[data-pill-option]:not([data-pill-nested]), [data-filter-sheet-view='type'] [data-filter-sheet-option]:not([data-pill-nested])",
            ),
          ].map((el) => el.textContent ?? ""),
        );
        const countOf = (t) => {
          const m = t.match(/([\d][\d,]*)\s*$/);
          return m ? Number(m[1].replace(/,/g, "")) : null;
        };
        const counted = menuRows.map(countOf).filter((n) => n != null);
        assert(
          counted.length > 0,
          "the type filter menu opens with counted rows",
          `${menuRows.length} rows, none counted`,
        );
        const sum = counted.reduce((a, b) => a + b, 0);
        assert(
          sum >= older,
          "the type filter counts the whole position, not the window",
          `menu rows sum to ${fmt(sum)}, opening balance alone holds ${fmt(older)}`,
        );
        assert(
          sum <= whole,
          "the type filter does not count any event twice",
          `menu rows sum to ${fmt(sum)}, position holds ${fmt(whole)}`,
        );
        // The named check, where the protocol's verb and its label agree.
        const wanted = largest.key.replace(/[_-]+/g, " ").trim();
        const row = menuRows.find((t) => t.replace(/[\d,]/g, "").trim().toLowerCase() === wanted.toLowerCase());
        if (row) {
          const n = countOf(row);
          assert(
            n != null && n >= largest.count,
            `the "${largest.key}" row carries at least the opening balance's own count`,
            `row ${JSON.stringify(row)} → ${n}, expected >= ${fmt(largest.count)}`,
          );
        } else {
          console.log(`  (no menu row is named "${wanted}" — the sum assertions carry this protocol)`);
        }
        await closeAxis(page, "Type");
      }
    }

    // The lifetime tower states a figure at all. Between the two requests it
    // must NOT, and this runs after "ready", so an absence here is a real fail.
    if (LIFETIME_RE) {
      assert(
        new RegExp(LIFETIME_RE, "i").test(text),
        "the lifetime layer renders once the balance is in hand",
        `no match for /${LIFETIME_RE}/i`,
      );
    }

    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: false });
  } catch (err) {
    assert(false, "the page check ran to completion", String(err.message));
  } finally {
    await browser.close();
  }
}

// The tally and the exit code are read here, after main settles, so a check
// that fails and returns early still exits 1.
main()
  .then(() => {
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail === 0 ? 0 : 1);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
