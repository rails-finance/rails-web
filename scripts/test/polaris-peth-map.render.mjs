// Run by scripts/test/polaris-peth-map-star.test.mjs through tsx (the map is
// .tsx and imports through `@/`): the Polaris map from a saved answer
// (scripts/fixtures/polaris-peth/map-c513.json, and map-38d7.json for a CDP's
// figures), rendered on the server, printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { PethMapTree, ReceiptRegistry } from "./polaris-peth-map.tree.tsx";

const render = (name) =>
  renderToStaticMarkup(
    h(PethMapTree, {
      answer: JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8")),
      registry: new ReceiptRegistry(),
    }),
  );
process.stdout.write(JSON.stringify({ html: render("map-c513"), cdp: render("map-38d7") }));
