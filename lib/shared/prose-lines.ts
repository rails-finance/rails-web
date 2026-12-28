// Prose as plain lines, for text that leaves the page: the copy button's
// (drawn-words.ts) and any reader of sentences that has no page to read.

/** A sentence's end, before the next one's first letter or figure. */
const SENTENCE_END = /([.!?][)”’"]?) +(?=[A-Z0-9“‘"(])/g;
/** What a stop ends that is no sentence: a step's number, a short form. */
const NOT_ENDED = /(^\d+|\b(No|vs|approx|e\.g|i\.e|U\.S))$/;

const sentences = (line: string): string =>
  line.replace(SENTENCE_END, (all, end: string, at: number) => (NOT_ENDED.test(line.slice(0, at)) ? all : `${end}\n`));

/** A sentence to a line: no bullet marks, single spaces, none before a stop,
 *  and one blank line at most. */
export function tidyProse(text: string): string {
  return text
    .split("\n")
    .map((l) =>
      sentences(
        l
          .replace(/\s+/g, " ")
          .trim()
          .replace(/^[•◦›] ?/, "")
          .replace(/ ([.,;:)])/g, "$1"),
      ),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
