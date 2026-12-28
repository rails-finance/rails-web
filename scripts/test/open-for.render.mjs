// Run by scripts/test/open-for.test.mjs through tsx: the day a closed position
// closed and how long it had been open, with the count's receipt.
import "./market-loaders.mjs";
import { renderToStaticMarkup } from "react-dom/server";

const { LAST_OPENING, endedOn, openSpan } = await import("@/components/shared/first-view/card-extras");
const tip = "From the event that last opened it to the one that emptied it.";
const day = (d) => Date.parse(d) / 1000;
const life = { from: day("2024-01-24"), to: day("2025-11-17") };
const { summary, inputs } = openSpan(life, tip).props.info;
const say = (l, last) => renderToStaticMarkup(endedOn("17 Nov 2025", l, tip, last)).replace(/<[^>]+>/g, "");
const out = {
  said: say(life),
  again: say(life, LAST_OPENING),
  undated: say({ ...life, from: 0 }, LAST_OPENING),
  day: say({ from: life.from, to: life.from + 600 }),
  unread: say(null),
  notEnded: endedOn("17 Nov 2025", { from: 1, to: null }, tip),
  summary,
  inputs: inputs.map((i) => [i.label, i.value]),
};
process.stdout.write(`${JSON.stringify(out)}\n`, () => process.exit(0));
