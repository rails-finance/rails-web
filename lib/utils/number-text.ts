// A number's text in "en-US", from one formatter per set of options: a
// `toLocaleString` call with options sets up a formatter each time, and a
// timeline prints about 120 figures a card. Dependency-free, so a module
// node's type stripping loads can import it.

/** The options the formatters are kept by. Adding one here means adding it to
 *  the key below. */
export type NumberTextOptions = Pick<
  Intl.NumberFormatOptions,
  | "style"
  | "currency"
  | "useGrouping"
  | "minimumFractionDigits"
  | "maximumFractionDigits"
  | "minimumSignificantDigits"
  | "maximumSignificantDigits"
>;

const formatters = new Map<string, Intl.NumberFormat>();
const plain = new Intl.NumberFormat("en-US");

/** `value.toLocaleString("en-US", options)`, the same text. */
export function numberText(value: number | bigint, options?: NumberTextOptions): string {
  if (!options) return plain.format(value);
  const o = options;
  const key = `${o.minimumFractionDigits}|${o.maximumFractionDigits}|${o.minimumSignificantDigits}|${o.maximumSignificantDigits}|${o.useGrouping}|${o.style}|${o.currency}`;
  let f = formatters.get(key);
  if (!f) formatters.set(key, (f = new Intl.NumberFormat("en-US", o)));
  return f.format(value);
}
