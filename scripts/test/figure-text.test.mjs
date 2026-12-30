// The text a receipt's head takes from a pressed figure (lib/shared/figure-text.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { figureHead, figureText } from "../../lib/shared/figure-text.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const letters = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/figure-text.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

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
  assert.equal(figureText(el({}, el({ role: "img", "data-decimals-unread": "" }, "\u2014"))), "\u2014");
});

test("a token's letter is no part of the figure beside it, still or pressable", () => {
  const drawn = (html) => {
    const [, attrs, letter] = /^<span ([^>]*)>([^<]+)<\/span>$/.exec(html);
    return el(Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])), letter);
  };
  const { still, pressable } = letters;
  assert.equal(drawn(still).getAttribute("role"), "img");
  assert.equal(drawn(pressable).getAttribute("role"), "button");
  assert.ok(drawn(pressable).hasAttribute("data-prov-hidden"));
  for (const html of [still, pressable])
    assert.equal(figureText(el({ class: "inline-flex gap-1" }, el({}, "0.2"), drawn(html))), "0.2");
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
