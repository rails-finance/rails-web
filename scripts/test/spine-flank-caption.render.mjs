// Run by scripts/test/spine-flank-caption.test.mjs through tsx (the spine is
// .tsx and imports through `@/`): renders each case of
// spine-flank-caption.cases.mjs server-side inside a timeline row, and the
// pETH row with its captions and without them, and prints the markup as
// JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SpineColumn } from "@/components/shared/spine-column";
import { InRow } from "./spine-flank-caption.providers.tsx";
import { CASES, PETH_ROW } from "./spine-flank-caption.cases.mjs";

const inRow = (p) => renderToStaticMarkup(h(InRow, null, h(SpineColumn, p)));
const out = Object.fromEntries(Object.entries(CASES).map(([k, c]) => [k, inRow(c)]));
out.peth = inRow(PETH_ROW);
out.pethNoCaptions = inRow({ ...PETH_ROW, flankCaptions: undefined });
process.stdout.write(JSON.stringify(out));
