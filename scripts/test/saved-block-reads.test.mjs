// Reads at a block kept from the 1280 view and served at 390
// (scripts/verify/lib/saved-block-reads.mjs): the served body has the route's
// shape, keyed by block as the page reads it.
import test from "node:test";
import assert from "node:assert/strict";
import { answerFrom, isBlockRead, keepAnswers } from "../verify/lib/saved-block-reads.mjs";

const url = (s) => new URL(s, "http://h");

test("a group is served keyed by block, with a missing block null", () => {
  const saved = new Map();
  keepAnswers(saved, url("/api/x?wallet=0xa&market=core&blocks=10:0xt1,11:0xt2"), {
    reads: { "10:0xt1": { hf: 1 }, "11:0xt2": null },
  });
  keepAnswers(saved, url("/api/x?wallet=0xa&block=12&tx=0xt3&market=core"), { hf: 3 });
  const { body, served, missing } = answerFrom(
    saved,
    url("/api/x?market=core&wallet=0xa&blocks=12:0xt3,10:0xt1,11:0xt2"),
  );
  assert.deepEqual(body, { reads: { "12:0xt3": { hf: 3 }, "10:0xt1": { hf: 1 }, "11:0xt2": null } });
  assert.deepEqual(body.reads["10:0xt1"], { hf: 1 });
  assert.equal(served, 2);
  assert.deepEqual(missing, ["/api/x?market=core&wallet=0xa|11:0xt2"]);
});

test("a block named alone is served its answer, or null with none saved", () => {
  const saved = new Map();
  keepAnswers(saved, url("/api/y?id=1142&blocks=5,6"), { reads: { 5: { p: 1 }, 6: { p: 2 } } });
  assert.deepEqual(answerFrom(saved, url("/api/y?block=6&id=1142")), { body: { p: 2 }, served: 1, missing: [] });
  assert.deepEqual(answerFrom(saved, url("/api/y?block=7&id=1142")).body, null);
});

test("only reads at a block are served", () => {
  assert.equal(isBlockRead(url("/api/y?blocks=1,2")), true);
  assert.equal(isBlockRead(url("/api/y?block=1")), true);
  assert.equal(isBlockRead(url("/api/y?id=1142")), false);
});
