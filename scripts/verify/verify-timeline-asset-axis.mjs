// Live in-browser verification of the timeline's ASSET axis — the third filter
// beside the event-type menu and the date range (see getEventAssetKeys in
// lib/shared/event-filter-helpers.ts, wired through useTimelineEvents and
// rendered by TimelineToolbar).
//
// Three fixtures, all on the page as a reader meets it — GROUPED, since
// 2026-09-12 the SparkLend default — and the last matters as much as the first:
//
//   POSITIVE — the SparkLend wallet 0x1601843c5e9bc251a3272907010afa41fa18347e, the deepest one indexed: on
//   2026-08-28 it carried 28,065 events over six reserves (USDT 14,525 / USDS
//   3,968 / USDC 3,106 / DAI 2,461 / PYUSD 2,449 / WETH 1,556). It is a LIVE
//   wallet and it moves — the run before this one caught it a single USDT
//   supply lighter — so the counts here are asserted as INVARIANTS, not as
//   pinned figures: the six symbols are present, the buckets account for every
//   event, and hiding a bucket removes exactly the events it claims. A pinned
//   total would have gone red on a working build the first time the wallet
//   traded, which is a verifier that cries wolf, not one that guards anything.
//
//   Grouped, it is a window of 1,000 rows over 1,004 events: one folder of five
//   transfers in, one per reserve (read 2026-09-21), so hiding USDT SPLITS that
//   folder — four of its five members pass.
//
//   EXACT — the SparkLend wallet 0xb137e7d16564c81ae2b0c8ee6b55de81dd46ece5: its whole history, 2,795 transfers,
//   sits in 28 folders and no event is loose (2026-09-21). Every event is a
//   transfer of ONE reserve, so the asset buckets partition the history
//   (asserted, X0) and hiding a bucket must leave exactly `total − bucket`.
//   The same holds for the two event types. This is the arm the grouped count
//   is proved on: before 2026-09-21 the filtered numerator counted the loose
//   events alone, and every filter on this page read "0 of 2,795 events" beside
//   the folders it had left standing (rails-ops TO-DO-infra-and-backend.md,
//   "on a grouped page an ACTION or ASSET filter's count reads low").
//   The menu's buckets come from the folders' `legs` and `counts`; the
//   numerator from the folders' `cells` — the check compares two independent
//   halves of the header, and pins that its count reaches the line at all.
//
//   COUNTED — Aave V3 core 0xee7ca610d896c53ffe716b801c05748efd902954, where an asset filter splits 85
//   folders: the count must be the whole life's, by a rule the members bear out
//   through the api, and settle without reading them (the arm carries its own
//   history).
//
//   Break-tested 2026-09-21 against preview while it still served the build
//   before the fix — four FAIL by name: X1 [Assets] "0 of 2,795 events —
//   shown 0, expected 750 (2795 − 2045)" and "0 member card(s) drawn"; X2
//   [Types of event] "shown 0, expected 264 (2795 − 2531)" and "0 member
//   card(s) drawn". The same run caught this script's own `check` returning
//   nothing, so `if (!check(…)) return` skipped the whole arm and the run went
//   ALL PASS; `check` returns its verdict now.
//
//   NEGATIVE — a Liquity V1 Trove, one collateral and one debt token for its
//   whole life. getEventAssetKeys returns [] there, so the control must NOT
//   appear. Without this half the suite would pass just as well on a build that
//   rendered an asset menu on every page in the site.
//
// Run:
//   BASE=http://localhost:3111 node scripts/verify/verify-timeline-asset-axis.mjs

import { hostFetch } from "./lib/host.mjs";
import { axisRows, keepOnly, openAxis, optionsOf } from "./lib/timeline-pills.mjs";
import { openSheetView } from "./lib/listing-toolbar.mjs";
import { chromium } from "./lib/browser.mjs";
import { OPEN_GROUP, readWaitingGroups, restMembers } from "./lib/group-rows.mjs";
import {
  COUNT_LINE_SEL,
  countLineText,
  drawWholeList,
  parseCountLine,
  NAMES_THE_CAP,
  restoreNearRows,
} from "../lib/timeline-draw.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";
const NAV = { waitUntil: "networkidle", timeout: 300000 };

