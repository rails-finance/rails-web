// One receipt per figure, checked mechanically across the families (rails-ops ui-jobs 1042, 1046). Each family's
// event card is drawn through its components (receipt-families.dom.tsx) on its event page and as an opened timeline
// row, and every entry its registry holds is read (receipt-families.collect.mjs). Within one receipt label:
//   - the entries stating one value (as an event card compares values: sign, thousands commas and trailing
//     fractional zeros dropped, and a leading "$") hold one key, so no symbol or sign splits a figure;
//   - no two values are one figure printed twice, the shorter a rounding of the longer: a float's 15 digits
//     against the decimal string's 22, a face's decimals, whole number or compact form ("1.23K") against the exact
//     figure, or a float subtraction's noise (0.30000000000000004 against 0.3), read only where one of the pair
//     has 15 or more significant digits. A pair whose digits past the shorter's last place are a millionth of that
//     place or less is two figures (1000 against 1000.000000001: a small move on a large balance).
// Across labels: one value in one token from one source (the receipt's via line, which names the log field or the
// read) is one figure, so it registers under one label.
// Each card names the figures it states more than once (REPEATS): each registers at least twice under one key with
// its exact value, so a site that stops registering, or registers a rounded figure, fails.
// A non-zero dollar figure on the sheet keys on its cents (or its exact value): two figures whose whole dollars
// agree are two receipts (ui-jobs 1047).
// No receipt holds "[object", "undefined" or "NaN" in any of its texts.
// A label that names different figures by design is exempt only through ALLOW, two labels over one source only
// through ALLOW_LABELS, each with its reason.
// Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { eventScopedValue, receiptKeysAmong } from "../../lib/shared/receipt-key.ts";
import { formatExact } from "../../lib/utils/format.ts";
import { collectFamilyCard } from "./receipt-families.collect.mjs";
import { brokenTexts } from "../lib/broken-text.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { notationApplies } = await import("../../lib/shared/prov-notation.ts");
const { figureHead } = await import("../../lib/shared/figure-text.ts");

/** `<family>:<label>` → why the label's values are one prov stating different figures. Empty: a label whose
 *  entries state different values (PWN's deadline before, after and change; a transition's before and after; a
 *  party chip's address beside an amount) is no split by the rules above, so it needs no entry. */
const ALLOW = {};

/** `<family>:<label> / <label>` (the labels sorted) → why two labels over one value and one source are two
 *  figures. */
const ALLOW_LABELS = {
  "liquity-v1-dust-redemption:Collateral before this event, in USD: the amount times the price, each … / ETH moved, in USD: the amount times the price, each price at the block …":
    "the collateral before and the ETH left over, a dust redemption apart: two figures whose dollars agree to the cent",
  "liquity-v1-two-draws-open-cells:Collateral after this event, in USD: the amount times the price, each p… / ETH moved, in USD: the amount times the price, each price at the block …":
    "an open's ETH deposited and the ETH the Trove holds after it: two figures, equal on an open",
  "liquity-v2-sp-compound:Deposit after / Deposit before this event":
    "the deposit before a compound, its yield in, and after it: two figures, equal where nothing is added or withdrawn",
  "liquity-v2-sp-compound:Collateral before this event / Collateral stashed after":
    "the stash before a compound and after it: two figures, equal where nothing is claimed",
  "polaris-priced:Before this event in US dollars: the amount times the price / Last event in US dollars: the amount times the price":
    "no event stands between the last one and this: two figures, equal where nothing accrued",
  "polaris-liquidation-priced:Before this event in US dollars: the amount times the price, the price … / Taken by the liquidation in US dollars: the amount times the price, the…":
    "the liquidation took the whole collateral: the collateral before and what was taken are two figures of one size",
  "polaris-liquidation-priced:Before this event in US dollars: the amount times the price / Cleared by the liquidation in US dollars: the amount times the price / Last event in US dollars: the amount times the price":
    "the liquidation cleared the whole debt: the debt last recorded, the debt before and what was cleared are figures of one size",
};

const PLAIN = /^\d+(\.\d+)?$/;
const COMPACT = /^(\d+(?:\.\d+)?)([KMBT])$/;
const POWER = { K: 3, M: 6, B: 9, T: 12 };

/** A shorter figure as a face: its number, the power of ten a compact suffix stands for, its digits before the
 *  suffix and their decimals. */
function faceOf(v) {
  const m = COMPACT.exec(v);
  const digits = m ? m[1] : v;
  const power = m ? POWER[m[2]] : 0;
  const decimals = digits.split(".")[1]?.length ?? 0;
  return { n: Number(digits) * 10 ** power, power, digits, decimals, compact: !!m };
}

/** A plain decimal rounded half-up to `k` decimals (`k` below zero: to tens, thousands…), as the integer count of
 *  10^-k it makes: the rounding a face applies to the decimal string, in BigInt so no double moves a half. */
function roundHalfUp(d, k) {
  const [i, f = ""] = d.split(".");
  const n = BigInt(i + f);
  const cut = f.length - k;
  if (cut <= 0) return n * BigInt(10) ** BigInt(-cut);
  const unit = BigInt(10) ** BigInt(cut);
  return (n + unit / BigInt(2)) / unit;
}

/** A plain decimal's significant digits: its digits from the first non-zero one, the point dropped. Leading zeros
 *  (0.00123's) count for none, trailing ones for one each. A sign or a thousands comma never reaches here: the
 *  splitter compares values as the card does, and `roundingOf` takes plain decimals only. */
function significantDigits(d) {
  return d.replace(".", "").replace(/^0+/, "").length;
}

/** Whether `a` (a plain decimal or a compact face) is `b` (a plain decimal with more decimals) printed shorter:
 *  a float's noise, or `b` rounded to `a`'s last place where the digits dropped are more than a millionth of that
 *  place. Noise is read only where the float's print has 15 or more significant digits:
 *    - `a` has 15 or more and lies within 1e-14 of `b` (a float's 15 digits against the decimal string's 22);
 *    - `b` has 15 or more, is a double's print, rounds half-up onto `a` and lies within 1e-10 of it, or two of
 *      `a`'s last bits where those are wider (0.30000000000000004 against 0.3; 0.19999999995343387, 1000000.2 −
 *      1000000, against 0.2). 1e-10 holds a subtraction's noise over balances to about a million (whose last bit
 *      is 1.2e-10); 1000000.000000001 sits 1e-9 from 1000000, outside both bounds: a token's figure. */
export function roundingOf(a, b) {
  if (!PLAIN.test(b) || !(PLAIN.test(a) || COMPACT.test(a))) return false;
  const f = faceOf(a);
  const nb = Number(b);
  const db = b.split(".")[1]?.length ?? 0;
  if (f.n === 0 || (!f.compact && f.decimals >= db) || (f.compact && f.n === nb)) return false;
  const gap = Math.abs(f.n - nb);
  if (!f.compact && significantDigits(a) >= 15 && gap <= Math.abs(nb) * 1e-14) return true;
  const onto = roundHalfUp(b, f.decimals - f.power) === BigInt(f.digits.replace(".", ""));
  const cap = Math.max(1e-10, 2 * Number.EPSILON * Math.abs(f.n));
  if (!f.compact && significantDigits(b) >= 15 && String(nb) === b && onto && gap <= cap) return true;
  const place = 10 ** (f.power - f.decimals);
  return onto && gap > place * 1e-6;
}

/** Each entry with its key, its value as the card compares it and its resolved token. */
function keyed(entries, eventScoped) {
  const keys = receiptKeysAmong(
    entries.map((e) => ({ label: e.label, value: e.value, symbol: e.symbol })),
    eventScoped,
  );
  // A currency marker is a symbol: "$0" and "0" are one figure.
  return entries.map((e, i) => ({
    ...e,
    key: keys[i],
    norm: eventScopedValue(e.value).replace(/^\$/, ""),
    token: keys[i].split("|").pop(),
  }));
}

/** The splits one card's entries show, as messages. */
export function splitsOf(family, entries, eventScoped) {
  const all = keyed(entries, eventScoped);
  const byLabel = new Map();
  for (const e of all) byLabel.set(e.label, [...(byLabel.get(e.label) ?? []), e]);
  const out = [];
  for (const [label, list] of byLabel) {
    if (ALLOW[`${family}:${label}`]) continue;
    const byValue = new Map();
    for (const e of list) byValue.set(e.norm, [...(byValue.get(e.norm) ?? []), e]);
    for (const [norm, same] of byValue) {
      const ks = new Set(same.map((e) => e.key));
      if (ks.size > 1) out.push(`${label} = ${norm}: ${[...ks].join("  /  ")}`);
    }
    const values = [...byValue.keys()];
    for (const a of values)
      for (const b of values)
        if (a !== b && roundingOf(a, b))
          out.push(`${label}: ${a} is ${b} rounded (${byValue.get(a)[0].value} / ${byValue.get(b)[0].value})`);
  }
  // One value, one token, one source: one figure, under one label.
  const bySource = new Map();
  for (const e of all) {
    if (!e.via || !/[1-9]/.test(e.norm)) continue;
    const k = `${e.norm}|${e.token}|${e.via}`;
    bySource.set(k, [...(bySource.get(k) ?? []), e]);
  }
  for (const same of bySource.values()) {
    const labels = [...new Set(same.map((e) => e.label))].sort();
    if (labels.length > 1 && !ALLOW_LABELS[`${family}:${labels.join(" / ")}`])
      out.push(
        `${[same[0].norm, same[0].token].filter(Boolean).join(" ")} from "${same[0].via}" under ${labels.length} labels: ${labels.join(" / ")}`,
      );
  }
  return out;
}

