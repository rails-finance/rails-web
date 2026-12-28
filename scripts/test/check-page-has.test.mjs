// `:has()` on the page's root is found wherever it is in a selector, and one
// on any other element passes. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { pageHas } from "../check-page-has.mjs";

const found = (css) => pageHas(css).map((f) => f.line);

test("a :has() on the root is refused", () => {
  for (const s of [
    "body:has([data-a]) b {}",
    "html:has([data-a], :is([b], [c]) :focus) {}",
    ":root:has(x) {}",
    "a, html.dark:has(x) {}",
    'body[data-a="1"]:not(:has(y)):has(z) {}',
    "body:not(:has(x)) y {}",
    ":has(x) y {}",
    "*:has(x) {}",
  ])
    assert.equal(found(s).length > 0, true, s);
  assert.deepEqual(found("a {}\n/* b\n c */\nbody:has(x) {}"), [4]);
});

test("a :has() on any other element passes", () => {
  for (const s of [
    "[data-a]:has(b) {}",
    "html [data-a]:has(b) {}",
    "[data-a] > :has(+ b) {}",
    "[data-a] :has(> b) {}",
    "html.dark [data-a]:not(:has(b)) c {}",
    ".body-text:has(b) {}",
    "/* body:has(x) */ a {}",
    'className="[&:has(>[data-b]:empty)]:hidden"',
    'className="[&:not(:has([role^=menuitem]))]:hidden"',
    "`${sc}:has([data-seg]) [data-seg]{}`",
  ])
    assert.deepEqual(found(s), [], s);
});
