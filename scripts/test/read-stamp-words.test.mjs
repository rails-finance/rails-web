// The read stamp's receipt opens with its words, which every page draws (ui-jobs 1242).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("the read stamp's words are on its receipt, and on none of its rows", () => {
  const out = execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/read-stamp-words.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  );
  const info = JSON.parse(out.trim().split("\n").at(-1));
  assert.match(info.words.says, /^[A-Z][^.]*\.$/);
  assert.deepEqual(
    info.inputs.map((i) => "words" in i),
    [false],
  );
});
