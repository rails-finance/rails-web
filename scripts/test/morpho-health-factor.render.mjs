// Run by scripts/test/morpho-health-factor.test.mjs through tsx: Morpho's
// explanation, export and receipt for one saved position at several health
// factors. Prints one JSON line.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};

const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
const { MorphoPositionExplanation } = await import("@/components/protocol/morpho/morpho-position-explanation");
const { viewFromSummary } = await import("@/components/protocol/morpho/morpho-position-card");
const { morphoPositionToMarkdown } = await import("@/lib/morpho/position-to-markdown");
const { morphoHealthFactorProv } = await import("@/lib/morpho/position-provenance");

const saved = JSON.parse(readFileSync("scripts/fixtures/morpho-position-page/sample.json", "utf8"));
const view = viewFromSummary(saved.position);
const words = (el) =>
  renderToStaticMarkup(React.createElement(AppRouterContext.Provider, { value: {} }, el))
    .replace(/<[^>]+>/g, "")
    .replace(/&gt;/g, ">");

const out = [0.997, 0.99997, 1.62, 316.44].map((healthFactor) => {
  const chain = { ...saved.chain, healthFactor };
  const md = morphoPositionToMarkdown({ view, chain, events: [], generatedAt: new Date(0) });
  const { currentDebt: debt, collateralValue, lltv, loanSymbol } = chain;
  return {
    said: /(?:At a health factor of|The health factor is) .*?(?= can fall|, below)/.exec(
      words(React.createElement(MorphoPositionExplanation, { chain })),
    )?.[0],
    copied: /Health factor:\*\* (\S+)/.exec(md)?.[1],
    receipt: morphoHealthFactorProv({ collateralValue, lltv, debt, healthFactor, loanSymbol })
      .inputs.filter((i) => i.label === "health factor")
      .map((i) => [i.value, i.note])[0],
  };
});
process.stdout.write(`OUT${JSON.stringify(out)}`, () => process.exit(0));
