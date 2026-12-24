// No rule restyles any element after a sibling (`+ *`, `~ *`): with one, the
// browser restyles all that follows an element that comes or goes anywhere on
// the page. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("no rule in globals.css ends a sibling pair in `*`", () => {
  const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.deepEqual(css.match(/[^\n{}]*[+~]\s*\*(?=[\s,{:.[])[^\n{}]*/g) ?? [], []);
});