const LONG = "1234.567890123456789012";
const LONG2 = "5678.123456789012345678";
/** Per card (`<card>`, or `<card>|page` / `<card>|timeline` for one drawing), the figures it states more than once:
 *  [a phrase of the receipt label, the exact value]. Every card that states no figure twice is named in
 *  NO_REPEATS with why. */
const REPEATS = {
  "aave-v3": [["moved on the supplied side", LONG]],
  "aave-v3-liquidation": [
    ["repaid by the liquidator", LONG],
    ["seized in this liquidation", "1.234567890123456789"],
  ],
  spark: [["moved on the borrow/debt side", LONG]],
  "compound-v2": [["The DAI this operation moved", LONG]],
  "compound-v2-mint": [["The cDAI this operation created", "61728.39450617283945"]],
  moonwell: [["moved out of the position", LONG]],
  "moonwell-borrow": [["The USDC this operation moved", LONG]],
  morpho: [["of debt this event added or cleared", LONG]],
  fluid: [
    ["moved on the collateral leg", LONG],
    ["moved on the debt leg", LONG2],
  ],
  maple: [
    ["The USDC this operation moved", LONG],
    ["shares this operation burned", LONG2],
  ],
  makerdao: [
    ["Collateral (WETH) moved by this operation", LONG],
    ["Debt this event moved in US dollars", "$0.33"],
  ],
  // The debt before the event and after it each read $2,201 on the sheet; the carry row's figure repeats in the phone
  // column under its cents.
  "makerdao|page": [["Debt after the previous event in US dollars", "$2,200.88"]],
  frankencoin: [["collateral change this event made", LONG]],
  "frankencoin-challenge": [
    ["bidder paid for this slice", LONG],
    ["Debt the sale cleared", "1100.123456789012345678"],
  ],
  "frankencoin-shortfall": [["The shortfall the reserve covered", "12.345678901234567891"]],
  fx: [["Collateral (stETH) this row moved", "0.3"]],
  "fx-cells": [["fxUSD debt the position held AFTER this event", "1.1"]],
  "liquity-v1": [
    ["The ETH collateral this operation moved", LONG],
    ["ETH collateral the Trove held AFTER this event", "1235.367890123456789012"],
  ],
  "liquity-v1-redemption": [
    ["The ETH collateral this operation moved", LONG],
    ["The LUSD debt this operation moved", LONG2],
    ["Cleared, in USD", "−$5,678.12"],
  ],
  polaris: [["pETH the holder moved in this event", LONG]],
  "polaris-priced": [["pETH the holder moved in this event", LONG]],
  llamalend: [
    ["The WETH collateral this event moved", LONG],
    ["The crvUSD debt this event moved", LONG2],
  ],
  "pendle|timeline": [
    ["PT-weETH moved", LONG2],
    ["WETH moved", LONG],
  ],
  "moonwell-liquidation": [
    ["Debt (USDC) the liquidator repaid", LONG],
    ["Collateral seized in this liquidation", "12345678.12345678"],
  ],
  "compound-v2-liquidation": [["Collateral seized in this liquidation", "12345678.12345678"]],
  "compound-v2-liquidation-title|timeline": [["Collateral seized in this liquidation", "12345678.12345678"]],
  "moonwell-liquidation-title|timeline": [["Collateral seized in this liquidation", "12345678.12345678"]],
  "fluid-liquidation-title|timeline": [
    ["WETH seized from this position", "0.2"],
    ["USDC cleared for this position", "0.2"],
  ],
  "fluid-liquidation": [
    ["WETH seized from this position", "0.2"],
    ["USDC cleared for this position", "0.2"],
  ],
  "liquity-v2": [
    ["Debt (BOLD) change from this operation", "0.3"],
    ["Collateral (WETH) moved by this operation", LONG],
    ["WETH this event moved, in US dollars", "$3,086,419.73"],
  ],
  asymmetry: [
    ["Collateral moved by this operation", LONG],
    ["Collateral after this event", "1235.367890123456789012"],
  ],
  basedollar: [
    ["Collateral moved by this operation", LONG],
    ["Collateral after this event", "1235.367890123456789012"],
  ],
  ebisu: [
    ["Collateral moved by this operation", LONG],
    ["Collateral after this event", "1235.367890123456789012"],
  ],
  "asymmetry-today": [["Debt (USDaf) this event moved, in US dollars", "$0.30"]],
  "asymmetry-liquidation": [
    ["Collateral taken by the liquidation", "1"],
    ["Collateral surplus", "1233.567890123456789012"],
    ["Debt the Stability Pool absorbed", "1500.123456789012345678"],
    ["Debt redistributed", "500.676543210987654322"],
  ],
  "cow|timeline": [
    ["Sold", LONG],
    ["Bought", "5678.123456"],
  ],
  "sky-savings": [["USDS this deposit paid in, in US dollars", LONG]],
  pwn: [
    ["Credit advanced (USDC)", LONG2],
    ["Collateral locked (WETH)", LONG],
    ["Total repayment owed (USDC)", "5678.923456789012345678"],
  ],
  "pwn-extended|timeline": [["The loan's deadline as an extension moved it", "2025-08-07 18:40 UTC"]],
  "aave-v4-title|timeline": [
    ["Collateral seized in the liquidation", "1.234567890123456789"],
    ["Debt repaid by the liquidation", LONG2],
  ],
  "aave-v4-supply-title|timeline": [["Amount supplied", LONG]],
  "liquity-v1-dust-redemption": [["ETH left over", "0.99999992"]],
  "liquity-v1-full-redemption": [["ETH left over", "1.234923456790567901"]],
  "liquity-v1-full-redemption-read": [["ETH left over", "1.234469116045875842"]],
  "liquity-v1-full-redemption-read-cells": [
    ["ETH left over", "1.234469116045875842"],
    ["ETH taken from the Trove", "2.271703723460296997"],
  ],
  "liquity-v1-full-redemption-cells": [
    ["ETH left over", "1.234923456790567901"],
    ["Debt cancelled", "5678.123456789012345678"],
    ["Debt cancelled", "200"],
  ],
  "liquity-v1-draw-cells": [
    ["LUSD the owner received", "5000.123456789012345678"],
    ["Borrowing fee", "25.123456789012345678"],
    ["Borrowing fee, in USD", "$25.12"],
  ],
  // The head, the sheet, the explanation and the debt cell's notes key the received on the read once it lands.
  "liquity-v1-draw-ctx-cells": [
    ["LUSD the owner received", "4321.987654321098765432"],
    ["Borrowing fee", "21.609938271605493827"],
  ],
  // An open and a draw in one transaction: each card's debt added at the head, the sheet and the explanation.
  "liquity-v1-two-draws-open-cells": [["The LUSD debt this operation moved", "2210.124074072957407406"]],
  "liquity-v1-two-draws-adjust-cells": [["The LUSD debt this operation moved", "1005.992592592704259259"]],
  // A close that applied a redistribution: the collateral's event row in dollars, in both of the sheet's columns.
  "liquity-v2-redemption-zombie": [
    ["Debt (BOLD) this event moved, in US dollars", "$1,022.00"],
    ["WETH this event moved, in US dollars", "$1,000.00"],
  ],
  "liquity-v2-redemption": [
    ["Debt (BOLD) this event moved, in US dollars", "$1,022.00"],
    ["WETH this event moved, in US dollars", "$1,000.00"],
  ],
  "liquity-v2-close-redist": [["WETH this event moved, in US dollars", "$4,058.64"]],
  // Recovery Mode: no fee logged, the debt added is the LUSD received.
  "liquity-v1-draw-recovery-cells": [["LUSD the owner received", "3456.789012345678901234"]],
  "liquity-v1-title|timeline": [
    ["The ETH collateral this operation moved", LONG],
    ["The LUSD debt this operation moved", LONG2],
  ],
  "liquity-v1-redemption-title|timeline": [
    ["The ETH collateral this operation moved", LONG],
    ["The LUSD debt this operation moved", LONG2],
  ],
  "liquity-v2-sp": [
    ["Deposited or withdrawn", LONG],
    ["Deposit after", "1235.367890123456789012"],
  ],
  "liquity-v2-sp-compound": [["Deposit after", "1247.713569024691356903"]],
  "liquity-v1-sp": [["Deposited or withdrawn", LONG]],
  "liquity-v1-staking": [["Staked or unstaked", LONG]],
  "liquity-v2-redeemer|timeline": [["WETH paid out of the Trove", "2.271249382715604938"]],
  "liquity-v2-delegate-run": [["rate after the last adjustment", "6.25%"]],
  "surplus-claim": [
    ["Collateral claimed for this Trove", "1.234567890123456789"],
    ["Paid to the owner", "1.358024679135802467"],
    ["Other Troves' surplus", "0.123456789012345678"],
  ],
  // The explanation's bullet echoes the sheet's before and total.
  "run-usd": [
    ["Debt before these events", "$2,000.80"],
    ["Debt after these events", "$2,201.21"],
  ],
  "basedollar-operation": [
    ["Collateral moved by this act", "2.123456789012345678"],
    ["BD debt this Trove received from a liquidation on its branch", "12.345678901234567891"],
    ["Collateral this Trove received from a liquidation on its branch", "0.111111111111111111"],
  ],
  "basedollar-redemption": [
    ["Collateral moved by this operation", "0.493827156049382715"],
    ["BD debt moved by this operation", "1234.567890123456789012"],
    ["Redemption fee left in this Trove", "0.001234567890123456"],
    ["The whole redemption on this branch", "4000.987654321098765432"],
  ],
  "surplus-claim-v1": [
    ["Collateral claimed for this Trove", "1.234567890123456789"],
    ["Paid to the owner", "1.358024679135802467"],
    ["Other Troves' surplus", "0.123456789012345678"],
  ],
  // The sheet's dollar figures repeat in its phone column.
  "aave-v3-prev": [["The WETH this transaction moved, in USD", "−$1,250.00"]],
  "aave-v3-prev-flat": [["The WETH this transaction moved, in USD", "−$1,250.00"]],
  "flow-moment|page": [
    ["WETH held at the close", "$3,086.42"],
    ["WETH interest to the close", "$86.42"],
    // A $1-face debt's dollar cell is its amount's figure.
    ["BOLD owed at the close", "2,000.50"],
  ],
  "flow-moment-unit|page": [["WETH held at the close", "3,086.420000"]],
  "flow-moment-unit-face|page": [
    ["WETH held at the close", "3,086.4"],
    ["USDC owed at the close", "1,234.50"],
    // The $1-face carry cell in its unit states the total's figure under the total's receipt.
    ["Owed at the close", "1,234.5"],
  ],
  "liquity-v2-carry": [["Upfront Borrowing Fee (BOLD) added to the debt by this event", "$1.99"]],
  // The carry rows draw on the event page's sheet.
  "liquity-v2-carry|page": [
    ["Interest and batch management fee since the previous event, in US", "$0.60"],
    ["Interest since the previous event, in US dollars", "$0.50"],
    ["Batch management fee since the previous event, in US dollars", "$0.10"],
    ["Debt (BOLD) immediately before this event, in US dollars", "$2,001.40"],
  ],
  "cow-aave-swap|timeline": [
    ["Received beyond the limit signed", "12.35"],
    ["Fees in the trade's price", "2.35"],
  ],
};
/** Cards, or one drawing of a card, that state no figure twice, with why. A Lido card's timeline row is matched
 *  by prefix. */
