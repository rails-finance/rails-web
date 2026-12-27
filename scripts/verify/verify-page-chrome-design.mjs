// A position page's chrome in the combined design (rails-ops TO-DO-ui-jobs
// 1140 and the scrubber under the balance chart), on Liquity V2's sample Trove fixture, which
// reads no /api/ for its events. One page view serves most checks; the file
// holds only what the design settled, so it can be changed or dropped whole.
//
//   P  the placeholder (Z1.3, position-wait.tsx): the page is covered until
//      it can be shown whole, then shown in one step; a page whose reads all
//      fail is shown too, never left covered. Its event count line needs a
//      position of 1,000 events or more (LONG_FROM), which no fixture holds;
//      its words are held by scripts/test/page-wait.test.mjs.
//   F  no app footer beside a pane; the copyright, Privacy Policy and Terms
//      at the wallet panel's foot; TradingView's notice under the timeline.
//   S  free scrolling: with "Sync timeline" off (the default) the reader's
//      scroll leaves the chosen row and the pane alone; on, the scroll
//      chooses the row at the line.
//   R  the scrubber's behaviour, no pixels: it stands in the Chart tab, under
//      the balance chart and as wide as its plot, with its bars and its marks;
//      a drag on it moves the loupe and the date over the pane; a press chooses
//      an event, the list brings that row into view and the pane shows it.
//
// Run: BASE=http://localhost:3000 node scripts/verify/verify-page-chrome-design.mjs
import { readFileSync } from "node:fs";
import { chromium, pageShown } from "./lib/browser.mjs";
import { openPaneTab } from "./lib/event-pane.mjs";
import { openTimelineDisplay } from "./lib/timeline-display.mjs";

const BASE = (process.env.BASE || "http://localhost:3000").replace(/\/$/, "");
const trove = (name) => {
  const j = JSON.parse(
    readFileSync(new URL(`../fixtures/liquity-v2-trove-page/${name}.json`, import.meta.url), "utf8"),
  );
  return `/ethereum/liquity-v2/trove/${j.collateralType}/${j.troveId}`;
};
const PAGE = `${trove("sample")}?fixture=sample`;

let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failed++;
  return ok;
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

/** The event the pane shows, by its event page's address, and the row chosen. */
const shown = () =>
  page.evaluate(() => ({
    pane: document.querySelector("[data-pane-foot] [data-event-share]")?.getAttribute("data-event-share") ?? null,
    row: document.querySelector("[data-pane-at]")?.closest("[data-event-id]")?.getAttribute("data-event-id") ?? null,
  }));
/** The page's scroll at rest. */
const still = async () => {
  let y = -1;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(100);
    const now = await page.evaluate(() => window.scrollY);
    if (now === y) return now;
    y = now;
  }
  return y;
};
const wheel = async (dy) => {
  await page.mouse.move(400, 600);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, dy / 6);
  return still();
};

// ── P. The placeholder ──
console.log(`[P placeholder] ${PAGE}`);
const res = await page.goto(BASE + PAGE, { waitUntil: "domcontentloaded", shown: false, timeout: 180_000 });
check("P the fixture page answers", res?.status() === 200, String(res?.status()));
const early = await page.evaluate(() => {
  const wait = document.querySelector("[data-page-wait]");
  return {
    waiting: wait != null,
    cover: document.querySelector("[data-page-cover]") != null,
    hidden: wait ? [...wait.children].slice(1).some((c) => getComputedStyle(c).visibility === "hidden") : false,
  };
});
check(
  "P the page opens covered: laid out unseen behind the placeholder",
  early.waiting && early.cover && early.hidden,
  JSON.stringify(early),
);
const wasShown = await pageShown(page, 60_000);
const after = await page.evaluate(() => ({
  // "html": the scripts never started. Anything else: they did, and the wait never ended.
  wait: document.querySelector("[data-page-wait]")?.getAttribute("data-page-wait") ?? null,
  cover: document.querySelector("[data-page-cover]") != null,
  status: document.querySelector("[data-page-wait-status]")?.textContent ?? null,
  rows: document.querySelectorAll("[data-event-id]").length,
}));
check(
  "P the page is shown, in one step, with its rows",
  wasShown && !after.cover && after.rows > 0,
  JSON.stringify(after),
);
check(
  "P a screen reader hears nothing of a quick page, or that it has loaded",
  after.status === "" || after.status === "The position is loaded.",
  JSON.stringify(after.status),
);

