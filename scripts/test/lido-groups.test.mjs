// Like transfers back to back are one row on a Lido wallet's timeline: eight
// groups on the saved page, each with a sheet that adds up and counts a
// transaction once. Every event is reached by scrolling, grouped or not.
// Run: npm test
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/lido-groups.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);

/** A printed exact figure in wei, signed as its text is. */
const wei = (value, text = "") => {
  const [whole, part = ""] = value.replace(/[,+\u2212-]/g, "").split(".");
  const n = BigInt(whole + part.padEnd(18, "0"));
  return text.startsWith("\u2212") ? -n : n;
};
const size = (n) => (n < 0n ? -n : n);

test("197 transfers are 72 rows, eight of them groups", () => {
  assert.equal(got.listed, 197);
  assert.equal(got.drawn, 72);
  assert.deepEqual(
    got.groups.map((g) => `${g.count} ${g.token} ${g.kind} in ${g.txs}`),
    [
      "10 steth queued in 2",
      "60 steth queued in 1",
      "14 steth queued in 1",
      "5 steth queued in 1",
      "20 steth queued in 1",
      "5 wsteth sent in 5",
      "13 steth queued in 2",
      "6 steth staked in 6",
    ],
  );
});

test("four withdrawal requests stay rows, and an older event past the gap joins no group", () => {
  assert.equal(got.four, 4);
  assert.deepEqual(got.older, [6, 1]);
});

test("each group's sheet adds up, a transaction counted once", () => {
  for (const g of got.groups) {
    const what = `${g.count} ${g.token} ${g.kind}`;
    assert.ok(g.sheet, `${what} has a sheet`);
    // The stake is in ETH: stETH as it stands, wstETH by its worth.
    const rows = g.sheet.rows.filter((r) => r.symbol !== "wstETH");
    const moved = rows.filter((r) => r.key !== "group-interest").reduce((t, r) => t + wei(r.value, r.text), 0n);
    assert.equal(
      moved,
      g.moved.reduce((t, x) => t + BigInt(x), 0n),
      `${what} moved`,
    );
    const start = g.sheet.before ? wei(g.sheet.before) : 0n;
    const end = start + rows.reduce((t, r) => t + wei(r.value, r.text), 0n);
    // What stake-after.ts allows for rounding, a row.
    assert.ok(size(end - wei(g.sheet.after)) <= 10n * BigInt(g.count + 1), `${what}: ${end}, ${g.sheet.after}`);
  }
  const sixty = got.groups.find((g) => g.count === 60).sheet;
  assert.equal(sixty.rows.find((r) => r.symbol === "stETH").text, "\u221260,000");
});

test("a group's worth says how many transfers it leaves out", () => {
  assert.match(got.worth.label, /, 1 transfer left out$/);
  const sum = got.rated.reduce((t, x) => t + BigInt(x), 0n);
  assert.equal(size(wei(got.worth.value)), sum);
});

test("a wstETH group's worth is named as on an event's sheet, under what its token did", () => {
  const { sent, received, unrated, noneRated } = got.named;
  const names = (g) => g.rows.map(([label]) => label);
  assert.deepEqual(names(sent), ["Sent", "Worth in ETH"]);
  assert.deepEqual(names(received), ["Received", "Worth in ETH"]);
  assert.deepEqual(names(unrated), ["Sent", "Worth in ETH, 1 transfer left out"]);
  assert.deepEqual(names(noneRated), ["Sent", "Worth in ETH"]);
  assert.deepEqual(
    sent.rows.map(([, amount]) => amount),
    ["\u2212111,302 wstETH", "\u2212126,359 ETH"],
  );
  for (const g of [sent, received, unrated, noneRated])
    assert.match(g.rows[1][2], /^Worth in ETH across this group\. /);
  // The sheet's copy prints the names it draws.
  for (const g of [sent, received, unrated, noneRated])
    for (const [label] of g.rows)
      assert.equal(g.copy.filter((line) => line.startsWith(`- **${label}:** `)).length, 1, label);
  // A stETH group moves the stake's ETH one for one, and has the one row.
  for (const g of got.groups.filter((x) => x.token === "steth"))
    assert.deepEqual(
      g.sheet.rows.map((r) => r.label),
      ["Interest across these events", g.kind === "queued" ? "Sent to the withdrawal queue" : "Staked"],
    );
});

