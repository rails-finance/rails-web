// A hover previews the press (lib/shared/rail-map/preview.ts): the part
// under the pointer is shown until something is pressed, a press always
// wins, and leaving a part holds its preview until the hold runs out, so
// crossing to the next part switches straight over.
import test from "node:test";
import assert from "node:assert/strict";

const { railPreviewStep, railShownSelect, PREVIEW_REST, PREVIEW_MS } = await import(
  "../../lib/shared/rail-map/preview.ts"
);

const run = (events, from = PREVIEW_REST) => events.reduce(railPreviewStep, from);

test("a hover is shown while nothing is pressed", () => {
  const p = run([{ type: "enter", sel: "rail:collateral" }]);
  assert.equal(railShownSelect(null, p), "rail:collateral");
});

test("a press wins over a hover, and the map shows the press", () => {
  const p = run([{ type: "enter", sel: "rail:debt" }]);
  assert.equal(railShownSelect("rail:collateral", p), "rail:collateral");
  assert.equal(railShownSelect("rail:collateral", PREVIEW_REST), "rail:collateral");
});

test("leaving holds the preview until the hold runs out, then rest", () => {
  const left = run([{ type: "enter", sel: "rail:collateral" }, { type: "leave" }]);
  assert.deepEqual(left, { sel: "rail:collateral", held: true, quiet: false });
  assert.equal(railShownSelect(null, left), "rail:collateral");
  const rest = railPreviewStep(left, { type: "expire" });
  assert.deepEqual(rest, PREVIEW_REST);
  assert.equal(railShownSelect(null, rest), null);
});

test("a part entered during the hold switches straight to it, and the stale hold changes nothing", () => {
  const p = run([
    { type: "enter", sel: "rail:collateral" },
    { type: "leave" },
    { type: "enter", sel: "rail:debt" },
    { type: "expire" },
  ]);
  assert.deepEqual(p, { sel: "rail:debt", held: false, quiet: false });
});

test("back on the same part during the hold keeps it", () => {
  const p = run([
    { type: "enter", sel: "rail:collateral" },
    { type: "leave" },
    { type: "enter", sel: "rail:collateral" },
  ]);
  assert.deepEqual(p, { sel: "rail:collateral", held: false, quiet: false });
  assert.equal(railPreviewStep(p, { type: "expire" }), p);
});

test("leaving at rest stays at rest", () => {
  assert.equal(run([{ type: "leave" }]), PREVIEW_REST);
  assert.equal(run([{ type: "expire" }]), PREVIEW_REST);
});

test("a part that takes no press previews nothing", () => {
  const p = run([{ type: "enter", sel: "lane:outside" }]);
  assert.equal(railShownSelect(null, p, ["lane:outside"]), null);
  assert.equal(railShownSelect(null, p, ["lane:other"]), "lane:outside");
});

test("a part a click unpresses previews nothing while the pointer stays on it", () => {
  const p = run([{ type: "enter", sel: "rail:collateral" }, { type: "unpress" }]);
  assert.equal(railShownSelect(null, p), null);
  // Still its part (the hover rim follows `sel`), and crossing its own
  // elements keeps it quiet.
  assert.equal(p.sel, "rail:collateral");
  assert.equal(railShownSelect(null, railPreviewStep(p, { type: "enter", sel: "rail:collateral" })), null);
});

test("an unpressed part previews again once the pointer leaves it, or on another part", () => {
  const quiet = run([{ type: "enter", sel: "rail:collateral" }, { type: "unpress" }]);
  // Leaving holds nothing back into view, then rest.
  const left = railPreviewStep(quiet, { type: "leave" });
  assert.equal(railShownSelect(null, left), null);
  assert.deepEqual(railPreviewStep(left, { type: "expire" }), PREVIEW_REST);
  // Back onto it after leaving: previewed.
  assert.equal(
    railShownSelect(null, railPreviewStep(left, { type: "enter", sel: "rail:collateral" })),
    "rail:collateral",
  );
  // Straight onto another part: previewed.
  assert.equal(railShownSelect(null, railPreviewStep(quiet, { type: "enter", sel: "rail:debt" })), "rail:debt");
});

test("an unpress at rest changes nothing", () => {
  assert.equal(run([{ type: "unpress" }]), PREVIEW_REST);
});

test("the hold is short", () => {
  assert.ok(PREVIEW_MS >= 80 && PREVIEW_MS <= 200);
});
