// A closed position's sentence says how long it was open, with a receipt of the one life it measures (ui-jobs 1283).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spanNote } from "../../lib/shared/shell-notes.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = JSON.parse(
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

test("a closed position's day says how long it was open, and says so where the opening is not read", () => {
  assert.deepEqual(out, {
    said: "17 Nov 2025, after 22 months",
    again: "17 Nov 2025, 22 months after it was last opened",
    undated: "17 Nov 2025 (opening not read)",
    day: "17 Nov 2025, after less than a day",
    unread: "17 Nov 2025 (opening not read)",
    notEnded: "17 Nov 2025",
    pools: { v1: "2025, after 22 months.", stake: "2025, after 22 months.", v2: "2025, after 22 months." },
    poolsAgain: {
      v1: "2025, 22 months after it was last opened.",
      stake: "2025, 22 months after it was last opened.",
      v2: "2025, 22 months after it was last opened.",
    },
    summary:
      "How long it was open. From the event that last opened it to the one that emptied it. Whole days up to 90, months of 30.44 days up to two years, then years of 365.25 days.",
    words: "The time from the event that last opened it to the one that emptied it.",
    inputs: [
      ["opened", "24 Jan 2024, 00:00 UTC"],
      ["emptied", "17 Nov 2025, 00:00 UTC"],
    ],
  });
});

test("every family's tip makes the count's sentence, with no figure in it", async () => {
  const tips = readdirSync(path.join(REPO, "lib"), { recursive: true })
    .filter((f) => f.endsWith("first-view-words.ts"))
    .flatMap(
      (f) =>
        readFileSync(path.join(REPO, "lib", f), "utf8").match(
          /openFor\w*Tip:\s*(?:\([^)]*\) =>\s*)?(?:\w+\s*\?\s*["`][^"`]+["`]\s*:\s*)?["`][^"`]+["`]/g,
        ) ?? [],
    )
    // Both arms, where the tip is one of two.
    .flatMap((m) => [...m.matchAll(/["`]([^"`]+)["`]/g)].map((x) => x[1]))
    // PWN's counts to now, in a row of its own.
    .filter((t) => !t.startsWith("How long"));
  assert.ok(tips.length > 20, `${tips.length} tips`);
  for (const tip of tips) assert.match(spanNote(tip).says, /^The time from [^.\d$]+ to [^.\d$]+\.$/, tip);
});
