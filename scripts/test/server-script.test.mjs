// The inline pre-paint scripts render only from the server
// (lib/shared/use-server-script.ts). Their server HTML is held byte for byte
// against a golden recorded before the hook: the section collapse script, the
// Lifetime flows tower, keyed and unkeyed, and the one map, as a page draws it
// and as its layer does (onClose, no script).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const golden = JSON.parse(readFileSync(path.join(REPO, "scripts/fixtures/server-script/golden.json"), "utf8"));
const now = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/server-script.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

test("the server HTML of every case is byte-identical to the golden", () => {
  assert.deepEqual(Object.keys(now), Object.keys(golden));
  for (const k of Object.keys(golden)) assert.equal(now[k], golden[k], k);
});

test("a keyed section and tower and a page map carry the script; an unkeyed one and a layer do not", () => {
  assert.equal((now.sectionKeyed.match(/<script/g) ?? []).length, 1);
  assert.equal((now.towerKeyed.match(/<script/g) ?? []).length, 1);
  assert.equal(now.sectionNull, "");
  assert.ok(!now.towerNull.includes("<script"));
  assert.equal((now.map.match(/<script/g) ?? []).length, 1);
  assert.ok(!now.mapLayer.includes("<script"));
});
