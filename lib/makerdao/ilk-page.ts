// One MakerDAO collateral type's page (/ethereum/makerdao/ilks/<ilk>, ui-jobs
// 893): the path's ilk name, and each vault's share of the ilk's debt.
//
// The share is the vault's debt over the ilk's: art × rate ÷ (Art × rate),
// with the rate the ilk's figures were read at. Every vault in an ilk
// pays the same rate, so the quotient is art ÷ Art, computed in BigInt from the
// wad strings; the vault's art is the index's record as of its last event and
// Art the Vat's at the head. Pure: no imports (scripts/test/makerdao-ilk-page.test.mjs runs it).

/** An ilk is a bytes32: at most 32 ASCII bytes. Maker names them in capitals,
 *  digits and dashes ("ETH-A", "LSEV2-SKY-A", "RWA009-A"). */
const ILK_RE = /^[A-Z0-9][A-Z0-9-]{0,31}$/;

/**
 * The ilk a path segment names, in the chain's capitals, or null where the
 * segment cannot be an ilk name. Next hands the segment percent-encoded; a
 * lower-case path ("eth-a") resolves to the same ilk.
 */
export function parseIlkParam(segment: string): string | null {
  let s: string;
  try {
    s = decodeURIComponent(segment);
  } catch {
    return null;
  }
  s = s.trim();
  // ASCII before the case fold: "ı" and "ß" upper-case to ASCII letters.
  if (!/^[A-Za-z0-9-]+$/.test(s)) return null;
  s = s.toUpperCase();
  return ILK_RE.test(s) ? s : null;
}

/**
 * What the ilk route draws: the 404 where the Vat says it never inited the
 * name and the index holds no vault under it; the page where the chain read
 * the ilk; else the error state (the read failed, or the index holds a name
 * the Vat does not know).
 */
export function ilkRouteOutcome(
  inRoster: boolean | null,
  read: "ok" | "unknown" | "failed",
): "not-found" | "page" | "error" {
  if (read === "unknown" && inRoster !== true) return "not-found";
  return read === "ok" ? "page" : "error";
}

/** The ilk page's path. */
export function makerIlkHref(ilk: string): string {
  return `/ethereum/makerdao/ilks/${encodeURIComponent(ilk)}`;
}

const SCALE = BigInt(10) ** BigInt(12);
const ZERO = BigInt(0);

const big = (s: string | null | undefined): bigint | null => {
  if (s == null || !/^\d+$/.test(s)) return null;
  return BigInt(s);
};

/**
 * A vault's share of its ilk's debt, 0..1: art ÷ Art, each a wad decimal
 * string. Null where either is unreadable or the ilk owes nothing. Exact to
 * 1e-12.
 */
export function ilkVaultShare(artRaw: string | null | undefined, ilkArt: string | null | undefined): number | null {
  const a = big(artRaw);
  const A = big(ilkArt);
  if (a == null || A == null || A === ZERO) return null;
  return Number((a * SCALE) / A) / Number(SCALE);
}

/** A share as the page writes it: two decimals, and a non-zero share never
 *  "0.00%". */
export function shareText(share: number): string {
  const p = share * 100;
  if (p > 0 && p < 0.01) return "<0.01%";
  return `${p.toFixed(2)}%`;
}
