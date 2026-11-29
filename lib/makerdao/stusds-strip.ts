// The stUSDS strip on LSEV2-SKY-A's ilk page (ui-jobs 902): StUsds's total
// assets, the most its holders can withdraw now and its savings rate, from the
// one-ilk read (lib/sources/chain/makerdao-ilk.ts). Pure: no imports
// (scripts/test/makerdao-stusds-strip.test.mjs).
//
// The withdrawable bound is the second term of StUsds.maxWithdraw
// (sky-ecosystem/stusds, src/StUsds.sol):
//
//   chi_ = block.timestamp > rho ? _rpow(str, block.timestamp − rho) × chi / RAY : chi
//   rate = block.timestamp > jug.rho ? _rpow(jug.duty, block.timestamp − jug.rho) × vat.rate / RAY : vat.rate
//   _subcap(totalSupply × chi_, Art × rate + clip.Due()) / RAY
//
// The view carries the rate forward by the ilk's `duty` alone (no Jug.base),
// and reads `Due` from its immutable `clip`; this reproduces both.

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
export const RAY = BigInt(10) ** BigInt(27);

/** StUsds._rpow (and Jug's): x^n in ray, rounding each product half up. */
export function rpow(x: bigint, n: bigint): bigint {
  if (x === ZERO) return n === ZERO ? RAY : ZERO;
  const half = RAY / TWO;
  let z = n % TWO === ZERO ? RAY : x;
  for (n = n / TWO; n > ZERO; n = n / TWO) {
    x = (x * x + half) / RAY;
    if (n % TWO === ONE) z = (z * x + half) / RAY;
  }
  return z;
}

/** An accumulator carried from `rho` to `ts` at the per-second `per`, as the
 *  contract's views do. Unchanged at or before `rho`. */
export function accrue(acc: bigint, per: bigint, rho: bigint, ts: bigint): bigint {
  return ts > rho ? (rpow(per, ts - rho) * acc) / RAY : acc;
}

/** The per-second ray rate as a number, for compounding to a year. */
export const perSecondOf = (rayRate: bigint): number => Number(rayRate) / 1e27;

/** What the strip's calls answered; null where a call failed. */
export interface StusdsStripReads {
  /** ChainLog.getAddress("STUSDS"). */
  chainlog: string | null;
  /** StUsds.clip(). */
  clip: string | null;
  totalAssets: bigint | null;
  totalSupply: bigint | null;
  chi: bigint | null;
  rho: bigint | null;
  str: bigint | null;
  /** Clipper.Due() at the clipper the strip reads, rad. */
  due: bigint | null;
  /** Multicall3.getCurrentBlockTimestamp(): the block the calls ran in. */
  timestamp: bigint | null;
}

/** The ilk's figures the bound reads: Vat.ilks(ilk) Art and rate, and Jug.ilks(ilk). */
export interface StusdsIlkTerms {
  Art: bigint;
  rate: bigint;
  duty: bigint | null;
  jugRho: bigint | null;
}

/** The strip's figures. Amounts are wad decimal strings (USDS) beside their
 *  numbers; the bound's inputs are rad strings. */
export interface StusdsStrip {
  address: string;
  clip: string;
  timestamp: number;
  totalAssets: number;
  totalAssetsRaw: string;
  withdrawable: number;
  withdrawableRaw: string;
  /** totalSupply × chi_, rad. */
  depositsRad: string;
  /** Art × rate carried to the block's time, rad. */
  debtRad: string;
  /** Clipper.Due(), rad. */
  dueRad: string;
  totalSupplyRaw: string;
  /** chi as stored, and carried to the block's time; ray. */
  chiRaw: string;
  chiNowRaw: string;
  rho: number;
  strRaw: string;
  /** The ilk's terms the bound read: Art (wad), rate and duty (ray) and the
   *  Jug's rho. */
  artRaw: string;
  rateRaw: string;
  dutyRaw: string;
  jugRho: number;
}

export type StusdsStripOutcome = { strip: StusdsStrip } | { strip: null; error?: string };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const wadNum = (x: bigint): number => Number(x) / 1e18;

/**
 * The strip, or none: where the ilk's ceiling state is not `stusds`, where
 * any call failed, where the chainlog's STUSDS entry is not the address read,
 * where StUsds's `clip` is not the clipper whose `Due` was read, or where
 * totalSupply × chi carried forward disagrees with totalAssets() (the
 * reproduction of the view is off). The last three carry an `error`.
 */
export function stusdsStripOf(
  ceilingState: string,
  address: string,
  clipRead: string,
  r: StusdsStripReads,
  ilk: StusdsIlkTerms,
): StusdsStripOutcome {
  if (ceilingState !== "stusds") return { strip: null };
  const { chainlog, clip, totalAssets, totalSupply, chi, rho, str, due, timestamp } = r;
  if (
    chainlog == null ||
    clip == null ||
    totalAssets == null ||
    totalSupply == null ||
    chi == null ||
    rho == null ||
    str == null ||
    due == null ||
    timestamp == null ||
    ilk.duty == null ||
    ilk.jugRho == null
  )
    return { strip: null };
  if (!same(chainlog, address))
    return { strip: null, error: `chainlog STUSDS is ${chainlog}, the strip read ${address}` };
  if (!same(clip, clipRead))
    return { strip: null, error: `StUsds.clip() is ${clip}, the strip read Due at ${clipRead}` };

  const chiNow = accrue(chi, str, rho, timestamp);
  const deposits = totalSupply * chiNow;
  if (deposits / RAY !== totalAssets)
    return { strip: null, error: `totalSupply × chi is ${deposits / RAY}, totalAssets() is ${totalAssets}` };
  const debt = ilk.Art * accrue(ilk.rate, ilk.duty, ilk.jugRho, timestamp);
  const owed = debt + due;
  const bound = deposits > owed ? (deposits - owed) / RAY : ZERO;

  return {
    strip: {
      address,
      clip,
      timestamp: Number(timestamp),
      totalAssets: wadNum(totalAssets),
      totalAssetsRaw: totalAssets.toString(),
      withdrawable: wadNum(bound),
      withdrawableRaw: bound.toString(),
      depositsRad: deposits.toString(),
      debtRad: debt.toString(),
      dueRad: due.toString(),
      totalSupplyRaw: totalSupply.toString(),
      chiRaw: chi.toString(),
      chiNowRaw: chiNow.toString(),
      rho: Number(rho),
      strRaw: str.toString(),
      artRaw: ilk.Art.toString(),
      rateRaw: ilk.rate.toString(),
      dutyRaw: ilk.duty.toString(),
      jugRho: Number(ilk.jugRho),
    },
  };
}
