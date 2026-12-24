// The health view's block reads start when the reader asks for them
// (lib/shared/health-read-gate.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { healthReadsWanted, levelsRead } from "../../lib/shared/health-read-gate.ts";

test("a page that defers reads nothing until its reader asks", () => {
  assert.equal(healthReadsWanted(false), false);
  assert.equal(healthReadsWanted(true), true);
});

test("nothing about the life starts the reads: the gate is given none of it", () => {
  // A closed account with no stored prices began up to 60 reads on opening.
  assert.equal(healthReadsWanted.length, 1);
});

test("a page that does not defer reads at once", () => {
  assert.equal(healthReadsWanted(undefined), true);
});

test("the button waits until the reads have answered", () => {
  assert.equal(levelsRead({ timeline: {} }), false);
  assert.equal(levelsRead({ timeline: { health: {} } }), true);
  assert.equal(levelsRead({ timeline: { noLevels: true } }), true);
});
