// The parts of an export the page's words do not make: the notes slot, on a
// made-up note, and the head's count (lib/shared/export-sentences.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const ROOT = new URL("../../", import.meta.url).href;
register(
  "data:text/javascript," +
    encodeURIComponent(
      `export const resolve = (s, c, next) => next(s.startsWith("@/") ? ${JSON.stringify(ROOT)} + s.slice(2) + ".ts" : s, c);`,
    ),
);
const { notesMarkdown, sentencesMarkdown, sentencesNote } = await import("../../lib/shared/export-sentences.ts");

const LIST = {
  "made-up": { title: "Made up", text: ["One.", "Two."], link: { label: "Source", url: "https://example.com" } },
  other: { title: "Other", text: ["Three."] },
};

test("a note met twice is given once, after the prose, with its link", () => {
  const md = notesMarkdown(["made-up", "other", "made-up"], LIST).join("\n");
  assert.equal(md.match(/### Made up/g).length, 1);
  assert.ok(md.indexOf("### Made up") < md.indexOf("### Other"));
  assert.match(md, /One\.\n\nTwo\.\n\n\[Source\]\(https:\/\/example\.com\)/);
  assert.match(md, /opens with one press/);
  assert.deepEqual(notesMarkdown([], LIST), []);
  assert.throws(() => notesMarkdown(["missing"], LIST), /No note "missing"/);
});

test("an event whose sentences cannot be read says so, and one not loaded is marked", () => {
  const e = { timestamp: 1_760_000_000, title: "Repaid" };
  const md = sentencesMarkdown([
    { ...e, n: 1, sentences: null },
    { ...e, n: 1200, sentences: ["It repaid 5 fxUSD."], notLoaded: true },
  ]).join("\n");
  assert.match(md, /### 1 · .* · Repaid\n\nThis event's sentences could not be copied/);
  assert.match(md, /### 1,200 · .* · Repaid \(some details not loaded\)\n\n- It repaid 5 fxUSD\./);
  assert.deepEqual(sentencesMarkdown([]), []);
  assert.equal(sentencesNote(0, 5), null);
  assert.match(sentencesNote(5, 5), /^Every event listed/);
  assert.match(sentencesNote(20, 50, 50), /newest 20 .* table lists 50/);
});

test("a row the page draws without a number has none in the copy", () => {
  const [, , heading] = sentencesMarkdown([
    { n: 0, timestamp: 1_700_000_000, title: "Moved", sentences: ["It moved."] },
  ]);
  assert.match(heading, /^### 2023-11-14 [\d:]+ UTC · Moved$/);
});