const NO_REPEATS = {
  "aave-v4":
    "the timeline head is words and the page's title is the sentence: the amount registers once, as the explanation's echo (aave-v4-title draws the head beside it)",
  "aave-v4-liquidation": "as aave-v4: the legs register once each, as the explanation's echoes",
  "aave-v4-title|page": "the event page draws the explanation's first sentence in the head's place",
  "aave-v4-supply-title|page": "as aave-v4-title",
  "liquity-v1-title|page": "as aave-v4-title",
  "liquity-v1-redemption-title|page": "as aave-v4-title",
  "compound-v2-liquidation-title|page": "as aave-v4-title",
  "moonwell-liquidation-title|page": "as aave-v4-title",
  "fluid-liquidation-title|page": "as aave-v4-title",
  "compound-v3": "the head is words: each figure has one site",
  dolomite: "the head is words: each figure has one site",
  "polaris-liquidation":
    "the sentence states neither leg: each amount registers once, in its row, whose dollar cell is a dash with the reason",
  "polaris-liquidation-priced": "the sentence states neither leg: each amount registers once, in its row",
  "lido-lend-": "a step's figures each have one site",
  "alchemix-": "a log line's figures each have one site",
  "pendle|page": "the page's title is the sentence: the legs register once",
  "cow|page": "the page's title is the sentence: the legs register once",
  "pwn-extended|page": "the deadline's before, after and change each register once on the page",
  "liquity-v2-redeemer|page": "the page's title is the sentence: the collateral registers once, in its cell",
  "cow-aave-swap|page": "the page's title is the sentence: each figure registers once, in its cell",
  "lido-": "the event page states each figure once (the row's amount repeats on its timeline row)",
  "ledger-today": "two ledger cells built from two stats: one site per label by construction",
  "flow-moment|timeline": "the row's sheet states each side's total once, with no breakdown",
  "flow-moment-unit|timeline": "as flow-moment|timeline",
  "flow-moment-unit-face|timeline": "as flow-moment|timeline",
};

/** The expected repeats for one drawn card, and whether it is named as stating none. */
function repeatsFor(card) {
  const [name] = card.split("|");
  const list = [...(REPEATS[name] ?? []), ...(REPEATS[card] ?? [])];
  const none = Object.keys(NO_REPEATS).some((k) => card === k || name === k || (k.endsWith("-") && name.startsWith(k)));
  return { list, none };
}

/** The messages for one card's expected repeats: each phrase's entries with its exact value hold one key and
 *  number two or more. */
export function missingRepeats(card, entries, eventScoped) {
  const all = keyed(entries, eventScoped);
  const out = [];
  for (const [phrase, value] of repeatsFor(card).list) {
    const want = eventScopedValue(value).replace(/^\$/, "");
    const hits = all.filter((e) => e.label.includes(phrase) && e.norm === want);
    const keys = new Set(hits.map((e) => e.key));
    if (hits.length < 2 || keys.size !== 1) {
      const seen = all.filter((e) => e.label.includes(phrase)).map((e) => e.value);
      out.push(
        `"${phrase}" = ${value}: ${hits.length} under ${keys.size} key(s) (registered: ${seen.join(", ") || "none"})`,
      );
    }
  }
  return out;
}

const DOLLAR_FACE = /^[+\u2212-]?\s*\$/;
/** The messages for one card's sheet dollar figures that key on their face: a figure drawn on the sheet (`sheet`) whose
 *  face is a non-zero dollar amount registers a value with two or more decimals (its cents, or the exact figure). */
export function wholeDollarKeys(entries) {
  return entries
    .filter((e) => e.sheet && DOLLAR_FACE.test(e.display ?? "") && /[1-9]/.test(e.display))
    .filter((e) => !/\.\d{2,}$/.test(e.value))
    .map((e) => `${e.sheet}: "${e.label}" keys on ${e.value} (face ${e.display})`);
}

test("the splitter flags a float tail, a rounded face and a symbol, and passes one figure stated twice", () => {
  const e = (value, symbol = "WETH") => ({ label: "Moved", value, symbol });
  assert.deepEqual(splitsOf("t", [e("+1,234.50"), e("1234.5"), e("−1,234.5")], true), []);
  assert.equal(splitsOf("t", [e("1,234.56789012346"), e("1234.567890123456789012")], true).length, 1);
  assert.equal(splitsOf("t", [e("1,234.57"), e("1234.567891")], true).length, 1);
  assert.equal(splitsOf("t", [e("0.30000000000000004"), e("0.3")], true).length, 1);
  assert.equal(splitsOf("t", [e("5", "WETH"), e("5", "USDC")], true).length, 1);
  // Two figures under one label (a before and an after) are no split.
  assert.deepEqual(splitsOf("t", [e("0.8"), e("1.1")], true), []);
  // A whole-number face and a compact face against the exact figure.
  assert.equal(splitsOf("t", [e("1,235"), e("1234.567890123456789012")], true).length, 1);
  assert.equal(splitsOf("t", [e("1.23K"), e("1234.567890123456789012")], true).length, 1);
  assert.equal(splitsOf("t", [e("12.3M"), e("12345678.9")], true).length, 1);
  assert.equal(splitsOf("t", [e("$5,678"), e("$5,678.12")], true).length, 1);
  // A face rounds the decimal half-up: a double below the half does not hide it.
  assert.equal(splitsOf("t", [e("1,234.6"), e("1234.55")], true).length, 1);
  assert.equal(splitsOf("t", [e("1.01"), e("1.005")], true).length, 1);
  // A small move on a large balance is two figures; a compact face equal to the figure is one.
  assert.deepEqual(splitsOf("t", [e("1000"), e("1000.000000001")], true), []);
  assert.deepEqual(splitsOf("t", [e("1,000"), e("1,000.000000001")], true), []);
  assert.deepEqual(splitsOf("t", [e("1.5K"), e("1500")], true), []);
});

