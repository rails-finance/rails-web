// The receipt of a closed position's "Open for" states the one life it measures.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { out, none } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/open-for.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  )
    .trim()
    .split("\n")
    .at(-1),
);

test("Open for: the receipt gives the dates the life opened and ended", () => {
  assert.deepEqual(out, {
    said: "22 months",
    tip: "From the event that last opened it to the one that emptied it.",
    summary:
      "Open for. From the event that last opened it to the one that emptied it. Whole days up to 90, months of 30.44 days up to two years, then years of 365.25 days.",
    inputs: [
      ["opened", "24 Jan 2024, 00:00 UTC"],
      ["emptied", "17 Nov 2025, 00:00 UTC"],
    ],
  });
  const notEnded = "The events listed here do not show the position ending, so this figure is not shown.";
  assert.deepEqual(
    none.map((f) => [f.value, f.tip]),
    [
      ["—", "?"],
      ["—", notEnded],
    ],
  );
});