// The DEFAULT page — grouped. Until 2026-09-21 this pinned `?folders=0`: a
// filter's numerator counted only the loose events, so on a grouped page the
// members of a standing folder never joined it. The line now counts them and
// says when it has (`data-timeline-shown`), which is what every read below
// waits on.
const SPARK_WALLET = "0x1601843c5e9bc251a3272907010afa41fa18347e";
const SPARK = `/ethereum/spark/${SPARK_WALLET}`;
const ALL_FOLDERS = "/ethereum/spark/0xb137e7d16564c81ae2b0c8ee6b55de81dd46ece5";
const TROVE = "/ethereum/liquity-v1/0x56356afabaa06b555029a1f1fee3fcecf21d3692?epoch=2";

// The reserves this wallet has used, commonest first — the order the menu
// sorts them into. New reserves would be a real change worth seeing, and the
// check has now seen one: RLUSD, a single event, arrived by 2026-09-25 and is
// added here rather than left as a standing red. It is the wallet moving, not
// the page. USDG (3 events) arrived by 24 Dec 2026, likewise.
const EXPECTED = ["USDT", "USDS", "USDC", "DAI", "PYUSD", "WETH", "RLUSD", "USDG"];
/** Its event count on 2026-08-28. The index only grows, so this is a floor. */
const FLOOR = 28065;

let failures = 0;
const check = (name, cond, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
  return cond;
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e)));

/** Open the axis pill named by `heading` (its old menu name, see
 *  ./lib/timeline-pills.mjs); the heading back as the menu's handle, or null
 *  where the page draws no such pill. */
async function openMenu(heading) {
  return (await openAxis(page, heading)) ? heading : null;
}

/** Close whatever editor is open — the pill editor closes on Escape wherever
 *  focus sits. A click at (4, 4) was the dismissal until the rail (H1) took that
 *  corner: a press there opens the wallet panel, whose scrim then takes the
 *  next click. */
async function dismiss() {
  // A filter's open list takes the first press.
  const list = page.locator('[data-filter-sheet="inline"] [data-filter-sheet-view]:not([data-filter-sheet-in-place])');
  const inList = (await list.count()) > 0;
  await page.keyboard.press("Escape");
  if (inList) {
    await list.first().waitFor({ state: "detached", timeout: 5000 });
    await page.keyboard.press("Escape");
  }
  // The Filters sheet leaves through its history entries before it goes.
  await page
    .locator("[data-filter-sheet]")
    .first()
    .waitFor({ state: "detached", timeout: 5000 })
    .catch(() => {});
}

/** The toolbar's own count line, and beside it the two row grains the line no
 *  longer carries. Every form `eventCountLine` writes is parsed by
 *  `parseCountLine` in `scripts/lib/timeline-draw.mjs` — one grammar, in one
 *  place; read it, and `components/shared/timeline-toolbar.tsx`, before
 *  changing anything here.
 *
 *  ⚠️⚠️ THE LINE STOPPED STATING WHAT THE PAGE LOADED, 2026-09-24. Decision
 *  0019's amendment made the count line state TIME: "29,839 events · loaded 20
 *  Aug 2026 to 25 Sept 2026" at rest, "Showing 563 of 20 Aug 2026 to 25 Sept
 *  2026 · 29,839 events" filtered. The preload is "never stated to the reader
 *  as a number" (rule 2), so "Showing 1,000 of 28,179 events" and "Showing
 *  1,000 rows of 29,590 events" are both gone and with them the `listed` and
 *  `rows` grains this reader used to take off the line. It matched none of the
 *  new forms and returned null from that day, which read as `undefined` in
 *  four details and let one check compare two undefineds and pass
 *  (TO-DO-ui-jobs §58).
 *
 *  So the grains come from where the page still states them, as plumbing
 *  rather than prose: `data-timeline-rows-loaded` is the rows the page holds,
 *  `data-timeline-unit` says whether those rows are a count of events or of
 *  rows the index grouped. A ratio is only ever between two counts of the SAME
 *  set, which is why they are returned apart.
 *
 *  ⚠️ Read from the count line's own ELEMENT, never the whole body: the
 *  coverage footer prose under the timeline names the same figures in
 *  sentences. A filtered numerator may read "at least N" while a split
 *  folder's members are still being read; `settled()` waits that out.
 *
 *  @returns {{shown:number|null,listed:number|null,rows:number|null,total:number|null,
 *    span:string|null,windowed:boolean,text:string}|null}
 *    `shown` — the filtered numerator, null when nothing is filtered. `listed`
 *    — the rows the page loaded, in events where the index grouped nothing.
 *    `rows` — the same figure where it counts ROWS, null otherwise. `total` —
 *    the POSITION's lifetime count, or null where the opening balance has not
 *    arrived and no such figure may be stated. `windowed` — the page holds
 *    less than the whole life, read from the line's span rather than guessed
 *    at from its shape. */
