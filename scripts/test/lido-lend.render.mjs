// Run by scripts/test/lido-lend.test.mjs through tsx (the cards are .tsx and
// import through `@/`): renders the borrower's position card and one event
// card of each kind the fixtures hold, and each core action carrying the
// activation steps of its transaction, server-side, and prints the markup as
// JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BorrowerCardTree, EventCardTree, fixtureEventsByKind, mergedEventsByKind } from "./lido-lend.tree.tsx";

const card = renderToStaticMarkup(h(BorrowerCardTree));
const render = (byKind) =>
  Object.fromEntries(
    Object.entries(byKind).map(([kind, event]) => [kind, renderToStaticMarkup(h(EventCardTree, { event }))]),
  );
const events = render(fixtureEventsByKind());
const merged = render(mergedEventsByKind());
process.stdout.write(JSON.stringify({ card, events, merged }));
