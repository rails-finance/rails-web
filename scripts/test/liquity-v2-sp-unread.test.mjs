// A stability-pool deposit whose liquidations read gave none says so, and
// offers "Try again" only where asking again can answer
// (components/protocol/liquity/sp-liquidations-unread.tsx). Rendered in
// scripts/test/liquity-v2-sp-unread.render.mjs, through tsx for the `@/` imports.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "--no-warnings", "scripts/test/liquity-v2-sp-unread.render.mjs"], {
    cwd: REPO,
    encoding: "utf8",
  }),
);

test("a refused read says it could not be worked out, with nothing to press", () => {
  assert.match(OUT.text.refused, /could not be worked out/);
  assert.doesNotMatch(OUT.text.refused, /Try again/);
});

test("a failed read offers Try again, and says it is reading after the press", () => {
  assert.match(OUT.text.failed, /could not be read just now\..*Try again/);
  assert.match(OUT.text.asking, /Reading/);
  assert.doesNotMatch(OUT.text.asking, /Try again/);
});

test("the first read and an answered one draw nothing", () => {
  assert.equal(OUT.text.reading, "");
  assert.equal(OUT.text.done, "");
});

test("the api's reason reaches the page; a gateway's 503, a 500 and a 404 can be asked again", () => {
  assert.deepEqual(OUT.refused, ["LiquityV2SpHttpError", 503, "a touch shares transaction 0xb9dd", "refused"]);
  assert.deepEqual(OUT.gateway, ["LiquityV2SpHttpError", 503, null, "failed"]);
  assert.deepEqual(OUT.missing, ["LiquityV2SpHttpError", 404, null, "failed"]);
  assert.deepEqual(OUT.bare, ["LiquityV2SpHttpError", 500, null, "failed"]);
});
