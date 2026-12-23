// A third party's acts beside the owner's, on one position's page, and a
// liquidation's on another's.
// ----------------------------------------------------------------------------
// Another account ran about half of the Morpho fixture's events, and it closed
// in October 2026, so the newest rows its page draws always hold both. Beside a
// pane a third party's row says who acted with its line's ink
// (`data-spine-dotted="party"`), and:
//   1. its flank keeps the amount that moved;
//   2. no row states one amount in its title and its flank at once;
//   3. the page also draws rows with no party ink, the owner's;
//   4. the overview says another account ran the position;
//   5. the overview names that account by its .eth name once that lands.
//      A row's own address chip taking its .eth name is read by no check.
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
  "/ethereum/morpho/3a85e619751152991742810df6ec69ce473daef99e28a64ab2340d7b7ccfee49-0x405dbf6606336ab3d6574f78eddfa68038e9f9a1";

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
check("3. the page also draws rows with no party ink", owner.length > 0, `${owner.length} owner's rows`);

const RAN = /run by another account/;
const line = page.locator('[data-first-view-summary], [data-morpho-note="operators"]').filter({ hasText: RAN }).first();
await line.waitFor({ timeout: 90_000 }).catch(() => {});
const said = (await line.innerText({ timeout: 1_000 }).catch(() => "")).replace(/\s+/g, " ");
check("4. the overview says another account ran the position", RAN.test(said), said.slice(0, 200));

// The name lands after the page: until then the sentence states the address.
const NAMED = /through [\w.-]+\.eth/;
await line
  .filter({ hasText: NAMED })
  .waitFor({ timeout: 60_000 })
  .catch(() => {});
const named = (await line.innerText({ timeout: 1_000 }).catch(() => "")).replace(/\s+/g, " ");
check("5. the overview names that account by its .eth name", NAMED.test(named), named.slice(0, 200));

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