async function counts() {
  const read = await page.evaluate((sel) => {
    const marker = document.querySelector("[data-timeline-rows-loaded]");
    const state = document.querySelector("[data-timeline-total]");
    return {
      text: document.querySelector(sel)?.textContent?.trim() ?? null,
      loaded: marker ? Number(marker.getAttribute("data-timeline-rows-loaded")) : null,
      unit: state?.getAttribute("data-timeline-unit") ?? null,
    };
  }, COUNT_LINE_SEL);
  const parsed = parseCountLine(read.text);
  if (!parsed) return null;
  // The line names the span only where the page holds less than the life; a
  // whole history states its total and stops. The mid-settle form states a
  // listed count and no total, and `settled()` is what keeps it out of here.
  const windowed = parsed.span != null || parsed.listed != null;
  const listed = read.loaded ?? parsed.listed;
  return {
    shown: parsed.shown,
    listed,
    rows: read.unit === "rows" ? listed : null,
    total: parsed.total,
    span: parsed.span,
    windowed,
    text: parsed.text,
  };
}

/** The count line once the page has declared it settled: the lifetime figures
 *  in hand (`data-timeline-total` not `pending`) and the filtered numerator
 *  whole (`data-timeline-shown` not `floor` — a split folder's members are
 *  read after the filter lands), and the filter's matches read. A build without
 *  the marker is read as it stands, so a build before the fix answers with its
 *  own numbers and fails on them by name; a line that never settled is read as
 *  it stands too, and the log says so. */
async function settled() {
  await page
    .waitForFunction(
      (line) => {
        const el = document.querySelector("[data-timeline-total]");
        if (!el) return false;
        return (
          el.getAttribute("data-timeline-total") !== "pending" &&
          el.getAttribute("data-timeline-shown") !== "floor" &&
          // The matches of a list read by place are still being read.
          !/^Filtering /.test(document.querySelector(line)?.textContent.trim() ?? "")
        );
      },
      COUNT_LINE_SEL,
      { timeout: 60000 },
    )
    .catch((e) => console.log(`NOTE  the count line had not settled: ${String(e.message).split("\n")[0]}`));
  return counts();
}

/** Show or hide one row of an axis (its label `key`) through the pill's
 *  editor, and read the settled line. The editor keeps what is ticked, and
 *  nothing ticked is everything shown. */
async function toggle(heading, key) {
  if (!(await openAxis(page, heading))) return null;
  const rows = await axisRows(page);
  const opts = rows.filter((r) => !r.umbrella);
  const shown = opts.some((o) => o.checked) ? opts.filter((o) => o.checked) : opts;
  // A row may be an umbrella type: it stands for its legs.
  const target = optionsOf(rows, key).map((t) => t.key);
  const on = target.every((k) => shown.some((o) => o.key === k));
  const keep = on
    ? shown.filter((o) => !target.includes(o.key))
    : [...shown, ...opts.filter((o) => target.includes(o.key) && !shown.includes(o))];
  await keepOnly(
    page,
    keep.map((o) => o.key),
  );
  return settled();
}

/** An open editor's or Filters sheet view's rows as { key, count }, commonest
 *  first; a leg nested under an umbrella type is left out, its umbrella's row
 *  counting it. */
async function menuRows() {
  const inSheet = (await page.locator("[data-filter-sheet]").count()) > 0;
  const options = inSheet
    ? openSheetView(page).locator("[data-filter-sheet-option]:not([data-pill-nested])")
    : page.locator("[data-pill-option]:not([data-pill-nested])");
  const rows = (await options.allTextContents()).map((r) => r.trim()).filter(Boolean);
  return rows.map((r) => {
    const m = r.match(/^(.+?)([\d,]+)$/);
    return m ? { key: m[1], count: +m[2].replace(/,/g, "") } : { key: r, count: NaN };
  });
}

