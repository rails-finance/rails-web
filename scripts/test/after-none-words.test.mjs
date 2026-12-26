// Why the Chart tab keeps the day's close after an event with a price missing
// (`noneWords`, lib/shared/after-totals.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/after-none-words.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" },
  ),
);

test("an asset the chart values on another day has no price at this event", () => {
  assert.equal(got.later, "no price for MORPHO at this event");
  assert.equal(got.today, "no price for MORPHO at this event");
  assert.equal(got.unitLater, "no price for MORPHO at this event");
  assert.equal(got.oneOfTwo, "no price for WETH and MORPHO at this event");
});

test("an asset the chart never values has no price", () => {
  assert.equal(got.never, "no price for MORPHO");
  assert.equal(got.unitNever, "no price for MORPHO");
});

test("an asset the chart does not hold is said of the event alone, and any other reason stands as it is", () => {
  assert.equal(got.notDrawn, "no price for LINK at this event");
  assert.equal(got.other, "position not read");
});