test("a group's header says what its events' rows say, whichever way the token went", () => {
  assert.deepEqual(
    got.heads.map((g) => [g.kind, g.verb]),
    [
      ["staked", "Staked"],
      ["staked-wrapped", "Staked and wrapped"],
      ["wrapped", "Wrapped"],
      ["wrapped", "Wrapped"],
      ["unwrapped", "Unwrapped"],
      ["unwrapped", "Unwrapped"],
      ["received", "Received"],
      ["sent", "Sent"],
      ["queued", "Queued"],
    ],
  );
  for (const g of got.heads) {
    assert.ok(g.text.includes(`${g.verb} 111K`), `${g.kind}: ${g.text}`);
    if (g.kind !== "queued") assert.equal(g.verb, g.label);
    if (g.kind !== "received") assert.ok(!/received/i.test(g.text), `${g.kind}: ${g.text}`);
  }
});

const saved = JSON.parse(readFileSync(path.join(REPO, "scripts/fixtures/lido-history/position.json"), "utf8"));
const events = saved.history.rows.length;
/** The sixty requests of one transaction, twice over: a count of three figures. */
const hundred = structuredClone(saved);
{
  const { rows } = hundred.history;
  const sixty = Map.groupBy(rows, (r) => r.txHash)
    .values()
    .find((rs) => rs.length === 60);
  rows.splice(rows.indexOf(sixty[0]), 0, ...sixty.map((r) => ({ ...r, logIndex: r.logIndex + 10_000 })));
}
/** The page in the app's column (page-shell.tsx), whose margins a phone's rows stand in. */
const inColumn = (html) =>
  html.replace('<div id="root">', '<main class="relative mx-auto w-full max-w-7xl px-4 md:px-6"><div id="root">');

/** What WebKit reports as the settings under the strip open and close: the part
 *  (strip-part.tsx) starts its height's motion as its size is read, so the
 *  strip's size is read a frame later. Lido's rows have no part in it. */
const RESIZE_NOTICE = "ResizeObserver loop completed with undelivered notifications.";

