// The overview a position page draws, as Markdown lines: each headline, figure
// and term under its label with the label's tip, then the summary and its note.
// Read from the page at the press, so the export states what the page states: a
// labelled figure with every digit, a sentence's figures as drawn. A figure the page has no answer for reads "not read".

import { drawnFigure, type DrawnFigure } from "./drawn-figures";
import { NOT_WORDS, display, readDrawn, type Reading } from "./drawn-words";
import { formatExactDecimal } from "@/lib/utils/format";
import { lackOf, lacks, shortLine, type Lack } from "./unread-parts";

export const NOT_READ = "not read";

const SCALE: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };

/** A drawn number with every digit held: "17.8K" → "17,763.3 BOLD". The drawn
 *  text stands where it is no rounding of the exact figure, and a percentage
 *  stands as drawn. */
export function exactText(drawn: string, { exact, symbol }: DrawnFigure): string {
  const m = /^([+\-−–]?)(<?)([+\-−]?)(\$?)([\d,]+(?:\.\d+)?)([KMBT]?)(?![\w.])(.*)$/.exec(drawn);
  const plain = exact.replace(/,/g, "").replace(/^\u2212/, "-");
  if (!m || /^\s*%/.test(m[7]) || !/^[+-]?\d+(\.\d+)?$/.test(plain)) return drawn;
  const [, lead, under, inner, dollar, digits, scale, rest] = m;
  const value = Math.abs(Number(plain));
  const shown = Number(digits.replace(/,/g, "")) * (SCALE[scale] ?? 1);
  const step = 10 ** -(digits.split(".")[1]?.length ?? 0) * (SCALE[scale] ?? 1);
  if (under ? value > shown : Math.abs(value - shown) > step * 1.001) return drawn;
  const figure = `${lead || inner}${dollar}${formatExactDecimal(plain.replace(/^[+-]/, ""))}${rest}`;
  return symbol && !dollar && !rest.trimStart().startsWith(symbol) ? `${figure} ${symbol}` : figure;
}

/** A drawn number as it stands, with its token named. */
function shownText(drawn: string, { symbol }: DrawnFigure): string {
  return symbol && /^[+\-−–]?<?[\d,]+(\.\d+)?[KMBT]?$/.test(drawn) ? `${drawn} ${symbol}` : drawn;
}

/** An asset with no mark draws its initial, which is its icon. */
const ICON = "svg,img,[role=img]";
/** Assets drawn as their icons, which it names (inline-asset-cluster.tsx). */
const CLUSTER = "[data-asset-cluster]";
/** Not part of what a value says: its icons, its tips, its buttons, a control among its words. */
const SKIP = `${NOT_WORDS},${ICON},${CLUSTER},[data-prov-hidden],[data-asset-popover],[data-first-view-pending],[data-overview-control]`;

/** A ticker standing in text where an icon stands elsewhere (`TickerUnits`). */
const ticker = (el: Element): string =>
  el.matches("[data-prov-hidden]") && !el.matches(".sr-only") && !el.querySelector(ICON)
    ? ((el.matches("[data-asset-popover]") ? el : el.querySelector("[data-asset-popover]"))?.textContent?.trim() ?? "")
    : "";

const EXACT: Reading = {
  skip: SKIP,
  instead(el) {
    if (el.matches(CLUSTER)) return el.closest("[data-card-below]") ? ` ${el.getAttribute("data-asset-cluster")}` : "";
    const t = ticker(el);
    return t && ` ${t}`;
  },
  // Two parts on lines or in cells of their own have no words between them.
  between(before, child, parent) {
    if (child instanceof Element && child.matches(CLUSTER)) return ":";
    const apart = [before, child].some((n) => !/^(inline|contents)/.test(display(n)));
    const figures =
      before instanceof Element &&
      child instanceof Element &&
      drawnFigure(before) != null &&
      drawnFigure(child) != null;
    // Text in a row beside a figure reads on: "and 10,600 crvUSD converted".
    const { display: laid, flexDirection } = getComputedStyle(parent);
    const text = [before, child].some((n) => n.nodeType === Node.TEXT_NODE);
    if (text && /^(inline-)?flex$/.test(laid) && !flexDirection.startsWith("column")) return " ";
    return apart || figures ? ", " : "";
  },
  said(el, out) {
    const figure = drawnFigure(el);
    return figure ? exactText(out.replace(/\s+/g, " ").trim(), figure) : out;
  },
};

/** The same words, their figures as drawn. */
export const SHOWN: Reading = {
  ...EXACT,
  said(el, out) {
    const figure = drawnFigure(el);
    return figure ? shownText(out.replace(/\s+/g, " ").trim(), figure) : out;
  },
};

/** What an element says, on one line: its figures exact with their tickers, or as drawn (`SHOWN`). */
export function saidBy(el: Element | null, how: Reading = EXACT): string {
  if (!el) return "";
  return (
    readDrawn(el, how)
      .replace(/\s+/g, " ")
      // A figure's ticker, then the same ticker drawn beside it.
      .replace(/(\d[KMBT]?) (\S+)(?:,? \2)+(?=$|[\s.,;:)])/g, "$1 $2")
      .replace(/ ([.,;:)])/g, "$1")
      .replace(/,(?=[.,;:)])/g, "")
      .trim()
  );
}

