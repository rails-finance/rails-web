// scripts/verify/lib/docs-anchor.mjs: a docs link's #anchor must be an
// element id in the page's HTML (ui-jobs 1023).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { anchorPresent, htmlIds, urlAnchor } from "../verify/lib/docs-anchor.mjs";

const PAGE = `<html><body>
<h2 id="base-rate">Base Rate</h2>
<h2 class="x" id='health-rate'>Health Rate</h2>
<div data-id="peg-stability-rate"></div>
<a href="#protocol-safety-rate">old</a>
</body></html>`;

test("urlAnchor reads the fragment, decoded, or null without one", () => {
  assert.equal(urlAnchor("https://docs.polaris.finance/design/interest-rates#base-rate"), "base-rate");
  assert.equal(urlAnchor("https://docs.polaris.finance/design/interest-rates"), null);
  assert.equal(urlAnchor("https://docs.polaris.finance/a#caf%C3%A9"), "café");
});

test("htmlIds collects double- and single-quoted ids and nothing else", () => {
  assert.deepEqual([...htmlIds(PAGE)].sort(), ["base-rate", "health-rate"]);
});

test("anchorPresent passes an id on the page and fails one that is gone", () => {
  const u = "https://docs.polaris.finance/design/interest-rates";
  assert.equal(anchorPresent(`${u}#base-rate`, PAGE), true);
  assert.equal(anchorPresent(`${u}#health-rate`, PAGE), true);
  // A data-id or a link to the fragment is not the element.
  assert.equal(anchorPresent(`${u}#peg-stability-rate`, PAGE), false);
  assert.equal(anchorPresent(`${u}#protocol-safety-rate`, PAGE), false);
  assert.equal(anchorPresent(u, PAGE), true);
});
