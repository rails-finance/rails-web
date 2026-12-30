// The text a receipt's head takes from a pressed figure (lib/shared/figure-text.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { figureHead, figureText } from "../../lib/shared/figure-text.ts";

const text = (nodeValue) => ({ nodeType: 3, nodeValue, childNodes: [] });
const el = (attrs, ...kids) => ({
  nodeType: 1,
  nodeValue: null,
  childNodes: kids.map((k) => (typeof k === "string" ? text(k) : k)),
  hasAttribute: (n) => n in attrs,
  getAttribute: (n) => attrs[n] ?? null,
});

test("words a gap keeps apart read apart", () => {
  const amount = el({ class: "inline-flex items-center gap-1.5" }, el({}, "1K"), el({}, "ETH"));
  assert.equal(
    figureText(el({}, el({ class: "inline-flex flex-wrap gap-1.5" }, el({}, "worth"), amount))),
    "worth 1K ETH",
  );
  assert.equal(figureText(el({ class: "flex sm:gap-x-2" }, el({}, "5"), el({}, "days"))), "5 days");
});

test("the parts of one number stay together", () => {
  assert.equal(figureText(el({ class: "tabular-nums" }, "1,234", el({}, ".56"))), "1,234.56");
  assert.equal(figureText(el({ class: "inline-flex gap-0" }, "\u2212", el({}, "$5"))), "\u2212$5");
  assert.equal(figureText(el({ class: "flex lg:gap-x-0" }, "\u2212", el({}, "$5"))), "\u2212$5");
  assert.equal(figureText(el({ class: "flex gap-y-2" }, "\u2212", el({}, "$5"))), "\u2212$5");
});

test("decoration is left out, and takes no space", () => {
  const icon = el({ "data-prov-hidden": "" }, "E");
  assert.equal(figureText(el({ class: "inline-flex gap-1" }, el({}, "  42 "), icon)), "42");
  const letter = el({ role: "img" }, "W");
  assert.equal(figureText(el({ class: "inline-flex gap-1" }, el({}, "0.2"), letter)), "0.2");
  const pressable = el({ role: "button", "data-prov-hidden": "" }, "W");
  assert.equal(figureText(el({ class: "inline-flex gap-1" }, el({}, "0.2"), pressable)), "0.2");
  assert.equal(figureText(el({}, el({ role: "img", "data-decimals-unread": "" }, "\u2014"))), "\u2014");
});

test("a head names its figure's unit once", () => {
  assert.equal(figureHead("1.2K", "WETH"), "1.2K WETH");
  assert.equal(figureHead("1.2K WETH", "WETH"), "1.2K WETH");
  assert.equal(figureHead("$2,000.80", "USDaf"), "$2,000.80");
  assert.equal(figureHead("\u2212$5", "WETH"), "\u2212$5");
  assert.equal(figureHead("< $0.01", "WETH"), "< $0.01");
  assert.equal(figureHead("$1.2K", "WETH"), "$1.2K");
  assert.equal(figureHead("$5 for 2", "WETH"), "$5 for 2 WETH");
  assert.equal(figureHead("145%", null), "145%");
});