const orNotRead = (said: string): string =>
  // A dash alone, or with its reason.
  /^[—–-]?$/.test(said) ? NOT_READ : said.replace(/^—,? ?(?=[A-Z])/, `${NOT_READ} — `);

/** A labelled part: the label, its tip's words, and what stands with them. */
function line(label: Element | null, name: string, value: string): string {
  const spoken = label?.querySelector("[data-reveal-tip] > [data-prov-hidden]")?.textContent?.trim() ?? "";
  // A tip drawn from nodes is named "<label>, explain" and states nothing here.
  const tip = spoken.startsWith(`${name}. `) ? spoken.slice(name.length + 2) : "";
  return `- **${name}:** ${value}${tip ? ` — ${tip}` : ""}`;
}

/** The overview's lines, or null where the page draws none. `moreApart`: the
 *  text under More is written after them, so a note that holds it leaves it out. */
export function overviewMarkdown(root: Element | null, moreApart = false): string[] | null {
  if (!root) return null;
  const lines: string[] = [];
  const pending = (el: Element) => el.querySelector("[data-first-view-pending]") != null;
  for (const el of root.querySelectorAll("[data-first-view-headline],[data-first-view-figure]")) {
    const label = el.children[0] ?? null;
    const [value, ...under] = [...el.children].slice(1).map((part) => saidBy(part));
    // With no figure, the icons are the value.
    const icons = value ? "" : (el.children[1]?.querySelector(CLUSTER)?.getAttribute("data-asset-cluster") ?? "");
    const said = pending(el) ? NOT_READ : [orNotRead(value || icons), ...under.filter(Boolean)].join("; ");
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
      : [...el.children]
          .slice(1)
          .map((part) => saidBy(part))
          .filter(Boolean)
          .join(", ");
    // A glance's tip explains its colours.
    if (said || !glance) lines.push(line(glance ? null : label, name, orNotRead(said)));
  }
  for (const part of ["notice", "summary", "note"]) {
    const el = root.querySelector(`[data-first-view-${part}]`);
    const paragraphs = part === "note" && el?.querySelector("p") ? [...el.querySelectorAll("p")] : el ? [el] : [];
    for (const p of paragraphs) {
      if (moreApart && p.closest("[data-more-pane]")) continue;
      const said = saidBy(p, SHOWN);
      if (said) lines.push("", said);
    }
  }
  for (const l of lacks(root)) if (l.of === "note") lines.push("", shortLine(l));
  return lines;
}

/** The text the page holds under the overview's "More", open or not, as Markdown
 *  lines, headed "More" unless it stands in view (`data-more-pane="shown"`): what it says of the position, then the parts on reading the chart
 *  (`data-about-chart`). A part whose read is out or failed is said in its place.
 *  Empty where the page has no "More". */
export function moreMarkdown(root: Element | null): string[] {
  if (!root?.querySelector("[data-standing-more]")) return [];
  const about: string[] = [];
  const chart: string[] = [];
  const pane = root.querySelector("[data-more-pane]");
  // A bullet is a list's item, or a row that begins with its mark (explainer-prose.tsx).
  const mark = /^[•◦›]$/;
  const bullet = (el: Element) => el.matches("li") || mark.test(el.firstElementChild?.textContent?.trim() ?? "");
  const parts = [...(pane?.querySelectorAll("p,li,h4,div") ?? [])].filter(
    (el) => el.matches("[data-standing-read]") || !el.matches("div") || bullet(el),
  );
  const shown = pane?.getAttribute("data-more-pane") === "shown";
  const unread: Lack[] = [];
  for (const el of parts) {
    if (parts.some((p) => p !== el && p.contains(el))) continue;
    if (el.matches("[data-standing-read]")) {
      unread.push(lackOf(el));
      continue;
    }
    const said = saidBy(el, SHOWN).replace(/^[•◦›]?[,\s]*/, "");
    if (!said) continue;
    const at = el.closest("[data-about-chart]") ? chart : about;
    if (el.matches("h4")) at.push(...(at.length && at.at(-1) !== "" ? [""] : []), `### ${said}`, "");
    else if (bullet(el)) at.push(`- ${said}`);
    else at.push(...(at.at(-1)?.startsWith("- ") ? [""] : []), said, "");
  }
  const out = shown ? [] : ["## More", ""];
  // The panel marks its read on what holds the pane.
  unread.push(...[...root.querySelectorAll("[data-flows-out]")].map(lackOf));
  if (pane == null && unread.length === 0) unread.push({ read: "idle", of: "more" });
  const words = about.length + chart.length > 0;
  const part = (l: Lack) =>
    !words
      ? shown
        ? "The rest of this text"
        : "The part under More"
      : l.of === "more"
        ? "The position's summary under More"
        : `Some of ${shown ? "this text" : "the text under More"}`;
  const short = unread.flatMap((l) => [shortLine(l, part(l)), ""]);
  if (!words) return short.length ? [...out, ...short] : [];
  if (!shown) out.push("The page shows the text below when the reader presses More under the overview.", "");
  out.push(...short);
  if (about.length) out.push(...about, "");
  if (chart.length) out.push("### Reading the chart", "", ...chart);
  return out;
}

/** The notes the overview's marked words open (components/shared/term.tsx), in the order met. */
export const overviewNotes = (root: Element | null): string[] =>
  [...(root?.querySelectorAll("[data-term]") ?? [])].map((el) => el.getAttribute("data-term")!);