// ── POSITIVE: the six-reserve SparkLend wallet ──────────────────────────────
await page.goto(BASE + SPARK, NAV);
const atRest = await settled();
check(
  "spark: the position's whole-history count is stated",
  (atRest?.total ?? 0) >= FLOOR,
  `${atRest?.total} events, floor ${FLOOR} — line reads "${atRest?.text}"`,
);
const TOTAL = atRest?.total ?? 0;

// The grouped answer this page drew, read on the same run and independently of
// it: `eventsServed` is the EVENTS the page holds, folder members included,
// against `events.length` rows. Those two grains used to be on the count line;
// decision 0019's amendment of 2026-09-24 took the cap off the reader's face,
// so the page states the life's total and the time its rows cover and nothing
// about their number. The ratio checks below need the grain all the same, and
// an expectation read from the route rather than from the page is the stronger
// source in any case.
const sparkRoute = await hostFetch(`${BASE}/api/spark/timeline?wallet=${SPARK_WALLET}&group=1`)
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null);
const SERVED_EVENTS = sparkRoute?.eventsServed ?? null;
const SERVED_ROWS = sparkRoute?.events?.length ?? null;
// Under decision 0039 (one rule of five, web `af40fed1`) a window holds a
// folder only where five or more consecutive transactions share an act, and
// this wallet's 2,500-row window held none on 20 Oct 2026 (ui-jobs 339): the
// grain is still the route's, and events served is at least the rows.
check(
  "spark: the grouped route answers, cut by rows, with more events served than rows",
  sparkRoute?.grouped === true && sparkRoute?.boundBy === "rows" && SERVED_EVENTS >= SERVED_ROWS && SERVED_ROWS > 0,
  `grouped ${sparkRoute?.grouped}, boundBy ${sparkRoute?.boundBy}, ${SERVED_ROWS} rows carrying ${SERVED_EVENTS} events`,
);

// The wallet is live, and moves between the page's read and this one.
const routeTotal = sparkRoute?.totalEvents ?? null;
check(
  "spark: the total the page states is the route's",
  routeTotal != null && TOTAL > 0 && Math.abs(routeTotal - TOTAL) <= 50,
  `the page ${TOTAL}, the route ${routeTotal}, 50 apart at most`,
);

// The page opens on its newest rows and reads the others by place (from
// 24 Dec 2026), so the line states the life alone: with gaps in the list no one
// span says what is held. The rows it holds are the page's own mark.
check(
  "spark: the page opens on part of the life, states the whole, and names no cap",
  (atRest?.listed ?? 0) > 0 &&
    atRest.listed < TOTAL &&
    atRest.text === `${TOTAL.toLocaleString("en-US")} events` &&
    !NAMES_THE_CAP.test(await page.innerText("body")),
  `${atRest?.listed} ${atRest?.rows != null ? "rows" : "events"} held of a position holding ${TOTAL} — "${atRest?.text}"`,
);

const assets = await openMenu("Assets");
check("spark: the asset menu exists", assets !== null);

