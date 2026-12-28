// The lines export-sentences.test.mjs reads. Run through tsx, because the
// modules import through `@/`.
import React from "react";

globalThis.React = React;
const h = React.createElement;
const { clause } = await import("@/lib/shared/explainer-prose");
const { clauseWords } = await import("@/lib/shared/sentence-words");
const { notesMarkdown, sentencesMarkdown, sentencesNote } = await import("@/lib/shared/export-sentences");

/** Stands for components/shared/term.tsx: the words as its child, the key as `note`. */
const Term = () => null;
const NOTES = {
  funding: {
    title: "Funding",
    text: ["A made-up note.", "Its second line."],
    link: { label: "Docs", url: "https://x.test/" },
  },
  tick: { title: "Tick", text: ["Another."] },
  unopened: { title: "Unopened", text: ["No sentence opens this."] },
};
const met = new Set();
const words = clauseWords(
  [
    clause(h("p", null, "The pool took ", h(Term, { note: "tick" }, "the tick"), " in one run.")),
    clause(
      h(
        "p",
        null,
        h(Term, { note: "funding" }, "Funding"),
        " fell, and ",
        h(Term, { note: "tick" }, "the tick"),
        " moved.",
      ),
    ),
  ],
  met,
);
let missing = null;
try {
  notesMarkdown(["nowhere"], NOTES);
} catch (e) {
  missing = e.message;
}
process.stdout.write(
  JSON.stringify({
    words,
    notes: notesMarkdown(met, NOTES),
    none: notesMarkdown([], NOTES),
    missing,
    head: [sentencesNote(20, 50, 2204), sentencesNote(20, 50, null), sentencesNote(7, 7, 7), sentencesNote(0, 0, 0)],
    events: sentencesMarkdown([
      { n: 1200, timestamp: 1_769_884_680, title: "Rebalanced", sentences: ["One.", "Two."] },
      { n: 1201, timestamp: 1_769_884_680, title: "Deposit", sentences: ["Three."], notLoaded: true },
      { n: 1202, timestamp: 1_769_884_680, title: "Borrow", sentences: null },
    ]),
  }),
);
