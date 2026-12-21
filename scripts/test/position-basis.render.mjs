// Run by scripts/test/position-basis.test.mjs through tsx (the card is .tsx and
// imports through `@/`): one detail card under each page read, and under none,
// rendered on the server and printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToString } from "react-dom/server";

// The strings files (content/<protocol>/*.yaml), parsed as the app's loader
// parses them (scripts/yaml-loader.cjs); tsx requires them.
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { BasisTree } = await import("./position-basis.tree.tsx");

const at = 1766300000;
const render = (read, provider, listing) => renderToString(h(BasisTree, { read, provider, listing }));
process.stdout.write(
  JSON.stringify({
    index: render({ kind: "index", block: 24000000, at }),
    chain: render({ kind: "chain", block: 24000001, at }),
    stored: render({ kind: "stored", block: 24000002, at }),
    latest: render({ kind: "latest", block: null, at }),
    noRead: render(null),
    noProvider: render(null, false),
    listing: render({ kind: "index", block: 24000000, at }, true, true),
  }),
);
