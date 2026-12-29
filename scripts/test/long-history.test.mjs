// The event cards of an account of 12,000 events (scripts/test/
// long-history.render.mjs, run through tsx because the components import
// through `@/`): a closed card works out no receipt, a card more costs the same
// whatever the history's length, and the figures are those of a walk of every
// event before the card's. Counts of what was read, no timings.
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
      "scripts/test/long-history.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

/** Numbers one closed card may put into text: its row's and its change's. A
 *  sheet's dollars and receipts are worked out when it is drawn. */
const PER_CARD_TEXTS = 25;
test("a closed card puts its row's numbers into text and no sheet's", () => {
  for (const [name, r] of Object.entries(got.families))
    assert.ok(r.four.texts <= 400 * PER_CARD_TEXTS, `${name}: ${r.four.texts} texts over 400 cards`);
  assert.deepEqual(got.sheets, { closed: 0, sides: 2, dollars: true });
});

/** Reads of the event list one more card may make. */
const PER_CARD = 60;

for (const [name, r] of Object.entries(got.families)) {
  test(`${name}: closed cards list no legs, and each reads a few events`, () => {
    for (const k of ["first", "hundred", "four"]) {
      assert.equal(r[k].copies, 0, `${k}: legs copied`);
      assert.equal(r[k].rows, 0, `${k}: day rows' legs read`);
    }
    // The page's sums are built once, by the first card that needs them.
    assert.ok(r.first.events <= got.n * 10, `the first card read ${r.first.events} events`);
    assert.ok(r.hundred.events <= 100 * PER_CARD, `100 cards read ${r.hundred.events} events`);
    assert.ok(r.four.events <= 400 * PER_CARD, `400 cards read ${r.four.events} events`);
  });
  if (r.open)
    test(`${name}: an open ledger does list them`, () => {
      assert.ok(r.open.copies > 0, "the counts see a receipt");
      assert.ok(r.open.html > 1000);
      // The lists are made once: another card's ledger copies its day's alone.
      assert.ok(r.again.copies <= 200, `a second ledger copied ${r.again.copies} legs`);
      assert.equal(r.again.rows, 0);
    });
}

for (const [name, r] of Object.entries(got.figures))
  test(`${name}: every figure and leg is the walk's`, () => {
    assert.ok(r.read >= 30);
    // The legs' days take turns: added up, and one price short of their row.
    if (name.startsWith("parts")) assert.ok(r.exact > 0 && r.exact < r.read);
    else assert.equal(r.exact, r.read);
    assert.deepEqual(r.differ, []);
  });
