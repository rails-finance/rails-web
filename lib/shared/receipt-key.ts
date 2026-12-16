// The identity a receipt is known by (components/shared/provenance.tsx): the receipt's label, the value it
// keys on and the token symbol. Every registered instance sharing the key is one figure: the locator pulse
// lights them all and a pick resolves to the first of them that is no echo.
//
// Inside one event card the key compares values without their sign and their thousands separators: a head
// states a change bare where its verb gives the direction ("Repaid 1,234.5"), signed where it does not, and
// the card's cells state the same change signed and grouped as their own grammar does. One event's figure
// under one label is one figure whatever sign it wears, and a repeat that names no token (an explanation's
// echo) is the figure under its label and value that does. A page-level scope spans many events and keeps the
// strict key. Nothing is rounded, and trailing zeros stay as they are.

/** A registered figure as the key reads it. */
export interface KeyedFigure {
  label: string;
  value: string;
  symbol: string | null | undefined;
}

/** The value as an event card's registry compares it: a leading `+`, `−` (U+2212) or `-` dropped, and the
 *  thousands commas. */
export function eventScopedValue(value: string): string {
  return value
    .trim()
    .replace(/^[+\u2212-]\s*/, "")
    .replace(/,/g, "");
}

/** `label|value|symbol`; a null symbol and "" agree. `eventScoped`: the value as `eventScopedValue` reads it. */
export function receiptKey(label: string, value: string, symbol: string | null | undefined, eventScoped = false) {
  return `${label}|${eventScoped ? eventScopedValue(value) : value}|${symbol ?? ""}`;
}

/** `f`'s key among the figures registered beside it. In an event's registry a figure with no symbol takes the
 *  symbol of the first figure with its label and value that names one. */
export function receiptKeyAmong(f: KeyedFigure, all: readonly KeyedFigure[], eventScoped: boolean): string {
  if (!eventScoped || f.symbol) return receiptKey(f.label, f.value, f.symbol, eventScoped);
  const value = eventScopedValue(f.value);
  const twin = all.find((x) => x.symbol && x.label === f.label && eventScopedValue(x.value) === value);
  return receiptKey(f.label, f.value, twin?.symbol, true);
}