test("a printed object, missing field or NaN is found in any text of a receipt, and a plain one passes", () => {
  assert.deepEqual(brokenTexts({ via: "through block [object Object]", summary: "Amount" }), [
    "via: through block [object Object]",
  ]);
  assert.equal(
    brokenTexts({
      inputs: [
        { label: "a", value: "undefined WETH" },
        { label: "b", value: NaN },
      ],
    }).length,
    2,
  );
  assert.deepEqual(brokenTexts({ value: "1.5", summary: "NaNo and objects", href: null, verify: undefined }), []);
});

test("a float's noise is read only on a figure of 15 or more significant digits", () => {
  // A small move on a large balance: neither figure is a float's print of the other.
  assert.equal(roundingOf("1000000", "1000000.000000001"), false);
  // A subtraction's noise (0.200000000000045 against 0.2, a float's 1000.2 − 1000) and an addition's
  // (1.000000000000001 against 1) read as the figure: each is a double's print of 15 or more significant digits that
  // rounds half-up onto it.
  assert.equal(roundingOf("0.2", "0.200000000000045"), true);
  assert.equal(roundingOf("1", "1.000000000000001"), true);
  // A subtraction's noise over balances of a hundred thousand and a million (100000.2 − 100000, 1000000.2 −
  // 1000000), and an addition's on a million (1000000.1 + 0.2).
  assert.equal(roundingOf("0.2", "0.19999999999708962"), true);
  assert.equal(roundingOf("0.2", "0.19999999995343387"), true);
  assert.equal(roundingOf("1000000.3", "1000000.2999999999"), true);
  // A float's 15 digits against the decimal string's 19, and a sum's noise one double away from the figure.
  assert.equal(roundingOf("1234.56789012346", "1234.567890123456789"), true);
  assert.equal(roundingOf("0.8", "0.7999999999999999"), true);
  // Each side of 15: a face within 1e-14 of the figure, its tail within a millionth of its last place, reads as
  // noise at 15 significant digits and as two figures at 14. Leading zeros are no significant digits.
  assert.equal(roundingOf("1000.00000000001", "1000.000000000010000000001"), true);
  assert.equal(roundingOf("1000.0000000001", "1000.000000000100000000001"), false);
  assert.equal(roundingOf("0.00100000000000001", "0.001000000000000010000000001"), true);
  assert.equal(roundingOf("0.0010000000000001", "0.001000000000000100000000001"), false);
});

test("a sheet dollar figure that keys on its face is flagged; its cents or exact value pass", () => {
  const e = (value, display, sheet = "debt/total") => ({ label: "Debt after, in USD", value, display, sheet });
  assert.equal(wholeDollarKeys([e("$2,201", "$2,201")]).length, 1);
  assert.equal(wholeDollarKeys([e("−$2,201", "−$2,201")]).length, 1);
  assert.deepEqual(wholeDollarKeys([e("$2,201.21", "$2,201"), e("−$0.30", "−$0.30"), e("1235.3678", "$1,235")]), []);
  // A zero, a figure off the sheet and an amount are no dollar cell.
  assert.deepEqual(wholeDollarKeys([e("0", "$0"), e("$2,201", "$2,201", null), e("2201", "2,201")]), []);
});

/** What is wrong with a receipt's head as printed: a word run into the figure, the token run into it or said twice,
 *  after a dollar figure, or after another token. */
export function jammedHead({ display = "", symbol }, head = figureHead(display, symbol)) {
  const out = [];
  if (/(^|\s)[A-Za-z]{3,}[+\u2212-]?\$?\d+[\d,.]*[KMBT]?(?![\w-])/.test(display))
    out.push(`a word runs into the figure: "${head}"`);
  if (symbol && display.length > symbol.length && display.endsWith(symbol) && !display.endsWith(` ${symbol}`))
    out.push(`the token runs into the figure: "${head}"`);
  const before = symbol && head.endsWith(` ${symbol}`) ? head.slice(0, -symbol.length - 1) : "";
  if (/\d[\d,.]*[KMBT]? [A-Za-z][\w.+-]*$/.test(before) && !before.endsWith(` ${symbol}`))
    out.push(`a second token, or its icon's letter, follows the figure: "${head}"`);
  if (/\$[\d.,]+[KMBT]?$/.test(before)) out.push(`the token follows a dollar figure: "${head}"`);
  if (symbol && head.split(/\s+/).filter((w) => w === symbol).length > 1)
    out.push(`the token is said twice: "${head}"`);
  return out;
}

test("a head with a word or a token run into the figure is flagged, and a plain one passes", () => {
  assert.equal(jammedHead({ display: "worth1KETH", symbol: "ETH" }).length > 0, true);
  assert.equal(jammedHead({ display: "Seized0.0123", symbol: "WETH" }).length, 1);
  assert.equal(jammedHead({ display: "5 cETH cETH", symbol: "cETH" }).length, 1);
  assert.equal(jammedHead({ display: "0.2 W", symbol: "WETH" }).length, 1);
  assert.equal(jammedHead({ display: "500 USDC", symbol: "WETH" }).length, 1);
  assert.deepEqual(jammedHead({ display: "$2,001", symbol: "BOLD" }), []);
  assert.equal(jammedHead({ display: "$2,001", symbol: "BOLD" }, "$2,001 BOLD").length, 1);
  assert.equal(jammedHead({ display: "1K ETH", symbol: "ETH" }, "1K ETH ETH").length, 1);
  assert.deepEqual(jammedHead({ display: "1K", symbol: "ETH" }), []);
  assert.deepEqual(jammedHead({ display: "1K ETH", symbol: "ETH" }), []);
  assert.deepEqual(jammedHead({ display: "\u2212$1,234.50" }), []);
});

test("one value from one source under two labels is flagged, and repeats are counted under one key", () => {
  const e = (label, value, via = "Liquidation log · collSurplus", symbol = "WETH") => ({ label, value, symbol, via });
  assert.equal(splitsOf("t", [e("Surplus", "1.5"), e("Collateral surplus", "1.5")], true).length, 1);
  // Another source, another token or a zero is no flag.
  assert.deepEqual(splitsOf("t", [e("Surplus", "1.5"), e("Moved", "1.5", "Trove log · collDelta")], true), []);
  assert.deepEqual(splitsOf("t", [e("Surplus", "1.5"), e("Moved", "1.5", undefined, "USDC")], true), []);
  assert.deepEqual(splitsOf("t", [e("Surplus", "0"), e("Moved", "0")], true), []);
  const card = "asymmetry-liquidation|page";
  const want = repeatsFor(card).list.length;
  const full = repeatsFor(card).list.flatMap(([label, value]) => [e(label, value), e(label, `-${value}`)]);
  assert.deepEqual(missingRepeats(card, full, true), []);
  // A site that registers the float drops its repeat below two.
  const long = full.findLastIndex((x) => x.label === "Collateral surplus");
  const float = full.map((x, i) => (i === long ? { ...x, value: formatExact(Number(x.value)) } : x));
  assert.equal(missingRepeats(card, float, true).length, 1);
  assert.equal(missingRepeats(card, [], true).length, want);
});

test("f(x)'s cell path draws a move over 1,000 as a transition, keyed as the sheet keys it", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    const r = await collectFamilyCard(page, "fx-cells|timeline");
    assert.equal(r.error, undefined);
    const text = await page.locator('[data-family-card="fx-cells|timeline"]').innerText();
    assert.doesNotMatch(text, /NaN/);
    const of = (re) => r.entries.filter((e) => !e.echo && re.test(e.label) && e.symbol === "stETH");
    // Before, after and change all registered: the transition drew.
    assert.deepEqual(
      of(/just BEFORE/).map((e) => e.value),
      ["0.8"],
    );
    assert.deepEqual(
      of(/AFTER this event/).map((e) => e.value),
      ["1001.1"],
    );
    const change = of(/moved$/);
    assert.equal(change.length, 1);
    // The sheet's form for the same move (fx-sheet.tsx: formatExact of the float difference).
    assert.equal(eventScopedValue(change[0].value), eventScopedValue(formatExact(1001.1 - 0.8)));
    const keys = receiptKeysAmong(r.entries, r.eventScoped);
    assert.equal(new Set(keys.filter((_, i) => r.entries[i].label === change[0].label)).size, 1);
  } finally {
    await browser.close();
  }
});

