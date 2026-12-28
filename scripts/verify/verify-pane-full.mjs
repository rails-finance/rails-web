// verify-pane-full.mjs: the side panel's full-screen button on one sample page
// of each kind that draws the panel (components/shared/pane-full.tsx).
//
//   a. at 1440px the button fills the window with the panel; the event, the
//      tab and the page's place stand as they were, and nothing runs past the
//      window's side on any tab;
//   b. a step in it moves to another event and leaves it open;
//   c. Escape and the browser's Back close it on the same address, and the
//      focus goes back to the button;
//   d. under 1024px there is no button.
//
// Saved data alone: a request to /api/ or another origin is stopped, and fails.
// Two are stopped and pass: the development server's analytics script, and the
// Map tab's layer, which the tab asks for when it is opened.
//
// Run:  BASE=http://localhost:3011 node scripts/verify/verify-pane-full.mjs
//       PAGES=/ethereum/…?fixture=sample,… for those pages alone; JOBS=4.

import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
/** A page's address with its ids masked, so each kind is opened once. */
const kindOf = (url) =>
  url
    .split("?")[0]
    .split("/")
    .map((part) => (/^(0x)?[0-9a-f]{6,}|^\d+$|-\d+$/i.test(part) ? "*" : part))
    .join("/");
/** The fixture gate's table of sample pages (verify-fixture-no-live-reads.ts). */
const listed = () => {
  const urls = execFileSync(
    path.join(ROOT, "node_modules/.bin/tsx"),
    ["scripts/verify/verify-fixture-no-live-reads.ts"],
    {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, DRY: "1", FIXTURES: "", NODE_OPTIONS: "--conditions=react-server" },
    },
  )
    .split("\n")
    .map((l) => l.split(" ")[1])
    .filter((u) => u?.startsWith("/") && !/\/(map|dev|event|assets|wallet)(\/|\?|$)|view=first/.test(u));
  return [...new Map(urls.toReversed().map((u) => [kindOf(u), u])).values()].toReversed();
};
const PAGES = process.env.PAGES ? process.env.PAGES.split(",") : listed();
const BUTTON = "[data-pane-full-button]";

