// A Display switch that one family's cards alone read is offered on that
// family's page: the shared page gives every family the shared switches, and a
// family's own reaches it as `displayItems` (position-page.tsx).
import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { REPO } from "./dom-harness.mjs";

const read = (f) => readFileSync(path.join(REPO, f), "utf8");
const sources = (dir) => globSync(`${dir}/**/*.{ts,tsx}`, { cwd: REPO });

test("a family's own Display switch is on its page", () => {
  // `{ key: "…", label: "…" }`, declared as a switch.
  const declared = [...sources("components"), ...sources("lib")].flatMap((f) => {
    const src = read(f);
    if (!src.includes("TimelineDisplayItem")) return [];
    return [...src.matchAll(/key: "(\w+)",\s*label: "/g)].map((m) => m[1]);
  });
  const flags = new Set(
    [...read("components/shared/timeline-display-context.tsx").matchAll(/^ {2}(\w+): boolean;/gm)].map((m) => m[1]),
  );
  const switches = new Set(declared.filter((k) => flags.has(k)));

  const found = [];
  for (const page of globSync("components/protocol/*/position-page.tsx", { cwd: REPO })) {
    const dir = path.dirname(page);
    const family = path.basename(dir);
    const src = sources(dir)
      .map(read)
      .filter((s) => s.includes("useTimelineDisplay()"));
    for (const key of switches) {
      if (!src.some((s) => new RegExp(`\\b${key}\\b`).test(s))) continue;
      found.push(`${family} ${key}`);
      const passed = /\bdisplayItems\b/.test(read(page));
      assert.ok(passed, `${page} does not pass ${key}'s switch as displayItems`);
    }
  }
  assert.deepEqual(found.sort(), ["polaris showPethAccountLinks"]);
});
