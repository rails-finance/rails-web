// A Maker vault's debt at a read block, stability fee to that block included.
// The Vat's `rate` holds the fee up to the ilk's last Jug.drip; this carries it
// to the block with Jug's math (dss, src/jug.sol):
//
//   rate' = _rmul(_rpow(base + duty, now − rho, RAY), rate)
//
// and the debt is art × rate', ilk debt Art × rate'. Every surface that shows a
// live vault's debt takes it from `makerDrip` through the position read
// (lib/sources/chain/makerdao-position.ts). Pure, no imports
// (scripts/test/makerdao-drip.test.mjs).

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
export const RAY = BigInt(10) ** BigInt(27);

/** Jug._rpow: x^n at base b, each product rounded half up. Jug reverts on
 *  overflow; bigint has none, so the results agree wherever Jug answers. */
export function jugRpow(x: bigint, n: bigint, b: bigint): bigint {
  if (x === ZERO) return n === ZERO ? b : ZERO;
  const half = b / TWO;
  let z = n % TWO === ZERO ? b : x;
  for (n = n / TWO; n > ZERO; n = n / TWO) {
    x = (x * x + half) / b;
    if (n % TWO === ONE) z = (z * x + half) / b;
  }
  return z;
}

/** Jug._rmul: x × y ÷ RAY, rounded down. */
export const jugRmul = (x: bigint, y: bigint): bigint => (x * y) / RAY;

/** The rate Jug.drip(ilk) would set at `now`. At or before `rho` the stored
 *  rate stands (Jug reverts before rho, and adds nothing at it). */
export function drippedRate(rate: bigint, base: bigint, duty: bigint, rho: bigint, now: bigint): bigint {
  if (now <= rho) return rate;
  return jugRmul(jugRpow(base + duty, now - rho, RAY), rate);
}

/** A debt in DAI from a normalized amount (wad) and a rate (ray). */
export const debtOf = (art: bigint, rate: bigint): number => Number((art * rate) / RAY) / 1e18;

/** The operands a live debt is computed from, as the receipts state them:
 *  the Vat's stored rate, the Jug's base, duty and rho, the block's timestamp,
 *  and the rate they give. Raw integers as decimal strings. */
export interface MakerDripRead {
  /** Vat.ilks(ilk).rate as stored, ray. */
  rateStored: string;
  /** Jug.base, ray. */
  base: string;
  /** Jug.ilks(ilk).duty, ray. */
  duty: string;
  /** Jug.ilks(ilk).rho, Unix seconds of the ilk's last drip. */
  rho: number;
  /** The read block's timestamp, Unix seconds. */
  timestamp: number;
  /** The rate Jug.drip would set at `timestamp`, ray. */
  rate: string;
}

/** The vault's and the ilk's debt at the read block, and the operands. */
export function makerDrip(r: {
  art: bigint;
  ilkArt: bigint;
  rate: bigint;
  base: bigint;
  duty: bigint;
  rho: bigint;
  now: bigint;
}): { debtDai: number; ilkDebtDai: number; read: MakerDripRead } {
  const rate = drippedRate(r.rate, r.base, r.duty, r.rho, r.now);
  return {
    debtDai: debtOf(r.art, rate),
    ilkDebtDai: debtOf(r.ilkArt, rate),
    read: {
      rateStored: r.rate.toString(),
      base: r.base.toString(),
      duty: r.duty.toString(),
      rho: Number(r.rho),
      timestamp: Number(r.now),
      rate: rate.toString(),
    },
  };
}