test("a ledger cell with a before over 1,000 restates both dollar figures at today's price", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    const sec = page.locator('[data-family-card="ledger-today|timeline"]');
    const usd = () => sec.locator("[data-ledger-closed-usd]").allInnerTexts();
    // The event's price first: 10,000 → 12,000 WETH at $2,400.
    assert.deepEqual(
      (await usd()).map((s) => s.replace(/\s+/g, " ").trim()),
      Array(2).fill("$24,000,000$28,800,000"),
    );
    await sec.locator("[data-price-basis-press]").first().click();
    await page.waitForTimeout(100);
    // At the latest block's $2,500, both cells (chainTruthCells and useChainTruthCells) state a before.
    const today = (await usd()).map((s) => s.replace(/\s+/g, " ").trim());
    assert.deepEqual(today, Array(2).fill("$25,000,000$30,000,000"));
    assert.doesNotMatch(await sec.innerText(), /NaN/);
  } finally {
    await browser.close();
  }
});

test("a Fluid liquidation's valued legs state Seized and Cleared as the head does, in the forensics and the explanation", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    const r = await collectFamilyCard(page, "fluid-liquidation|page");
    assert.equal(r.error, undefined);
    // The seized leg's amount and the two reads the cleared one is worked from, in every receipt that states one:
    // 1000.1 − 999.9 and 5678.3 − 5678.1.
    const rows = (label, name) =>
      r.entries
        .filter((e) => label.test(e.label))
        .flatMap((e) => e.inputs.filter((i) => i.label === name).map((i) => `${e.label} = ${i.value}`));
    const seized = rows(/^What the seized collateral was worth/, "seized");
    const CLEARED = /^The USDC debt this liquidation cleared/;
    const [clearedBefore, clearedAfter] = [rows(CLEARED, "before"), rows(CLEARED, "after")];
    // The forensics and the explanation's valued sentence each register the leg.
    assert.ok(seized.length >= 2, `seized rows: ${seized.join(" | ")}`);
    // Each worth and the price name their unit, USDC, and not the token valued.
    const inUsdc = r.entries.filter((e) => /^What the seized collateral was worth|^WETH priced in USDC/.test(e.label));
    assert.ok(inUsdc.length >= 3, `${inUsdc.length} figures in USDC`);
    for (const e of inUsdc) {
      assert.match(e.display, / USDC$/);
      assert.ok(e.symbol == null || e.symbol === "USDC", `${e.display} ${e.symbol}`);
    }
    assert.ok(clearedBefore.length >= 2, `cleared rows: ${clearedBefore.join(" | ")}`);
    assert.equal(clearedAfter.length, clearedBefore.length);
    for (const s of seized) assert.match(s, / = 0\.2 WETH$/);
    for (const s of clearedBefore) assert.match(s, / = 5,678\.3 USDC$/);
    for (const s of clearedAfter) assert.match(s, / = 5,678\.1 USDC$/);
  } finally {
    await browser.close();
  }
});

test("Polaris's price and a liquidation's worths name the debt token on their receipts", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    for (const [card, label, least] of [
      ["polaris-priced|page", /^pETH priced in USDp/, 1],
      ["polaris-liquidation-priced|page", /^pETH priced in USDp|^What the .* (was worth in USDp|counts as)/, 3],
    ]) {
      const r = await collectFamilyCard(page, card);
      assert.equal(r.error, undefined);
      const bare = r.entries.filter((e) => label.test(e.label) && /^[\d,.]+$/.test(e.display));
      assert.ok(bare.length >= least, `${card}: ${r.entries.map((e) => `${e.label} = ${e.display}`).join(" | ")}`);
      for (const e of bare) assert.equal(e.symbol, "USDp", `${card}: ${e.label} ${e.display}`);
    }
  } finally {
    await browser.close();
  }
});

test("a Liquity V1 draw whose row carries the received and the fee states both as the receipt read does, at every site", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    const received = "4321.987654321098765432";
    const fee = "21.609938271605493827";
    const r = await collectFamilyCard(page, "liquity-v1-draw-ctx-cells|timeline");
    assert.equal(r.error, undefined);
    const of = (label) => r.entries.filter((e) => e.label === label);
    // The head, the sheet, the explanation's echo and the debt cell's note, all on the Transfer the read found once
    // it lands: one figure.
    const got = of("LUSD the owner received");
    assert.equal(got.length, 4, got.map((e) => `${e.sheet ?? (e.echo ? "echo" : "head/note")} ${e.value}`).join(" | "));
    for (const e of got) {
      assert.equal(eventScopedValue(e.value), received, `${e.sheet ?? "off the sheet"}: ${e.value}`);
      assert.match(e.via, /Transfer/);
    }
    // The sheet's fee row and the note: the fee their receipts state is the log's decimal string.
    const fees = of("Borrowing fee");
    assert.equal(fees.length, 2);
    for (const e of fees) {
      assert.equal(e.value, fee);
      assert.deepEqual(
        e.inputs.filter((i) => i.label === "fee").map((i) => i.value),
        [fee],
        `Borrowing fee ${e.value}${e.echo ? " (echo)" : ""}: the fee its receipt states`,
      );
    }
  } finally {
    await browser.close();
  }
});

test("two Liquity V1 draws in one transaction: each card states its row's debt added, never the read's sum", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    const sums = ["3001.11111111011111111", "15.005555555550555555"];
    for (const [card, debtAdded] of [
      ["liquity-v1-two-draws-open-cells", "2210.124074072957407406"],
      ["liquity-v1-two-draws-adjust-cells", "1005.992592592704259259"],
    ]) {
      const r = await collectFamilyCard(page, `${card}|timeline`);
      assert.equal(r.error, undefined);
      // The head, the sheet's event row and the explanation's echo: the row's debt added, under one key.
      const moved = r.entries.filter((e) => e.label.startsWith("The LUSD debt this operation moved"));
      assert.ok(
        moved.length >= 3,
        `${card}: ${moved.map((e) => `${e.sheet ?? (e.echo ? "echo" : "head")} ${e.value}`)}`,
      );
      for (const e of moved)
        assert.equal(eventScopedValue(e.value), debtAdded, `${card} ${e.sheet ?? "off the sheet"}`);
      assert.equal(new Set(receiptKeysAmong(moved, r.eventScoped)).size, 1, card);
      // No site states the transaction's sums as this row's received or fee.
      for (const e of r.entries)
        assert.ok(!sums.includes(eventScopedValue(e.value)), `${card}: ${e.label} = ${e.value}`);
      assert.deepEqual(
        r.entries.filter((e) => e.label === "LUSD the owner received").map((e) => e.value),
        [],
        card,
      );
    }
  } finally {
    await browser.close();
  }
});

test("a Liquity V1 full redemption states its ETH taken as LUSD redeemed ÷ price, floored to the wei, at every site", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    // [card, ETH taken, sites]: the detail's "ETH taken from the Trove", the net outcome's "ETH taken" operand and,
    // before the surplus read lands, the surplus receipt's; on the sheet the Reduced row. 0.0002 ÷ 2500 is 0.00000008 (the float printed 0.000000080000000003);
    // 5678.123456789012345678 ÷ 2500 is 2.27124938271560493827…, cut at the wei.
    for (const [card, want, sites] of [
      ["liquity-v1-dust-redemption|page", "0.00000008", 4],
      ["liquity-v1-dust-redemption|timeline", "0.00000008", 5],
      ["liquity-v1-full-redemption|page", "2.271249382715604938", 3],
      ["liquity-v1-full-redemption|timeline", "2.271249382715604938", 3],
      ["liquity-v1-full-redemption-cells|timeline", "2.271249382715604938", 3],
    ]) {
      const r = await collectFamilyCard(page, card);
      assert.equal(r.error, undefined, card);
      const got = [
        ...r.entries.filter((e) => e.label === "ETH taken from the Trove").map((e) => [e.sheet ?? "detail", e.value]),
        ...r.entries.flatMap((e) =>
          e.inputs.filter((i) => i.label === "ETH taken").map((i) => [`${e.label} :: ETH taken`, i.value]),
        ),
      ];
      assert.equal(got.length, sites, `${card}: ${got.map(([w, v]) => `${w} ${v}`).join(" | ")}`);
      for (const [where, v] of got) assert.equal(eventScopedValue(String(v)), want, `${card} ${where}: ${v}`);
    }
  } finally {
    await browser.close();
  }
});

