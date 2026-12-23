// A Maker vault's debt at the read block (lib/makerdao/drip.ts): the Vat's
// rate carried from the ilk's last drip (Jug rho) to the block's time with
// Jug's rpow and rmul, and art × that rate. The reference below computes
// (base + duty)^(now − rho) by plain repeated multiplication at 60 decimals,
// a different route from rpow's squaring at 27, and the two must agree to
// rpow's rounding.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const { jugRpow, jugRmul, drippedRate, debtOf, makerDrip, RAY } = await import(ROOT + "lib/makerdao/drip.ts");

const WAD = 10n ** 18n;
const DAY = 86400n;
// 5% a year compounded per second (an ETH-A duty), Jug base 0.
const DUTY = 1000000001547125957863212448n;
const BASE = 0n;

/** x^n by n plain multiplications at 60 decimals, rounded down each step. */
function slowPow(xRay, n) {
  const S = 10n ** 60n;
  const x = xRay * 10n ** 33n;
  let z = S;
  for (let i = 0n; i < n; i++) z = (z * x) / S;
  return z / 10n ** 33n; // back to ray, rounded down
}

test("rpow matches Jug's rounding on small powers", () => {
  const half = RAY / 2n;
  const x = DUTY;
  assert.equal(jugRpow(x, 0n, RAY), RAY);
  assert.equal(jugRpow(x, 1n, RAY), x);
  const x2 = (x * x + half) / RAY;
  assert.equal(jugRpow(x, 2n, RAY), x2);
  assert.equal(jugRpow(x, 3n, RAY), (x * x2 + half) / RAY);
  assert.equal(jugRpow(0n, 0n, RAY), RAY);
  assert.equal(jugRpow(0n, 5n, RAY), 0n);
});

test("a vault last dripped 3 days ago: the rate and debt at the read block", () => {
  const rate = 1_084_563_219_874_120_004_559_311_002n; // Vat.ilks(ETH-A).rate as stored
  const rho = 1_769_000_000n;
  const now = rho + 3n * DAY + 1234n;
  const art = 250_000n * WAD + 123_456_789n;
  const ilkArt = 80_000_000n * WAD;

  const factor = slowPow(BASE + DUTY, now - rho);
  // rpow rounds each of its ~18 squarings half up; plain truncation drifts down
  // by at most one unit per multiplication, so the two sit within n units.
  const got = jugRpow(BASE + DUTY, now - rho, RAY);
  const diff = got > factor ? got - factor : factor - got;
  assert.ok(diff <= now - rho, `rpow ${got} vs reference ${factor}`);
  // The factor is e^(r t) for the per-second r: 5% a year over 3 days and change.
  const years = Number(now - rho) / 31_536_000;
  assert.ok(Math.abs(Number(got) / 1e27 - Math.pow(1.05, years)) < 1e-12);

  const want = jugRmul(got, rate);
  assert.equal(want, (got * rate) / RAY);
  assert.equal(drippedRate(rate, BASE, DUTY, rho, now), want);

  const d = makerDrip({ art, ilkArt, rate, base: BASE, duty: DUTY, rho, now });
  assert.equal(d.read.rate, want.toString());
  assert.equal(d.read.rateStored, rate.toString());
  assert.equal(d.read.rho, Number(rho));
  assert.equal(d.read.timestamp, Number(now));
  assert.equal(d.debtDai, debtOf(art, want));
  assert.equal(d.ilkDebtDai, debtOf(ilkArt, want));

  // Independently in floats: art × rate × 1.05^years.
  const ref = (Number(art) / 1e18) * (Number(rate) / 1e27) * Math.pow(1.05, years);
  assert.ok(Math.abs(d.debtDai - ref) / ref < 1e-12, `${d.debtDai} vs ${ref}`);
  // The fee since the drip is in it: more than the stored rate gives.
  const stored = debtOf(art, rate);
  assert.ok(d.debtDai > stored);
  assert.ok(Math.abs(d.debtDai - stored - stored * (Math.pow(1.05, years) - 1)) < 1e-6);
});

test("at or before rho the stored rate stands", () => {
  const rate = 1_05n * 10n ** 25n;
  assert.equal(drippedRate(rate, BASE, DUTY, 100n, 100n), rate);
  assert.equal(drippedRate(rate, BASE, DUTY, 100n, 99n), rate);
  // One second: rate × (base + duty) ÷ RAY.
  assert.equal(drippedRate(rate, BASE, DUTY, 100n, 101n), (DUTY * rate) / RAY);
});
