// A number's text in "en-US", from one formatter per set of options: a
// `toLocaleString` call with options sets up a formatter each time, and a
// timeline prints about 120 figures a card. This file imports nothing, so a
// test that loads it with no resolver can.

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
  // A missing figure throws and a string prints as it is, as they do there: a
  // formatter prints null as "0".
  if (typeof value !== "number" && typeof value !== "bigint") return (value as number).toLocaleString("en-US", options);
  if (!options) return plain.format(value);
  // Every option it is given, a type's wider ones included.
  let key = "";
  for (const k of Object.keys(options)) key += `${k}:${(options as Record<string, unknown>)[k]}|`;
  let f = formatters.get(key);
  if (!f) formatters.set(key, (f = new Intl.NumberFormat("en-US", options)));
  return f.format(value);
}

type FormatOptions = {
  style?: "decimal" | "currency" | "percent";
  currency?: string;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  prefix?: string;
  suffix?: string;
};

export const toLocaleStringHelper = (value: number, options: FormatOptions = {}): string => {
  const {
    style = "decimal",
    currency,
    minimumFractionDigits,
    maximumFractionDigits,
    prefix = "",
    suffix = "",
  } = options;

  const formatOptions: Intl.NumberFormatOptions = {
    style,
    minimumFractionDigits,
    maximumFractionDigits,
  };

  if (style === "currency" && currency) {
    formatOptions.currency = currency;
  }

  const formatted = numberText(value, formatOptions);
  return `${prefix}${formatted}${suffix}`;
};

/** Two decimals from 1 up; below 1, four significant digits (0.9998, 0.0000312),
 *  never fewer than two decimals and never more than eight. Under 1e-8 the
 *  tiny-amount floor text stands in. */
