// How complete one of Base's lending lanes is, as a rail answer carries it
// (rails-server base_lending_coverage, the shape /api/aave-v4-base/coverage
// serves): the Aave V4 Base map (ui-jobs 982) and the Compound V3 Base map
// (ui-jobs 963) read it. Pure, and imports nothing through `@/`.

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});

/** How complete Base's lending lane is, as /api/aave-v4-base/coverage shapes
 *  `coverage` (rails-server base_lending_coverage). */
export interface RailLaneCoverage {
  deployBlock: number;
  historyComplete: boolean;
  backfillNextBlock: number | null;
  backfillTo: number | null;
  sourceCheckpoint: number | null;
  accountsTotal: number;
  accountsRead: number;
  refreshedAt: string;
}

/** The answer's `coverage`, inside served_thru_block (Base's route puts it
 *  there) or beside it: undefined
 *  where the answer carries none, null where it says it could not tell. */
export function railLaneCoverage(json: unknown): RailLaneCoverage | null | undefined {
  const top = obj(json);
  const served = obj(top.served_thru_block);
  const c = "coverage" in top ? top.coverage : "coverage" in served ? served.coverage : undefined;
  if (c === undefined) return undefined;
  const o = obj(c);
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  if (num(o.deployBlock) == null || typeof o.historyComplete !== "boolean") return null;
  return {
    deployBlock: num(o.deployBlock)!,
    historyComplete: o.historyComplete,
    backfillNextBlock: num(o.backfillNextBlock),
    backfillTo: num(o.backfillTo),
    sourceCheckpoint: num(o.sourceCheckpoint),
    accountsTotal: num(o.accountsTotal) ?? 0,
    accountsRead: num(o.accountsRead) ?? 0,
    refreshedAt: typeof o.refreshedAt === "string" ? o.refreshedAt : "",
  };
}