for (const engine of ["chromium", "webkit"]) {
  const browser = await launch(engine);
  after(() => browser?.close());
  const js = browser && (await bundle("lido-groups.dom.tsx"));
  const css = browser && (await stylesheet(["../components", "../lib", "../app"]));
  const opts = { skip: browser ? false : `${engine} did not start` };

  /** The page, its count of rows and what is in the window. */
  const open = async (width, height, read = saved) => {
    // Playwright's WebKit can close as a second page opens in it: each test starts a browser.
    const own = await launch(engine);
    after(() => own.close());
    const { page } = await openPage(own, { html: inColumn(shell(css)), js, viewport: { width, height } });
    page.setDefaultTimeout(20_000);
    const errors = [];
    page.on("pageerror", (e) => e.message !== RESIZE_NOTICE && errors.push(e.message));
    await page.evaluate((x) => window.probe.mount(x), read);
    await page.locator("[data-spine-list] [data-event-id]").first().waitFor({ state: "attached" });
    /** The event numbers in the window, a group's by the range its row is named with. */
    const seen = () =>
      page.evaluate(
        (ids) => {
          const out = [];
          const shown = (el) => {
            const b = el.getBoundingClientRect();
            return b.height > 0 && b.bottom > 0 && b.top < innerHeight;
          };
          const list = document.querySelector("[data-spine-list]");
          for (const g of list.querySelectorAll("[data-group-frame]")) {
            const name = g.querySelector('[role="button"][aria-label*="#"]')?.getAttribute("aria-label");
            const at = /#(\d+)\u2013(\d+)/.exec(name ?? "");
            if (at && shown(g)) for (let n = +at[1]; n <= +at[2]; n++) out.push(n);
          }
          for (const e of list.querySelectorAll("[data-event-id]"))
            if (shown(e) && !e.closest("[data-group-frame]")) out.push(ids.length - ids.indexOf(e.dataset.eventId));
          const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
          return { out, end, groups: [...list.querySelectorAll("[data-group-frame]")].filter(shown).length };
        },
        saved.history.rows.map((r) => `${r.token}-${r.block}-${r.txIndex}-${r.logIndex}`),
      );
    /** Every event a reader's scroll to the page's end brings into the window. */
    const scrolled = async () => {
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(300);
      await page.mouse.move(Math.min(width - 40, 300), height / 2);
      const all = new Set();
      for (let still = 0, k = 0; still < 3 && k < 600; k++) {
        const now = await seen();
        now.out.forEach((n) => all.add(n));
        still = now.end ? still + 1 : 0;
        await page.mouse.wheel(0, Math.round(height * 0.6));
        await page.waitForTimeout(100);
      }
      return [...all].sort((a, b) => a - b);
    };
    const count = () =>
      page.evaluate(() => {
        const list = document.querySelector("[data-spine-list]");
        const stood = [...list.querySelectorAll("[data-row-stand-of]")].reduce((t, e) => t + +e.dataset.rowStandOf, 0);
        const groups = list.querySelectorAll("[data-group-frame]").length;
        const rows = [...list.querySelectorAll("[data-event-id]")].filter((e) => !e.closest("[data-group-frame]"));
        return stood + groups + new Set(rows.map((e) => e.dataset.eventId)).size;
      });
    /** The rows held, once they are `n`: the newest 50 are drawn first and the rest while the page is idle. */
    const counted = async (n) => {
      for (let k = 0; k < 100 && (await count()) !== n; k++) await page.waitForTimeout(100);
      return count();
    };
    return { own, page, errors, scrolled, counted };
  };
  const whole = Array.from({ length: events }, (_, i) => i + 1);

  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ])
    test(`${engine}, ${width}: every event is reached, grouped and with the switch off`, opts, async () => {
      const { own, page, errors, scrolled, counted } = await open(width, height);
      assert.equal(await counted(72), 72);
      assert.deepEqual(await scrolled(), whole);
      await page.evaluate(() => scrollTo(0, 0));
      await page.getByRole("button", { name: /^Timeline settings/ }).dispatchEvent("click");
      const group = page.getByRole("switch", { name: "Group like events" });
      assert.equal(await group.getAttribute("aria-checked"), "true");
      await group.click();
      await page.getByRole("button", { name: /^Timeline settings/ }).dispatchEvent("click");
      assert.equal(await counted(events), events);
      assert.equal(await page.locator("[data-spine-list] [data-group-frame]").count(), 0);
      assert.deepEqual(await scrolled(), whole);
      assert.deepEqual(errors, []);
      await own.close();
    });

  for (const width of [390, 360, 320])
    test(`${engine}, ${width}: a group's name is whole and in its row`, opts, async () => {
      const { own, page, errors, counted } = await open(width, 844, hundred);
      assert.equal(await counted(72), 72);
      const names = await page.evaluate(() =>
        [...document.querySelectorAll("[data-spine-list] [data-group-frame]")].map((g) => {
          const title = g.querySelector("[data-pane-title]");
          const words = document.createRange();
          words.selectNodeContents(title);
          const w = words.getBoundingClientRect();
          const row = g.getBoundingClientRect();
          return {
            text: title.innerText.trim(),
            within: w.left >= row.left && w.right <= row.right && w.top >= row.top && w.bottom <= row.bottom,
            cut: title.scrollWidth > title.clientWidth || getComputedStyle(title).overflow !== "visible",
          };
        }),
      );
      assert.equal(names.length, 8);
      assert.ok(
        names.some((n) => n.text === "120 withdrawal requests"),
        JSON.stringify(names),
      );
      assert.deepEqual(
        names.filter((n) => !n.within || n.cut),
        [],
      );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll");
      assert.deepEqual(errors, []);
      await own.close();
    });
}
