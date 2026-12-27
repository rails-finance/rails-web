// An open deposit's or loan's figures come from the live read alone. Where it
// failed each says so; none is a zero or a bare dash. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const R = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/polaris-live-unread.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);
const count = (html, re) => [...html.matchAll(re)].length;

for (const [card, { reading, failed }] of Object.entries(R))
  test(`an open ${card} whose live read failed says so in each figure's place`, () => {
    assert.equal(count(failed, /data-card-unavailable=""[^>]*>live read did not answer</g), 3);
    assert.equal(count(failed, /data-card-pending/g), 0);
    assert.equal(count(reading, /data-card-pending/g), 3);
    assert.equal(count(reading, /live read did not answer/g), 0);
  });
