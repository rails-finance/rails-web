// Run by scripts/test/spine-circled-node.test.mjs through tsx: renders each
// icon named in argv server-side, on a row with a word and on a group's row
// with none, and prints the markup as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SpineColumn } from "@/components/shared/spine-column";

const draw = (props) => renderToStaticMarkup(h(SpineColumn, { isLast: false, ...props }));
const pill = { words: "Event", tone: "owner" };
const rows = (props) => ({ word: draw({ ...props, pill }), group: draw(props) });
process.stdout.write(
  JSON.stringify({
    icons: Object.fromEntries(process.argv.slice(2).map((icon) => [icon, rows({ icon })])),
    noAmount: rows({ tokens: [] }),
    byOther: rows({ tokens: [], externalParty: true }),
    amount: rows({ tokens: [{ symbol: "USDC", direction: "right", value: 1234 }] }),
  }),
);
