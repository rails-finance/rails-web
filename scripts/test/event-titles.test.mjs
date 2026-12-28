// The first sentence an Alchemix, LlamaLend or PWN event page takes as its title
// reads as it did before the shared reader (lib/shared/sentence-words.ts), over
// every saved event. The rows are made in event-titles.render.mjs. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/event-titles.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

const LEAST = { alchemix: [70, 12], llamalend: [20, 4], pwn: [9, 6] };
for (const [family, [events, kinds]] of Object.entries(LEAST))
  test(`${family}: every saved event's title is unchanged, and none is empty`, () => {
    const { count, kinds: met, none, differ } = got[family];
    assert.ok(count >= events && met.length >= kinds, `${count} events of ${met.length} kinds`);
    assert.deepEqual(differ, []);
    assert.deepEqual(none, []);
  });

test("a part the reader cannot know leaves a title its other words", () => {
  assert.equal(got.hole, "It paid 5 DAI to the pool");
});
