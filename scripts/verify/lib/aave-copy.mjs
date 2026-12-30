// What a pooled account's copy ("Copy position") states, read from its text
// (lib/aave-v3/position-to-markdown.ts). scripts/test/aave-copy-reading.test.mjs
// reads copies built from a saved position with it.

const number = (said) => (said == null ? null : Number(said.replace(/,/g, "")));

/** The rows a copy of a history of `events` may list: the newest 50, or ten
 *  fewer at a time, down to 20, to stay under 40 KB. */
export const copySizes = (events) => [50, 40, 30, 20].map((most) => Math.min(most, events));

/** `listed` and `events` are the timeline heading's two counts, `rows` each
 *  row's number (null where it prints none); `notes` is the count in the head,
 *  `notesListed` and `notesOf` what the notes' section says it lists, and
 *  `receipts` the later end of each note there: a read at the head (`live`), or
 *  the block of the reserve's log. */
export function readAaveCopy(md) {
  const recent = /^## Recent activity \((?:last )?([\d,]+) of ([\d,]+) events?,/m.exec(md);
  const whole = /^## Activity timeline \(([\d,]+) events?,/m.exec(md);
  const notes = number(/\*\*Market notes:\*\*\s*([\d,]+)/.exec(md)?.[1]);
  const section = md.includes("## Market notes");
  const receipts = [
    ...md.matchAll(/^- Receipt: rate after the position's own action: .*?; (rate [^:]*): .*? at block (\d+)/gm),
  ];
  const newest = /^The newest ([\d,]+) of ([\d,]+) notes are listed\.$/m.exec(md);
  return {
    listed: number(recent?.[1] ?? whole?.[1]),
    events: number(recent?.[2] ?? whole?.[1]),
    rows: [...md.matchAll(/^\| ([\d,]+|—) \| /gm)].map((m) => (m[1] === "—" ? null : number(m[1]))),
    notes,
    section,
    // With no such sentence it lists them all.
    notesListed: number(newest?.[1]) ?? (section ? notes : null),
    notesOf: number(newest?.[2]) ?? (section ? notes : null),
    receipts: receipts.map((m) => ({ live: m[1] === "rate now", block: Number(m[2]) })),
  };
}
