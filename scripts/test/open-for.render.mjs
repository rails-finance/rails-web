// Run by scripts/test/open-for.test.mjs through tsx: the "Open for" figure of a
// closed position, with its receipt.
import "./market-loaders.mjs";

const { openForFigure } = await import("@/components/shared/first-view/card-extras");
const words = { label: "Open for", tip: "From the event that last opened it to the one that emptied it.", unread: "?" };
const day = (d) => Date.parse(d) / 1000;
const { value, tip } = openForFigure({ from: day("2024-01-24"), to: day("2025-11-17") }, words);
const { summary, inputs } = value.props.info;
const out = { said: value.props.children, tip, summary, inputs: inputs.map((i) => [i.label, i.value]) };
process.stdout.write(
  `${JSON.stringify({ out, none: [null, { from: 1, to: null }].map((l) => openForFigure(l, words)) })}\n`,
  () => process.exit(0),
);
