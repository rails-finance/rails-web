// Run by scripts/test/lifetime-flows-panel.test.mjs through tsx: each F1 case
// rendered on the server. Prints { case: html } as JSON.
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { CASES, Case, createFlowFocusStore } from "./lifetime-flows-panel.cases.tsx";

const out = {};
for (const name of Object.keys(CASES)) out[name] = renderToString(h(Case, { name, store: createFlowFocusStore() }));
process.stdout.write(JSON.stringify(out));
