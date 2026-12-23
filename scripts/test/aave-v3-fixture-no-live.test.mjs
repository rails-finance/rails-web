// An Aave V3 fixture page makes no live read: where
// `?fixture=` names a file, `readAaveV3FixtureOr` (lib/aave-v3/rail-map-fixture.ts)
// takes the rail answer and the roster from it and never calls the live read,
// which is where the roster's eth_call lives (lib/aave-v3/rail-map-markets.ts).

import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const F = await import("../../lib/aave-v3/rail-map-fixture.ts");
const P = await import("../../lib/aave-v3/position-page-fixture.ts");

const cwd = new URL("../..", import.meta.url).pathname;
const dev = { NODE_ENV: "development" };

/** A live read that records each call. */
function liveSpy() {
  const calls = [];
  return { calls, live: async () => (calls.push(1), { live: true }) };
}

test("the position page fixture's map reads its roster from the file, never live", async () => {
  const file = F.aaveV3FixturePath(P.aaveV3PageMapFixture("sample"), dev, cwd);
  assert.ok(file, "the sample page fixture pairs with a map fixture");
  const { calls, live } = liveSpy();
  const read = await F.readAaveV3FixtureOr(file, live);
  assert.equal(calls.length, 0);
  assert.ok(read?.roster, "the roster comes from the fixture's _markets");
  assert.ok(Object.keys(read.roster.reserves).length > 0);
});

test("every position page fixture reads its map from a file or draws none", async () => {
  for (const name of P.AAVE_V3_PAGE_FIXTURE_NAMES) {
    assert.ok(P.aaveV3PageFixturePath(name, dev, cwd), `${name}: a page fixture file`);
    const map = P.aaveV3PageMapFixture(name);
    if (map == null) {
      assert.equal(P.aaveV3FirstMapDrawn(name, true), false, `${name}: no map pair, no map strip`);
      continue;
    }
    const { calls, live } = liveSpy();
    const read = await F.readAaveV3FixtureOr(F.aaveV3FixturePath(map, dev, cwd), live);
    assert.equal(calls.length, 0, `${name}: the map reads no live answer`);
    assert.ok(read, `${name}: the map fixture reads`);
  }
  assert.equal(P.aaveV3FirstMapDrawn(null, false), true);
});

test("an unreadable fixture is null, never a live read", async () => {
  const { calls, live } = liveSpy();
  const read = await F.readAaveV3FixtureOr(`${cwd}scripts/fixtures/aave-v3-rail-map/no-such-file.json`, live);
  assert.equal(read, null);
  assert.equal(calls.length, 0);
});

test("with no fixture the live read runs", async () => {
  const { calls, live } = liveSpy();
  const read = await F.readAaveV3FixtureOr(null, live);
  assert.deepEqual(read, { live: true });
  assert.equal(calls.length, 1);
});

test("production names no fixture file", () => {
  assert.equal(F.aaveV3FixturePath("position-page", { NODE_ENV: "production" }, cwd), null);
});
