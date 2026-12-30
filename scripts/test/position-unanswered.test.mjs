// A deposit page's read of its position: how long an answer is kept
// (lib/api/kept-read.ts), and what the page shows while the read is out and
// once it has failed, for Uniswap V3 and V4 and Balancer V3.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { READ_WAIT_MS, keptRead } from "../../lib/api/kept-read.ts";

const require = createRequire(import.meta.url);
const { IncrementalCache } = require("next/dist/server/lib/incremental-cache");

const MINUTE = 60_000;
const T = 29_974_075 * MINUTE;
/** The key Next's fetch cache stores an answer under. */
const keyAt = (now, seconds = 60) =>
  IncrementalCache.prototype.generateCacheKey.call(
    {},
    "http://api/api/at-block/uniswap/position",
    keptRead(seconds, { now }),
  );

test("reads within one interval share an answer, and the next interval has another key", async () => {
  assert.equal(await keyAt(T), await keyAt(T + MINUTE - 1));
  assert.notEqual(await keyAt(T), await keyAt(T + MINUTE));
  assert.notEqual(await keyAt(T), await keyAt(T + 30 * 24 * 60 * MINUTE));
  assert.equal(await keyAt(T, 3600), await keyAt(T + MINUTE, 3600));
});

test("an answer is kept for the interval in its key, and the read ends at 15 seconds", (t) => {
  const waits = [];
  t.mock.method(AbortSignal, "timeout", (ms) => (waits.push(ms), new AbortController().signal));
  assert.deepEqual(keptRead(60).next, { revalidate: 60 });
  assert.deepEqual(waits, [READ_WAIT_MS]);
  assert.equal(READ_WAIT_MS, 15_000);
});

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TSX = ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json"];
const got = JSON.parse(
  execFileSync(process.execPath, [...TSX, "scripts/test/position-unanswered.render.mjs"], {
    cwd: REPO,
    encoding: "utf8",
  }),
);
const HEADING = { v3: "Position #1,083,410", v4: "Position #50,110", balancer: "Pool 0xb1b1…b1b1" };

for (const [page, heading] of Object.entries(HEADING))
  test(`${page}: a refused read keeps the heading, says so and offers a new read`, () => {
    const { quick, slow, ceiling, burned, ...read } = got[page];
    if (page !== "balancer") {
      assert.ok(burned.all.includes(heading), burned.all);
      assert.match(burned.all, /No position NFT has this number now, and Rails could not read whether it was burned\./);
      assert.ok(burned.again);
      assert.doesNotMatch(burned.all, /closed or never existed|figures could not be read/);
    }
    assert.ok(read.asked);
    assert.ok(read.bounded);
    assert.ok(read.kept.every((k) => /^60:\d+$/.test(k)));
    assert.ok(read.revalidate.every((s) => s === 60));
    assert.ok(quick.all.includes(heading), quick.all);
    assert.match(quick.all, /This position's figures could not be read\./);
    assert.ok(quick.again);
    // Nothing is stated as a figure.
    assert.doesNotMatch(quick.all, /BPT|%|(^|\s)0(\s|\.|$)/);
    assert.equal(quick.first, null);

    // A read slower than the first wait: the heading and the placeholder first.
    assert.ok(slow.first.includes(heading), slow.first);
    assert.ok(slow.loading);
    assert.doesNotMatch(slow.first, /could not be read/);
    assert.match(slow.all, /could not be read/);

    // A new read meets the day's ceiling too, so there is no button.
    assert.match(ceiling.all, /daily limit/);
    assert.equal(ceiling.again, false);
  });
