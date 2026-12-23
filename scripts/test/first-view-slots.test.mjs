// The first view built from a family's position card:
// `firstViewFromCard` leads with the card's amounts, fills at most four
// figures from its measures and panel rows, heads the menu with its status
// and ends the info bar with its counters; the shell draws what it is given.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/first-view-slots.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

test("the card's amounts lead, beside the glance", () => {
  assert.deepEqual(
    got.borrower.headlines.map((x) => x.hook),
    ["collateral", "debt"],
  );
  assert.equal(got.borrower.headlines[0].tip, "What it holds.");
  assert.equal(got.borrower.headlines[0].usd, "$30,000");
  assert.equal(got.borrower.headlines[1].assets, "<i>USDC</i>");
});

test("the measures and panel rows fill four figures, in order", () => {
  assert.deepEqual(
    got.borrower.figures.map((x) => x.label),
    ["Health factor", "LTV", "Borrow rate", "Liquidation threshold"],
  );
  assert.equal(got.borrower.figures[0].tip, "Under 1, liquidation.");
  // A tip drawn from nodes carries over as the card draws it.
  assert.equal(got.borrower.figures[2].tipNode, "<span>a node tip</span>");
  assert.match(
    got.html,
    /data-prov-hidden="">Borrow rate, explain</,
    "it is named as the card names a tip drawn from nodes",
  );
});

test("with no glance, the headline row still takes two", () => {
  assert.deepEqual(
    got.borrowerNoGlance.headlines.map((x) => x.hook),
    ["collateral", "debt"],
  );
  assert.deepEqual(
    got.vault.headlines.map((x) => x.hook),
    ["assets", "shares"],
  );
});

test("a third amount goes to the figures", () => {
  assert.deepEqual(
    got.threeAmounts.headlines.map((x) => x.hook),
    ["collateral", "debt"],
  );
  assert.equal(got.threeAmounts.figures[0].label, "Fees");
});

test("a family picks its headlines and figures by id", () => {
  assert.deepEqual(
    got.borrowerPicked.headlines.map((x) => x.hook),
    ["debt"],
  );
  assert.deepEqual(
    got.borrowerPicked.figures.map((x) => x.label),
    ["Health factor", "Liquidation threshold", "LTV"],
  );
});

test("an empty or failed value reads as the card reads it", () => {
  assert.equal(got.vault.headlines[1].value, "—");
  assert.deepEqual(
    got.vault.figures.map((x) => [x.label, x.value]),
    [
      ["APY", "4.2%"],
      ["Share price", "1.04"],
    ],
  );
});

test("the card's status heads the menu and its counters end the info bar, the badge left out", () => {
  assert.equal(got.borrower.status, null);
  assert.deepEqual(got.vault.status, { word: "Closed", tone: "muted" });
  assert.deepEqual(got.borrower.counters, { lastActivityAt: 1700000000, eventCount: 4 });
  assert.equal(got.vault.counters, null);
});

test("the shell draws the slots under the family's hook", () => {
  assert.match(got.html, /data-test-first-view=""/);
  assert.equal((got.html.match(/data-first-view-headline=/g) ?? []).length, 2);
  assert.equal((got.html.match(/data-first-view-figure=/g) ?? []).length, 4);
  assert.match(got.html, /data-first-view-eyeball=""/);
  // The heading's words go to the protocol row: the shell
  // draws none.
  assert.doesNotMatch(got.html, /data-first-view-heading|<h1/);
});

test("the shared summary says the position from its slots", () => {
  const text = got.html.match(/data-first-view-summary="">(.*?)<\/p>/)[1].replace(/<!-- -->/g, "");
  assert.equal(
    text,
    "This position on Aave V3 (Prime market) holds 10 ETH of collateral and 12,000 USDC of debt. Its health factor is 2.1 and its LTV is 40%.",
  );
});

test("no card tip is dropped: every head's and panel row's tip reaches its figure", () => {
  const tipped = [
    ...got.borrower.headlines.filter((x) => x.tip != null),
    ...got.borrower.figures.filter((x) => x.tip != null || x.tipNode != null),
  ].map((x) => x.label);
  assert.deepEqual(tipped.sort(), ["Borrow rate", "Collateral", "Health factor"]);
});
