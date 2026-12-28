// A wallet's stETH and wstETH transfers, from rails-server's
// GET /api/lido/history?owner=<address> (rails-ops
// reference/lido-full-index-plan-2026-12.md): the newest 500 rows, each one
// Transfer the token logged with the wallet on one side. Raw values; bigints as
// decimal strings. The rows' kinds, the events the timeline reads and the
// line under the list are worked out here.
//
// Pure, with no imports through `@/`: the unit tests read it.

import type { MovedAmount } from "../shared/moved-amount";
import type { BaseActivityEvent } from "../shared/types/event-shape";

export type LidoHistoryToken = "steth" | "wsteth";

/** One Transfer the wallet is a side of. */
export interface LidoHistoryRow {
  token: LidoHistoryToken;
  block: number;
  /** Unix seconds. */
  time: number;
  txHash: string;
  /** The transaction's index in its block. */
  txIndex: number;
  /** The log's index in its block (Etherscan's before the Merge; unique within the block and token). */
  logIndex: number;
  direction: "in" | "out" | "self";
  counterparty: string;
  /** As logged, in wei: stETH for stETH, wstETH for wstETH. */
  amount: string;
  /** The stETH shares the row moved: logged by stETH from SHARES_FROM_BLOCK, the
   *  wstETH amount for wstETH; null for stETH before then. */
  shares: string | null;
  /** The row's worth in ETH, wei, at the last oracle report at or before its
   *  block; null where no report rates it. */
  eth: string | null;
  /** The totals of the report `eth` is worked from (TokenRebased), wei and
   *  shares; null where no rate applied, absent from a backend that predates them. */
  postTotalPooledEther?: string | null;
  postTotalShares?: string | null;
}

/** The index's checkpoint as the routes send it (rails-server
 *  services/lido-index.ts, Checkpoint): the last block the index holds, when it
 *  got there, and how old that was at the answer. */
export interface LidoIndexCheckpoint {
  block: number;
  updatedAt: string;
  ageSeconds: number;
}

/** GET /api/lido/history, a 200. */
export interface LidoHistoryRead {
  chainId: number;
  owner: string;
  checkpoint: LidoIndexCheckpoint;
  /** The newest first, at most 500. */
  rows: LidoHistoryRow[];
  /** More rows exist past the cap. */
  truncated: boolean;
}

/** What the page draws for the route's answer. `hidden`: the route answers
 *  `off` or `not_configured`, so the page shows no history section. */
export type LidoHistoryAnswer =
  | { kind: "ok"; data: LidoHistoryRead }
  | { kind: "hidden" }
  | { kind: "incomplete" }
  | { kind: "unavailable" };

/** GET /api/lido/history/event, a 200: one row, found whether or not it is among the list's newest. */
export interface LidoHistoryEventRead {
  chainId: number;
  owner: string;
  checkpoint: LidoIndexCheckpoint;
  row: LidoHistoryRow;
}

/** The event route's answer as the event page reads it; `missing` is its 404. */
export type LidoHistoryEventAnswer =
  | { kind: "ok"; data: LidoHistoryEventRead }
  | { kind: "missing" }
  | Exclude<LidoHistoryAnswer, { kind: "ok" }>;

/** The 503 bodies' `error` keys and what each draws; anything else (a 400, a
 *  502 `read_failed`, no answer) is `unavailable`. */
export function historyAnswerOfError(error: unknown): Exclude<LidoHistoryAnswer, { kind: "ok" }> {
  if (error === "off" || error === "not_configured") return { kind: "hidden" };
  if (error === "history_incomplete") return { kind: "incomplete" };
  return { kind: "unavailable" };
}

/** stETH's first TransferShares log (the plan's B1, Lido V1.2, block 14,860,275 at 2022-05-28T12:29:25Z). Below
 *  it a stETH row carries the logged amount and no share figure. */
export const SHARES_FROM_BLOCK = 14_860_275;

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/** wstETH, the wrapper, and the withdrawal queue, lowercased (lib/lido/types.ts holds them checksummed). */
export const WSTETH_ADDRESS = "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0";
export const QUEUE_ADDRESS = "0x889edc2edab5f40e902b864ad4d7ade8e412f9b1";

/** A row's kind, from its other side.
 *  - The zero address: stETH minted on a stake; wstETH minted on a wrap (on a stake and wrap where the wallet
 *    sent ether to wstETH, so no stETH left the wallet in the transaction) and burned on an unwrap.
 *  - wstETH, the wrapper: the stETH leg of a wrap (stETH out) or an unwrap (stETH in).
 *  - The withdrawal queue: stETH or wstETH sent into a withdrawal request.
 *  - Else the direction. */
export type LidoTransferKind =
  | "staked"
  | "wrapped"
  | "staked-wrapped"
  | "unwrapped"
  | "queued"
  | "received"
  | "sent"
  | "self";

