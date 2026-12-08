// The one map's pan momentum (ui-jobs 997, lib/shared/rail-map/momentum.ts):
// velocity from the recent samples, decay normalised by the frame's length,
// the release threshold, the rubber band and the spring back to an edge.

import test from "node:test";
import assert from "node:assert/strict";

const M = await import("../../lib/shared/rail-map/momentum.ts");
const { MOMENTUM } = M;

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test("velocity: read over the last window of samples, not the last event alone", () => {
  // A slow start, then 1 px/ms over the last 80 ms.
  const s = [
    { t: 0, x: 0, y: 0 },
    { t: 100, x: 5, y: 0 },
    { t: 200, x: 10, y: 0 },
    { t: 240, x: 50, y: 20 },
    { t: 280, x: 90, y: 40 },
  ];
  const v = M.momentumVelocity(s, 285);
  close(v.vx, 1);
  close(v.vy, 0.5);
  // A last event alone with a big jump would read 1 px/ms here too; a
  // jittery last pair is smoothed by the window.
  const jitter = [...s.slice(0, 4), { t: 270, x: 80, y: 30 }, { t: 280, x: 79, y: 30 }];
  assert.ok(M.momentumVelocity(jitter, 280).vx > 0.5);
});

test("velocity: zero where the finger rested before release, or with one sample", () => {
  const s = [
    { t: 0, x: 0, y: 0 },
    { t: 50, x: 100, y: 0 },
  ];
  assert.deepEqual(M.momentumVelocity(s, 50 + MOMENTUM.window + 1), { vx: 0, vy: 0 });
  assert.deepEqual(M.momentumVelocity([{ t: 0, x: 0, y: 0 }], 0), { vx: 0, vy: 0 });
  assert.deepEqual(M.momentumVelocity([], 0), { vx: 0, vy: 0 });
});

test("samples: the ring keeps the newest", () => {
  let s = [];
  for (let i = 0; i < 30; i++) s = M.momentumPush(s, { t: i, x: i, y: 0 });
  assert.equal(s.length, 12);
  assert.equal(s[s.length - 1].t, 29);
  assert.equal(s[0].t, 18);
});

test("decay: 0.95 per 16 ms frame, the same over a second at 60 Hz and 120 Hz", () => {
  close(M.momentumDecay(1, 16), 0.95);
  let v60 = 1;
  for (let i = 0; i < 60; i++) v60 = M.momentumDecay(v60, 1000 / 60);
  let v120 = 1;
  for (let i = 0; i < 120; i++) v120 = M.momentumDecay(v120, 1000 / 120);
  close(v60, v120, 1e-12);
  close(v60, 0.95 ** (1000 / 16), 1e-12);
});

test("threshold: a slow release does not coast", () => {
  assert.equal(M.momentumCoasts(0.1, 0.1), false);
  assert.equal(M.momentumCoasts(MOMENTUM.minSpeed, 0), true);
  assert.equal(M.momentumCoasts(0.3, 0.4), true);
});

test("rubber band: resisted, monotone, under the surface's size, signed", () => {
  const dim = 400;
  assert.equal(M.momentumRubber(0, dim), 0);
  const a = M.momentumRubber(50, dim);
  const b = M.momentumRubber(100, dim);
  assert.ok(a > 0 && a < 50, "less than the drag");
  assert.ok(b > a, "grows with the drag");
  assert.ok(M.momentumRubber(1e9, dim) < dim, "never the whole surface");
  close(M.momentumRubber(-50, dim), -a);
  // Inside the bounds the band leaves a position alone.
  assert.equal(M.momentumBand(10, 0, 20, dim), 10);
  assert.equal(M.momentumBand(25, 0, 20, dim), 20 + M.momentumRubber(5, dim));
  assert.equal(M.momentumBand(-5, 0, 20, dim), M.momentumRubber(-5, dim));
});

test("coast: inside it moves and slows to a stop; the distance is the same at any frame rate", () => {
  const run = (dt) => {
    let a = { x: 0, v: 2 };
    let n = 0;
    for (;;) {
      const r = M.momentumAxisStep(a, dt, -1e6, 1e6);
      a = r;
      n++;
      if (r.done || n > 10000) break;
    }
    return a.x;
  };
  const x60 = run(1000 / 60);
  const x120 = run(1000 / 120);
  assert.ok(x60 > 300, `coasts a fair way (${x60})`);
  assert.ok(Math.abs(x60 - x120) / x60 < 0.03, `${x60} vs ${x120}`);
});

test("coast: past an edge it overshoots with resistance and springs back to the edge", () => {
  let a = { x: 90, v: 2 };
  let max = 90;
  let n = 0;
  for (;;) {
    const r = M.momentumAxisStep(a, 16, 0, 100);
    a = r;
    max = Math.max(max, a.x);
    if (r.done || ++n > 2000) break;
  }
  assert.ok(max > 100, "overshoots");
  assert.ok(max < 300, `with resistance (${max})`);
  assert.equal(a.x, 100);
  assert.equal(a.v, 0);
  // A drag released past an edge with no speed springs straight back.
  let b = { x: -60, v: 0 };
  n = 0;
  for (;;) {
    const r = M.momentumAxisStep(b, 16, 0, 100);
    b = r;
    if (r.done || ++n > 2000) break;
  }
  assert.equal(b.x, 0);
  assert.ok(n < 60, `back within a second (${n} frames)`);
});
