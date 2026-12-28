// The overview a position page draws, as Markdown lines: each headline, figure
// and term under its label with the label's tip, then the summary and its note.
// Read from the page at the press, so the export states what the page states,
// every digit of it. A figure the page has no answer for reads "not read".

import { drawnFigure, type DrawnFigure } from "./drawn-figures";
import { formatExactDecimal } from "@/lib/utils/format";

export const NOT_READ = "not read";

/** Not part of what a value says: its icons, its tips, its buttons. */
const SKIP =
  "svg,img,script,style,.sr-only,[data-prov-hidden],[data-asset-popover],[data-standing-more],[data-more-toggle],[data-first-view-pending]";
const SCALE: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };

/** A drawn number with every digit held: "17.8K" → "17,763.3 BOLD". The drawn
 *  text stands where it is no rounding of the exact figure, and a percentage
 *  stands as drawn. */
export function exactText(drawn: string, { exact, symbol }: DrawnFigure): string {
  const m = /^([+\-−–]?)(<?)([+\-−]?)(\$?)([\d,]+(?:\.\d+)?)([KMBT]?)(?![\w.])(.*)$/.exec(drawn);
  const plain = exact.replace(/,/g, "");
  if (!m || /^\s*%/.test(m[7]) || !/^[+-]?\d+(\.\d+)?$/.test(plain)) return drawn;
  const [, lead, under, inner, dollar, digits, scale, rest] = m;
  const value = Math.abs(Number(plain));
  const shown = Number(digits.replace(/,/g, "")) * (SCALE[scale] ?? 1);
  const step = 10 ** -(digits.split(".")[1]?.length ?? 0) * (SCALE[scale] ?? 1);
  if (under ? value > shown : Math.abs(value - shown) > step * 1.001) return drawn;
  const figure = `${lead || inner}${dollar}${formatExactDecimal(plain.replace(/^[+-]/, ""))}${rest}`;
  return symbol && !dollar && !rest.trimStart().startsWith(symbol) ? `${figure} ${symbol}` : figure;
}

/** A ticker standing in text where an icon stands elsewhere (`TickerUnits`). */
const ticker = (el: Element): string =>
  el.matches("[data-prov-hidden]") && !el.matches(".sr-only") && !el.querySelector("svg,img")
    ? (el.querySelector("[data-asset-popover]")?.textContent?.trim() ?? "")
    : "";

const display = (n: Node | null): string => (n instanceof Element ? getComputedStyle(n).display : "inline");

function read(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (!(node instanceof Element)) return "";
  if (node.matches(SKIP)) {
    const t = ticker(node);
    return t && ` ${t}`;
  }
  // A stated block draws an icon for the word (`BlockRef`).
  if (node.matches("[data-block-ref]")) return `block ${node.textContent?.trim()}`;
  let out = "";
  let before: Node | null = null;
  for (const child of node.childNodes) {
    const shown = display(child);
    const said = shown === "none" ? "" : read(child);
    if (!said) continue;
    // Two parts on lines or in cells of their own have no words between them.
    const apart = [before, child].some((n) => n && !/^(inline|contents)/.test(display(n)));
    const figures =
      before instanceof Element &&
      child instanceof Element &&
      drawnFigure(before) != null &&
      drawnFigure(child) != null;
    out += (before && out.trim() && (apart || figures) ? ", " : "") + said;
    before = child;
  }
  const figure = drawnFigure(node);
  return figure ? exactText(out.replace(/\s+/g, " ").trim(), figure) : out;
}

/** What an element says: its figures exact with their tickers, on one line. */
export function saidBy(el: Element | null): string {
  if (!el) return "";
  return (
    read(el)
      .replace(/\s+/g, " ")
      // A figure's ticker, then the same ticker drawn beside it.
      .replace(/(\d) (\S+)(?:,? \2)+(?=$|[\s.,;:)])/g, "$1 $2")
      .replace(/ ([.,;:)])/g, "$1")
      .replace(/,(?=[.,;:)])/g, "")
      .trim()
  );
}

const orNotRead = (said: string): string => (/^[—–-]?$/.test(said) ? NOT_READ : said);

/** A labelled part: the label, its tip's words, and what stands with them. */
function line(label: Element | null, name: string, value: string): string {
  const spoken = label?.querySelector("[data-reveal-tip] > [data-prov-hidden]")?.textContent?.trim() ?? "";
  // A tip drawn from nodes is named "<label>, explain" and states nothing here.
  const tip = spoken.startsWith(`${name}. `) ? spoken.slice(name.length + 2) : "";
  return `- **${name}:** ${value}${tip ? ` — ${tip}` : ""}`;
}

/** The overview's lines, or null where the page draws none. */
export function overviewMarkdown(root: Element | null): string[] | null {
  if (!root) return null;
  const lines: string[] = [];
  const pending = (el: Element) => el.querySelector("[data-first-view-pending]") != null;
  for (const el of root.querySelectorAll("[data-first-view-headline],[data-first-view-figure]")) {
    const label = el.children[0] ?? null;
    const [value, ...under] = [...el.children].slice(1).map(saidBy);
    const said = pending(el) ? NOT_READ : [orNotRead(value ?? ""), ...under.filter(Boolean)].join("; ");
    lines.push(line(label, saidBy(label), said));
  }
  for (const el of root.querySelectorAll(
    "[data-first-view-outcome],[data-first-view-term],[data-first-view-range],[data-first-view-eyeball]",
  )) {
    const label = el.children[0] ?? null;
    const name = saidBy(label?.querySelector("[data-reveal-tip]") ?? label);
    const share = el.querySelector("[data-first-view-glance-share]");
    const glance = el.matches("[data-first-view-eyeball]");
    // A glance with no figure is bars alone, whose two sides are listed above.
    const said = glance
      ? pending(el)
        ? NOT_READ
        : saidBy(share ?? el.querySelector("[data-first-view-eyeball-unavailable]"))
      : [...el.children].slice(1).map(saidBy).filter(Boolean).join(", ");
    // A glance's tip explains its colours.
    if (said || !glance) lines.push(line(glance ? null : label, name, orNotRead(said)));
  }
  for (const part of ["notice", "summary", "note"]) {
    const el = root.querySelector(`[data-first-view-${part}]`);
    const paragraphs = part === "note" && el?.querySelector("p") ? [...el.querySelectorAll("p")] : el ? [el] : [];
    for (const p of paragraphs) {
      const said = saidBy(p);
      if (said) lines.push("", said);
    }
  }
  return lines;
}
