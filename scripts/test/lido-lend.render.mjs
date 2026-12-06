// Run by scripts/test/lido-lend.test.mjs through tsx (the cards are .tsx and
// import through `@/`): renders the borrower's position card and one event
// card of each kind the fixtures hold, and each core action with the
// activation steps of its transaction on it, server-side, and prints the
// markup as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  BorrowerCardTree,
  EventCardTree,
  MergedCardTree,
  fixtureEventsByKind,
  mergedEventsByKind,
} from "./lido-lend.tree.tsx";

const card = renderToStaticMarkup(h(BorrowerCardTree));
const events = Object.fromEntries(
  Object.entries(fixtureEventsByKind()).map(([kind, event]) => [
    kind,
    renderToStaticMarkup(h(EventCardTree, { event })),
  ]),
);
const merged = Object.fromEntries(
  Object.entries(mergedEventsByKind()).map(([kind, m]) => [kind, renderToStaticMarkup(h(MergedCardTree, m))]),
);
process.stdout.write(JSON.stringify({ card, events, merged }));