export const formatPrice = (value: number): string => {
  const a = Math.abs(value);
  if (a === 0 || a >= 1 || !Number.isFinite(a)) {
    return toLocaleStringHelper(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (a < 1e-8) return value < 0 ? "-<0.00000001" : "<0.00000001";
  const decimals = Math.min(8, Math.max(2, 3 - Math.floor(Math.log10(a))));
  return toLocaleStringHelper(value, { minimumFractionDigits: 2, maximumFractionDigits: decimals });
};

// Cents, grouped: "$2,725,629.68". A positive amount under a cent reads
// "< $0.01", never a false "$0.00".
export const formatUsdValue = (value: number): string => {
  // A figure with no price (not a number) prints no figure (ui-jobs 743).
  if (!Number.isFinite(value)) return "—";
  if (value > 0 && value < 0.01) return "< $0.01";
  return toLocaleStringHelper(value, {
    prefix: "$",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export const formatNumber = (value: number): string => {
  const s = toLocaleStringHelper(value);
  // Strict chain-state: a non-zero magnitude must never collapse to "0". The
  // default 3-dp rounding renders anything below ~5e-4 as "0" — a false zero for
  // a balance the chain says is non-zero. Divert ONLY that case (the normal
  // render parses back to 0 while the value isn't) to its real magnitude.
  if (value !== 0 && Number.isFinite(value) && parseFloat(s) === 0) return formatTinyNonZero(value);
  return s;
};

/** The smallest magnitude a display amount states in digits. */
export const TINY_AMOUNT_FLOOR = 1e-6;
export const TINY_AMOUNT_FLOOR_TEXT = "<0.000001";

/** A sub-precision non-zero magnitude, stated plainly and never in exponent
 *  form. Reached via the false-zero guards in formatNumber / fmtSpine, so it
 *  never touches normally-sized values.
 *
 *  The rule: three significant digits down to 0.000001 (0.00512 cbBTC,
 *  0.00000836 LINK), and "<0.000001" below that (a negative reads
 *  "-<0.000001"). Significant digits keep a BTC-class amount stated: 0.00512
 *  cbBTC reads 0.00512. The floor hides at most 0.000001 of a token: about
 *  $0.08 of BTC at $83,000 (28 Sep 2026), the highest-priced asset listed.
 *  Where the floor applies the exact decimal belongs in a tooltip:
 *  <AmountText> (components/shared/amount-text.tsx) adds one. */
export const formatTinyNonZero = (value: number): string => {
  if (Math.abs(value) < TINY_AMOUNT_FLOOR) return `${value < 0 ? "-" : ""}${TINY_AMOUNT_FLOOR_TEXT}`;
  return numberText(value, { maximumSignificantDigits: 3 });
};

/** Whether a formatted amount is a floor ("<0.000001", "<0.01") standing in
 *  for a figure too small to state, so its exact value needs a tooltip. */
export const isFloorText = (text: string): boolean => /^[+\-\u2212]?\s*</.test(text.trim());

// Exact scaled value from an integer wei string — no float rounding, so the
// reveal-on-hover shows the chain's precise balance (the exact
// figure behind the compact headline). Trims trailing zeros. Integer input only
// (numeric(78,0) balances); any fractional tail is dropped.
export const formatUnitsExact = (raw: string | null | undefined, decimals: number): string => {
  let s = (raw ?? "").trim().split(".")[0];
  if (!s) return "0";
  const neg = s.startsWith("-");
  if (neg) s = s.slice(1);
  s = s.replace(/^0+/, "") || "0";
  if (decimals <= 0) return (neg && s !== "0" ? "-" : "") + s;
  if (s.length <= decimals) s = "0".repeat(decimals - s.length + 1) + s;
  const cut = s.length - decimals;
  let out = (s.slice(0, cut) + "." + s.slice(cut)).replace(/\.?0+$/, "");
  if (out === "" || out === "-") out = "0";
  return (neg && out !== "0" ? "-" : "") + out;
};

/** Thousands separators in every plain digit run of four or more in a figure's
 *  integer part: "1234567.123456789 USDC" reads "1,234,567.123456789 USDC".
 *  A fraction, an already grouped number, shorter runs and digits inside a
 *  word (a symbol: "PT-sUSDE-27NOV2025") are left as they are. The face for
 *  an exact decimal; the raw string stays on the data attribute. */
export const groupDigits = (text: string): string =>
  text.replace(/(?<![\d.,\p{L}])\d{4,}(?![\d,\p{L}])/gu, (run) => run.replace(/\B(?=(\d{3})+(?!\d))/g, ","));

/** A before and an after figure that print alike although their exact values
 *  differ, widened to the fewest fixed decimals, two at least and ten at most,
 *  that tell them apart ("55,258.49 → 55,258.29"). Null where the pair already
 *  differs, is equal, or is a million or more (the compact form stands). */
export const widenPair = (
  shownBefore: string,
  shownAfter: string,
  beforeExact: string,
  afterExact: string,
): { before: string; after: string } | null => {
  if (shownBefore !== shownAfter) return null;
  const num = (e: string) =>
    Number(
      e
        .trim()
        .replace(/,/g, "")
        .replace(/^\u2212/, "-"),
    );
  const b = num(beforeExact);
  const a = num(afterExact);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b || Math.abs(a) >= 1e6 || Math.abs(b) >= 1e6) return null;
  for (let d = 2; d <= 10; d++) {
    const fmt = (n: number) => numberText(n, { minimumFractionDigits: d, maximumFractionDigits: d });
    if (fmt(b) !== fmt(a)) return { before: fmt(b), after: fmt(a) };
  }
  return null;
};

// Float rendering for the provenance trace: the 15 significant digits a double
// holds, to the token's decimals, so there's no invented 3-dp rounding and no
// float noise, regrouped with thousands separators. Where the source is an integer-wei string, prefer
// formatUnitsExact (no float in the path at all).
export const formatExact = (value: number, decimals = 18): string => {
  if (!Number.isFinite(value)) return String(value);
  const neg = value < 0;
  // A double holds 15 significant digits for certain; digits 16 and 17 are the
  // residue of the arithmetic that produced it (133.47050099999979 for
  // 133.470501). Round to 15, then to the token's decimals (18 for a ratio or
  // a price), and let Intl drop the trailing zeros.
  // exponent-safe: the string is parsed back to a number and printed by Intl, never shown
  const clean = Number(Math.abs(value).toPrecision(15));
  const body = numberText(clean, {
    useGrouping: false,
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.min(Math.max(decimals, 0), 20),
  });
  const [int, frac] = body.split(".");
  const grouped = numberText(BigInt(int));
  return `${neg && body !== "0" ? "-" : ""}${grouped}${frac ? `.${frac}` : ""}`;
};

/** BTC-class, ETH-class and gold tokens: a unit is worth thousands of
 *  dollars, so "<0.01" on a headline would hide up to about $830 of BTC, $41
 *  of gold (28 Sep 2026 prices) or about $40 of ETH.
 *  Matches WBTC, cbBTC, tBTC, BTC.b, WBTC18, cbBTC18, LBTC and every other
 *  symbol containing "BTC"; ETH and its wrapped and staked forms (WETH,
 *  stETH, wstETH, cbETH, rETH, weETH, ezETH, rsETH, wrsETH, osETH); and
 *  XAUt, XAUT0 and PAXG. A cToken or mToken of ETH (cETH, mWETH) is a
 *  fraction of an ETH and stays out. */
export const isHighValueUnit = (symbol: string | null | undefined): boolean =>
  !!symbol &&
  (/btc/i.test(symbol) || /^(xau|paxg)/i.test(symbol) || /^(w|st|wst|cb|r|we|ez|rs|wrs|os)?eth$/i.test(symbol));

// Plain decimal for a data export (CSV cell): every digit String(n) would
// give, without its exponent form below 1e-6 or above 1e21, and ungrouped.
export const toPlainDecimal = (value: number): string => {
  if (!Number.isFinite(value)) return String(value);
  const s = String(value);
  if (!s.includes("e")) return s;
  return numberText(value, { useGrouping: false, maximumFractionDigits: 20 });
};

// Swap Intl's ASCII hyphen for the real U+2212 minus on a value that can
// render negative — a valuation or net figure (an underwater equity), never
// a balance, which can never be negative. Idempotent on an already-positive
// string.
export const withRealMinus = (s: string): string => s.replace(/^-/, "−");

// "A" vs "An" for a display name or symbol dropped into a sentence. Read by
// spelling, with named exceptions for an acronym that spells with a vowel but
// SOUNDS like a consonant (USDaf reads "you-ess-dee-af", so "a", not "an").
const CONSONANT_SOUND_VOWEL_SPELLING = new Set(["USDaf"]);
export const indefiniteArticle = (word: string): "A" | "An" =>
  CONSONANT_SOUND_VOWEL_SPELLING.has(word) || !/^[aeiou]/i.test(word) ? "A" : "An";

const PLAIN_DECIMAL = /^-?\d+(\.\d+)?$/;

/** A number's string with its exponent written out ("1e-8" → "0.00000001"),
 *  digit for digit: a server that prints a float sends one below 1e-6 or from
 *  1e21 up. Any other string comes back as it is. */
export function withoutExponent(s: string): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?e([+-]?\d{1,3})$/i.exec(s);
  if (!m) return s;
  const [, sign, int, frac = "", exp] = m;
  const digits = int + frac;
  const point = int.length + Number(exp);
  const whole = point > 0 ? digits.slice(0, point).padEnd(point, "0") : "0";
  const part = point > 0 ? digits.slice(point) : "0".repeat(-point) + digits;
  const rest = part.replace(/0+$/, "");
  return `${sign}${whole.replace(/^0+(?=\d)/, "")}${rest ? `.${rest}` : ""}`;
}

/** x − y on plain decimal strings, exactly (no float in the path). Null when
 *  either is not a plain decimal. */
export function decimalSub(x: string, y: string): string | null {
  const [a, b] = [withoutExponent(x), withoutExponent(y)];
  if (!PLAIN_DECIMAL.test(a) || !PLAIN_DECIMAL.test(b)) return null;
  const scale = Math.max(a.split(".")[1]?.length ?? 0, b.split(".")[1]?.length ?? 0);
  const toInt = (s: string): bigint => {
    const neg = s.startsWith("-");
    const [i, f = ""] = (neg ? s.slice(1) : s).split(".");
    const v = BigInt(i + f.padEnd(scale, "0"));
    return neg ? -v : v;
  };
  const d = toInt(a) - toInt(b);
  const neg = d < BigInt(0);
  const abs = (neg ? -d : d).toString().padStart(scale + 1, "0");
  const whole = scale > 0 ? abs.slice(0, -scale) : abs;
  const frac = scale > 0 ? abs.slice(-scale).replace(/0+$/, "") : "";
  const out = frac ? `${whole}.${frac}` : whole;
  return neg && out !== "0" ? `-${out}` : out;
}

/** a + b on plain decimal strings, exactly. Null when either is not a plain decimal. */
export const decimalAdd = (a: string, b: string): string | null =>
  decimalSub(a, b.startsWith("-") ? b.slice(1) : `-${b}`);

/** Plain decimal strings multiplied, every digit kept; null where one is no plain decimal. */
export function decimalProduct(parts: readonly string[]): string | null {
  if (!parts.every((p) => PLAIN_DECIMAL.test(p))) return null;
  const places = parts.reduce((n, p) => n + (p.split(".")[1] ?? "").length, 0);
  const raw = parts.reduce((r, p) => r * BigInt(p.replace(".", "")), BigInt(1));
  return shiftDecimal(raw.toString(), places);
}

/** a ÷ b on plain decimal strings to `scale` decimals, truncated toward zero (the floor a uint256 division takes:
 *  Liquity's ETHLot = LUSDLot × 10^18 ÷ price is a wei figure, 18 decimals cut). Trailing zeros dropped. Null when
 *  either is not a plain decimal or b is zero. */
export function decimalDiv(a: string, b: string, scale = 18): string | null {
  if (!PLAIN_DECIMAL.test(a) || !PLAIN_DECIMAL.test(b) || !Number.isInteger(scale) || scale < 0) return null;
  const parse = (s: string): { v: bigint; places: number } => {
    const neg = s.startsWith("-");
    const [i, f = ""] = (neg ? s.slice(1) : s).split(".");
    const v = BigInt(i + f);
    return { v: neg ? -v : v, places: f.length };
  };
  const x = parse(a);
  const y = parse(b);
  if (y.v === BigInt(0)) return null;
  // a ÷ b = (x.v ÷ 10^x.places) ÷ (y.v ÷ 10^y.places); scaled by 10^scale, BigInt division truncates toward zero.
  const ten = BigInt(10);
  const q = (x.v * ten ** BigInt(y.places + scale)) / (y.v * ten ** BigInt(x.places));
  const neg = q < BigInt(0);
  const out = shiftDecimal((neg ? -q : q).toString(), scale);
  return neg && out !== "0" ? `-${out}` : out;
}

/** An exact plain-decimal string grouped with thousands separators
 *  ("-5205.71498" → "-5,205.71498"): the string's own digits, no float. A
 *  string that is no decimal ("—", one already grouped) stands as it is. */
export const formatExactDecimal = (text: string): string => {
  const s = withoutExponent(text);
  if (!PLAIN_DECIMAL.test(s)) return text;
  const neg = s.startsWith("-");
  const [int, frac] = (neg ? s.slice(1) : s).split(".");
  return `${neg ? "-" : ""}${numberText(BigInt(int))}${frac ? `.${frac}` : ""}`;
};

/** An exact figure's number: a receipt value may carry thousands separators
 *  (formatExact, formatExactDecimal: commas, or a locale's no-break and thin
 *  spaces) and a typographic minus or a "+", which Number() reads as NaN.
 *  NaN for a figure with no digits left (empty, or separators alone). */
export const exactNumber = (s: string): number => {
  const t = s
    .trim()
    .replace(/[,\u00a0\u202f\u2009]/g, "")
    .replace(/^\u2212/, "-")
    .replace(/^\+/, "");
  return t === "" ? NaN : Number(t);
};

/** A difference of two balances to the places a double holds for a balance of
 *  `held`'s size: the digits after them are the subtraction's noise. */
const formatDifference = (value: number, held: number): string =>
  formatExact(value, placesHeld(Math.max(Math.abs(held), Math.abs(value))));

/** The places after the point a double of this size holds. */
export const placesHeld = (size: number): number =>
  size > 0 ? Math.min(Math.max(14 - Math.floor(Math.log10(size)), 0), 18) : 18;

/** A `formatDifference` figure's receipt value, marked with the places it
 *  holds, for a group that sums it. */
export const differenceValue = (value: number, held: number): { value: string; approx: number } => ({
  value: formatDifference(value, held),
  approx: placesHeld(Math.max(Math.abs(held), Math.abs(value))),
});

/** What the receipt of a figure marked `approx` says. */
export const DIFFERENCE_NOTE = "The last digits are approximate.";

/** A plain decimal string rounded half up, by its digits, to `places`. */
export function roundDecimal(s: string, places: number): string {
  const minus = s.startsWith("-");
  const [int, frac = ""] = s.replace(/^-/, "").split(".");
  if (frac.length <= places) return s;
  const up = frac[places] >= "5" ? 1 : 0;
  const digits = (BigInt(int + frac.slice(0, places)) + BigInt(up)).toString().padStart(places + 1, "0");
  const body = places > 0 ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits;
  const bare = body.includes(".") ? body.replace(/\.?0+$/, "") : body;
  return minus && bare !== "0" ? `-${bare}` : bare;
}

/** Amounts summed digit for digit. `approx`: the fewest places one of them
 *  holds, where a member's last digits are approximate. */
export interface DecimalSum {
  digits: string;
  approx?: number;
}

/** `sum` with one more amount. An approximate amount joins at the places it
 *  holds. Null where the amount is no plain decimal string. */
export function addDecimal(sum: DecimalSum, amount: string, approx?: number): DecimalSum | null {
  if (!PLAIN_DECIMAL.test(amount)) return null;
  const digits = decimalAdd(sum.digits, approx == null ? amount : roundDecimal(amount, approx));
  if (digits == null) return null;
  return approx == null && sum.approx == null
    ? { digits }
    : { digits, approx: Math.min(sum.approx ?? Infinity, approx ?? Infinity) };
}

/** The sum as a receipt states it: every digit, or cut to the places held. */
export const decimalSumText = ({ digits, approx }: DecimalSum): string =>
  formatExactDecimal(approx == null ? digits : roundDecimal(digits, approx));

/** The exact figure for a value that arrives as a decimal string: the string's
 *  own digits when it is a plain decimal (trailing zeros dropped), else the
 *  float's. A float cannot hold what an 18-decimal token carries, so the string
 *  is the source wherever there is one. */
export const formatExactFromString = (s: string | null | undefined, fallback: number): string => {
  if (s == null || !PLAIN_DECIMAL.test(s)) return formatExact(fallback);
  const [int, frac = ""] = s.split(".");
  const trimmed = frac.replace(/0+$/, "");
  const out = formatExactDecimal(trimmed ? `${int}.${trimmed}` : int);
  return out === "-0" ? "0" : out;
};

/** An amount's magnitude as the receipt keys it: the digits of its decimal string (a row's field, or a read's
 *  raw scaled), grouped; a float at 15 digits where no string is in hand. */
export function exactAbs(s: string | null | undefined, fallback = Number(s ?? 0)): string {
  return formatExactFromString(s?.trim().replace(/^[-+\u2212]/, ""), Math.abs(fallback));
}

/** Move the decimal point of an integer string `places` to the left — exact
 *  string arithmetic, so the result carries every digit the raw has. */
export function shiftDecimal(raw: string, places: number): string {
  const neg = raw.startsWith("-");
  const digits = (neg ? raw.slice(1) : raw).replace(/^0+/, "") || "0";
  const padded = digits.padStart(places + 1, "0");
  const int = padded.slice(0, padded.length - places);
  const frac = padded.slice(padded.length - places).replace(/0+$/, "");
  return `${neg ? "-" : ""}${int}${frac ? `.${frac}` : ""}`;
}

/** A name on the chart inside a sentence: its plain words lowercased, an
 *  acronym or a token's name kept ("the health factor", "the LTV", "the
 *  pending pETH"). */
export const viewWord = (name: string) => name.replace(/(?<![\w-])[A-Z][a-z]+(?![\w])/g, (w) => w.toLowerCase());
