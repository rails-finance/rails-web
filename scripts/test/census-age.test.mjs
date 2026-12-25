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
      const line = (await page.locator("[data-census-days]").innerText()).trim();
      assert.equal(line, `(${censusDays([{ loadedAt: old }, { loadedAt: new Date(now).toISOString() }])})`);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/census-age-${width}.png` });
      await ctx.close();
    },
  );
