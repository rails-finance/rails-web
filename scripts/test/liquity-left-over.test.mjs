// The collateral a liquidation left over stands in the text in tokens, claimed or not.
import "tsx";
import "../verify/lib/server-only-hook.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const load = createRequire(import.meta.url);
const { LiquityFlowsNote } = load("../../lib/shared/liquity-flows-explanation.tsx");
const { liquityFlowTimeline, liquityV2FlowEvents } = load("../../lib/shared/liquity-flows.ts");

const text = (name, surplusClaimed) => {
  const { trove, troves, events, timeline } = JSON.parse(
    readFileSync(new URL(`../fixtures/liquity-v2-trove-page/${name}.json`, import.meta.url), "utf8"),
  );
  const flows = liquityV2FlowEvents(events ?? timeline.events);
  const collSymbol = (trove ?? troves.data[0]).collateralType;
  return renderToStaticMarkup(
    React.createElement(LiquityFlowsNote, {
      timeline: liquityFlowTimeline(flows, {
        collSymbol,
        debtSymbol: "BOLD",
        surplusClaimed,
        now: flows.at(-1).ts,
        live: null,
      }),
      now: "known",
      debtSymbol: "BOLD",
      surplusClaimed,
      unpriced: 0,
      lives: 1,
      shutDown: false,
    }),
  ).replace(/<[^>]+>/g, "");
};

test("a liquidated Trove's text gives what was left over in its collateral", () => {
  for (const claimed of [false, true])
    assert.match(text("liquidated", claimed), /The collateral left over for the owner was \d+\.\d{1,4} \w+\./);
});

test("a Trove closed by its owner has no such line", () => {
  assert.doesNotMatch(text("closed", false), /left over/);
});
