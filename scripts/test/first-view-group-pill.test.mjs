// The first view's mini timeline (components/shared/first-view/events.tsx):
// a group's row draws the group's pill under its node (`GroupPill`,
// group-frame.tsx), a button named in words with the count that opens the
// group in place; no count chip after the word; an event's row draws none.
// Open, the row and its pill stay and the members draw under it a batch at a
// time, the next batch's button while more remain, then a pill at their foot.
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
const pills = (html) => [...html.matchAll(/<button[^>]*data-group-pill="(\w+)"[^>]*>/g)].map((m) => m[0]);
const attr = (tag, name) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
const rowOf = (html, id) => {
  const at = html.indexOf(`data-first-view-event-id="${id}"`);
  const end = html.indexOf("</li>", at);
  return html.slice(at, end);
};

test("a group's row draws one closed pill, a button that opens the group", () => {
  const { query } = RAW();
  const got = pills(query);
  assert.equal(got.length, 1);
  const [tag] = got;
  assert.equal(attr(tag, "data-group-pill"), "closed");
  assert.equal(attr(tag, "aria-expanded"), "false");
  assert.equal(attr(tag, "data-group-count"), "38");
  assert.equal(attr(tag, "aria-label"), "Show 38 grouped events");
  assert.match(rowOf(query, "run:0xaa_4"), /data-group-pill="closed"/);
  assert.doesNotMatch(rowOf(query, "0xdd_1"), /data-group-pill/);
  assert.doesNotMatch(query, /<a[^>]*data-group-pill/);
});

test("the group's row draws no count chip after its word", () => {
  const word =
    /data-first-view-word=""[^>]*>([\s\S]*?)<\/span><\/span>/.exec(rowOf(RAW().query, "run:0xaa_4"))?.[1] ?? "";
  assert.match(word, /Adjusted/);
  assert.doesNotMatch(word, /data-group-count/);
});

test("closed, the list's items are its rows", () => {
  assert.deepEqual(RAW().closedItems, ["row:run:0xaa_4", "row:0xdd_1"]);
});

test("open, the group's row stays first, a batch of members under it, the next batch's button, then the foot pill", () => {
  const { openItems, batch } = RAW();
  assert.equal(openItems[0], "row:run:0xaa_4");
  assert.equal(openItems.filter((i) => i.startsWith("member:")).length, batch);
  assert.equal(openItems[batch + 1], "more:run:0xaa_4+2");
  assert.equal(openItems[batch + 2], "foot:run:0xaa_4");
  assert.equal(openItems.at(-1), "row:0xdd_1");
});

test("every member drawn, the button goes and the foot pill follows the last member", () => {
  const { allItems } = RAW();
  assert.equal(allItems.filter((i) => i.startsWith("member:")).length, 12);
  assert.ok(!allItems.some((i) => i.startsWith("more:")));
  assert.deepEqual(allItems.slice(-3), ["member:0xm11_1", "foot:run:0xaa_4", "row:0xdd_1"]);
});
