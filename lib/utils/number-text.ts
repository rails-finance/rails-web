// A number's text in "en-US", from one formatter per set of options: a
// `toLocaleString` call with options sets up a formatter each time, and a
// timeline prints about 120 figures a card. Dependency-free, so a module
// node's type stripping loads can import it.

/** The options the site's numbers are printed with. */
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
  // Every option it is given, a type's wider ones included.
  let key = "";
  for (const k of Object.keys(options)) key += `${k}:${(options as Record<string, unknown>)[k]}|`;
  let f = formatters.get(key);
  if (!f) formatters.set(key, (f = new Intl.NumberFormat("en-US", options)));
  return f.format(value);
}
