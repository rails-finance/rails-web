// A read kept for the page's life (lib/shared/page-read.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { pageRead, startAtRest } from "../../lib/shared/page-read.ts";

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

// startAtRest: the wait beside a pane (hooks/usePageRead.ts) before a read starts.
const place = (at) => {
  const heard = new Set();
  return {
    at: () => at,
    subscribe: (f) => (heard.add(f), () => heard.delete(f)),
    move: (to) => ((at = to), heard.forEach((f) => f())),
    listeners: () => heard.size,
  };
};

test("passing rows without resting starts nothing; a rest starts one read", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const p = place(0);
  let started = 0;
  startAtRest(p, () => started++, 1000);
  // The scroll reaches a new row every 300 ms for six seconds: Sync timeline
  // carrying the pane past twenty redemptions.
  for (let row = 1; row <= 20; row++) {
    t.mock.timers.tick(300);
    p.move(row);
  }
  assert.equal(started, 0);
  t.mock.timers.tick(999);
  assert.equal(started, 0);
  t.mock.timers.tick(1);
  assert.equal(started, 1);
  assert.equal(p.listeners(), 0, "it stops listening once started");
  p.move(21);
  t.mock.timers.tick(5000);
  assert.equal(started, 1);
});

test("a notice with no move keeps the wait; the stop cancels it", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const p = place("a");
  let started = 0;
  const stop = startAtRest(p, () => started++, 1000);
  t.mock.timers.tick(600);
  p.move("a");
  t.mock.timers.tick(400);
  assert.equal(started, 1);
  const p2 = place("b");
  const stop2 = startAtRest(p2, () => started++, 1000);
  t.mock.timers.tick(500);
  stop2();
  t.mock.timers.tick(2000);
  assert.equal(started, 1);
  assert.equal(p2.listeners(), 0);
  stop();
});
