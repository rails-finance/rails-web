// The parts of an overview's prose whose read is out or failed, and the line a
// copy says of each: the copy button (components/shared/copy-prose.tsx) and the
// position's Markdown (overview-markdown.ts).

/** All of the text under More, some of it, or a line of the summary (a family's
 *  note whose read failed). */
export interface Lack {
  read: string;
  of: "more" | "some" | "note";
}

/** What marks a part whose words are still to come. */
export const LACKING = "[data-standing-read],[data-flows-out]";

export function lackOf(el: Element): Lack {
  const standing = el.getAttribute("data-standing-read");
  return standing != null
    ? { read: standing, of: el.closest("[data-more-pane]") ? "more" : "note" }
    : { read: el.getAttribute("data-flows-out")!, of: "some" };
}

export const lacks = (prose: Element): Lack[] => [...prose.querySelectorAll(LACKING)].map(lackOf);

const PART: Record<Lack["of"], string> = {
  more: "The part under More",
  some: "Some of this text",
  note: "Part of the summary",
};

/** The line a short copy says, for each part it lacks. */
export const shortLine = ({ read, of }: Lack, part = PART[of]) =>
  `${part} ${read === "failed" ? "couldn't be read" : "wasn't loaded"} when this was copied.`;
