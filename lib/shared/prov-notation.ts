// Whether a receipt offers the notation (?) beside its exact value (components/shared/provenance.tsx). The modal
// explains a compact form (K, M, B). A whole-dollar face over its cents ("$2,201" over "$2,200.88") and a face in
// words ("No change") take no link: the cents print beneath the face (rails-ops ui-jobs 1051). Pure, so a unit
// test runs the same rule.

/** Whether a receipt's exact value is a figure, the notation modal's subject; a name or an address is none. */
export function isFigure(value: string): boolean {
  const t = value.replace(/[−+$,%\s]/g, "");
  return t !== "" && !/x/i.test(t) && Number.isFinite(Number(t));
}

const WHOLE_FACE = /^([+−-]?)\$(\d{1,3}(?:,\d{3})*)$/;
const CENTS_VALUE = /^([−-]?)\$?((?:\d{1,3}(?:,\d{3})+|\d+)\.\d+)$/;
/** A figure to the cent, half away from zero, float noise cleared first (lib/shared/shown-usd.ts centsOf). */
// exponent-safe: the string goes back to a Number.
const toCents = (n: number): number => Math.round(Number((n * 100).toPrecision(15))) / 100;

/** Whether a dollar face is its value rounded to the cent, then to whole dollars ("$2,201" for "$2,200.88", or for
 *  a $1-face token's "2,200.88" grouped or not, or its "2,200.496"; "−$12" for "−$12.34", "▼ $1,000" for
 *  "−$999.90", "$0" for "$0.00"). A change's arrow is its sign; a face of zero dollars takes either sign. */
export function isWholeDollarsOf(display: string, value: string): boolean {
  const d = WHOLE_FACE.exec(display.replace(/^▲\s*/, "+").replace(/^▼\s*/, "−"));
  const v = CENTS_VALUE.exec(value);
  if (!d || !v) return false;
  const face = Number(d[2].replace(/,/g, ""));
  if (Math.round(toCents(Number(v[2].replace(/,/g, "")))) !== face) return false;
  return face === 0 || (d[1] === "−" || d[1] === "-") === (v[1] !== "");
}

/** Whether the receipt shows the notation (?) for a value shown as `display`: a figure whose face is a number that
 *  differs from it ("No change" is words), and no whole-dollar rounding of its cents. A face's trailing ticker
 *  (`symbol`) is no part of the figure. */
export function notationApplies(display: string | null | undefined, value: string, symbol?: string | null): boolean {
  if (display && symbol && display.endsWith(` ${symbol}`)) display = display.slice(0, -symbol.length - 1);
  if (!display || display === value || !/\d/.test(display)) return false;
  return isFigure(value) && !isWholeDollarsOf(display, value);
}
