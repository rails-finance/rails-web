// The Compound V3 Ethereum rail map's golden (ui-jobs 963): the hash of every
// read, page state, model, view and server render
// compound-v3-rail-map.golden.render.mjs builds, recorded in
// scripts/fixtures/compound-v3-rail-map/golden.json from the code at 07dae66e3,
// before the family took a deployment setting for Base. Today's code must
// give the same hash for each. A deliberate change to the Ethereum map
// records its new hashes in the file, with the reason in its note, in the
// commit that makes it.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FULL_MAPS_ON } from "../../lib/shared/position-maps.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const golden = JSON.parse(readFileSync(path.join(REPO, "scripts/fixtures/compound-v3-rail-map/golden.json"), "utf8"));
const now = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/compound-v3-rail-map.golden.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);

const KINDS = { reads: 9, states: 38, models: 36, views: 172, renders: 20 };

test("golden: the cases recorded are the cases built", () => {
  for (const [kind, n] of Object.entries(KINDS)) {
    assert.deepEqual(Object.keys(now[kind]), Object.keys(golden[kind]), kind);
    assert.equal(Object.keys(golden[kind]).length, n, kind);
  }
});

// While the full-screen maps are held (FULL_MAPS_ON), the wallet trail over a
// map page draws no map row, so its renders are not the recorded ones; they
// are compared again once the switch is back on.
const HELD = FULL_MAPS_ON ? false : "the map pages are held (FULL_MAPS_ON): the trail draws no map row";

for (const kind of Object.keys(KINDS))
  test(`golden: every ${kind.slice(0, -1)} is the base commit's`, { skip: kind === "renders" && HELD }, () => {
    const off = Object.keys(golden[kind]).filter((k) => now[kind][k] !== golden[kind][k]);
    assert.deepEqual(off, []);
  });
