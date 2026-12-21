// The first view's mini timeline (components/shared/first-view/events.tsx):
// a group's row draws the group's pill under its node (`GroupPillLink`,
// group-frame.tsx), a link to the full timeline at the group's newest member,
// named in words with the count; no count chip after the word. An event's row
// draws none.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let raw = null;
const RAW = () =>
  (raw ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/first-view-group-pill.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  ));
const links = (html) => [...html.matchAll(/<a[^>]*data-group-pill="link"[^>]*>/g)].map((m) => m[0]);
const attr = (tag, name) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
const rowOf = (html, id) => {
  const at = html.indexOf(`data-first-view-event-id="${id}"`);
  const end = html.indexOf("</li>", at);
  return html.slice(at, end);
};

test("a group's row draws one pill, a link to the timeline at its newest member", () => {
  const { query } = RAW();
  const got = links(query);
  assert.equal(got.length, 1);
  const [tag] = got;
  assert.equal(attr(tag, "href"), "/trove/1?view=detail&amp;at=0xaa_4");
  assert.equal(attr(tag, "data-group-count"), "38");
  assert.equal(attr(tag, "aria-label"), "Show 38 grouped events on the timeline");
  assert.match(rowOf(query, "run:0xaa_4"), /data-group-pill="link"/);
  assert.doesNotMatch(rowOf(query, "0xdd_1"), /data-group-pill/);
});

test("the group's row draws no count chip after its word", () => {
  const word =
    /data-first-view-word=""[^>]*>([\s\S]*?)<\/span><\/span>/.exec(rowOf(RAW().query, "run:0xaa_4"))?.[1] ?? "";
  assert.match(word, /Adjusted/);
  assert.doesNotMatch(word, /data-group-count/);
});

test("a timeline address with no query takes the landing as its first", () => {
  const [tag] = links(RAW().bare);
  assert.equal(attr(tag, "href"), "/trove/1?at=0xaa_4");
});