test("a Liquity V1 full redemption keys its ETH taken and surplus on the CollSurplusPool read once it lands", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    // TX(75): the pool credited 1.234469116045875842 of the 3.506172839506172839, so the ETH taken is
    // 2.271703723460296997 (5678.123456789012345678 LUSD at the in-transaction $2,499.50). LUSD ÷ the row's block-end
    // $2,500 gives 2.271249382715604938, which no site may state.
    const COLL = "3.506172839506172839";
    const TAKEN = "2.271703723460296997";
    const SURPLUS = "1.234469116045875842";
    const BY_PRICE = "2.271249382715604938";
    const { decimalSub } = await import("../../lib/utils/format.ts");
    assert.equal(decimalSub(SURPLUS, `-${TAKEN}`), COLL);
    for (const card of [
      "liquity-v1-full-redemption-read|page",
      "liquity-v1-full-redemption-read|timeline",
      "liquity-v1-full-redemption-read-cells|timeline",
    ]) {
      const r = await collectFamilyCard(page, card);
      assert.equal(r.error, undefined, card);
      const where = (e) => e.sheet ?? e.display ?? "detail";
      const taken = r.entries.filter((e) => e.label === "ETH taken from the Trove");
      const surplus = r.entries.filter((e) => e.label === "ETH left over");
      const operands = r.entries.flatMap((e) =>
        e.inputs.filter((i) => i.label === "ETH taken").map((i) => [`${e.label} :: ETH taken`, i.value]),
      );
      assert.ok(taken.length >= 1 && surplus.length >= 1, `${card}: ${r.entries.map((e) => e.label).join(" | ")}`);
      // One key per figure: every ETH taken and every surplus, head, notes, sheet and operands alike.
      for (const e of taken) assert.equal(eventScopedValue(String(e.value)), TAKEN, `${card} ${where(e)}: ${e.value}`);
      for (const e of surplus)
        assert.equal(eventScopedValue(String(e.value)), SURPLUS, `${card} ${where(e)}: ${e.value}`);
      for (const [w, v] of operands) assert.equal(eventScopedValue(String(v)), TAKEN, `${card} ${w}: ${v}`);
      // The ETH taken's receipt names the read it comes from; the surplus receipt carries no price.
      for (const e of taken) {
        const credited = e.inputs.find((i) => i.label === "surplus credited");
        assert.equal(eventScopedValue(String(credited?.value)), SURPLUS, `${card} ${where(e)}: surplus credited`);
      }
      for (const e of surplus) assert.ok(!e.inputs.some((i) => /price/.test(i.label)), `${card}: surplus price input`);
      const all = r.entries
        .flatMap((e) => [e.value, ...e.inputs.map((i) => i.value)])
        .map((v) => eventScopedValue(String(v)));
      assert.ok(!all.includes(BY_PRICE), `${card}: a site states LUSD ÷ the block-end price`);
    }
  } finally {
    await browser.close();
  }
});

test("a Liquity V2 close that applied a redistribution: the sheet's event rows key on the figures they print", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    const r = await collectFamilyCard(page, "liquity-v2-close-redist|timeline");
    assert.equal(r.error, undefined);
    // The event row prints the log's _collChangeFromOperation, the redistribution's share included, and keys on it.
    const row = r.entries.filter((e) => e.sheet === "collateral/event" && !String(e.display).includes("$"));
    assert.ok(row.length >= 1, `collateral/event: ${r.entries.map((e) => e.sheet).join(", ")}`);
    for (const e of row) {
      assert.equal(eventScopedValue(e.value), "1.623456789012345678", `${e.label}: ${e.display}`);
      const face = eventScopedValue(String(e.display).replace(/\s*WETH$/, ""));
      assert.ok(Math.abs(Number(face) - 1.623456789012345678) < 1e-4, `face ${e.display} against ${e.value}`);
      assert.match(e.via, /_collChangeFromOperation/);
      assert.doesNotMatch(e.via, /_collIncreaseFromRedist/);
    }
    // The debt's event row likewise: the move less the redistributed debt (2,011.3), keyed on that figure.
    const debt = r.entries.filter((e) => e.sheet === "debt/event" && !String(e.display).includes("$"));
    assert.ok(debt.length >= 1, `debt/event: ${r.entries.map((e) => e.sheet).join(", ")}`);
    for (const e of debt) assert.equal(eventScopedValue(e.value), "2011.3", `${e.label}: ${e.display}`);
  } finally {
    await browser.close();
  }
});

test("MakerDAO's debt before and after the event, each $2,201 on the sheet, key apart on their cents", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    const r = await collectFamilyCard(page, "makerdao|page");
    assert.equal(r.error, undefined);
    const keys = receiptKeysAmong(r.entries, r.eventScoped);
    // The carry row (2,201.21 − 0.33) and the total (the fixture's debtAfter), each drawn in both columns.
    const at = (site) =>
      r.entries.map((e, i) => ({ ...e, key: keys[i] })).filter((e) => e.sheet === site && DOLLAR_FACE.test(e.display));
    const last = at("debt/last");
    const total = at("debt/total");
    assert.ok(last.length >= 1 && total.length >= 1, `debt/last ${last.length}, debt/total ${total.length}`);
    for (const e of [...last, ...total]) assert.equal(e.display, "$2,201", `${e.sheet}: ${e.label}`);
    assert.deepEqual([...new Set(last.map((e) => e.value))], ["$2,200.88"]);
    assert.deepEqual([...new Set(total.map((e) => e.value))], ["$2,201.21"]);
    const lastKeys = new Set(last.map((e) => e.key));
    assert.equal(lastKeys.size, 1);
    for (const e of total) assert.ok(!lastKeys.has(e.key), `${e.label} = ${e.value} keys as the debt before: ${e.key}`);
  } finally {
    await browser.close();
  }
});

/** The browser page the families' cards draw on, armed. */
async function familiesPage(t) {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) {
    t.skip("no Chromium to launch");
    return null;
  }
  const js = await bundle("receipt-families.dom.tsx");
  const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
  const { page } = await openPage(browser, { html, js });
  await page.evaluate(() => window.probe.arm());
  return { browser, page };
}

/** Each sheet site's figures on one card, as `<site> <face> = <value> <symbol>`, sorted. */
const sheetFigures = (entries, face) =>
  [
    ...new Set(
      entries
        .filter((e) => e.sheet && face.test(e.display))
        .map((e) => `${e.sheet} ${e.display} = ${e.value}${e.symbol ? ` ${e.symbol}` : ""}`),
    ),
  ].sort();

test("the quiet-day moment card keys each dollar cell on its cents, and a token-unit model's on its units", async (t) => {
  const run = await familiesPage(t);
  if (!run) return;
  try {
    const usd = await collectFamilyCard(run.page, "flow-moment|page");
    assert.equal(usd.error, undefined);
    assert.deepEqual(sheetFigures(usd.entries, /\$/), [
      // A $1-face debt's dollars are its amount, under the amount's receipt.
      "collateral/asset-WETH $3,086 = $3,086.42",
      "collateral/asset-WETH-held $3,000 = $3,000.00",
      "collateral/asset-WETH-interest $86 = $86.42",
      // 2,320.496 in cents is 2,320.50: the face is $2,321.
      "collateral/asset-wstETH $2,321 = $2,320.50",
      "collateral/total $5,407 = $5,406.92",
      "debt/asset-BOLD $2,001 = 2,000.50 BOLD",
      "debt/total $2,001 = $2,000.50",
    ]);
    // A $1-face side of one asset: its carry cell and its total state one figure, so their faces agree.
    const faces = (site) => [
      ...new Set(usd.entries.filter((e) => e.sheet === site && /\$/.test(e.display)).map((e) => e.display)),
    ];
    assert.deepEqual(faces("debt/asset-BOLD"), faces("debt/total"));
    const unit = await collectFamilyCard(run.page, "flow-moment-unit|page");
    assert.equal(unit.error, undefined);
    assert.deepEqual(sheetFigures(unit.entries, / USDC$/), [
      "collateral/asset-WETH 3,086.420000 USDC = 3,086.420000 USDC",
      "collateral/asset-WETH-held 3,000.000000 USDC = 3,000.000000 USDC",
      "collateral/asset-WETH-interest 86.420000 USDC = 86.420000 USDC",
      "collateral/asset-wstETH 2,320.496000 USDC = 2,320.496000 USDC",
      "collateral/total 5,406.916000 USDC = 5,406.916000 USDC",
    ]);
    // A $1-face side in a token unit (PWN, Alchemix, Maple): 1,234.4951 USDC is 1,234.50 to the cent, and its
    // carry cell and its total print one figure.
    const unitFace = await collectFamilyCard(run.page, "flow-moment-unit-face|page");
    assert.equal(unitFace.error, undefined);
    const unitFaces = (site) => [
      ...new Set(unitFace.entries.filter((e) => e.sheet === site && / USDC$/.test(e.display)).map((e) => e.display)),
    ];
    // The tokens scaled once (ui-jobs 1055): the unit's 1 decimal reads 1,234.5 USDC (a second scaling read 123.4).
    assert.deepEqual(unitFaces("debt/asset-USDC"), ["1,234.5 USDC"]);
    assert.deepEqual(unitFaces("debt/total"), ["1,234.5 USDC"]);
    // No sheet figure offers the notation link: each face is its cents in whole dollars, its amount at a $1 face,
    // or its units with their ticker.
    const linked = [...usd.entries, ...unit.entries, ...unitFace.entries]
      .filter((e) => e.sheet && notationApplies(e.display, e.value, e.symbol))
      .map((e) => `${e.sheet} ${e.display} over ${e.value}`);
    assert.deepEqual(linked, []);
  } finally {
    await run.browser.close();
  }
});

