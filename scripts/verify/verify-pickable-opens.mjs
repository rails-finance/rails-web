// With the inspector on, every figure a page marks as pickable opens its
// receipt when pressed (ui-jobs 1316): each family's saved pages, in Chromium
// and WebKit, by touch at a phone's width and by mouse on a desktop, on every
// tab, and on a phone in the event view too. No server and no reads: the pages
// are drawn from fixtures (scripts/test/saved-pages.mjs).
//
// Each press is a tap or click at the figure's place, as a reader's is:
// Playwright's own `tap` and `click` refuse a figure whose first box is its
// hidden label.
//
// node scripts/verify/verify-pickable-opens.mjs [chromium|webkit] [phone|desktop] [family]
// Run in its four parts, a browser by a device each; with no words, all four.
//
// It runs in a round's gate, once on the final head, when the round touches the
// event sheet, the panes or the receipts. Its four parts take about 21 minutes
// one after another: Chromium 3.5 on a desktop and 6 on a phone, WebKit 5 and 7.
import { bundle, launch, openPage, shell, stylesheet } from "../test/dom-harness.mjs";
import { withTypeStripping } from "../lib/strip-types.mjs";

withTypeStripping(import.meta.url);
const { SAVED_PAGES } = await import("../test/saved-pages.mjs");

const RECEIPT = ".prov-inspect-pop";
const VIEW = '[data-event-view="open"]';
const DEVICES = {
  phone: { touch: true, viewport: { width: 390, height: 844 } },
  desktop: { touch: false, viewport: { width: 1440, height: 950 } },
};
const ENGINES = ["chromium", "webkit"];
const words = process.argv.slice(2);
const unknown = words.filter((w) => ![...ENGINES, ...Object.keys(DEVICES), ...Object.keys(SAVED_PAGES)].includes(w));
if (unknown.length) throw new Error(`no such browser, device or family: ${unknown.join(", ")}`);
/** Those named, or all where none is. */
const asked = (all) => (all.some((x) => words.includes(x)) ? all.filter((x) => words.includes(x)) : all);

const css = await stylesheet(["../components", "../app", "../lib"]);
const html = shell(css).replace("<head>", '<head><meta name="viewport" content="width=device-width">');
const bundles = {};

async function open(browser, device, family, name) {
  const { touch, viewport } = DEVICES[device];
  const js = await (bundles[family] ??= bundle(`${family}-export.dom.tsx`));
  const { ctx, page } = await openPage(browser, {
    ...{ html, js, viewport, hasTouch: touch },
    local: { "rails-prov-inspector": "1" },
  });
  page.setDefaultTimeout(10_000);
  await page.evaluate((x) => window.probe.mount(x), await SAVED_PAGES[family].served(name));
  await page.locator("[data-prov-pickable]").first().waitFor({ state: "attached" });
  // The charts are drawn once their library is in.
  await page.waitForTimeout(1200);
  const press = ([x, y]) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  return { ctx, page, press };
}

/** The next figure in reach not pressed yet, brought into view: its words, and
 *  the middle of its first box a finger could meet. */
const next = (page) =>
  page.evaluate(async () => {
    const view = document.querySelector('[data-event-view="open"]');
    const seen = (el) =>
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      !el.closest("[inert], [aria-hidden=true]") &&
      (!view || view.contains(el));
    const boxOf = (el) => [...el.getClientRects()].find((r) => r.width > 2 && r.height > 2);
    for (const el of document.querySelectorAll("[data-prov-pickable]:not([data-tried])")) {
      if (!seen(el) || !boxOf(el)) continue;
      el.setAttribute("data-tried", "");
      // Not centred across: that shifts the side panel's own cut-off box, which no reader can.
      el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      // Still for five frames: a page that is laying itself out moves the figure.
      let r;
      for (let still = 0, n = 0; still < 5 && n < 90; n++) {
        await new Promise((go) => requestAnimationFrame(go));
        const now = boxOf(el);
        still = now && r && now.left === r.left && now.top === r.top ? still + 1 : 0;
        r = now;
      }
      if (!r) continue;
      const at = [r.left + r.width / 2, r.top + r.height / 2];
      const on = document.elementFromPoint(...at);
      return {
        at,
        words: `${el.textContent.trim().slice(0, 40)} (${el.getAttribute("aria-label").slice(0, 60)})`,
        under: el.contains(on)
          ? null
          : on
            ? `${on.tagName} ${[...on.attributes].map((a) => `${a.name}=${a.value.slice(0, 40)}`).join(" ")}`
            : "outside the window",
      };
    }
    return null;
  });

