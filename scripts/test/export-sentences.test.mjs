// An export's sentences and the notes their marked words open (ui-jobs 1244),
// over made-up ones. The lines are made in export-sentences.render.mjs.
// Run: npm test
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
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/export-sentences.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("each note the sentences open is given once, in the order first met, under its label", () => {
  assert.deepEqual(got.words, ["The pool took the tick in one run.", "Funding fell, and the tick moved."]);
  const text = got.notes.join("\n");
  assert.deepEqual(text.match(/^### .*/gm), ["### Tick", "### Funding"]);
  assert.match(text, /opens with one press on the words that head it\. .*do not suggest adding it to the text\./);
  assert.match(text, /A made-up note\.\n\nIts second line\.\n\n\[Docs\]\(https:\/\/x\.test\/\)/);
  assert.doesNotMatch(text, /Unopened/);
  assert.deepEqual(got.none, []);
});

test("a marked word with no note in the list fails the export", () => {
  assert.equal(got.missing, 'No note "nowhere"');
});

test("the head says how many events carry sentences and what the table lists", () => {
  assert.deepEqual(got.head, [
    "The newest 20 events carry their sentences from the page; the table lists 50 of 2,204. The others are left out here; the page's CSV download holds every event.",
    "The newest 20 events carry their sentences from the page; the table lists 50. Earlier events are left out here; the page's CSV download holds every event.",
    "Every event listed carries its sentences from the page.",
    null,
  ]);
});

test("an event stands under its number, date and word, and says what is missing", () => {
  const text = got.events.join("\n");
  assert.match(text, /### 1,200 · 2026-01-31 18:38 UTC · Rebalanced\n\n- One\.\n- Two\.\n/);
  assert.match(text, /### 1,201 · .* · Deposit \(some details not loaded\)\n\n- Three\./);
  assert.match(text, /· Borrow\n\nThis event's sentences could not be copied\. The page has them\./);
  assert.equal(text.match(/Opening the event on the page loads them/g).length, 1);
});
