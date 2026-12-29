// The pane's date line and steps on a page that draws no strip, a life on one
// UTC day among them (components/shared/pane-place-line.tsx).
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell, stylesheet } from "./dom-harness.mjs";

const [browser, js, css] = await Promise.all([
  launch(),
  bundle("pane-place-line.dom.tsx"),
  stylesheet(["../components/shared/pane-place-line.tsx"]),
]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };

/** Mounts the page, then reads it after each press. */
async function walk(args, presses = [], styles = "body{margin:0}") {
  const { page, ctx } = await openPage(browser, { html: shell(styles), js });
  try {
    await page.evaluate((a) => window.t.mount(...a), args);
    const out = [await page.evaluate(() => window.t.read())];
    for (const p of presses) {
      await page.evaluate((d) => window.t.press(d), p);
      out.push(await page.evaluate(() => window.t.read()));
    }
    return out;
  } finally {
    await ctx.close();
  }
}

test("one event and the row for today: the buttons step between the two", opts, async () => {
  const [open, back, on] = await walk([["e0"]], ["back", "on"]);
  assert.deepEqual([open.lines, open.word, open.at, open.off], [1, "Today,now", "today", ["on"]]);
  assert.deepEqual([back.at, back.off], ["e0", ["back"]]);
  assert.match(back.word, /^15 Nov '23 ?12:00/);
  assert.deepEqual([on.word, on.at, on.off], ["Today,now", "today", ["on"]]);
});

test("a closed position starts on its last event, and the first step back leaves it", opts, async () => {
  const [open, back, on] = await walk([["e0", "e1"], false], ["back", "on"]);
  assert.deepEqual([open.at, open.off], ["e0", ["on"]]);
  assert.match(open.word, /12:00$/);
  assert.deepEqual([back.at, back.off], ["e1", ["back"]]);
  assert.match(back.word, /11:00$/);
  assert.deepEqual([on.at, on.off], ["e0", ["on"]]);
  const [only] = await walk([["e0"], false]);
  assert.deepEqual(only.off, ["back", "on"]);
});

test("Next says where it ends: today, or a closed position's close", opts, async () => {
  const [open] = await walk([["e0"]]);
  assert.match(open.next, /^Next event\. .+: today$/);
  const [closed] = await walk([["e0"], false]);
  assert.match(closed.next, /^Next event\. .+: close, 15 Nov '23$/);
  // A filter that leaves the close out ends the list at its last match.
  const [matched] = await walk([["e1"], false, false, { hides: "filter" }]);
  assert.match(matched.next, /^Next event\. .+: the last matching event, 15 Nov '23$/);
});

test("a step from a group's row goes to its first event, each way", opts, async () => {
  const [open, one, two, back, group] = await walk([["g1", "e3"], false], ["back", "back", "on", "on"]);
  assert.deepEqual([open.at, one.at, two.at, back.at, group.at], ["g1", "e1", "e2", "e1", "g1"]);
  const from = await walk([["e0", "g1", "e3"], false], ["back", "back", "back", "back"]);
  assert.deepEqual(
    from.map((r) => r.at),
    ["e0", "g1", "e1", "e2", "e3"],
  );
});

test("a strip that draws the line has the pane's only one", opts, async () => {
  const [read] = await walk([["e0"], true, true]);
  assert.equal(read.lines, 1);
  assert.match(read.word, /strip/);
});

test("with no chart drawn the Chart tab's line gives the date, and no note on it", opts, async () => {
  const why = { why: "No chart is drawn, because its decimals were not read." };
  for (const strip of [false, "day"]) {
    const [none] = await walk([["e0"], false, strip, { chart: why }]);
    assert.equal(none.note, null);
    assert.match(none.word, /^15 Nov '23/);
  }
  const [drawn] = await walk([["e0"], false, "day", { chart: "drawn" }]);
  assert.equal(drawn.note, "Chart shows the day’s close");
  // Over the timeline the note stands under the event's date.
  const [below] = await walk([["e0"], false, "day", { chart: why, over: true }]);
  assert.equal(below.note, null);
  const [charted] = await walk([["e0"], false, "day", { chart: "drawn", over: true }]);
  assert.equal(charted.note, "Chart shows the day’s close");
});

test(
  "over the timeline the head is one height, with no line for the event's position and none while it is read",
  opts,
  async () => {
    const over = { chart: "drawn", over: true };
    const head = async (after) => (await walk([["e0"], false, "day", { ...over, after }], [], css))[0];
    const [close, reading, ready, without, unread] = [
      await head(undefined),
      await head("reading"),
      await head({ why: null }),
      await head({ why: null, without: "without MORPHO" }),
      await head({ why: "the position after this event was not read" }),
    ];
    assert.deepEqual(
      [close, reading, ready, without, unread].map((r) => r.note),
      [
        "Chart shows the day’s close",
        null,
        null,
        "Chart leaves out MORPHO",
        "Chart shows the day’s close; the position after this event was not read",
      ],
    );
    assert.ok(close.head > 0);
    for (const r of [reading, ready, without, unread]) assert.equal(r.head, close.head);
  },
);

test("Activity, whose series needs the chart, gives the event's date and time with no chart drawn", opts, async () => {
  const why = { why: "No chart is drawn, because the history was not read." };
  const [none] = await walk([["e0"], false, "day", { chart: why, tab: "activity" }]);
  assert.match(none.word, /^15 Nov '23 ?12:00/);
  const [drawn] = await walk([["e0"], false, "day", { chart: "drawn", tab: "activity" }]);
  assert.match(drawn.word, /^15 Nov '23(?! ?12:00)/);
});
