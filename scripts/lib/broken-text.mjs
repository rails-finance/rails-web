// The words a value leaves in a sentence when code prints it without reading it: an object, a missing
// field, a sum over one. No receipt states any of them.

const BROKEN = /\[object |\bundefined\b|\bNaN\b/;

/** Each text in `value` (a receipt, or any part of one) that holds such a word, as `<path>: <text>`. */
export function brokenTexts(value, path = "") {
  if (typeof value === "string") return BROKEN.test(value) ? [`${path}: ${value}`] : [];
  if (typeof value === "number") return Number.isNaN(value) ? [`${path}: NaN`] : [];
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) => brokenTexts(v, path ? `${path}.${k}` : k));
}