/** Presses each figure in reach; the ones that opened nothing. */
async function pressAll(page, press, where) {
  const dead = [];
  let count = 0;
  for (let f; (f = await next(page)); count++) {
    await press(f.at);
    const opened = await page
      .locator(RECEIPT)
      .waitFor({ state: "attached", timeout: 800 })
      .then(
        () => true,
        () => false,
      );
    if (!opened) dead.push(`${where}: ${f.words}${f.under ? ` under ${f.under}` : ""}`);
    else {
      await page.keyboard.press("Escape");
      const shut = await page
        .locator(RECEIPT)
        .waitFor({ state: "detached", timeout: 1500 })
        .then(
          () => true,
          () => false,
        );
      if (shut) continue;
      dead.push(`${where}: ${f.words} opened, and Escape did not close it`);
      await page.locator(`${RECEIPT} button[aria-label="Close"]`).evaluate((b) => b.click());
    }
  }
  return { count, dead };
}

/** The names of the tabs in reach. */
const tabs = (page) =>
  page.evaluate(() => {
    const view = document.querySelector('[data-event-view="open"]') ?? document;
    return [...view.querySelectorAll('[role="tab"]')]
      .filter((t) => t.checkVisibility({ visibilityProperty: true }) && !t.closest("[inert]"))
      .map((t) => t.id)
      .filter(Boolean);
  });

async function sweep(page, press, where) {
  let { count, dead } = await pressAll(page, press, where);
  for (const id of await tabs(page)) {
    await page.evaluate((id) => document.getElementById(id)?.click(), id);
    await page.waitForTimeout(400);
    const more = await pressAll(page, press, `${where}, ${id.replace(/^.*-tab-/, "")}`);
    count += more.count;
    dead = [...dead, ...more.dead];
  }
  return { count, dead };
}

/** Opens the rows that open in place: a loan's deadline, a maturity, what has
 *  happened since the last event. They have no event view. */
async function openInPlace(page) {
  const opened = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("[data-note-shell]:not([data-pane-card]) [data-row-control]")].filter(
      (r) => r.checkVisibility() && r.getAttribute("aria-expanded") === "false",
    );
    rows.forEach((r) => r.click());
    return rows.length;
  });
  if (opened) await page.waitForTimeout(400);
  return opened;
}

/** The event view, opened from the page's first event: a press on a part of its
 *  row that is no figure and no other control, as those take their own presses. */
async function openView(page, press) {
  const { at, on } = await page.evaluate(async () => {
    const row = [...document.querySelectorAll("[data-pane-card] [data-row-control]")].find((r) => r.checkVisibility());
    if (!row) return {};
    row.scrollIntoView({ block: "center", behavior: "instant" });
    await new Promise((r) => setTimeout(r, 300));
    const box = row.getBoundingClientRect();
    const on = [];
    for (const y of [box.height - 6, box.height / 2, 6])
      for (const x of [0.5, 0.75, 0.25, 0.95]) {
        const at = [box.left + box.width * x, box.top + y];
        const el = document.elementFromPoint(...at);
        const own = el?.closest("[data-prov-pickable], a, button, [role=button]");
        if (el && (row.contains(el) || el.contains(row)) && (!own || own === row || own.contains(row))) return { at };
        on.push(own?.getAttribute("aria-label") ?? el?.tagName ?? "outside the window");
      }
    return { on };
  });
  if (!at)
    throw new Error(on ? `the first event's row is covered: ${on.join(", ")}` : "no event's row opens the event view");
  await press(at);
  await page
    .locator(VIEW)
    .waitFor({ timeout: 3000 })
    .catch(async (e) => {
      const under = await page.evaluate((p) => document.elementFromPoint(...p)?.outerHTML.slice(0, 300), at);
      throw new Error(
        `a press on the first event's row opened no event view; under it now: ${under}; ${e.message.split("\n")[0]}`,
      );
    });
  await page.waitForTimeout(1200);
}

let failed = 0;
const began = Date.now();
for (const engine of asked(ENGINES)) {
  const browser = await launch(engine);
  if (!browser) throw new Error(`${engine} did not start`);
  for (const device of asked(Object.keys(DEVICES)))
    for (const family of asked(Object.keys(SAVED_PAGES)))
      for (const name of SAVED_PAGES[family].pages) {
        const of = `${engine}, ${device}, ${family} ${name}`;
        const counts = [];
        const dead = [];
        const take = (got) => (counts.push(got.count), dead.push(...got.dead));
        let ctx;
        try {
          const it = await open(browser, device, family, name);
          ctx = it.ctx;
          await openInPlace(it.page);
          take(await sweep(it.page, it.press, "page"));
          if (!counts[0]) dead.push("the page marks no figure");
          if (device === "phone") {
            await openView(it.page, it.press);
            take(await sweep(it.page, it.press, "event view"));
            if (!counts[1]) dead.push("the event view marks no figure");
          }
        } catch (e) {
          dead.push(e.message.split("\n").slice(0, 3).join(" "));
        }
        await ctx?.close();
        console.log(`${dead.length ? "FAIL" : "ok  "} ${of}: ${counts.join(" + ")} pressed`);
        for (const d of dead) console.log(`       ${d}`);
        failed += dead.length ? 1 : 0;
      }
  await browser.close();
}
console.log(
  `${failed ? `${failed} FAILED` : "every figure pressed opened its receipt"} in ${Math.round((Date.now() - began) / 1000)}s`,
);
process.exit(failed ? 1 : 0);
