// A sentence an event asks for that its list lacks, or whose figure is missing,
// is left out and reported once: the page still draws (lib/shared/event-prose/
// engine.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { eventProseEngine } = await import("../../lib/shared/event-prose/engine.ts");

const template = {
  id: "t.move",
  title: "Move",
  variants: {},
  sentences: { "move.what": { text: "Moved {amount}." }, "move.left": { text: "{left} is left." } },
  order: ["move.what", "move.left"],
  groups: { happened: ["move.what", "move.left"] },
};
const file = {
  placeholders: { amount: { rounding: "text" }, left: { rounding: "text" } },
  shared_sentences: {},
  group_words: { happened: "What happened" },
  templates: [template],
};

test("a sentence that cannot be said is left out, and reported once", (t) => {
  const said = t.mock.method(console, "error", () => {});
  const engine = eventProseEngine(file);
  for (let i = 0; i < 2; i++) {
    const run = engine.start(engine.template("t.move"));
    run.values.amount = "5 WETH";
    run.sp.say("move.what");
    run.sp.say("move.gone");
    run.sp.say("move.left");
    assert.deepEqual(
      engine.finish(run, "default").L4.map((s) => s.text),
      ["Moved 5 WETH."],
    );
  }
  assert.deepEqual(
    said.mock.calls.map((c) => c.arguments),
    [
      ["event prose: t.move has no sentence move.gone", "t.move move.gone"],
      ['event prose: no value for {left} in "{left} is left."', "t.move move.left"],
    ],
  );
});
