// The position right after the selected event on the Chart tab
// (lib/shared/after-event.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { isAt, lastOf, sideAfter } from "../../lib/shared/after-event.ts";

test("what is held is the event's, and what left stays the day's", () => {
  const left = { key: "repaid", label: "Repaid", fill: "out", width: 71, value: 71 };
  const st = {
    now: 228,
    out: 71,
    total: 299,
    bar: [{ key: "debt-held", label: "Still owed", fill: "held", width: 0, value: 228, unread: ["GHO"] }, left],
  };
  const got = sideAfter(st, 263);
  assert.equal(got.now, 263);
  assert.equal(got.total, 334);
  assert.deepEqual(got.bar, [{ key: "debt-held", label: "Still owed", fill: "held", width: 263, value: 263 }, left]);
  assert.equal(st.now, 228);
});

test("an answer stands for its own event or group alone", () => {
  assert.ok(isAt({ tx: "0xa", ts: 5, hi: 2 }, { tx: "0xa", to: 5, hi: 2 }));
  assert.ok(!isAt({ tx: "0xa", ts: 5, hi: 2 }, { tx: "0xb", to: 5, hi: 2 }));
  assert.ok(!isAt({ tx: "0xa", ts: 5, hi: 2 }, { tx: "0xa", to: 5, hi: 3 }));
  assert.ok(!isAt({ tx: null, ts: 5, hi: 2 }, { tx: null, to: 6, hi: 2 }));
  assert.ok(!isAt({ tx: null, ts: 5, hi: 2 }, null));
});

test("a group's last event is its newest block's, whatever the order", () => {
  const at = (blockNumber, n = 0) => ({ blockNumber, n });
  const last = (events) => lastOf(events, (e) => e.n);
  assert.equal(last([at(3), at(9), at(4)]).blockNumber, 9);
  assert.equal(last([at(9, 5), at(9, 7), at(9, 6)]).n, 7);
  assert.equal(last([]), null);
});