export function transferKind(
  row: Pick<LidoHistoryRow, "token" | "direction" | "counterparty">,
  /** For a wstETH mint: whether the wallet's stETH went to wstETH in the same transaction. Unknown (the
   *  event page's lone row) reads as a wrap. */
  stethWrappedInTx?: boolean,
): LidoTransferKind {
  if (row.direction === "self") return "self";
  const other = row.counterparty.toLowerCase();
  const into = row.direction === "in";
  if (other === ZERO_ADDRESS) {
    if (into && row.token === "steth") return "staked";
    if (into) return stethWrappedInTx === false ? "staked-wrapped" : "wrapped";
    if (row.token === "wsteth") return "unwrapped";
  }
  if (row.token === "steth" && other === WSTETH_ADDRESS) return into ? "unwrapped" : "wrapped";
  if (!into && other === QUEUE_ADDRESS) return "queued";
  return into ? "received" : "sent";
}

/** Every row's kind, the newest first: a wstETH mint reads as a stake and wrap where none of the wallet's
 *  stETH went to wstETH in its transaction. */
export function transferKinds(rows: LidoHistoryRow[]): LidoTransferKind[] {
  const wrapTx = new Set(
    rows
      .filter((r) => r.token === "steth" && r.direction === "out" && r.counterparty.toLowerCase() === WSTETH_ADDRESS)
      .map((r) => r.txHash),
  );
  return rows.map((r) => transferKind(r, wrapTx.has(r.txHash)));
}

/** stETH valued one-for-one in ETH: a stETH row from before the share logs, whose ETH figure is its logged
 *  amount with no rate (rails-server services/lido-index.ts). */
export const ethIsLoggedAmount = (row: Pick<LidoHistoryRow, "token" | "shares">): boolean =>
  row.token === "steth" && row.shares == null;

/** Whether any row is a stETH row from before stETH logged shares, which the
 *  line under the list speaks to. */
export const hasRowsBeforeShares = (rows: LidoHistoryRow[]): boolean =>
  rows.some((r) => r.token === "steth" && r.block < SHARES_FROM_BLOCK);

/** A row's event id, in its event page's URL: `<token>-<block>-<txIndex>-<logIndex>`, e.g.
 *  `steth-14860300-12-187`. */
export const eventRowId = (row: Pick<LidoHistoryRow, "token" | "block" | "txIndex" | "logIndex">): string =>
  `${row.token}-${row.block}-${row.txIndex}-${row.logIndex}`;

export interface LidoHistoryEventKey {
  token: LidoHistoryToken;
  block: number;
  txIndex: number;
  logIndex: number;
}

const EVENT_ID = /^(steth|wsteth)-(0|[1-9][0-9]{0,11})-(0|[1-9][0-9]{0,9})-(0|[1-9][0-9]{0,9})$/;
/** The server's bound on a transaction's and a log's index (a 32-bit signed integer). */
const INDEX_MAX = 2_147_483_647;

/** An event id's parts, or null for anything not exactly in that form, within the server's bounds: a block of
 *  at most 12 digits, a transaction and a log index of at most 2,147,483,647. */
export function parseEventRowId(id: string): LidoHistoryEventKey | null {
  const m = EVENT_ID.exec(id);
  if (!m) return null;
  const txIndex = Number(m[3]);
  const logIndex = Number(m[4]);
  if (txIndex > INDEX_MAX || logIndex > INDEX_MAX) return null;
  return { token: m[1] as LidoHistoryToken, block: Number(m[2]), txIndex, logIndex };
}

/** What a row moved, for the exports: the wallet's side of the transfer. */
export const lidoMoved = (row: Pick<LidoHistoryRow, "token" | "amount" | "direction">): MovedAmount[] => [
  {
    symbol: row.token === "steth" ? "stETH" : "wstETH",
    exact: weiExact(row.amount),
    ...(row.direction === "self" ? {} : { sign: row.direction === "in" ? ("+" as const) : ("-" as const) }),
  },
];

/** The row as the shared timeline reads it; the card draws from the row by id. */
export function historyEvent(
  row: LidoHistoryRow,
  /** The row's event id (eventRowId). */
  id: string,
  owner: string,
  kind: LidoTransferKind,
  label: string,
): BaseActivityEvent {
  return {
    id,
    txHash: row.txHash,
    blockNumber: row.block,
    timestamp: row.time,
    wallet: owner,
    actionType: kind,
    actionLabel: label,
    flows: [],
    etherscanUrl: `https://etherscan.io/tx/${row.txHash}`,
  };
}

/** A wei integer as its exact 18-decimal figure, trailing zeros dropped: "1500000000000000000" → "1.5". */
export function weiExact(raw: string): string {
  const neg = raw.startsWith("-");
  const digits = (neg ? raw.slice(1) : raw).padStart(19, "0");
  const whole = digits.slice(0, -18).replace(/^0+(?=\d)/, "");
  const frac = digits.slice(-18).replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

/** A wei integer as a number, for display and the spine. */
export const weiNumber = (raw: string): number => Number(weiExact(raw));
