// A count of one reads "once" wherever the site says how often something
// happened: through lib/shared/times-in-words.ts, never "1 time".
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { timesInWords } from "../../lib/shared/times-in-words.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("one is once", () => {
  assert.deepEqual([0, 1, 2, 1234].map(timesInWords), ["0 times", "once", "2 times", "1,234 times"]);
});

test("no source writes a count with a singular time", () => {
  // `${n} time${n === 1 ? "" : "s"}`, plural(n, "time", "times"), a written "1 time".
  const SINGULAR = /\} time\$\{|\} time\{|"time",\s*"times"|\b1 time\b/;
  const found = [];
  for (const dir of ["app", "components", "content", "lib"])
    for (const f of readdirSync(path.join(REPO, dir), { recursive: true })) {
      if (!/\.(tsx?|ya?ml|json)$/.test(f)) continue;
      readFileSync(path.join(REPO, dir, f), "utf8")
        .split("\n")
        .forEach((line, i) => SINGULAR.test(line) && found.push(`${dir}/${f}:${i + 1}: ${line.trim().slice(0, 120)}`));
    }
  assert.deepEqual(found, []);
});
