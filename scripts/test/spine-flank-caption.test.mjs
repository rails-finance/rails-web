// The spine's `flankCaptions` (ui-jobs 881, components/shared/spine-column.tsx
// spokenLegs): a family that passes none renders the markup captured from the
// spine before the prop existed (scripts/fixtures/spine-flank-caption/
// expected.json), and a pETH account row's spoken legs read "to the wallet"
// and "from the wallet". The spine is .tsx and imports through `@/`, so the
// render runs in tsx (spine-flank-caption.render.mjs). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const rendered = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/spine-flank-caption.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const expected = JSON.parse(
  readFileSync(path.join(REPO, "scripts/fixtures/spine-flank-caption/expected.json"), "utf8"),
);
const spoken = (html) => /<span id="row-legs" hidden="">(.*?)<\/span>/.exec(html)?.[1];

/** An asset's popover button names what it opens since the ticker round of
 *  28 Dec 2026, after the capture. */
const beforePopup = (html) => html.replaceAll(' aria-haspopup="dialog"', "");

for (const name of Object.keys(expected)) {
  test(`a spine with no flankCaptions renders as before the prop: ${name}`, () => {
    assert.equal(beforePopup(rendered[name]), expected[name]);
  });
}

test("the fixture states the spoken legs it pins", () => {
  assert.equal(spoken(expected.liquityAdjust), ": 2.5 WETH into the position, 4,200 BOLD to the wallet");
  assert.equal(spoken(expected.sparkSent), ": 50 DAI sent", "a row's verb wins over the flank's words");
});

test("a pETH row's legs read to and from the wallet", () => {
  assert.equal(spoken(rendered.peth), ": 30.02 pETH to the wallet, 50 WETH from the wallet");
});

test("the captions change the spoken legs alone", () => {
  assert.equal(spoken(rendered.pethNoCaptions), ": 30.02 pETH to the wallet, 50 WETH into the position");
  assert.equal(rendered.peth.replace(spoken(rendered.peth), spoken(rendered.pethNoCaptions)), rendered.pethNoCaptions);
});
