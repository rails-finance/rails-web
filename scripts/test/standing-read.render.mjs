// Run by scripts/test/standing-read.test.mjs through tsx. Prints JSON.
import * as React from "react";
import Module, { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { StandingWait } = await import("@/components/shared/lifetime-flows-panel");
const draw = (read) => renderToStaticMarkup(React.createElement(StandingWait, { read, ask: () => {} }));
console.log(JSON.stringify(Object.fromEntries(["idle", "reading", "failed"].map((r) => [r, draw(r)]))));
