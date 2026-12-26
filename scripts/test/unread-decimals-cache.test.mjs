// A timeline whose unread token failed to load is not stored, so the next
// request reads it again; one whose contract states no decimals is stored as
// any other. The two Base sweeps' lifetime sums follow the same rule.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));
const { decimalsFailed, decimalsWhy, timelineCacheHeaders } = await import(ROOT + "lib/shared/decimals-unread.ts");

const CACHED = { "Cache-Control": "public, s-maxage=60" };
const row = (...decimalsUnread) => ({ decimalsUnread });
const failed = { address: "0x1", label: "AAA" };
const stays = { address: "0x3", label: "CCC", noReload: true };
const none = { address: "0x2", label: "BBB", noDecimals: true };

test("a timeline with a token that failed to load is not stored", () => {
  assert.deepEqual(timelineCacheHeaders([{}, row(failed)], CACHED), { "Cache-Control": "no-store" });
  assert.deepEqual(timelineCacheHeaders([row(none), row(none, failed)], CACHED), { "Cache-Control": "no-store" });
  assert.deepEqual(timelineCacheHeaders([], CACHED, true), { "Cache-Control": "no-store" });
});
test("a timeline whose only unread tokens state no decimals is stored as usual", () => {
  assert.equal(timelineCacheHeaders([{}, row(none)], CACHED), CACHED);
  assert.equal(timelineCacheHeaders([row(stays)], CACHED), CACHED);
  assert.equal(timelineCacheHeaders([row()], CACHED), CACHED);
});
test("a sum outside the events fails only where its token did not answer", () => {
  assert.equal(decimalsFailed({ decimalsUnread: true }), true);
  assert.equal(decimalsFailed({ decimalsUnread: true, noDecimals: true }), false);
  assert.equal(decimalsFailed({}), false);
});
test("the reason asks for a reload only where one can read more", () => {
  assert.equal(decimalsWhy([failed]), "Not stated: the decimals of AAA were not read. Reload to try again.");
  assert.equal(decimalsWhy([stays]), "Not stated: the decimals of CCC were not read.");
  assert.match(decimalsWhy([stays, failed]), /Reload to try again\.$/);
});
