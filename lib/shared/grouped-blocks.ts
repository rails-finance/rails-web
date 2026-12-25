// One request naming several past blocks: what the chart's reads
// (lib/shared/level-reads.ts) and the routes that answer them
// (lib/api/grouped-blocks.ts) share.

/** The most blocks one request names. A family's heaviest read makes about six
 *  gateway calls a block and rails-server starts 16 a second, so a group with
 *  nothing stored answers well inside the browser's wait. */
export const GROUP_BLOCKS = 12;

/** A grouped answer: each named block's own answer, null where it was missed,
 *  and the names whose answer is a refusal that asking again cannot change. */
export interface GroupedAnswer {
  reads: Record<string, unknown>;
  refused?: string[];
}

/** One row of a transaction, where the read is of the row: its log index and
 *  its kind (Frankencoin's). */
export interface BlockRow {
  log: string;
  kind: string;
}

/** A pick's name in a request and its answer: its block, with its transaction
 *  where the family's read is of one (the Aave V3 family's), and its row. */
export const blockName = (block: number, tx?: string, row?: BlockRow): string =>
  [block, ...(tx ? [tx.toLowerCase(), ...(row ? [row.log, row.kind] : [])] : [])].join(":");

const NAME = /^([1-9]\d{0,9})(?::(0x[0-9a-f]{64})(?::(\d{1,6}):([a-z_]{1,40}))?)?$/;

/** The picks a `blocks=` value names, in its order, each once; null where it
 *  names none, more than GROUP_BLOCKS, or something that is no pick. */
export function parseBlocks(
  raw: string | null,
): ({ name: string; block: string; tx?: string } & Partial<BlockRow>)[] | null {
  const names = [...new Set((raw ?? "").split(",").filter(Boolean))];
  if (names.length === 0 || names.length > GROUP_BLOCKS) return null;
  const out = names.map((name) => {
    const m = NAME.exec(name);
    return m && { name, block: m[1], ...(m[2] ? { tx: m[2] } : {}), ...(m[3] ? { log: m[3], kind: m[4] } : {}) };
  });
  return out.every((x) => x != null) ? out : null;
}
