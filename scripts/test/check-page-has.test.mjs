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
    "html { &:has(x) {} }",
    "html { color: red; &.dark { &:has(x) y {} } }",
    "@media (hover: none) { a, body { b {} &:has(x) {} } }",
    "@media (hover: none) { :has(x) {} }",
    ":is(html, body):has(x) {}",
    ":where(html):has(x) {}",
    "a, HTML:has(x) {}",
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
    "[data-a] { &:has(x) {} }",
    "html { [data-a]:has(x) {} }",
    "html { [data-a] { &:has(x) {} } }",
    "html { :has(x) {} }",
    ":is(html, body) a:has(x) {}",
    "html.dark [data-a]:not(:has(b)) c {}",
    ".body-text:has(b) {}",
    "/* body:has(x) */ a {}",
    'className="[&:has(>[data-b]:empty)]:hidden"',
    'className="[&:not(:has([role^=menuitem]))]:hidden"',
  ])
    assert.deepEqual(found(s), [], s);
});

test("a component's html and body take no has-[…] class", () => {
  for (const s of [
    '<body className="has-[[data-a]]:pb-4">',
    "<html\n  className={`a ${b > c ? 1 : 2} has-[>x]:pb-4`}\n>",
    '<body className="[&:has(x)]:pb-4">',
  ])
    assert.equal(pageHas(s, false).length, 1, s);
  for (const s of [
    '<body className="a"><div className="has-[x]:pb-4">',
    '<div className="has-[x]:pb-4">',
    "`:has(x)`",
    "`${sc}:has(x) y{}`",
  ])
    assert.deepEqual(pageHas(s, false), [], s);
});