// ── F. The footer and the notices ──
console.log("[F footer, legal row, notice]");
const foot = await page.evaluate(() => {
  const footer = document.querySelector('footer[data-anatomy="H8"]');
  const notice = document.querySelector("[data-pane-list] [data-lw-notice]");
  const list = document.querySelector("[data-pane-list] [data-spine-list]");
  return {
    under: !!notice && !!list && notice.getBoundingClientRect().top >= list.getBoundingClientRect().bottom - 1,
    inPane: document.querySelectorAll("[data-event-pane] [data-lw-notice]").length,
    footer: footer ? getComputedStyle(footer).display : "absent",
    notice: notice?.textContent?.trim() ?? null,
    link: notice?.querySelector("a")?.getAttribute("href") ?? null,
  };
});
check("F beside a pane the page draws no app footer", foot.footer === "absent" || foot.footer === "none", foot.footer);
check(
  "F TradingView's notice stands under the timeline, with its link, and none in the pane",
  foot.under && foot.inPane === 0 && /TradingView/.test(foot.notice ?? "") && /tradingview\.com/.test(foot.link ?? ""),
  JSON.stringify(foot),
);
await page.locator('[data-brand-corner] button[data-anatomy="H15.1"]').click();
const legal = await page
  .waitForSelector("[data-wallet-panel-legal]", { state: "visible", timeout: 5000 })
  .then(() =>
    page.evaluate(() => {
      const row = document.querySelector("[data-wallet-panel-legal]");
      return {
        text: row.textContent.replace(/\s+/g, " ").trim(),
        hrefs: [...row.querySelectorAll("a")].map((a) => a.getAttribute("href")),
      };
    }),
  )
  .catch(() => null);
check(
  "F the wallet panel's foot carries the copyright, Privacy Policy and Terms of Service",
  !!legal && /©/.test(legal.text) && legal.hrefs.includes("/privacy") && legal.hrefs.includes("/terms"),
  JSON.stringify(legal),
);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);

// ── S. Free scrolling ──
console.log("[S free scrolling]");
const list = () => page.evaluate(() => document.querySelector("[data-pane-list]")?.getAttribute("data-pane-list"));
check("S the list beside the pane is free by default", (await list()) === "free", String(await list()));
// The page opens on the row for today, which is no event: choose the newest.
await page.locator("[data-event-id] [data-pane-card] [data-pane-title]").first().click();
await page
  .waitForFunction(() => document.querySelector("[data-pane-foot] [data-event-share]"), null, { timeout: 30_000 })
  .catch(() => {});
const s0 = await shown();
const y0 = await still();
const y1 = await wheel(1600);
const s1 = await shown();
check(
  "S the reader's scroll moves the list and leaves the chosen row and the pane",
  y1 > y0 + 400 && s1.row === s0.row && s1.pane === s0.pane && s0.pane != null,
  `scroll ${y0} → ${y1}; ${JSON.stringify(s0)} → ${JSON.stringify(s1)}`,
);
const toggleSync = async () => {
  const display = await openTimelineDisplay(page);
  await display?.item("Sync timeline").click();
  await display?.close();
  await page.waitForTimeout(300);
};
await toggleSync();
check("S with Sync timeline on, the scroll chooses", (await list()) === "sync", String(await list()));
// Further down: the row at the line is an older one than the chosen row.
await wheel(900);
await page.waitForTimeout(400);
const s2 = await shown();
check(
  "S on, a scroll brings the row at the line into the pane",
  s2.row != null && s2.row !== s1.row && s2.pane != null && s2.pane !== s1.pane,
  `${JSON.stringify(s1)} → ${JSON.stringify(s2)}`,
);
await toggleSync();
check("S Sync timeline goes off again", (await list()) === "free", String(await list()));

