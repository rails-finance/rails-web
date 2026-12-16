// Whether a receipt offers the notation (?) beside its exact value (components/shared/provenance.tsx). The
// notation modal explains a compact or rounded figure (K, M, B). A sheet's dollar cell shows whole dollars over
// its cents ("$2,201" over "$2,200.88", "$0" over "$0.00"): the cents print beneath the face, and the modal's
// K/M/B has nothing to say about them, so that pair takes no link (rails-ops ui-jobs 1051); nor does a face in
// words ("No change" over "$0.00"). Pure, so a unit test runs the same rule.

/** Whether a receipt's exact value is a figure, the notation modal's subject; a name or an address is none. */
export function isFigure(value: string): boolean {
  const t = value.replace(/[−+$,%\s]/g, "");
  return t !== "" && !/x/i.test(t) && Number.isFinite(Number(t));
}

const WHOLE_FACE = /^([+−-]?)\$(\d{1,3}(?:,\d{3})*)$/;
const CENTS_VALUE = /^([−-]?)\$(\d{1,3}(?:,\d{3})*\.\d+)$/;

/** Whether a dollar face is its value rounded to whole dollars ("$2,201" for "$2,200.88", "−$12" for "−$12.34",
 *  "▼ $1,000" for "−$999.90", "$0" for "$0.00"). A change's arrow is its sign; a face of zero dollars takes
 *  either sign. */
export function isWholeDollarsOf(display: string, value: string): boolean {
  const d = WHOLE_FACE.exec(display.replace(/^▲\s*/, "+").replace(/^▼\s*/, "−"));
  const v = CENTS_VALUE.exec(value);
  if (!d || !v) return false;
  const face = Number(d[2].replace(/,/g, ""));
  if (Math.round(Number(v[2].replace(/,/g, ""))) !== face) return false;
  return face === 0 || (d[1] === "−" || d[1] === "-") === (v[1] !== "");
}

/** Whether the receipt shows the notation (?) for a value shown as `display`: a figure whose face is a number that
 *  differs from it ("No change" is words), and no whole-dollar rounding of its cents. */
export function notationApplies(display: string | null | undefined, value: string): boolean {
  if (!display || display === value || !/\d/.test(display)) return false;
  return isFigure(value) && !isWholeDollarsOf(display, value);
}