test("a run's dollars-only side states its move where the cents differ, though the whole dollars agree", async (t) => {
  const run = await familiesPage(t);
  if (!run) return;
  try {
    const bullets = (before, after) => run.page.evaluate(([b, a]) => window.probe.runBullets(b, a), [before, after]);
    // $2,000.80 and $2,001.10 both read $2,001: the bullet prints their cents.
    assert.deepEqual(await bullets(2000.8, 2001.1), ["The debt went from $2,000.80 to $2,001.10."]);
    assert.deepEqual(await bullets(2000.8, 2201.21), ["The debt went from $2,001 to $2,201."]);
    assert.deepEqual(await bullets(2000.8, 2000.8), []);
  } finally {
    await run.browser.close();
  }
});

test("Aave V3's still-borrowable change since the previous event keys on its signed cents", async (t) => {
  const run = await familiesPage(t);
  if (!run) return;
  try {
    const want = { "aave-v3-prev|page": ["▼ $1,000", "−$999.90"], "aave-v3-prev-flat|page": ["No change", "$0.00"] };
    for (const [card, [face, value]] of Object.entries(want)) {
      const sec = run.page.locator(`[data-family-card="${card}"]`);
      const swap = sec.locator('button[aria-label="Still borrowable: show the change since the previous event"]');
      await swap.waitFor({ state: "attached", timeout: 5000 });
      // The inspector takes a click while armed: the swap is the card's.
      await run.page.evaluate(() => window.probe.disarm());
      await swap.click({ force: true });
      await run.page.evaluate(() => window.probe.arm());
      await sec.locator("[data-prov-pickable]").first().click({ force: true });
      const r = await run.page.evaluate(() => window.probe.entries());
      const got = r.entries
        .filter((e) => e.label.startsWith("Still borrowable change"))
        .map((e) => `${e.display} = ${e.value}`);
      assert.deepEqual(got, [`${face} = ${value}`], card);
    }
  } finally {
    await run.browser.close();
  }
});

/** Liquity V2's and the forks' cards. */
const LIQUITY_SHEETS = /^(liquity-v2|asymmetry|basedollar|ebisu)(-|\||$)/;

test("Liquity V2's and the forks' sheets state each dollar figure under a dollar receipt, and the upfront fee under one named for it", async (t) => {
  const run = await familiesPage(t);
  if (!run) return;
  try {
    const cards = (await run.page.evaluate(() => window.probe.cards)).filter((c) => LIQUITY_SHEETS.test(c));
    const failures = [];
    const fees = new Set();
    const derived = new Set();
    const redist = new Set();
    for (const card of cards) {
      const r = await collectFamilyCard(run.page, card);
      const sheet = r.entries.filter((e) => e.sheet && !e.sheet.startsWith("note/"));
      // A receipt that names a token figure on the sheet states no dollar face.
      const tokenLabels = new Set(sheet.filter((e) => !DOLLAR_FACE.test(e.display)).map((e) => e.label));
      for (const e of sheet)
        if (DOLLAR_FACE.test(e.display) && tokenLabels.has(e.label))
          failures.push(`${card} ${e.sheet}: ${e.display} under the token receipt "${e.label}"`);
      for (const e of sheet) if (e.sheet === "debt/upfront-fee" && DOLLAR_FACE.test(e.display)) fees.add(e.label);
      // The sheet works out the accrual, the debt before, the move and the redistribution: their $1-face rows state
      // a derived amount.
      for (const e of sheet)
        if (DOLLAR_FACE.test(e.display) && /^(debt\/(interest|fee|before|event|redistribution))/.test(e.sheet))
          for (const i of e.inputs.slice(0, 1))
            if (i.kind !== "derived") {
              failures.push(`${card} ${e.sheet}: "${e.label}" :: ${i.label} is ${i.kind}`);
            } else derived.add(card.split("|")[0]);
      // Liquity V2's redistribution row names the redistribution in its dollar receipt.
      for (const e of sheet)
        if (e.sheet === "debt/redistribution" && DOLLAR_FACE.test(e.display) && card.startsWith("liquity-v2"))
          redist.add(e.label);
    }
    assert.deepEqual(failures, [], `\n${failures.join("\n")}`);
    assert.deepEqual([...derived].sort(), [
      "asymmetry",
      "asymmetry-liquidation",
      "asymmetry-today",
      "basedollar",
      "basedollar-operation",
      "basedollar-redemption",
      "ebisu",
      "liquity-v2",
      "liquity-v2-carry",
      "liquity-v2-close-redist",
      "liquity-v2-redemption",
      "liquity-v2-redemption-zombie",
    ]);
    assert.deepEqual([...redist], ["Debt (BOLD) redistributed to this Trove, in US dollars"]);
    // The upfront fee's dollars on Liquity V2 (liquity-v2-carry) and a fork (basedollar-operation).
    // A long label is cut at its width: each is read to its ", in US".
    assert.deepEqual([...fees].map((l) => l.replace(/, in US.*$/, ", in US")).sort(), [
      "Upfront Borrowing Fee (BD) added to the debt by this event, in US",
      "Upfront Borrowing Fee (BOLD) added to the debt by this event, in US",
    ]);
  } finally {
    await run.browser.close();
  }
});

/** Liquity V1's cards, its surplus claim and the forks' (their operands go through opVal). */
const OPERAND_CARDS = /^(liquity-v1|surplus-claim-v1|asymmetry|basedollar|ebisu)(-|\||$)/;

/** The messages for one card's receipt inputs: none reads "null", and no input that is a plain decimal (its sign
 *  and commas dropped; a "$" face or a figure with its unit is no plain decimal) is a rounding of a figure the card
 *  states or another input carries (a float's print of the decimal string). */
export function roundedInputs(entries) {
  const plain = (v) => eventScopedValue(String(v)).replace(/^\$/, "");
  const exact = new Set([
    ...entries.map((e) => plain(e.value)),
    ...entries.flatMap((e) => e.inputs.filter((i) => i.value != null).map((i) => plain(i.value))),
  ]);
  const out = [];
  for (const e of entries)
    for (const i of e.inputs) {
      if (/null|undefined|NaN|\de[-+]?\d/.test(String(i.value))) out.push(`${e.label} :: ${i.label} = ${i.value}`);
      if (i.value == null) continue;
      const v = eventScopedValue(String(i.value));
      if (!PLAIN.test(v)) continue;
      for (const x of exact) if (roundingOf(v, x)) out.push(`${e.label} :: ${i.label} = ${i.value} is ${x} rounded`);
    }
  return out;
}

