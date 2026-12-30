// The "work in progress" strip (components/shared/work-in-progress-strip.tsx) on
// a paused chain: the server draws its page at /paused/<path> and the browser at
// <path>, and neither has the strip (ui-jobs 1334). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const { paused, gates, shown, unlaunched } = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/work-in-progress-strip.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" },
  ),
);

test("a paused chain's page has no strip at either path", () => {
  for (const [path, browser, server] of paused) assert.deepEqual([browser, server], [null, null], path);
});

test("the focus gate leaves a paused chain's page alone at either path", () => {
  assert.ok(gates.length);
  for (const [path, browser, server] of gates) assert.deepEqual([browser, server], ["page", "page"], path);
  assert.match(shown, /data-chain-gate/);
});

test("an unlaunched explorer on a shown chain keeps its strip", () => {
  for (const [path, subject] of unlaunched) assert.ok(subject, path);
});
