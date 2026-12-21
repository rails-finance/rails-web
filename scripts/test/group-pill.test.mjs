// A group's pill (components/shared/group-frame.tsx): closed, one pill under
// the group's row, the visible way to open it, carrying the count and the
// range in its name and hooks, the range's lowest number on its line; open, a
// pill at the top and foot of the members, each closing it; held open by the
// timeline, no pill; no bracket in any state.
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
        "scripts/test/group-pill.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  ));
const pills = (html) =>
  [...html.matchAll(/<button[^>]*data-group-pill="(\w+)"[^>]*>/g)].map((m) => ({ state: m[1], tag: m[0] }));
const attr = (tag, name) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? null;

test("a closed group draws one pill that opens it, its count and range in its name and hooks", () => {
  const { closed } = RAW();
  const got = pills(closed);
  assert.equal(got.length, 1);
  const [{ state, tag }] = got;
  assert.equal(state, "closed");
  assert.equal(attr(tag, "aria-expanded"), "false");
  // The members it would control are not drawn while it is closed.
  assert.equal(attr(tag, "aria-controls"), null);
  assert.equal(attr(tag, "aria-label"), "Show 48 grouped events, #97–144");
  assert.equal(attr(tag, "data-group-count"), "48");
  assert.equal(attr(tag, "data-group-lo"), "97");
  assert.equal(attr(tag, "data-group-hi"), "144");
  assert.match(closed, /data-group-frame="closed"/);
  assert.match(closed, /data-closed-row=""/);
  // The range's lowest number stands on the pill's line; no bracket.
  assert.match(closed, /data-group-num="lo"[^>]*>97</);
  assert.doesNotMatch(closed, /data-group-bracket/);
});

test("a group with no numbers names its pill without a range", () => {
  const [{ tag }] = pills(RAW().bare);
  assert.equal(attr(tag, "aria-label"), "Show 48 grouped events");
  assert.equal(attr(tag, "data-group-lo"), null);
});

test("an open group draws a pill at the top and foot of its members, each closing it, and no bracket", () => {
  const { open } = RAW();
  const got = pills(open);
  assert.deepEqual(
    got.map((p) => p.state),
    ["open", "open"],
  );
  for (const { tag } of got) {
    assert.equal(attr(tag, "aria-expanded"), "true");
    assert.equal(attr(tag, "aria-controls"), "grp-members");
    assert.equal(attr(tag, "aria-label"), "Group 48 events, #97–144");
    // The count a verifier sums stands on the closed pill alone.
    assert.equal(attr(tag, "data-group-count"), null);
  }
  const top = open.indexOf('data-group-pill-row="top"');
  const first = open.indexOf('data-event-id="e0"');
  const foot = open.indexOf('data-group-pill-row="foot"');
  assert.ok(top >= 0 && top < first && first < foot, "the pills stand above and below the members");
  assert.doesNotMatch(open, /data-group-bracket/);
  assert.doesNotMatch(open, /data-closed-row/);
});

test("a group the timeline holds open draws no pill and no pill rows", () => {
  const { held } = RAW();
  assert.deepEqual(pills(held), []);
  assert.doesNotMatch(held, /data-group-pill-row/);
  assert.match(held, /data-event-id="e0"/);
});
