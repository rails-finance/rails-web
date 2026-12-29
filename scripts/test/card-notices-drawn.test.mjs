// A notice a family's position card is given (a failed read, a balance behind
// the account's events, a paused market) is drawn on the position page: the
// overview carries the card's own (firstViewFromCard), or the page's notice
// says it (ui-jobs 1286). A family that leaves one out is listed here with what
// says it instead. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = "components/protocol";
const files = readdirSync(path.join(REPO, DIR), { recursive: true })
  .map(String)
  .filter((f) => f.endsWith(".tsx"));
const read = (f) => readFileSync(path.join(REPO, DIR, f), "utf8");
const code = (f) => read(f).replace(/^\s*\/\/.*$/gm, "");

/** Overviews that take the card's notice off, and the notice the page draws. */
const TAKEN_OFF = {
  "frankencoin/frankencoin-first-view.tsx": "FrankencoinPositionNotice",
  "polaris/polaris-first-view.tsx": "PolarisPositionNotice",
};

/** Cards whose notice the overview never takes, and what says it. */
const NOT_CARRIED = {
  // "This borrow is in a deprecated market": the page's notice names it.
  "compound-v2": "CompoundV2AccountNotice",
};

/** Position pages with no notice of their own, and where their warnings stand. */
const NO_PAGE_NOTICE = {
  "morpho/position-page.tsx": "the overview's summary and note",
  "fx/position-page.tsx": "the overview's summary",
  "sky-savings/position-page.tsx": "a savings balance: nothing to liquidate",
  "pwn/position-page.tsx": "the overview's summary and term",
  "uniswap/position-page.tsx": "the overview's summary",
  "balancer/position-page.tsx": "the overview's summary",
  "pendle/position-page.tsx": "the overview's note",
  "liquity/v1-pool-position-page.tsx": "the overview's summary",
  "alchemix/v2-position-page.tsx": "the overview's summary",
  "alchemix/transmuter-position-page.tsx": "the overview's summary",
};

const drawn = (component) => {
  const pages = readdirSync(path.join(REPO, "app/(app)"), { recursive: true })
    .map(String)
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => readFileSync(path.join(REPO, "app/(app)", f), "utf8"));
  return [...pages, ...files.map(read)].some((s) => new RegExp(`otice=\\{[^}]*<${component}\\b`).test(s));
};

test("an overview takes a card's notice off only where the page's notice says it", () => {
  const off = files.filter((f) => f.endsWith("first-view.tsx") && /\bnotice: undefined\b/.test(code(f)));
  assert.deepEqual(off.sort(), Object.keys(TAKEN_OFF).sort());
  for (const [f, component] of Object.entries(TAKEN_OFF))
    assert.ok(drawn(component), `${f}: no page draws ${component}`);
});

test("a card given a notice has an overview that carries it", () => {
  const families = [
    ...new Set(
      files.filter((f) => /-card\.tsx$/.test(f) && /^\s+notice(:|,)/m.test(code(f))).map((f) => f.split("/")[0]),
    ),
  ];
  assert.ok(families.includes("aave-v3") && families.includes("spark"), families.join(" "));
  const carries = (family) =>
    files.some((f) => f.startsWith(`${family}/`) && /(card|v1)?FirstViewSlots\(|firstViewFromCard\(/.test(code(f))) ||
    // Aave V3 and SparkLend draw the Aave family's overview.
    files.some((f) => f.startsWith(`${family}/`) && /<AaveFamilyFirstView\b/.test(code(f)));
  for (const family of families) {
    if (NOT_CARRIED[family]) assert.ok(drawn(NOT_CARRIED[family]), `${family}: no page draws ${NOT_CARRIED[family]}`);
    else assert.ok(carries(family), `${family}: its card is given a notice its overview does not take`);
  }
});

test("a position page draws its notice, or its warnings are listed as said elsewhere", () => {
  const none = files.filter(
    (f) => /position-page\.tsx$/.test(f) && /\b(positionN|n)otice=\{(null|[^{}]*: null)\}/.test(code(f)),
  );
  assert.deepEqual(none.sort(), Object.keys(NO_PAGE_NOTICE).sort());
});
