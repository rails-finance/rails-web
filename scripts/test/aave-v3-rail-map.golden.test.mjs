// The Aave V3 rail map's golden (ui-jobs 963): the hash of every model and
// view aave-v3-rail-map.golden.render.mjs builds, recorded in
// scripts/fixtures/aave-v3-rail-map/golden.json from the code at cefbbfc8b,
// before the family took a deployment for SparkLend. Today's code must give
// the same hash for each. A deliberate change to the Aave V3 map records its
// new hashes in `moved` (views) or `movedModels` (models), with the reason in
// the file's note, in the commit that makes it.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const golden = JSON.parse(readFileSync(path.join(REPO, "scripts/fixtures/aave-v3-rail-map/golden.json"), "utf8"));
const now = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/aave-v3-rail-map.golden.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);

test("golden: the cases recorded are the cases built", () => {
  assert.deepEqual(Object.keys(now.models), Object.keys(golden.models));
  assert.deepEqual(Object.keys(now.views), Object.keys(golden.views));
  assert.deepEqual(Object.keys(golden.movedModels), Object.keys(golden.models));
  assert.equal(Object.keys(golden.models).length, 110);
  assert.equal(Object.keys(golden.views).length, 180);
});

test("golden: every model is the base commit's, but the Umbrella lane's words and a credit delegate's one row moved on purpose", () => {
  // `movedModels`: the Umbrella lane's note took the one map's wording, and
  // a credit delegate's borrow became one row (ui-jobs 998); nothing else
  // in a model changed.
  const off = Object.keys(golden.models).filter((k) => now.models[k] !== (golden.movedModels?.[k] ?? golden.models[k]));
  assert.deepEqual(off, []);
});

test("golden: every view is the base commit's, but the overviews moved on purpose", () => {
  const off = Object.keys(golden.views).filter((k) => now.views[k] !== (golden.moved[k] ?? golden.views[k]));
  assert.deepEqual(off, []);
});

test("golden: the moved views are overviews with fewer than three market zones, now inside the frame", () => {
  // LOOP_TOP (lib/aave-v3/rail-map-layout.ts) holds the loop low enough
  // that the four routes out to the left stay inside the map. Three zones
  // already did; a reserves list with fewer (no roster read, so the
  // answer's Core reserves alone, or no reserve at all) drew them above
  // the frame's top. Those overviews alone differ from the base commit.
  const moved = Object.keys(golden.moved);
  assert.equal(moved.length, 26);
  for (const k of moved) {
    assert.match(k, /^(answer|none):[^:]+:[^:]+:[^:]+:overview$/, k);
    assert.notEqual(golden.moved[k], golden.views[k], k);
  }
  for (const k of Object.keys(golden.views).filter((x) => /^(full|roster):/.test(x)))
    assert.ok(!(k in golden.moved), `${k}: three zones, unmoved`);
});
