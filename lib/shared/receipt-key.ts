// The identity a receipt is known by (components/shared/provenance.tsx): the receipt's label, the value it
// keys on and the token symbol. Every registered instance sharing the key is one figure: the locator pulse
// lights them all and a pick resolves to the first of them that is no echo.
//
// Inside one event card the key compares values without their sign and their thousands separators: a head
// states a change bare where its verb gives the direction ("Repaid 1,234.5"), signed where it does not, and
// the card's cells state the same change signed and grouped, as the cell grammar does. One event's figure
// under one label is one figure whatever sign it wears, and a repeat that names no token (an explanation's
// echo) takes the symbol of the figure under the same label and value. A figure in no token (`""`) takes
// none. A card spanning several events (a run, a group) and a page-level scope keep the strict key. Trailing
// fractional zeros drop ("1,000.50" is "1000.5"); no digit is rounded.

/** A registered figure as the key reads it. */
export interface KeyedFigure {
  label: string;
  value: string;
  symbol: string | null | undefined;
}

/** The value as an event card's registry compares it: a leading `+`, `−` (U+2212) or `-` dropped, the
 *  thousands commas, and a plain decimal's trailing fractional zeros (with a "." they leave bare). */
export function eventScopedValue(value: string): string {
  return value
    .trim()
    .replace(/^[+\u2212-]\s*/, "")
    .replace(/,/g, "")
    .replace(/^(\d+)\.(\d*?)0+$/, (_, int: string, frac: string) => (frac ? `${int}.${frac}` : int));
}

/** `label|value|symbol`; a null symbol and "" agree. `eventScoped`: the value as `eventScopedValue` reads it. */
export function receiptKey(label: string, value: string, symbol: string | null | undefined, eventScoped = false) {
  return `${label}|${eventScoped ? eventScopedValue(value) : value}|${symbol ?? ""}`;
}

/** Every figure's key, the list each symbol-less figure searches built once. */
export function receiptKeysAmong(all: readonly KeyedFigure[], eventScoped: boolean): string[] {
  return all.map((f) => receiptKeyAmong(f, all, eventScoped));
}

/** The instances a pinned receipt lights: its key, each entry's id with its signature, and each entry's node. */
export interface LocatedTargets {
  key: string;
  ids: readonly string[];
  nodes?: readonly unknown[];
}

/** A registry change moves the pill only where the key or the instances it names changed: an entry added or
 *  gone, re-registered with new content, or drawn by a new node. */
export function sameTargets(a: LocatedTargets | null, b: LocatedTargets): boolean {
  if (a == null || a.key !== b.key || a.ids.length !== b.ids.length) return false;
  if (!a.ids.every((id, i) => id === b.ids[i])) return false;
  const an = a.nodes ?? [];
  const bn = b.nodes ?? [];
  return an.length === bn.length && an.every((n, i) => n === bn[i]);
}

/** `f`'s key among the figures registered beside it. In an event's registry a figure whose symbol is unset
 *  (null) takes the symbol of the first figure with its label and value that names one; `""` stays as it is. */
export function receiptKeyAmong(f: KeyedFigure, all: readonly KeyedFigure[], eventScoped: boolean): string {
  if (!eventScoped || f.symbol != null) return receiptKey(f.label, f.value, f.symbol, eventScoped);
  const value = eventScopedValue(f.value);
  const twin = all.find((x) => x.symbol && x.label === f.label && eventScopedValue(x.value) === value);
  return receiptKey(f.label, f.value, twin?.symbol, true);
}
