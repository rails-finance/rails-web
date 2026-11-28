// Enter and Space on a RevealTip (ui-jobs 877): on a link or button inside an
// interactive bubble the key is the control's; on the focusable wrapper it
// toggles the tip.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUBBLE_CONTROL_SELECTOR, tipKeyAction } from "../../lib/shared/tip-key.ts";

/** A stand-in DOM: the bubble holds the nodes in `inside`; `closest` answers
 *  the control selector with the control the target sits in, if any. */
const control = { name: "Open the vault page" };
const bubble = (...inside) => ({ contains: (n) => inside.includes(n) });
const target = (inControl) => ({
  closest: (sel) => (sel === BUBBLE_CONTROL_SELECTOR && inControl ? inControl : null),
});

test("Enter or Space on a link or button in an interactive bubble is the control's", () => {
  for (const key of ["Enter", " "]) {
    assert.equal(
      tipKeyAction({ key, focusable: true, interactive: true, target: target(control), bubble: bubble(control) }),
      "control",
    );
    // A bubble on a tip outside the tab order (LinkedValue's) keeps it too.
    assert.equal(
      tipKeyAction({ key, focusable: false, interactive: true, target: target(control), bubble: bubble(control) }),
      "control",
    );
  }
});

test("Enter or Space on the focusable wrapper still toggles the tip", () => {
  for (const key of ["Enter", " "]) {
    assert.equal(
      tipKeyAction({ key, focusable: true, interactive: true, target: target(null), bubble: bubble(control) }),
      "toggle",
    );
    // The bubble closed: no bubble to look in.
    assert.equal(
      tipKeyAction({ key, focusable: true, interactive: true, target: target(null), bubble: null }),
      "toggle",
    );
    assert.equal(
      tipKeyAction({ key, focusable: true, interactive: false, target: target(null), bubble: null }),
      "toggle",
    );
  }
});

test("a control outside the bubble, around the tip, does not count as the bubble's", () => {
  const cardLink = { name: "a card's link" };
  assert.equal(
    tipKeyAction({
      key: "Enter",
      focusable: true,
      interactive: true,
      target: target(cardLink),
      bubble: bubble(control),
    }),
    "toggle",
  );
});

test("a tip without `interactive` reads no control in its bubble", () => {
  assert.equal(
    tipKeyAction({
      key: "Enter",
      focusable: true,
      interactive: false,
      target: target(control),
      bubble: bubble(control),
    }),
    "toggle",
  );
  assert.equal(
    tipKeyAction({
      key: "Enter",
      focusable: false,
      interactive: false,
      target: target(control),
      bubble: bubble(control),
    }),
    null,
  );
});

test("other keys are not the tip's", () => {
  for (const key of ["Escape", "Tab", "a", "ArrowDown"]) {
    assert.equal(
      tipKeyAction({ key, focusable: true, interactive: true, target: target(control), bubble: bubble(control) }),
      null,
    );
    assert.equal(tipKeyAction({ key, focusable: true, interactive: true, target: target(null), bubble: null }), null);
  }
});

test("RevealTip stops a control's key without preventing it, and toggles only on 'toggle'", () => {
  const src = readFileSync(new URL("../../components/shared/reveal-tip.tsx", import.meta.url), "utf8");
  const key = src.slice(src.indexOf("onKeyDown={"), src.indexOf("onClick={"));
  assert.match(key, /focusable \|\| interactive/);
  assert.match(key, /tipKeyAction\(/);
  assert.match(key, /bubble: bubbleRef\.current/);
  const onControl = key.slice(key.indexOf('action === "control"'), key.indexOf('action !== "toggle"'));
  assert.match(onControl, /e\.stopPropagation\(\)/);
  assert.doesNotMatch(onControl, /preventDefault/);
  assert.doesNotMatch(onControl, /setOpen/);
  // The click handler reads the same controls.
  const click = src.slice(src.indexOf("onClick={"));
  assert.ok(click.includes(`closest("${BUBBLE_CONTROL_SELECTOR}")`));
});