test("Liquity V1's and the forks' receipt inputs state each amount as its decimal string", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    const cards = (await page.evaluate(() => window.probe.cards)).filter((c) => OPERAND_CARDS.test(c));
    assert.ok(cards.some((c) => c.startsWith("asymmetry")) && cards.some((c) => c.startsWith("liquity-v1-draw")));
    const failures = [];
    const inputs = new Map();
    for (const card of cards) {
      const r = await collectFamilyCard(page, card);
      for (const s of roundedInputs(r.entries)) failures.push(`${card}: ${s}`);
      for (const e of r.entries) for (const i of e.inputs) inputs.set(`${card} :: ${e.label} :: ${i.label}`, i.value);
    }
    // The draws' fee and added debt, on every receipt that carries them; Recovery Mode's fee is zero.
    const want = [
      ["liquity-v1-draw-ctx-cells|timeline :: LUSD the owner received :: borrowing fee", "21.609938271605493827"],
      ["liquity-v1-draw-ctx-cells|timeline :: LUSD the owner received :: added debt", "4343.597592592704259259"],
      ["liquity-v1-draw-ctx-cells|timeline :: Borrowing fee :: fee", "21.609938271605493827"],
      ["liquity-v1-draw-cells|timeline :: LUSD the owner received :: borrowing fee", "25.123456789012345678"],
      ["liquity-v1-draw-cells|timeline :: Borrowing fee :: fee", "25.123456789012345678"],
      ["liquity-v1-draw-recovery-cells|timeline :: LUSD the owner received :: borrowing fee", "0"],
      ["liquity-v1-draw-recovery-cells|timeline :: LUSD the owner received :: added debt", "3456.789012345678901234"],
      // A V1 claim's ETH, valued at its block's price.
      ["surplus-claim-v1|page :: ETH the claim paid the owner, in USD :: ETH paid", "1.358024679135802467"],
      // A fork's operands: the emitted after and the before it was diffed against.
      ["asymmetry|timeline :: Collateral moved by this operation :: coll after", "1235.367890123456789012"],
      ["asymmetry|timeline :: Collateral moved by this operation :: coll before", "0.8"],
      ["asymmetry|timeline :: USDaf debt moved by this operation :: debt before", "2000.8"],
      // TroveOperation's legs and the branch's Redemption log.
      [
        "basedollar-operation|page :: Interest accrued since the Trove's last change :: debt change",
        "1014.999999887888888877",
      ],
      [
        "basedollar-operation|page :: Interest accrued since the Trove's last change :: borrower's move",
        "1000.123456789012345678",
      ],
      [
        "basedollar-operation|page :: Interest accrued since the Trove's last change :: upfront fee",
        "1.987654321098765432",
      ],
      [
        "basedollar-operation|page :: Interest accrued since the Trove's last change :: redistribution",
        "12.345678901234567891",
      ],
      ["basedollar-operation|page :: Upfront Borrowing Fee added to the debt :: upfront fee", "1.987654321098765432"],
      ["basedollar-redemption|page :: Redemption fee left in this Trove :: fee kept", "0.001234567890123456"],
      ["basedollar-redemption|page :: The whole redemption on this branch :: redeemed", "4000.987654321098765432"],
      ["basedollar-redemption|page :: The whole redemption on this branch :: attempted", "5000.123456789012345678"],
    ];
    // A V1 redemption's legs print as every other operand does: grouped, and a float in plain digits.
    for (const [k, v] of [
      ["liquity-v1-full-redemption|page :: ETH taken from the Trove :: collateral", "3.506172839506172839"],
      [
        "liquity-v1-full-redemption|page :: Net outcome at the redemption price :: debt cancelled",
        "5,678.123456789012345678",
      ],
      ["liquity-v1-dust-redemption|page :: Net outcome at the redemption price :: ETH taken", "0.00000008"],
    ])
      if (inputs.get(k) !== v) failures.push(`${k} = ${inputs.get(k) ?? "absent"}, wanted ${v} as printed`);
    // A redistribution on the same touch: every collateral receipt's before is the chain's, 1.5.
    for (const [k, v] of inputs)
      if (k.startsWith("basedollar-operation") && k.endsWith(":: coll before") && eventScopedValue(String(v)) !== "1.5")
        failures.push(`${k} = ${v}, wanted 1.5`);
    for (const [k, v] of want) {
      const got = inputs.get(k);
      if (got == null || eventScopedValue(got) !== v) failures.push(`${k} = ${got ?? "absent"}, wanted ${v}`);
    }
    assert.deepEqual(failures, [], `\n${failures.join("\n")}`);
  } finally {
    await browser.close();
  }
});

test("every family's card registers one key per figure, on its event page and as a timeline row", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    const cards = await page.evaluate(() => window.probe.cards);
    for (const [what, why] of Object.entries(await page.evaluate(() => window.probe.notRendered)))
      t.diagnostic(`not drawn: ${what} (${why})`);
    const failures = [];
    // An expectation names a drawn card: a card whose fixture goes takes its expectations with it.
    for (const k of [...Object.keys(REPEATS), ...Object.keys(NO_REPEATS)])
      if (!cards.some((c) => c === k || c.split("|")[0] === k || (k.endsWith("-") && c.startsWith(k))))
        failures.push(`${k}: named in REPEATS or NO_REPEATS, but no such card is drawn`);
    for (const card of cards) {
      const family = card.split("|")[0];
      const r = await collectFamilyCard(page, card);
      if (r.error) {
        failures.push(`${card}: ${r.error}`);
        continue;
      }
      t.diagnostic(`${card}: ${r.entries.length} entries under ${new Set(r.entries.map((e) => e.label)).size} labels`);
      for (const s of splitsOf(family, r.entries, r.eventScoped)) failures.push(`${card}: ${s}`);
      for (const e of r.entries)
        for (const s of brokenTexts({ value: e.value, display: e.display, ...e.info }))
          failures.push(`${card}: ${e.label}: ${s}`);
      const { list, none } = repeatsFor(card);
      if (!list.length && !none)
        failures.push(`${card}: names no repeated figure (REPEATS) and no reason (NO_REPEATS)`);
      for (const s of missingRepeats(card, r.entries, r.eventScoped)) failures.push(`${card}: ${s}`);
      for (const s of wholeDollarKeys(r.entries)) failures.push(`${card}: ${s}`);
      for (const e of r.entries) for (const s of jammedHead(e)) failures.push(`${card}: ${e.label}: ${s}`);
    }
    assert.deepEqual(failures, [], `\n${failures.join("\n")}`);
  } finally {
    await browser.close();
  }
});

test("a Liquity V2 redemption's profit or loss has a receipt: both amounts, both prices, the block", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    const r = await collectFamilyCard(page, "liquity-v2-redemption|timeline");
    assert.equal(r.error, undefined);
    const [pl] = r.entries.filter((e) => /^Profit or loss/.test(e.label));
    assert.ok(pl, r.entries.map((e) => e.label).join(" | "));
    assert.equal(pl.display, "+$22");
    assert.equal(eventScopedValue(pl.value), "22");
    const input = Object.fromEntries(pl.inputs.map((i) => [i.label, i.value]));
    assert.equal(input["debt cleared"], "1,022 BOLD");
    assert.equal(input.face, "$1");
    assert.equal(input["WETH taken"], "0.4 WETH");
    assert.equal(input["WETH price"], "$2,500");
    assert.match(input.block, /^\d+$/);

    // Its debt all cleared: what is left to claim, and the line at today's price.
    const z = await collectFamilyCard(page, "liquity-v2-redemption-zombie|timeline");
    assert.equal(z.error, undefined);
    const left = z.entries.find((e) => /left in the Trove after this redemption/.test(e.label));
    assert.equal(left.display, "1.2346");
    assert.match(left.via, /TroveUpdated log · _coll: 1234567890123456789 · ÷10\^18/);
    assert.ok(left.inputs.some((i) => i.label === "block" && /^\d+$/.test(i.value)));
    const line = page.locator('[data-family-card="liquity-v2-redemption-zombie|timeline"] [data-redemption-today]');
    assert.equal(
      await line.innerText(),
      "At the latest block’s price, $2,000, the redeemed WETH would be worth $222 less than the debt it paid off",
    );
    const vs = z.entries.find((e) => /^Gain or loss at the latest block/.test(e.label));
    assert.equal(eventScopedValue(vs.value), "222");
    assert.ok(z.entries.some((e) => /^WETH price at the latest block/.test(e.label)));
  } finally {
    await browser.close();
  }
});

/** The families the shared lending page draws, and the cards of each read here. */
const PANEL_FAMILIES = {
  "aave-v3": ["aave-v3", "aave-v3-prev", "aave-v3-liquidation"],
  "aave-v4": ["aave-v4", "aave-v4-liquidation"],
  spark: ["spark"],
  alchemix: ["alchemix-redemption"],
  "compound-v3": ["compound-v3"],
  "compound-v2": ["compound-v2", "compound-v2-liquidation"],
  dolomite: ["dolomite"],
  fluid: ["fluid", "fluid-liquidation"],
  frankencoin: ["frankencoin", "frankencoin-challenge"],
  fx: ["fx", "fx-cells"],
  llamalend: ["llamalend"],
  makerdao: ["makerdao"],
  morpho: ["morpho"],
};

test("the panel offers a tab only where the row has figures for it, on every lending family", async (t) => {
  const run = await familiesPage(t);
  if (!run) return;
  try {
    const seen = new Set();
    for (const card of Object.values(PANEL_FAMILIES).flat()) {
      const r = await run.page.evaluate((k) => window.probe.panel(k), card);
      assert.ok(r.card && r.held, `${card}: no figures drawn in the panel`);
      for (const part of ["collateral", "debt", "risk"]) {
        const { stands, drawn } = r.tabs[part];
        assert.equal(stands, r.held.includes(part) ? part : "overview", `${card} ${part}`);
        assert.equal(drawn.length > 0, r.held.includes(part), `${card} ${part} draws ${drawn}`);
      }
      seen.add(r.held.join(" "));
    }
    // Every kind of row is among them: the whole sheet, balances alone, no
    // sheet, and an account that has one side.
    assert.deepEqual([...seen].sort(), [
      "",
      "collateral",
      "collateral debt",
      "collateral debt risk",
      "collateral risk",
      "debt",
    ]);
  } finally {
    await run.browser.close();
  }
});
