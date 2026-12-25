// The price chart under Figures' Risk and limits, beside the timeline
// (rails-ops reference/lifetime-price-chart.md).
// ---------------------------------------------------------------------------
// On a saved position of each family with a Risk place, and on the saved
// positions with a gap in their prices, at 1280: the place holds a chart with
// a line on at least two days, with today's figure on its scale or why there is
// none in its heading, or a sentence that says why there is no line. A place with neither is a failure,
// and so is a family whose Risk place has gone.
//
// Every page is a fixture, so nothing is read live.
//
// Run:  BASE=http://localhost:3011 node scripts/verify/verify-risk-chart.mjs
//       ONLY=fluid,morpho  the families whose folder names match

import { readFileSync, readdirSync } from "node:fs";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { figureTabWords, openFigureTab, openPaneTab } from "./lib/event-pane.mjs";

const DIR = new URL("../fixtures/", import.meta.url);
/** Each family's fixture folder and the path of a position in it. */
const FAMILIES = {
  "aave-v3-position-page": (f) => `aave-v3/${f.wallet}?market=${f.market}&`,
  "aave-v4-position-page": (f) => `aave-v4/spoke/${f.spoke.toLowerCase()}/${f.wallet}?`,
  "alchemix-position-page": (f) => `alchemix/${f.lineKey}/${f.tokenId}?`,
  "compound-v2-position-page": (f) => `compound-v2/${f.wallet}?`,
  "compound-v3-position-page": (f) => `compound-v3/${f.market}/${f.wallet}?`,
  "dolomite-position-page": (f) => `dolomite/${f.owner}/${f.accountNumber}?`,
  "fluid-position-page": (f) => `fluid/${f.nft}?`,
  "frankencoin-position-page": (f) => `frankencoin/${f.contract}?`,
  "fx-position-page": (f) => `fx/${f.slug}?`,
  "lido-lend-position-page": (f) => `lido-lend/${f.positionId}?`,
  "liquity-fork-trove-page": (f, name) => `${name.split("-")[0]}/${f.collateralType}/${f.troveId}?`,
  "liquity-v1-trove-page": (f) => `liquity-v1/${f.wallet}?`,
  "liquity-v2-trove-page": (f) => `liquity-v2/trove/${f.collateralType}/${f.troveId}?`,
  "llamalend-position-page": (f) => `llamalend/${f.controller}/${f.user}?`,
  "makerdao-position-page": (f) => `makerdao/${f.vault}?`,
  "moonwell-position-page": (f) => `moonwell/${f.wallet}?`,
  "morpho-position-page": (f) => `morpho/${f.positionId}?`,
  "spark-position-page": (f) => `spark/${f.wallet}?`,
};
/** Beside each family's sample: a first borrow, or prices with a gap. */
const GAPS = new Set(["first-borrow", "no-price", "unpriced"]);
const ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean);

const results = [];
const check = (ok, words) => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${words}`);
};

const readPlace = () => {
  const place = document.querySelector("[data-event-pane] [data-pane-slot=risk]");
  if (!place) return null;
  const hooks = place.querySelector("[data-price-line]");
  const steps = place.querySelector("[data-flow-lw-hooks]")?.outerHTML ?? "";
  const days = [hooks?.dataset.priceObserved, hooks?.dataset.priceCarried]
    .flatMap((d) => (d ? d.split(",") : []))
    .filter(Boolean);
  return {
    days: new Set(days).size,
    grain: hooks?.dataset.priceGrain ?? null,
    chart: steps !== "",
    label: place.querySelector("[data-flow-scale-label=price]")?.textContent.trim() ?? "",
    /** Why the cursor's day has no figure, in the chart's heading. */
    none: place.querySelector("[data-price-lines] [data-price-none]")?.textContent.trim() ?? "",
    words: place.querySelector("[data-price-in-words] p")?.textContent.trim() ?? "",
    text: place.textContent.replace(/\s+/g, " ").trim().slice(0, 140),
  };
};

const browser = await chromium.launch();
try {
  for (const [folder, pathOf] of Object.entries(FAMILIES)) {
    if (ONLY.length && !ONLY.some((o) => folder.includes(o))) continue;
    const names = readdirSync(new URL(`${folder}/`, DIR))
      .map((f) => f.replace(".json", ""))
      .filter((n) => n === "sample" || n.endsWith("-sample") || GAPS.has(n));
    for (const name of names) {
      const file = JSON.parse(readFileSync(new URL(`${folder}/${name}.json`, DIR), "utf8"));
      const path = `/ethereum/${pathOf(file, name)}fixture=${name.replace(/^(asymmetry|ebisu)-/, "")}`.replace(
        /0x[0-9A-Fa-f]+/g,
        (a) => a.toLowerCase(),
      );
      const at = `${folder.replace(/-(position|trove)-page$/, "")} ${name}`;
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      try {
        await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
        await openPaneTab(page, "figures");
        if (!(await openFigureTab(page, "risk"))) {
          check(false, `${at}: no Risk and limits tab (${(await figureTabWords(page))?.join(", ") ?? "no tabs"})`);
          await page.close();
          continue;
        }
        await page
          .waitForFunction(
            () =>
              document.querySelector(
                "[data-pane-slot=risk] :is([data-price-line], [data-price-in-words], [data-pane-charts])",
              ),
            null,
            { timeout: 20_000 },
          )
          .catch(() => {});
        await page.waitForTimeout(1_000);
        const got = await page.evaluate(readPlace);
        const drawn = got?.chart && (got.days > 1 || got.grain === "event") && (got.label || got.none);
        const said = !got?.chart && /no line to draw/.test(got?.words ?? "");
        check(
          !!(drawn || said),
          `${at}: ${drawn ? `a line over ${got.days} days, ${got.label || got.none}` : said ? `in words, "${got.words}"` : `neither a line nor a reason: ${JSON.stringify(got)}`}`,
        );
      } catch (e) {
        check(false, `${at}: ${e.message.split("\n")[0]}`);
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
}
const failed = results.filter((ok) => !ok).length;
if (results.length === 0) {
  console.log(`INCOMPLETE no family matches ONLY=${ONLY.join()}`);
  process.exit(2);
}
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
