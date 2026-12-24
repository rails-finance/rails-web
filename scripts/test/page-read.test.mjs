// A read kept for the page's life (lib/shared/page-read.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { pageRead } from "../../lib/shared/page-read.ts";

test("one request a URL, shared in flight and kept after", async () => {
  let asked = 0;
  const read = pageRead(async () => ({ n: ++asked }));
  const both = Promise.all([read.load("a"), read.load("a")]);
  assert.equal(read.pending("a"), true);
  const [x, y] = await both;
  assert.equal(x, y);
  assert.equal(read.pending("a"), false);
  assert.equal(await read.load("a"), x);
  assert.equal(read.get("a"), x);
  assert.equal(asked, 1);
});

test("a failed read is forgotten and asked again", async () => {
  const answers = [null, Promise.reject(new Error("down")), { ok: true }];
  answers[1].catch(() => {});
  const read = pageRead(async () => answers.shift());
  assert.equal(await read.load("a"), null);
  assert.equal(await read.load("a"), null);
  assert.equal(read.get("a"), undefined);
  assert.deepEqual(await read.load("a"), { ok: true });
});
