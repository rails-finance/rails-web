// A position page's chrome in the combined design (rails-ops TO-DO-ui-jobs
// 1140 and the upright scrubber), on Liquity V2's sample Trove fixture, which
// reads no /api/ for its events. One page view serves most checks; the file
// holds only what the design settled, so it can be changed or dropped whole.
//
//   P  the placeholder (Z1.3, position-wait.tsx): the page is covered until
//      it can be shown whole, then shown in one step; a page whose reads all
//      fail is shown too, never left covered. Its event count line needs a
//      position of 1,000 events or more (LONG_FROM), which no fixture holds;
//      its words are held by scripts/test/page-wait.test.mjs.
//   F  no app footer beside a pane; the copyright, Privacy Policy and Terms
//      at the wallet panel's foot; TradingView's notice in the pane.
//   S  free scrolling: with "Sync timeline" off (the default) the reader's
//      scroll leaves the chosen row and the pane alone; on, the scroll
//      chooses the row at the line.
//   R  the upright scrubber's behaviour, no pixels: a press on it chooses an
//      event, the list brings that row into view and the pane shows it, and a
//      drag states the date beside the loupe.
//
// Run: BASE=http://localhost:3000 node scripts/verify/verify-page-chrome-design.mjs
import { readFileSync } from "node:fs";
import { chromium, pageShown } from "./lib/browser.mjs";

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
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

/** The event the pane shows, by its event page's address, and the row chosen. */
const shown = () =>
  page.evaluate(() => ({
    pane: document.querySelector("[data-pane-foot] [data-place-event-page]")?.getAttribute("href") ?? null,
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
  const notice = document.querySelector('[data-event-pane] [data-lw-attribution="pane"]');
  return {
    footer: footer ? getComputedStyle(footer).display : "absent",
    notice: notice?.textContent?.trim() ?? null,
    link: notice?.querySelector("a")?.getAttribute("href") ?? null,
  };
});
check("F beside a pane the page draws no app footer", foot.footer === "absent" || foot.footer === "none", foot.footer);
check(
  "F TradingView's notice stands in the pane, with its link",
  /TradingView/.test(foot.notice ?? "") && /tradingview\.com/.test(foot.link ?? ""),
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
  .waitForFunction(() => document.querySelector("[data-pane-foot] [data-place-event-page]"), null, { timeout: 30_000 })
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
const display = page.locator('button[title="Choose what the timeline shows"]:visible').first();
const toggleSync = async () => {
  await display.click();
  // Beside a pane the options open on the docked strip (FilterDropdown `strip`).
  await page.locator("button:visible", { hasText: "Sync timeline" }).first().click();
  await page.keyboard.press("Escape");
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

// ── R. The upright scrubber ──
console.log("[R upright scrubber]");
const rail = page.locator("[data-pane-rail] [data-flow-pips]").first();
// The rail is sticky under the header: scrolled to where it has stuck, its
// whole height is in the window.
await rail
  .evaluate((el) => {
    const stick = parseFloat(getComputedStyle(el.closest("[data-pane-rail]")).top) || 0;
    window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - stick);
  })
  .catch(() => {});
await still();
const box = await rail.boundingBox().catch(() => null);
check("R the scrubber stands upright beside the list", !!box && box.height > box.width * 4, JSON.stringify(box));
if (box) {
  const r0 = await shown();
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + box.height * 0.75);
  await page.mouse.down();
  await page.mouse.move(x, box.y + box.height * 0.8, { steps: 4 });
  const date = await page
    .locator("[data-loupe-date]")
    .textContent({ timeout: 2000 })
    .catch(() => "");
  await page.mouse.up();
  await still();
  await page.waitForTimeout(400);
  const r1 = await shown();
  const inView = await page.evaluate((id) => {
    const r = document.querySelector(`[data-event-id="${id}"]`)?.getBoundingClientRect();
    return !!r && r.bottom > 0 && r.top < innerHeight;
  }, r1.row);
  check(
    "R a drag states the date beside the loupe",
    /\d{4}|\d{1,2} [A-Z][a-z]{2}/.test(date ?? ""),
    JSON.stringify(date),
  );
  check(
    "R a press chooses an older event: the list brings its row into view and the pane shows it",
    r1.row != null && r1.row !== r0.row && r1.pane !== r0.pane && inView,
    `${JSON.stringify(r0)} → ${JSON.stringify(r1)}, in view ${inView}`,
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
