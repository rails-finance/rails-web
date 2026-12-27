// What scripts/check-percent-form.mjs refuses and what it lets by.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { percentsApart } from "../check-percent-form.mjs";

const count = (source) => percentsApart("a.tsx", source).length;

test("a percent whose sign stands apart is refused, however the space is made", () => {
  for (const s of [
    'const a = "145 %";',
    'const a = "at 0 % utilisation";',
    "const a = `${n} %`;",
    "const a = `${n} % → ${m}%`;",
    "const a = n + ' %';",
    'const a = "145\\u00a0%";',
    'const a = "145\\u202f%";',
    "const a = <b>{n} %</b>;",
    "const a = <b>145 % of it</b>;",
    "const a = <b>{n}&nbsp;%</b>;",
    'const a = <b>{n}{" "}%</b>;',
    'const a = <b>{n}<i className="ml-0.5">%</i></b>;',
    'const a = <b>{n}<i className={on ? "pl-1 x" : "x"}>{"%"}</i></b>;',
  ])
    assert.equal(count(s), 1, s);
});

test("a joined percent, a remainder, a comment, a format mark and a quoted text pass", () => {
  for (const s of [
    'const a = "145%";',
    "const a = `${n}%`;",
    "const a = <b>{n}%</b>;",
    "const a = (\n  <b>\n    {n}\n    %\n  </b>\n);",
    "const a = <text x={12}>%</text>;",
    'const a = <b>{n}<i className="text-sm">%</i></b>;',
    "const a = (n + 1) % 7;",
    "const a = `${i % 3}`;",
    "// 145 %\n/** 6 % → 9.21 % */ const a = 1;",
    'log("read %s of %d", a, b);',
    'const a = "a%20b";',
    '// percent-quoted: the DAO\'s proposal\nconst a = "145 %";',
  ])
    assert.equal(count(s), 0, s);
});
