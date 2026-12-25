// A holder figure over two days old states its census's date where it stands
// (lib/vaults/census-age.ts, components/vaults/census-as-of.tsx).
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

registerAppResolver();
const { censusAsOf, censusDays, CENSUS_OLD_MS } = await import("../../lib/vaults/census-age.ts");
const NOW = Date.parse("2026-12-25T13:00:00Z");

test("a date only past two days, with its year where it is not this one's", () => {
  assert.equal(censusAsOf("2026-12-14T15:20:00.000Z", NOW), "as of 14 Dec");
  assert.equal(censusAsOf("2025-12-14T15:20:00.000Z", NOW), "as of 14 Dec 2025");
  assert.equal(censusAsOf(new Date(NOW - CENSUS_OLD_MS).toISOString(), NOW), null, "two days to the second");
  assert.equal(censusAsOf(new Date(NOW - CENSUS_OLD_MS - 1000).toISOString(), NOW), "as of 23 Dec");
  for (const none of [null, undefined, "", "not a date"]) assert.equal(censusAsOf(none, NOW), null);
});

test("a set of censuses gives its day, or its first and last", () => {
  const at = (...days) => days.map((d) => ({ loadedAt: d }));
  assert.equal(censusDays(at("2026-12-14T15:20:00Z", "2026-12-14T09:00:00Z")), "14 Dec 2026");
  assert.equal(censusDays(at("2026-12-14T15:20:00Z", "2026-11-09T09:00:00Z")), "9 Nov 2026 to 14 Dec 2026");
  assert.equal(censusDays(at(undefined, "2026-12-14T15:20:00Z")), "14 Dec 2026");
  assert.equal(censusDays(at(undefined)), null);
  assert.equal(censusDays([]), null);
});

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("census-age.dom.tsx"),
  stylesheet(["../components/vaults/*.tsx", "../components/shared/**/*.tsx", "../lib/shared/ui-grammar.ts"]),
]);
after(() => browser?.close());

for (const width of [1440, 390])
  test(
    `${width}px: the old census's vault gives its date in the table and on the card, today's gives none`,
    { skip: browser ? false : "Chromium did not start" },
    async () => {
      const now = Date.now();
      const old = new Date(now - 11 * 86_400_000).toISOString();
      const words = censusAsOf(old, now);
      const dates = JSON.stringify([old, new Date(now).toISOString(), null]);
      const html = shell(css).replace("<body>", `<body><script>window.dates = ${dates}</script>`);
      const { ctx, page } = await openPage(browser, { html, js, viewport: { width, height: 900 } });
      await page.locator("[data-census-as-of]").first().waitFor({ state: "attached" });
      const cells = await page.locator('[data-col="holders"]').allInnerTexts();
      const holders = cells.map((t) => t.replace(/\s+/g, " ").trim()).filter((t) => /\d/.test(t));
      assert.deepEqual(
        holders.map((t) => t.replace(/^Holders /i, "")),
        [`455 ${words}`, "454", "453"],
      );
      const cards = await page.locator("[data-card]").allInnerTexts();
      assert.deepEqual(
        cards.map((t) => t.trim()),
        [`455 open ${words}`, "454 open", "453 open"],
      );
      const day = (at) => censusDays([{ loadedAt: at }]);
      assert.deepEqual(await page.locator("[data-held]").allInnerTexts(), [
        `1,234 addresses have held a share; 455 hold one at the census of ${day(old)}.`,
        `1,234 addresses have held a share; 454 hold one at the census of ${day(new Date(now).toISOString())}.`,
        "1,234 addresses have held a share; 453 hold one at the last census.",
      ]);
      const line = (await page.locator("[data-census-days]").innerText()).trim();
      assert.equal(line, `(${censusDays([{ loadedAt: old }, { loadedAt: new Date(now).toISOString() }])})`);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/census-age-${width}.png` });
      await ctx.close();
    },
  );

// The compare page, the 30-day strip and the wallet's cards, each with a date
// this year and one of an earlier year, the longest form.
const VIEWS = { compare: 4, strip: 0, wallet: 2 };
for (const [view, notes] of Object.entries(VIEWS))
  for (const width of [1440, 390])
    test(
      `${width}px, ${view}: the dates stay inside the page, each on one line`,
      { skip: browser ? false : "Chromium did not start" },
      async () => {
        const old = [11, 400].map((d) => new Date(Date.now() - d * 86_400_000).toISOString());
        const html = shell(css).replace(
          "<body>",
          `<body><script>window.dates = ${JSON.stringify(old)}; window.view = "${view}"</script>`,
        );
        const { ctx, page } = await openPage(browser, { html, js, viewport: { width, height: 900 } });
        if (notes) await page.locator("[data-census-as-of]").first().waitFor({ state: "attached" });
        const said = await page.locator("main").innerText();
        for (const at of old) {
          const words = view === "strip" ? `census of ${censusDays([{ loadedAt: at }])}` : censusAsOf(at, Date.now());
          if (view === "wallet") assert.ok(said.includes(`· ${words}`), said);
          assert.ok(said.includes(words), `${words} in: ${said}`);
        }
        const drawn = await page.locator("[data-census-as-of]:visible").evaluateAll((els) =>
          els.map((e) => {
            return {
              lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)),
              right: e.getBoundingClientRect().right,
            };
          }),
        );
        assert.equal(drawn.length, notes);
        for (const d of drawn) assert.ok(d.lines === 1 && d.right <= width, JSON.stringify(d));
        assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= width, "no sideways scroll");
        if (process.env.SHOTS)
          await page.screenshot({ path: `${process.env.SHOTS}/census-${view}-${width}.png`, fullPage: true });
        await ctx.close();
      },
    );
