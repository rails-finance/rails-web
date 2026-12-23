// A third party's acts beside the owner's, on one live position's page.
// ----------------------------------------------------------------------------
// The Morpho fixture is run by another account, with a few events by the owner,
// so one page view holds both. Beside a pane a third party's row says who acted
// with its line's ink (`data-spine-dotted="party"`), and:
//   1. its flank keeps the amount that moved;
//   2. no row states one amount in its title and its flank at once;
//   3. the page also draws rows with no party ink, the owner's;
//   4. the overview says another account ran the position.
// The spine's own cases, a warning's ink among them, are drawn without a
// server in scripts/test/spine-third-party.test.mjs.
//
//   node scripts/verify/verify-external-spine.mjs       (dev.rails.finance unless BASE is set)
//   SPINE_FIXTURE=/ethereum/morpho/<position> …         (another position)

import { chromium } from "./lib/browser.mjs";
import { standsPane, ungroupBesidePane } from "./lib/event-pane.mjs";
import { BASE } from "./lib/host.mjs";

const FIXTURE =
  process.env.SPINE_FIXTURE ??
  "/ethereum/morpho/85ab69d50add7daa0934b5224889af0a882f2e3b4572d82c771dd0875f4eaa9b-0x46d785c75bfb6d8bc27ae87c114437447e413b0f";

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
// Beside a pane a grouped run is one row: each event is read as its own.
await ungroupBesidePane(context);
const page = await context.newPage();
await page.goto(`${BASE}${FIXTURE}`, { waitUntil: "domcontentloaded", timeout: 180_000 });

check("a pane stands beside the timeline", await standsPane(page));
await page
  .locator("[data-pane-card] .spine-cell")
  .first()
  .waitFor({ timeout: 90_000 })
  .catch(() => {});
await page.waitForTimeout(2000);

// innerText leaves out what this width hides, so an amount the title keeps for
// the phone is not read as drawn.
const rows = await page.locator("[data-pane-card]").evaluateAll((cards) =>
  cards.map((card) => {
    const cell = card.querySelector(".spine-cell");
    return {
      ink: card.querySelector("[data-spine-dotted]")?.getAttribute("data-spine-dotted") ?? null,
      flank: cell?.innerText.match(/\d[\d,]*\.?\d*[KMB]?/)?.[0] ?? null,
      title: card.querySelector('[data-anatomy~="T1"]')?.innerText ?? "",
    };
  }),
);
const party = rows.filter((r) => r.ink === "party");
const owner = rows.filter((r) => r.ink == null);
const bare = party.filter((r) => !r.flank);
const twice = rows.filter((r) => r.flank && r.title.split(/\s+/).includes(r.flank));

check("the page draws rows a third party made", party.length > 0, `${party.length} of ${rows.length}`);
check(
  "1. each third party's row keeps its amount on the flank",
  party.length > 0 && bare.length === 0,
  `${bare.length} without one${bare.length ? `: ${bare[0].title.slice(0, 80)}` : ""}`,
);
check(
  "2. no row states its amount in the title and on the flank",
  rows.length > 0 && twice.length === 0,
  twice.length ? `${twice.length} do: ${twice[0].flank} in "${twice[0].title.slice(0, 80)}"` : `${rows.length} rows`,
);
check("3. the page also draws rows with no party ink", owner.length > 0, `${owner.length} owner's rows`);

const RAN = /run by another account/;
const line = page.locator('[data-first-view-summary], [data-morpho-note="operators"]').filter({ hasText: RAN }).first();
await line.waitFor({ timeout: 90_000 }).catch(() => {});
const said = (await line.innerText({ timeout: 1_000 }).catch(() => "")).replace(/\s+/g, " ");
check("4. the overview says another account ran the position", RAN.test(said), said.slice(0, 200));

await browser.close();
console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