if (assets) {
  const parsed = (await menuRows()).map((r) => ({ sym: r.key, count: r.count }));
  const rows = parsed.map((p) => `${p.sym}${p.count}`);
  check(
    "spark: one row per reserve, in count order, and no others",
    parsed.map((p) => p.sym).join(",") === EXPECTED.join(","),
    rows.join(" | "),
  );
  // Symbols are names: the menu's title-casing must not have touched them.
  check("spark: symbols render verbatim (PYUSD, not Pyusd)", !rows.some((r) => /^Pyusd|^Usdt|^Usdc|^Weth/.test(r)));

  // Every event is in some bucket. Equality rather than ">=" holds here because
  // this wallet has only supplies, withdrawals and transfers — one reserve
  // each. A liquidation would sit in TWO buckets (debt covered, collateral
  // seized) and legitimately push the sum above the total, so the floor is the
  // assertion and a rise above it is not a fault.
  const summed = parsed.reduce((n, p) => n + p.count, 0);
  check("spark: the buckets account for every event", summed >= TOTAL, `${summed} bucketed vs ${TOTAL} events`);
  await dismiss();

  // Hide the biggest reserve. The matches are read over the whole life, so the
  // menu's bucket and the line's count are over one set: hiding a reserve leaves
  // the events outside its bucket. An event of two reserves is in two buckets
  // and stays while either is shown, so where the buckets overlap the count may
  // be higher.
  const biggest = parsed[0];
  const hidden = await toggle("Assets", biggest.sym);
  const outside = TOTAL - biggest.count;
  check(
    `spark: hiding ${biggest.sym} leaves the events outside its bucket, of the whole life`,
    hidden?.shown != null &&
      (summed === TOTAL ? hidden.shown === outside : hidden.shown >= outside && hidden.shown < TOTAL) &&
      hidden.total === TOTAL,
    `"${hidden?.text}" — shown ${hidden?.shown}, outside the bucket ${outside}, position ${hidden?.total} (expected ${TOTAL})`,
  );
  // No more goes than the bucket holds.
  const dropped = hidden?.shown == null ? null : TOTAL - hidden.shown;
  check(
    `spark: hiding ${biggest.sym} removes some events, and no more than its ${biggest.count}`,
    dropped != null && dropped > 0 && dropped <= biggest.count,
    `${dropped} of ${TOTAL} events removed, bucket ${biggest.count}`,
  );

  // And it is reversible — the axis narrows the view, never the data.
  // ⚠️ AND BOTH SIDES HAVE TO EXIST. While the reader above matched none of
  // the amended forms this compared `undefined` with `undefined` and passed on
  // a page it had not read (TO-DO-ui-jobs §58).
  const restored = await toggle("Assets", biggest.sym);
  check(
    `spark: showing ${biggest.sym} again restores the unfiltered line`,
    restored?.text != null && restored.text === atRest?.text,
    `"${restored?.text ?? "UNREAD"}" — before the filter "${atRest?.text ?? "UNREAD"}"`,
  );
}

// ── EXACT: every event inside a folder ───────────────────────────────────────
// A whole history (no window), so the line is "N of T events" and a bucket is
// a count over the same set the line counts.
await page.goto(BASE + ALL_FOLDERS, NAV);
const whole = await settled();
const WHOLE = whole?.total ?? 0;
check("all-folders: a whole history, stated as events", whole?.windowed === false && WHOLE > 0, `"${whole?.text}"`);
// A folder is one row here, with no event in it.
const loose = await page.evaluate(
  () => [...document.querySelectorAll("[data-event-id]")].filter((el) => !el.closest("[data-group-frame]")).length,
);
check(
  "all-folders: no event is loose — the arm is the folders' count or nothing",
  loose === 0,
  `${loose} loose card(s)`,
);

/** Hide the biggest bucket of one menu and hold the line to `total − bucket`.
 *  X0 first: the buckets must partition the history (every event in exactly
 *  one), or `total − bucket` is not the answer and the check says so instead
 *  of passing or failing on a wrong expectation. */
async function exactArm(heading, id) {
  const menu = await openMenu(heading);
  if (!check(`all-folders: the "${heading}" menu exists`, menu !== null)) return;
  const buckets = await menuRows();
  await dismiss();
  const summed = buckets.reduce((n, b) => n + b.count, 0);
  const partition = check(
    `all-folders X0 [${heading}]: the buckets partition the history`,
    buckets.length > 1 && summed === WHOLE,
    `${buckets.map((b) => `${b.key} ${b.count}`).join(" | ")} — Σ ${summed} vs ${WHOLE} events`,
  );
  if (!partition) return;
  const biggest = buckets[0];
  const expected = WHOLE - biggest.count;
  const after = await toggle(heading, biggest.key);
  check(
    `all-folders ${id} [${heading}]: hiding ${biggest.key} leaves exactly the events outside its bucket`,
    after?.shown === expected && after?.total === WHOLE,
    `"${after?.text}" — shown ${after?.shown}, expected ${expected} (${WHOLE} − ${biggest.count})`,
  );
  // The folders the filter SPLITS stand as their events, which are read as their
  // place nears the window. No event on this page is loose, so every card drawn
  // is a member of one of them, and none is drawn while every folder is one row.
  // Where none of the rows drawn near the window is split, the whole list is.
  const drawn = await page
    .locator(OPEN_GROUP)
    .first()
    .waitFor({ state: "attached", timeout: 30_000 })
    .then(() => true)
    .catch(() => false);
  const synced = drawn ? false : (await drawWholeList(page)).synced;
  const split = await page.locator(OPEN_GROUP).count();
  const why = await readWaitingGroups(page, { max: 1 }).then(
    () => "",
    (e) => `; ${e.message}`,
  );
  const members = await page.locator(`${OPEN_GROUP} [data-event-id]`).count();
  check(
    `all-folders ${id} [${heading}]: the folders it splits stand as their events`,
    split > 0 && members > 0,
    `${split} folder(s) split among the rows drawn, ${members} member card(s) drawn${why}`,
  );
  await restMembers(page);
  await restoreNearRows(page, synced);
  const back = await toggle(heading, biggest.key);
  check(
    `all-folders ${id} [${heading}]: showing ${biggest.key} again restores the line`,
    back?.text != null && back.text === whole?.text,
    `"${back?.text ?? "UNREAD"}" — before the filter "${whole?.text ?? "UNREAD"}"`,
  );
}
await exactArm("Assets", "X1");
await exactArm("Types of event", "X2");

