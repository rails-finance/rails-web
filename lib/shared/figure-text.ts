// A figure's text as the page reads it, for its receipt's head: the words in
// it but decoration (`data-prov-hidden`, or a picture such as the letter that
// stands in for a missing icon), with a space where a flex gap stands
// between two of them ("1K" and "ETH" side by side read "1K ETH"). Pure over
// the nodes it is given, so a unit test runs it on made-up ones.

/** The parts of a DOM node this reads. */
interface TextNode {
  nodeType: number;
  nodeValue: string | null;
  childNodes: ArrayLike<TextNode>;
}
interface ElementNode extends TextNode {
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
}

const TEXT = 3;
const ELEMENT = 1;
/** A Tailwind gap between items, `gap-0` apart. */
const GAP = /(?:^|\s)(?:[\w-]+:)*gap-(?:x-)?(?!(?:x-)?0(?:\s|$)|y-)/;

function read(node: TextNode): string {
  if (node.nodeType === TEXT) return node.nodeValue ?? "";
  if (node.nodeType !== ELEMENT) return "";
  const el = node as ElementNode;
  if (el.hasAttribute("data-prov-hidden")) return "";
  // An unread amount's "—" is a figure, though it is spoken as a picture (not-loaded.tsx).
  if (el.getAttribute("role") === "img" && !el.hasAttribute("data-decimals-unread")) return "";
  const parts = Array.from(el.childNodes, read);
  return GAP.test(el.getAttribute("class") ?? "") ? parts.filter(Boolean).join(" ") : parts.join("");
}

export const figureText = (el: unknown): string =>
  read(el as TextNode)
    .replace(/\s+/g, " ")
    .trim();

const ENDS_IN_DOLLARS = /\$[\d.,]+\D*$/;

/** A receipt's head: the figure, then its token where the figure names no unit
 *  of its own. A figure that ends in dollars has its sign for a unit. */
export const figureHead = (display: string, symbol: string | null | undefined): string =>
  !symbol || ENDS_IN_DOLLARS.test(display) || display.endsWith(` ${symbol}`) ? display : `${display} ${symbol}`;
