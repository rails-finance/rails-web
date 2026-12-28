// The words an element draws, read from the page. The exports read them with
// each figure exact (overview-markdown.ts); the copy button takes them as shown.

/** Not words on the page: icons, screen-reader text, "More" and "Less". */
export const NOT_WORDS = "svg,img,script,style,.sr-only,[data-standing-more],[data-more-toggle]";

export const display = (n: Node | null): string => (n instanceof Element ? getComputedStyle(n).display : "inline");

export interface Reading {
  /** What the reading leaves out. */
  skip: string;
  /** What a left-out part is read as. */
  instead?: (el: Element) => string;
  /** What parts two children of one parent. */
  between: (before: Node, child: Node, parent: Element) => string;
  /** The element's words, once read. */
  said?: (el: Element, words: string) => string;
  /** Read where the page holds it closed. */
  closed?: string;
}

export function readDrawn(node: Node, how: Reading): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/\s+/g, " ");
  if (!(node instanceof Element)) return "";
  if (node.matches(how.skip)) return how.instead?.(node) ?? "";
  // A stated block draws an icon for the word (`BlockRef`).
  if (node.matches("[data-block-ref]")) return `block ${node.textContent?.trim()}`;
  let out = "";
  let before: Node | null = null;
  for (const child of node.childNodes) {
    const closed = display(child) === "none" && !(how.closed && child instanceof Element && child.matches(how.closed));
    const said = closed ? "" : readDrawn(child, how);
    if (!said) continue;
    out += (before && out.trim() ? how.between(before, child, node) : "") + said;
    before = child;
  }
  return how.said ? how.said(node, out) : out;
}

/** The part behind the overview's "More" (info-disclosure.tsx). */
const MORE = "[data-more-pane],[data-more-pane] > *";

/** Parts with a blank line over them. */
const APART = "h2,h3,h4,[data-prose-heading],[data-more-pane]";

const AS_SHOWN: Reading = {
  // A control is no prose, nor is a read not finished or failed.
  skip: `${NOT_WORDS},button,[role=tooltip],[data-first-view-pending],[data-standing-read]`,
  closed: MORE,
  between(before, child, parent) {
    const { display: laid, flexDirection, columnGap } = getComputedStyle(parent);
    // A row's parts read on: a bullet and its text, a mark and a name.
    if (/^inline-(flex|grid)/.test(laid)) return parseFloat(columnGap) > 0 ? " " : "";
    if (laid === "flex" && !flexDirection.startsWith("column")) return " ";
    return [before, child].some((n) => !/^(inline|contents)/.test(display(n))) ? "\n" : "";
  },
  said(el, words) {
    // A paragraph that is one link goes elsewhere and says nothing.
    if (el.matches("p") && el.firstElementChild?.matches("a") && el.textContent === el.firstElementChild.textContent)
      return "";
    return words.trim() && el.matches(APART) ? `\n\n${words}` : words;
  },
};

/** A sentence's end, before the next one's first letter or figure. */
const SENTENCE_END = /([.!?][)”’"]?) +(?=[A-Z0-9“‘"(])/g;
/** What a stop ends that is no sentence: a step's number, a short form. */
const NOT_ENDED = /(^\d+|\b(No|vs|approx|e\.g|i\.e|U\.S))$/;

const sentences = (line: string): string =>
  line.replace(SENTENCE_END, (all, end: string, at: number) => (NOT_ENDED.test(line.slice(0, at)) ? all : `${end}\n`));

/** The prose an element draws as plain text, the part behind "More" included:
 *  a sentence to a line, figures as shown, a blank line over a heading. */
export function proseText(el: Element): string {
  return readDrawn(el, AS_SHOWN)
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
