// The first view's mini timeline (components/shared/first-view/events.tsx):
// the spine breaks above the disc where events older than the last row are
// left out, by the room or by a chosen line (spine-break.tsx); a line whose
// last row is the oldest event runs unbroken to the disc.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let raw = null;
const RAW = () =>
  (raw ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/first-view-earlier-break.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  ));
const run = (html) => /data-first-view-run="([^"]*)"/.exec(html)?.[1] ?? null;

test("a chosen line's last row with older events left out breaks the spine above the disc", () => {
  const { line } = RAW();
  assert.equal(run(line), "broken");
  assert.match(line, /data-first-view-earlier=""/);
});

test("a chosen line's last row that is the oldest event runs on unbroken", () => {
  const { lineOldest } = RAW();
  assert.equal(run(lineOldest), "");
  assert.doesNotMatch(lineOldest, /data-first-view-earlier/);
});

test("with nothing chosen and every event drawn, the spine runs on unbroken", () => {
  assert.equal(run(RAW().all), "");
});
