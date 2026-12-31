// A missing page's title (ui-jobs 1361): every not-found.tsx exports the
// neutral metadata, since Next takes the 404's head from the deepest one; and a
// Liquity V2 address whose id is no number is missing, while a failed read isn't.
// The loader runs in scripts/test/not-found-metadata.render.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
/** The paused chains' pages, left as they are. */
const PAUSED = /^app\/\((app|map)\)\/(base|arbitrum)\//;

test("every not-found page exports the neutral title and description", () => {
  const files = globSync("app/**/not-found.tsx", { cwd: REPO }).filter((f) => !PAUSED.test(f));
  assert.ok(files.length > 50, `${files.length} not-found files found`);
  const without = files.filter(
    (f) =>
      !readFileSync(path.join(REPO, f), "utf8").includes(
        'export { notFoundMetadata as metadata } from "@/lib/shared/not-found-metadata";',
      ),
  );
  assert.deepEqual(without, []);
});

const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/not-found-metadata.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("a Trove address whose id is no number is missing, with nothing read", () => {
  assert.deepEqual(got.word, { missing: true, asked: 0 });
});

test("a number the backend has no Trove for is missing", () => {
  assert.equal(got.none.missing, true);
});

test("a read that failed is not a missing Trove", () => {
  assert.equal(got.failed.missing, false);
  assert.equal(got.refused.missing, false);
  assert.ok(got.failed.asked > 0);
});
