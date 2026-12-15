// Run by scripts/test/lido-history.test.mjs through tsx (the components are
// .tsx and import through `@/`): renders the wallet's history from the sample
// fixture, server-side, with each row's kind, head figures and explanation, and prints them as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HistoryTree, rowsRead } from "./lido-history.tree.tsx";

process.stdout.write(JSON.stringify({ list: renderToStaticMarkup(h(HistoryTree)), rows: rowsRead() }));
