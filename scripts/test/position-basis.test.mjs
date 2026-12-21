// The position card's `data-position-basis` (components/shared/position-card.tsx):
// the read the stamp states, `index` for the index's head and `chain` for a
// chain read, a read at the latest block, and rails-server's stored copy of a
// chain read (`positionBasis`, lib/shared/position-read.ts); none where the
// page states no read.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { positionBasis, positionReadWords } from "../../lib/shared/position-read.ts";

test("positionBasis: the index's head is index; every chain read, stored included, is chain", () => {
  assert.equal(positionBasis("index"), "index");
  assert.equal(positionBasis("chain"), "chain");
  assert.equal(positionBasis("latest"), "chain");
  // rails-server's stored copy of a chain read: the stamp words it as a read
  // at a block, never "Indexed to block".
  assert.equal(positionBasis("stored"), "chain");
  assert.doesNotMatch(positionReadWords({ kind: "stored", block: 1, at: null }).lead, /Indexed/);
  assert.equal(positionBasis(null), undefined);
  assert.equal(positionBasis(undefined), undefined);
});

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
        "scripts/test/position-basis.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    ),
  ));
const basisOf = (html) => {
  assert.match(html, /data-position-card-shell=""/);
  const frame = html.slice(html.indexOf("data-position-card-shell"));
  return frame.slice(0, frame.indexOf(">")).match(/data-position-basis="(\w+)"/)?.[1] ?? null;
};

test("the card frame states the page read's basis, and none without one", () => {
  assert.equal(basisOf(RAW().index), "index");
  assert.equal(basisOf(RAW().chain), "chain");
  assert.equal(basisOf(RAW().stored), "chain");
  assert.equal(basisOf(RAW().latest), "chain");
  assert.equal(basisOf(RAW().noRead), null);
  assert.equal(basisOf(RAW().noProvider), null);
  // A listing card states none, under a page read or not.
  assert.equal(basisOf(RAW().listing), null);
});
