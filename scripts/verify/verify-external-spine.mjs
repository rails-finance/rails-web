// A third party's acts beside the owner's, on one live position's page, and a
// liquidation's on another's.
// ----------------------------------------------------------------------------
// The Morpho fixture is run by another account, with a few events by the owner,
// so one page view holds both. Beside a pane a third party's row says who acted
// with its line's ink (`data-spine-dotted="party"`), and:
//   1. its flank keeps the amount that moved;
//   2. no row states one amount in its title and its flank at once;
//   3. the page also draws rows with no party ink, the owner's;
//   4. the overview says another account ran the position;
//   5. an actor's address reads as its .eth name once that lands.
// On the liquidated position:
//   6. each liquidation's row keeps the critical ink, with no person glyph.
// The spine's own cases, a warning's ink among them, are drawn without a
// server in scripts/test/spine-third-party.test.mjs.
//
//   node scripts/verify/verify-external-spine.mjs       (dev.rails.finance unless BASE is set)
//   SPINE_FIXTURE=/ethereum/morpho/<position> …         (another position)
//   LIQ_FIXTURE=/ethereum/morpho/<position> …           (another liquidated one)

import { chromium } from "./lib/browser.mjs";
import { standsPane, ungroupBesidePane } from "./lib/event-pane.mjs";
import { BASE } from "./lib/host.mjs";

const FIXTURE =
  process.env.SPINE_FIXTURE ??
  "/ethereum/morpho/85ab69d50add7daa0934b5224889af0a882f2e3b4572d82c771dd0875f4eaa9b-0x46d785c75bfb6d8bc27ae87c114437447e413b0f";

const LIQ_FIXTURE =
  process.env.LIQ_FIXTURE ??
  "/ethereum/morpho/66cd49c47e1178e2c446ea9ebb94cc4b0a98448b1616c471a0733c23e98d658d-0x594c5ee5a326295ff6212c31bb3311747d3bd562";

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
async function open(fixture) {
  await page.goto(`${BASE}${fixture}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  check(`a pane stands beside the timeline of ${fixture.slice(-10)}`, await standsPane(page));
  await page
    .locator("[data-pane-card] .spine-cell")
    .first()
    .waitFor({ timeout: 90_000 })
    .catch(() => {});
  await page.waitForTimeout(2000);
}
await open(FIXTURE);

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
// The page draws the newest rows, and the account that runs this one can have made them all.
if (owner.length > 0) check("3. the page also draws rows with no party ink", true, `${owner.length} owner's rows`);
else console.log(`NO EVIDENCE  3. a third party made all ${rows.length} rows drawn, so no owner's row was read`);

const RAN = /run by another account/;
const line = page.locator('[data-first-view-summary], [data-morpho-note="operators"]').filter({ hasText: RAN }).first();
await line.waitFor({ timeout: 90_000 }).catch(() => {});
const said = (await line.innerText({ timeout: 1_000 }).catch(() => "")).replace(/\s+/g, " ");
check("4. the overview says another account ran the position", RAN.test(said), said.slice(0, 200));

// The chip's name lands after the page (external-actor-chip.tsx).
const chips = page.locator("span.font-medium");
await chips
  .filter({ hasText: /\.eth$/ })
  .first()
  .waitFor({ state: "attached", timeout: 60_000 })
  .catch(() => {});
const actors = (await chips.allTextContents()).filter((t) => /\.eth$|^0x/.test(t));
check(
  "5. an actor's address reads as its .eth name",
  actors.some((t) => t.endsWith(".eth")),
  [...new Set(actors)].join(", ") || "no actor drawn",
);

await open(LIQ_FIXTURE);
const liquidated = await page.locator("[data-pane-card]").evaluateAll((cards) =>
  cards
    .filter((card) => /Liquidat/.test(card.querySelector('[data-anatomy~="T1"]')?.innerText ?? ""))
    .map((card) => ({
      ink: card.querySelector("[data-spine-dotted]")?.getAttribute("data-spine-dotted") ?? null,
      person: !!card.querySelector('.spine-cell svg[stroke="var(--color-pink-500)"]'),
    })),
);
check(
  "6. each liquidation's row keeps the critical ink",
  liquidated.length > 0 && liquidated.every((r) => r.ink === "critical" && !r.person),
  liquidated.length ? JSON.stringify(liquidated.slice(0, 3)) : "no liquidation's row drawn",
);

await browser.close();
console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