let passed = 0;
let failed = 0;
const drawn = [];
const check = (what, ok, detail = "") => {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL  ${what}${detail ? `: ${detail}` : ""}`);
  }
};

/** What the panel stands on, and what holds the focus. */
const read = () => ({
  full: document.querySelector("[data-pane-full]") != null,
  card: document.querySelector("[data-pane-selected]")?.getAttribute("data-pane-card") ?? null,
  tab: document.querySelector("[data-event-pane]")?.getAttribute("data-event-pane") ?? null,
  y: Math.round(window.scrollY),
  url: window.location.pathname + window.location.search,
  onButton: document.activeElement?.matches("[data-pane-full-button]") ?? false,
});
/** Whether the panel covers the window, and what runs past its card's side. */
const fits = () => {
  const r = document.querySelector("[data-pane-full]").getBoundingClientRect();
  const card = document.querySelector("[data-swipe-card]:not([inert])");
  return {
    covers: r.left <= 0 && r.top <= 0 && r.right >= document.documentElement.clientWidth && r.bottom >= innerHeight,
    past: card.scrollWidth - card.clientWidth,
  };
};

const browser = await chromium.launch();
async function readPage(url) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const live = [];
  await ctx.route("**/*", (route) => {
    const to = new URL(route.request().url());
    const own = to.origin === new URL(BASE).origin || !to.protocol.startsWith("http");
    if (own && !to.pathname.startsWith("/api/")) return route.fallback();
    if (to.host !== "va.vercel-scripts.com" && !to.pathname.endsWith("/map-layer"))
      live.push(`${to.origin === new URL(BASE).origin ? "" : to.host}${to.pathname}`);
    return route.abort();
  });
  const page = await ctx.newPage();
  const settle = (ms = 400) => page.waitForTimeout(ms);
  try {
    const res = await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 120000 });
    if ((res?.status() ?? 0) >= 400) return check(url, false, `answered ${res.status()}`);
    const has = await page
      .locator("[data-pane-base]")
      .waitFor({ state: "attached", timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    if (!has) return;
    drawn.push(url);
    await settle(2500);
    const button = page.locator(BUTTON);
    check(`a. ${url}: one button`, (await button.count()) === 1 && (await button.isVisible()));
    // A row's own control, as the Tab key reaches it.
    const rows = page.locator('[data-spine-list] [data-pane-card]:visible [data-row-control][role="button"]:visible');
    if ((await rows.count()) > 1) {
      await rows.nth(1).focus();
      await page.keyboard.press("Enter");
      await settle(900);
      check(`a. ${url}: an event is chosen`, (await page.evaluate(read)).card != null);
    }
    // The press scrolls to a button below the window, so that comes first.
    await button.scrollIntoViewIfNeeded();
    await settle();
    let was = await page.evaluate(read);
    const same = async (what, focus) => {
      const now = await page.evaluate(read);
      check(
        `${what}: the event, tab and address stand`,
        now.card === was.card && now.tab === was.tab && now.url === was.url,
        JSON.stringify([was, now]),
      );
      check(`${what}: the page's place stands`, Math.abs(now.y - was.y) <= 1, `${was.y} to ${now.y}`);
      if (focus) check(`${what}: the focus is on the button`, now.onButton);
      return now.full;
    };

    await button.click();
    await settle();
    check(`a. ${url}: opens`, await same(`a. ${url}, open`, true));
    const tabs = await page.locator("[data-pane-full] [data-pane-base] [role=tab]").all();
    for (const tab of tabs) {
      await tab.click();
      await settle(500);
      const { covers, past } = await page.evaluate(fits);
      const word = (await tab.textContent())?.trim();
      check(`a. ${url}, ${word}: covers the window`, covers);
      check(`a. ${url}, ${word}: nothing past the side`, past <= 1, `${past}px`);
    }
    // Back to the tab it opened on.
    await page.evaluate((key) => document.querySelector(`#event-pane-tab-${key}`)?.click(), was.tab);
    await settle(500);
    // A press on a tab can name it in the address, in full screen or out of it.
    was = { ...was, url: (await page.evaluate(read)).url };
    await page.keyboard.press("Escape");
    await settle();
    check(`c. ${url}: Escape closes it`, !(await same(`c. ${url}, Escape`, true)));

    await button.click();
    await settle();
    await page.goBack();
    await settle();
    check(`c. ${url}: Back closes it`, !(await same(`c. ${url}, Back`, true)));

    await button.click();
    await settle();
    const steps = page.locator('[data-pane-full] [data-pane-slot="place"] button:not([aria-disabled="true"])');
    if (await steps.count()) {
      await steps.first().click();
      await settle(900);
      const now = await page.evaluate(read);
      check(
        `b. ${url}: a step moves on, and leaves it open`,
        now.full && now.card !== was.card,
        JSON.stringify([was.card, now]),
      );
    }
    await button.click();
    await settle();
    check(`b. ${url}: the button closes it`, !(await page.evaluate(read)).full);

    await page.setViewportSize({ width: 1000, height: 900 });
    await settle();
    check(`d. ${url}: no button under 1024px`, !(await button.isVisible().catch(() => false)));
    check(`${url}: no live read`, live.length === 0, [...new Set(live)].join(", "));
  } catch (e) {
    check(url, false, String(e).split("\n")[0]);
  } finally {
    await ctx.close();
  }
}

const jobs = [...PAGES];
await Promise.all(
  Array.from({ length: Number(process.env.JOBS ?? 4) }, async () => {
    for (let u = jobs.shift(); u; u = jobs.shift()) await readPage(u);
  }),
);
await browser.close();
check("a sample page drew the panel", drawn.length > 0);
console.log(`${drawn.length} of ${PAGES.length} sample pages draw the panel; these do not:`);
console.log(PAGES.filter((u) => !drawn.includes(u)).join("\n"));
console.log(failed ? `${failed} CHECK(S) FAILED, ${passed} passed` : `ALL CHECKS PASS (${passed})`);
process.exit(failed ? 1 : 0);