// ── COUNTED: an asset filter is counted off the folders' cells ──────────────
// Aave V3 core 0xee7c…2954 serves 86 transfer folders in its window, 85 of them
// over two reserves (USDC and cbBTC, read 2026-09-21), so hiding USDC splits 85
// folders. Until the folders carried `cells` the page read every split folder's
// members, one request at a time, to count them: 85 reads and 23 s before the
// line settled. The count must now settle with only the reads the drawn,
// opened folders make for their own cards — and must equal the count the
// members give, read here independently through the api, so a cell keyed
// differently from the member it stands for cannot pass.
//
// From 25 Dec 2026 the page opens on its newest rows and counts a filter's
// matches over the whole life (7,944 events), where the grouped route serves
// the newest 2,500 rows: on 29 Dec 2026 the page read 4,595 and the members
// served gave 2,513, each right for its own set. So the members bear out the
// index's rule over the dates they cover (C0), and the page is held to the
// index's counts by asset over the life (C1).
//
// Break-tested 2026-09-21 against preview before the cells deployed: C1 held
// (1,580 both ways, the page counting from members) and C2 failed with 85
// member reads before the line settled.
{
  const WALLET = "0xee7ca610d896c53ffe716b801c05748efd902954";
  const HIDE = "USDC";
  const api = `${BASE}/api/aave-v3/timeline?wallet=${WALLET}&market=core`;
  // getEventAssetKeys' Aave V3 arm, restated: the reserve, a liquidation's
  // collateral, a swap's received reserve unless it left as a trade.
  const assetKeys = (e) => {
    const d = e.context?.data ?? {};
    const s = d.swap;
    const found = [d.reserveSymbol, d.collateralSymbol, s?.receivedAction === "trade" ? undefined : s?.receivedSymbol];
    return [...new Set(found.filter(Boolean))];
  };
  const passes = (e) => {
    const k = assetKeys(e);
    return k.length === 0 || k.some((x) => x !== HIDE);
  };
  const grouped = await (await hostFetch(`${api}&group=1`)).json();
  const folderList = (grouped.rowPlan ?? []).filter((r) => r.kind === "folder").map((r) => r.folder);
  // The route serves the newest rows alone, and the page counts the whole life:
  // the members are held to the index's own count over the dates they cover,
  // and the page to its count over the life (below). Those of the cut's own
  // second may have others past it, and are left out.
  const served = [...(grouped.events ?? [])];
  for (const f of folderList) {
    const r = await hostFetch(
      `${BASE}/api/aave-v3/timeline/folder?wallet=${WALLET}&market=core&folder=${encodeURIComponent(f.responseId)}`,
    );
    served.push(...((await r.json()).events ?? []));
  }
  const cut = served.length > 0 ? Math.min(...served.map((e) => e.timestamp)) : 0;
  const given = served.filter((e) => e.timestamp > cut && passes(e)).length;
  const placed = await hostFetch(
    `${BASE}/api/aave-v3/timeline/place?wallet=${WALLET}&market=core&ordinal=1&older=0&newer=0&hideAssets=${HIDE}&from=${cut + 1}&to=${Math.floor(Date.now() / 1000)}&counts=1`,
  ).then((r) => (r.ok ? r.json() : null));
  // An event of USDC and a second reserve stays, and so does one of no reserve:
  // the api's rule for the matches it counts.
  const whole = placed?.counts
    ?.filter((c) => c.assets.length === 0 || c.assets.some((x) => x !== HIDE))
    .reduce((n, c) => n + c.count, 0);
  check(
    `counted C0: the index's count with ${HIDE} hidden is what the members give, over the dates served`,
    given > 0 && placed?.matching?.events === given,
    `the index ${placed?.matching?.events}, the members ${given} of the ${served.length} events served`,
  );
  const split = folderList.filter((f) => {
    const symbols = new Set(f.legs.map((l) => l.symbol));
    return symbols.has(HIDE) && symbols.size > 1;
  }).length;
  check(
    "counted: the fixture still splits most of its folders on the filter",
    split >= 40,
    `${split} of ${folderList.length} folders hold ${HIDE} beside another reserve`,
  );

  const p2 = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  let reads = 0;
  p2.on("request", (r) => {
    if (/\/timeline\/folder\?/.test(r.url())) reads++;
  });
  const t0 = Date.now();
  await p2.goto(`${BASE}/ethereum/aave-v3/${WALLET}?market=core&hideAssets=${HIDE}`, {
    waitUntil: "domcontentloaded",
    timeout: 300000,
  });
  // ⚠️ WAIT ON THE PAGE'S MARKERS AND ON THE LINE HAVING A NUMERATOR — never
  // on the shape of the line. This waited for "Showing N of M listed", which
  // decision 0019's amendment of 2026-09-24 retired with the rest of the cap's
  // appearances on the reader's face; from that day it waited out its full
  // 240 s and both checks below went red on a page that was right
  // (TO-DO-ui-jobs §58). Three facts have to be true before the reads below
  // mean anything, and each is taken from where the page states it: the
  // lifetime figures are in hand and the numerator is whole (the two markers),
  // and the filter has landed, which is the line stating a numerator at all.
  // Parsed, not matched: the assertion is on the VALUE, and the form is the
  // toolbar's business.
  const deadline = Date.now() + 60000;
  let line = null;
  let shown = null;
  for (;;) {
    const state = await p2.evaluate(() => {
      const el = document.querySelector("[data-timeline-total]");
      return el
        ? { total: el.getAttribute("data-timeline-total"), shown: el.getAttribute("data-timeline-shown") }
        : null;
    });
    line = await countLineText(p2);
    shown = parseCountLine(line)?.shown ?? null;
    if (state && state.total !== "pending" && state.shown !== "floor" && shown != null) break;
    if (Date.now() > deadline) break;
    await p2.waitForTimeout(100);
  }
  const settledMs = Date.now() - t0;
  const readsAtSettle = reads;
  check(
    `counted C1: hiding ${HIDE} leaves every event of the life with another reserve`,
    shown != null && shown === whole,
    `"${line}" — shown ${shown}, the index's counts by asset give ${whole} of ${placed?.totalEvents}`,
  );
  check(
    "counted C2: the count settles without reading the split folders' members",
    shown != null && readsAtSettle < split / 4,
    shown == null
      ? `no count in ${settledMs} ms, this script's own limit`
      : `${readsAtSettle} member read(s) before the line settled, ${settledMs} ms after the page was asked for, over ${split} split folders`,
  );
  await p2.close();
}

// ── NEGATIVE: a single-asset position must grow no asset menu ───────────────
await page.goto(BASE + TROVE, NAV);
const troveCounts = await counts();
check("trove: the page rendered a timeline at all", (troveCounts?.total ?? 0) > 0, `${troveCounts?.total} events`);
const troveTypes = await openMenu("Types of event");
check("trove: it still has the event-type menu", troveTypes !== null);
if (troveTypes) await dismiss();
const troveAssets = await openMenu("Assets");
check("trove: and NO asset menu — one collateral, one debt, for its whole life", troveAssets === null);

check("no page errors", pageErrors.length === 0, pageErrors.slice(0, 2).join(" / "));

await browser.close();
console.log(failures === 0 ? "\nALL PASS" : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