// ── R. The scrubber ──
console.log("[R scrubber under the chart]");
check("R the pane's Chart tab shows", await openPaneTab(page, "chart"));
await still();
const strip = page.locator('[data-pane-slot="chart"] [data-flow-marks-strip] [data-flow-pips]').first();
const stands = await page.evaluate(() => {
  const chart = document.querySelector('[data-pane-slot="chart"]');
  const row = chart?.querySelector("[data-flow-marks-strip] [data-flow-pips]");
  const plot = chart?.querySelector("[data-flow-chart-engine]");
  const over = plot?.querySelector("[data-flow-lw-box]")?.getBoundingClientRect();
  if (!row || !over) return null;
  return {
    strips: document.querySelectorAll("[data-flow-marks-strip]").length,
    under: row.getBoundingClientRect().top >= over.bottom - 1,
    wide: row.clientWidth,
    plot: Number(plot.getAttribute("data-flow-lw-plot-w")),
    bars: row.querySelectorAll("[data-flow-bar]").length,
    marks: row.querySelectorAll("[data-flow-mark-line] [data-flow-mark]").length,
  };
});
check(
  "R the one scrubber stands under the balance chart, as wide as its plot",
  stands != null && stands.strips === 1 && stands.under && stands.plot > 0 && Math.abs(stands.wide - stands.plot) <= 1,
  JSON.stringify(stands),
);
check("R it draws the days' bars, and the marks on their line", stands?.bars > 0 && stands?.marks > 0);
const box = await strip.boundingBox().catch(() => null);
if (check("R the scrubber is on screen to press", !!box && box.y >= 0 && box.y + 20 < 900, JSON.stringify(box))) {
  const loupe = () =>
    page.evaluate(() => {
      const el = document.querySelector("[data-flow-marks-strip] [data-strip-loupe]");
      return {
        at: el?.getAttribute("data-strip-loupe") ?? null,
        x: el ? Math.round(el.getBoundingClientRect().left) : null,
        date: document.querySelector("[data-event-pane] [data-flow-cursor-word]")?.textContent?.trim() ?? "",
      };
    });
  const r0 = await shown();
  const l0 = await loupe();
  // On the bars, over the line of marks: a mark's press goes to its own day.
  const y = box.y + 12;
  await page.mouse.move(box.x + box.width * 0.5, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35, y, { steps: 4 });
  await page.waitForTimeout(300);
  const l1 = await loupe();
  await page.mouse.move(box.x + box.width * 0.2, y, { steps: 4 });
  await page.waitForTimeout(300);
  const l2 = await loupe();
  await page.mouse.up();
  await still();
  await page.waitForTimeout(400);
  const r1 = await shown();
  const inView = await page.evaluate((id) => {
    const r = document.querySelector(`[data-event-id="${id}"]`)?.getBoundingClientRect();
    return !!r && r.bottom > 0 && r.top < innerHeight;
  }, r1.row);
  check(
    "R a drag moves the loupe back in time and states its date over the pane",
    l1.at === "event" &&
      l2.x < l1.x &&
      l2.date !== l1.date &&
      [l1, l2].every((l) => /^\d{1,2} [A-Z][a-z]{2} '\d{2}$/.test(l.date)),
    `${JSON.stringify(l0)} → ${JSON.stringify(l1)} → ${JSON.stringify(l2)}`,
  );
  check(
    "R the event it ends on is an older one: the list brings its row into view and the pane shows it",
    r1.row != null && r1.row !== r0.row && r1.pane != null && r1.pane !== r0.pane && inView,
    `${JSON.stringify(r0)} → ${JSON.stringify(r1)}, in view ${inView}`,
  );
  // A press with no drag, to the right of the drag's end: a later day.
  await page.mouse.click(box.x + box.width * 0.6, y);
  await still();
  await page.waitForTimeout(400);
  const r2 = await shown();
  const l3 = await loupe();
  check(
    "R a press further right moves the loupe on and shows another event",
    l3.x > l2.x && l3.date !== l2.date && r2.row != null && r2.row !== r1.row && r2.pane !== r1.pane,
    `${l2.date} → ${l3.date}; ${JSON.stringify(r1)} → ${JSON.stringify(r2)}`,
  );
}
check("no page error on the fixture page", errors.length === 0, errors.slice(0, 3).join(" | "));

// ── P. A page whose reads fail is shown ──
// The same Trove with no fixture and every /api/ read the page makes refused:
// its events never come to the browser, and the page must still be shown.
console.log("[P a page whose reads fail]");
const bare = await ctx.newPage();
await bare.route("**/api/**", (r) => r.abort());
await bare.goto(BASE + trove("sample"), { waitUntil: "domcontentloaded", shown: false, timeout: 180_000 });
const failedShown = await pageShown(bare, 60_000);
const left = await bare.evaluate(() => document.querySelector("[data-page-cover]") != null);
check("P a page whose reads fail is shown within a minute, no placeholder left", failedShown && !left, `cover ${left}`);

await browser.close();
if (failed) {
  console.log(`${failed} check(s) failed.`);
  process.exit(1);
}
console.log("All checks passed.");
