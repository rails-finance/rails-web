// Run by scripts/test/lido-lend.test.mjs through tsx (the cards are .tsx and
// import through `@/`): renders the borrower's position card and one event
// card of each kind the fixtures hold, server-side, and prints the markup as
// JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BorrowerCardTree, EventCardTree, fixtureEventsByKind } from "./lido-lend.tree.tsx";

const card = renderToStaticMarkup(h(BorrowerCardTree));
const events = Object.fromEntries(
  Object.entries(fixtureEventsByKind()).map(([kind, event]) => [
    kind,
    renderToStaticMarkup(h(EventCardTree, { event })),
  ]),
);
process.stdout.write(JSON.stringify({ card, events }));
