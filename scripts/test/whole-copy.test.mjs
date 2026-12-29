// A copy waits for its event's reads, 15 seconds at most (ui-jobs 1244;
// lib/shared/whole-copy.ts), on a clock the test moves.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { wholeCopy } from "../../lib/shared/whole-copy.ts";

/** What the copy resolves to after `seconds`, a tenth at a time; null while it waits. */
async function after(t, seconds, current) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  let got = null;
  wholeCopy({ current: () => current(Date.now() / 1000) }).then((text) => (got = text));
  for (let i = 0; i < seconds * 10; i++) {
    t.mock.timers.tick(100);
    await new Promise((go) => setImmediate(go));
  }
  return got;
}
const never = () => ({ text: "as it stands", whole: false });

test("a read that has not answered is waited for", async (t) => {
  assert.equal(await after(t, 14.9, never), null);
});

test("at 15 seconds the copy is taken as it stands", async (t) => {
  assert.equal(await after(t, 15, never), "as it stands");
});

test("the copy is taken as soon as the read answers", async (t) => {
  const at3 = (s) => ({ text: `at ${s}`, whole: s >= 3 });
  assert.equal(await after(t, 3.1, at3), "at 3.1");
});
