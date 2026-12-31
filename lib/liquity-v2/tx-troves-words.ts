// The Trove operations one transaction logged, as a Liquity V2 deposit card's
// Explanation names them (rails-ops ui-jobs 751). The rows are rails-server's
// GET /api/liquity-v2/tx/:hash/troves: one per TroveOperation log in the
// transaction, across the three branches.
//
// RULE: facts only. Each Trove is named once, in the order of its first
// log index, with its operations in log order as past-tense
// verbs; Troves with the same verbs share a clause. At most TX_TROVES_CAP
// Troves are named, then "and N more Troves"; where the server cut the rows,
// "and more Troves" when the line is full, else "and more operations". No rows, no line. Pure: no imports, so
// scripts/test/liquity-v2-tx-troves.test.mjs loads it directly.

/** One TroveOperation log, as the route serves it. */
export interface TxTroveRow {
  collateral_type: string;
  /** The Trove's id, a decimal string. */
  trove_id: string;
  /** The TroveOperation enum's name ("openTrove", "redeemCollateral"). */
  operation: string;
  operation_enum: number;
  /** The log's index as the index stores it. */
  log_index: number;
  block_number: string;
  block_timestamp: string;
  /** The branch TroveManager that logged it. */
  contract_address: string;
  transaction_from: string;
}

export interface TxTrovesResponse {
  tx_hash: string;
  truncated: boolean;
  rows: TxTroveRow[];
}

export const TX_TROVES_CAP = 5;

/** A transaction hash: 0x and 64 hex digits. */
export const TX_HASH = /^0x[0-9a-fA-F]{64}$/;

/** Whether a transaction's Troves are read: a hash, on a page that is not a
 *  fixture's. A fixture page reads nothing live (components/shared/page-fixture.tsx),
 *  and its transactions are made up, so the card draws no "In this transaction" line. */
export const readsTxTroves = (hash: string, onFixture: boolean): boolean => !onFixture && TX_HASH.test(hash);

/** The read's URL, through the proxy at app/api/liquity-v2/tx/[hash]/troves;
 *  null where no read is made. */
export const txTrovesUrl = (hash: string, onFixture: boolean): string | null =>
  readsTxTroves(hash, onFixture) ? `/api/liquity-v2/tx/${hash.toLowerCase()}/troves` : null;

/** The answer, or null where its body is not one: an answer with no rows is
 *  an answer, kept like any other. */
export const parseTxTroves = (body: unknown): TxTrovesResponse | null =>
  Array.isArray((body as TxTrovesResponse | null)?.rows) ? (body as TxTrovesResponse) : null;

// Every TroveOperation the TroveManager logs (types/api/troveHistory.ts
// TroveOperationType; rails-server's trove_operations holds these ten), in
// the app's words for them (LIQUITY_OP_LABELS).
const VERB: Record<string, string> = {
  openTrove: "opened",
  openTroveAndJoinBatch: "opened",
  closeTrove: "closed",
  adjustTrove: "adjusted",
  adjustTroveInterestRate: "interest rate changed",
  applyPendingDebt: "had pending debt applied",
  liquidate: "liquidated",
  redeemCollateral: "redeemed",
  setInterestBatchManager: "joined a delegate's batch",
  removeFromBatch: "left a delegate's batch",
};

/** An operation's past-tense verb; one the app has no word for reads "acted on". */
export const troveOpVerb = (operation: string): string => VERB[operation] ?? "acted on";

/** The operations the verbs cover, for the test that holds them to the enum. */
export const TROVE_OP_VERBS: Readonly<Record<string, string>> = VERB;

/** "a", "a and b", "a, b and c". */
export function joinWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** One Trove the transaction acted on, with its logs in order. */
export interface TxTrove {
  collateralType: string;
  troveId: string;
  /** The rows, in log order. */
  ops: TxTroveRow[];
  /** Its operations as one phrase: "opened and closed". */
  verbs: string;
}

/** A Trove's verbs in log order, a repeat run counted ("adjusted twice"). */
function verbPhrase(ops: TxTroveRow[]): string {
  const runs: { verb: string; n: number }[] = [];
  for (const op of ops) {
    const verb = troveOpVerb(op.operation);
    const last = runs[runs.length - 1];
    if (last && last.verb === verb) last.n += 1;
    else runs.push({ verb, n: 1 });
  }
  return joinWords(
    runs.map((r) => (r.n === 1 ? r.verb : `${r.verb} ${r.n === 2 ? "twice" : `${r.n.toLocaleString("en-US")} times`}`)),
  );
}

/** The rows per Trove (branch and id), in first-log order. */
export function groupTxTroves(rows: TxTroveRow[]): TxTrove[] {
  const sorted = [...rows].sort((a, b) => a.log_index - b.log_index);
  const byKey = new Map<string, TxTroveRow[]>();
  for (const r of sorted) {
    const key = `${r.collateral_type}:${r.trove_id}`;
    const list = byKey.get(key);
    if (list) list.push(r);
    else byKey.set(key, [r]);
  }
  return [...byKey.values()].map((ops) => ({
    collateralType: ops[0].collateral_type,
    troveId: ops[0].trove_id,
    ops,
    verbs: verbPhrase(ops),
  }));
}

/** The line: consecutive Troves with the same verbs in one clause, and what
 *  the cap left out. */
export interface TxTrovesLine {
  clauses: { troves: TxTrove[]; verbs: string }[];
  /** Troves past the cap. */
  more: number;
  /** The server cut the rows: more operations than the line can count. */
  truncated: boolean;
  /** The line names as many Troves as the cap allows. */
  full: boolean;
}

/** The line for a read, or null where there is nothing to say. */
export function txTrovesLine(
  res: Pick<TxTrovesResponse, "rows" | "truncated">,
  cap = TX_TROVES_CAP,
): TxTrovesLine | null {
  const troves = groupTxTroves(res.rows);
  if (troves.length === 0) return null;
  const clauses: TxTrovesLine["clauses"] = [];
  for (const t of troves.slice(0, cap)) {
    const last = clauses[clauses.length - 1];
    if (last && last.verbs === t.verbs) last.troves.push(t);
    else clauses.push({ troves: [t], verbs: t.verbs });
  }
  return {
    clauses,
    more: Math.max(0, troves.length - cap),
    truncated: res.truncated,
    full: troves.length >= cap,
  };
}

/** The line's closing words after the clauses, or null. */
export function txTrovesTail(line: TxTrovesLine): string | null {
  // A cut answer may hold more Troves only where the line is full; else every
  // Trove is named and the cut left out operations.
  if (line.truncated) return line.full ? "and more Troves" : "and more operations";
  if (line.more > 0) return `and ${line.more.toLocaleString("en-US")} more Trove${line.more === 1 ? "" : "s"}`;
  return null;
}

/** The line as text, each Trove named by `name` ("Trove 710946…7687 (wstETH)"). */
export function txTrovesText(line: TxTrovesLine, name: (t: TxTrove) => string): string {
  const clauses = line.clauses.map((c) => `${joinWords(c.troves.map(name))} ${c.verbs}`);
  const tail = txTrovesTail(line);
  return `In this transaction: ${[...clauses, ...(tail ? [tail] : [])].join("; ")}.`;
}
