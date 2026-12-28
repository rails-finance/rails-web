// verify-pane-reach.mjs: everything pressable in the side panel's open card
// can be reached clear of the panel's tabs and foot, which stay at the bottom
// of the window while the page's top is in view.
//
//   a. at the page's top, the card's focusable parts taken in turn (the Tab
//      key's focus): each stands clear of the tabs, the foot and the strip;
//   b. once the panel stands under the strip, its card ends over the tabs, and
//      each pressable part, the receipts' boxes included, takes a press where
//      it is drawn.
//
// Each sample page that draws the panel, every tab and every Figures tab, at
// 1440×900 and 1280×720.
//
// Run:  BASE=http://localhost:3011 node scripts/verify/verify-pane-reach.mjs
//       PAGES=/ethereum/…?fixture=sample,… for those pages alone; JOBS=4.

import { execFileSync } from "node:child_process";
import path from "node:path";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SIZES = [
  [1440, 900],
  [1280, 720],
];
/** The fixture gate's table of sample pages (verify-fixture-no-live-reads.ts). */
const listed = () =>
  execFileSync(path.join(ROOT, "node_modules/.bin/tsx"), ["scripts/verify/verify-fixture-no-live-reads.ts"], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, DRY: "1", FIXTURES: "", NODE_OPTIONS: "--conditions=react-server" },
  })
    .split("\n")
    .map((l) => l.split(" ")[1])
    // The overview alone (`view=first`) and the maps draw no panel.
    .filter((u) => u?.startsWith("/") && !/\/(map|dev)(\/|\?|$)|view=first/.test(u));
const PAGES = process.env.PAGES ? process.env.PAGES.split(",") : listed();

/** Reads the open card. `focus` takes each part the Tab key reaches in turn. */
function readCard(focus) {
  const card = document.querySelector("[data-swipe-card]:not([inert])");
  const name = (el) =>
    (el.getAttribute("aria-label") || el.textContent || el.className || el.tagName).trim().slice(0, 40);
  const over = [];
  const parts = [
    ...card.querySelectorAll(
      'a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])' + (focus ? "" : ", .prov-locate-box"),
    ),
  ];
  let read = 0;
  for (const el of parts) {
    const box = () => [...el.getClientRects()].find((r) => r.width > 1 && r.height > 1);
    if (!box() || getComputedStyle(el).visibility === "hidden") continue;
    if (focus) {
      el.focus({ focusVisible: true });
      if (document.activeElement !== el) continue;
    } else el.scrollIntoView({ block: "nearest", behavior: "instant" });
    const r = box();
    read++;
    // What covers its middle, where that is the panel's own tabs or foot, or the strip.
    const x = r.left + r.width / 2;
    const y = r.top + Math.min(r.height, 80) / 2;
    const at = document.elementFromPoint(x, y);
    const cover = at?.closest("[data-pane-base], [data-pane-strip]");
    if (cover || y > innerHeight) over.push(`${name(el)} at ${Math.round(x)}, ${Math.round(y)}`);
  }
  if (focus) document.activeElement?.blur();
  const base = document.querySelector("[data-pane-base]").getBoundingClientRect();
  return { read, over, gap: Math.round(base.top - card.getBoundingClientRect().bottom) };
}

let passed = 0;
let failed = 0;
const drawn = new Set();
const check = (what, ok, detail = "") => {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL  ${what}${detail ? `: ${detail}` : ""}`);
  }
};

const browser = await chromium.launch();
async function readPage(url, [width, height]) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
  await ctx.addInitScript(() => localStorage.setItem("rails-prov-inspector", "1"));
  const page = await ctx.newPage();
  const at = `${url} @${width}×${height}`;
  try {
    const res = await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 120000 });
    if ((res?.status() ?? 0) >= 400) return check(at, false, `answered ${res.status()}`);
    const has = await page
      .locator("[data-pane-base]")
      .waitFor({ state: "attached", timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    if (!has) return;
    drawn.add(url);
    await page.waitForTimeout(2500);
    const top = () => page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    // Counted over the page: a tab may hold nothing to press (a map with no point chosen).
    const read = { focus: 0, press: 0 };
    const both = async (tab) => {
      await top();
      await page.waitForTimeout(150);
      const keyed = await page.evaluate(readCard, true);
      read.focus += keyed.read;
      check(`a. ${at}, ${tab}: focus clear of the tabs and the foot`, !keyed.over.length, keyed.over.join("; "));
      // Until the panel's foot is in view, and still is once the page has settled.
      for (let n = 0; n < 6; n++) {
        const moved = await page.evaluate(() => {
          const over = () =>
            document.querySelector("[data-pane-base]").getBoundingClientRect().top <
            document.querySelector("[data-event-pane]").getBoundingClientRect().bottom;
          const was = over();
          for (let i = 0; i < 200 && over(); i++) window.scrollBy({ top: 20, behavior: "instant" });
          return was;
        });
        await page.waitForTimeout(250);
        if (!moved) break;
      }
      const pressed = await page.evaluate(readCard, false);
      read.press += pressed.read;
      check(`b. ${at}, ${tab}: the card ends over the tabs`, pressed.gap >= 0, `${pressed.gap}px`);
      check(`b. ${at}, ${tab}: each part takes its press`, !pressed.over.length, pressed.over.join("; "));
    };
    const tabs = await page.locator("[data-pane-base] [role=tab]").all();
    check(`${at}: the panel has tabs`, tabs.length > 0);
    for (const tab of tabs) {
      await tab.evaluate((el) => el.click());
      await page.waitForTimeout(700);
      const word = (await tab.textContent())?.trim();
      const chips = await page.locator('[data-swipe-card]:not([inert]) [id^="event-figures-tab-"]').all();
      if (!chips.length) await both(word);
      for (const chip of chips) {
        await chip.evaluate((el) => el.click());
        await page.waitForTimeout(300);
        await both(`${word}, ${(await chip.textContent())?.trim()}`);
      }
    }
    check(`a. ${at}: the cards hold parts that take focus`, read.focus > 0);
    check(`b. ${at}: the cards hold parts that take a press`, read.press > 0);
  } catch (e) {
    check(at, false, String(e).split("\n")[0]);
  } finally {
    await ctx.close();
  }
}

const jobs = PAGES.flatMap((u) => SIZES.map((s) => [u, s]));
await Promise.all(
  Array.from({ length: Number(process.env.JOBS ?? 4) }, async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) await readPage(...j);
  }),
);
await browser.close();
check("a sample page drew the panel", drawn.size > 0);
console.log(`${drawn.size} of ${PAGES.length} sample pages draw the panel`);
console.log(failed ? `${failed} CHECK(S) FAILED, ${passed} passed` : `ALL CHECKS PASS (${passed})`);
process.exit(failed ? 1 : 0);
