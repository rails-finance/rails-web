// A wallet's stETH and wstETH transfers, from rails-server's
// GET /api/lido/history?owner=<address> (rails-ops
// reference/lido-full-index-plan-2026-12.md): the newest 500 rows, each one
// Transfer the token logged with the wallet on one side. Raw values; bigints as
// decimal strings. The rows' kinds, the events the timeline reads and the
// line under the list are worked out here.
//
// Pure, with no imports through `@/`: the unit tests read it.

import type { BaseActivityEvent } from "../shared/types/event-shape";

export type LidoHistoryToken = "steth" | "wsteth";

/** One Transfer the wallet is a side of. */
export interface LidoHistoryRow {
  token: LidoHistoryToken;
  block: number;
  /** Unix seconds. */
  time: number;
  txHash: string;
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
}

/** GET /api/lido/history, a 200. */
export interface LidoHistoryRead {
  chainId: number;
  owner: string;
  /** The index's checkpoint block. */
  checkpoint: number;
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

/** The 503 bodies' `error` keys and what each draws; anything else (a 400, a
 *  502 `read_failed`, no answer) is `unavailable`. */
export function historyAnswerOfError(error: unknown): LidoHistoryAnswer {
  if (error === "off" || error === "not_configured") return { kind: "hidden" };
  if (error === "history_incomplete") return { kind: "incomplete" };
  return { kind: "unavailable" };
}

/** stETH's first TransferShares log (the plan's B1, Lido V1.2, block 14,860,275 at 2022-05-28T12:29:25Z). Below
 *  it a stETH row carries the logged amount and no share figure. */
export const SHARES_FROM_BLOCK = 14_860_275;

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/** A row's kind: a mint or burn where the other side is the zero address
 *  (stETH minted on a stake, wstETH minted on a wrap and burned on an unwrap),
 *  else the direction. */
export type LidoTransferKind = "staked" | "wrapped" | "unwrapped" | "received" | "sent" | "self";

export function transferKind(row: Pick<LidoHistoryRow, "token" | "direction" | "counterparty">): LidoTransferKind {
  if (row.direction === "self") return "self";
  const zero = row.counterparty.toLowerCase() === ZERO_ADDRESS;
  if (zero && row.direction === "in") return row.token === "steth" ? "staked" : "wrapped";
  if (zero && row.direction === "out" && row.token === "wsteth") return "unwrapped";
  return row.direction === "in" ? "received" : "sent";
}

/** Whether any row is a stETH row from before stETH logged shares, which the
 *  line under the list speaks to. */
export const hasRowsBeforeShares = (rows: LidoHistoryRow[]): boolean =>
  rows.some((r) => r.token === "steth" && r.block < SHARES_FROM_BLOCK);

/** A row's id on the timeline: its transaction, token and place in the answer
 *  (two rows of one token can share a transaction). */
export const historyRowId = (row: LidoHistoryRow, i: number): string => `${row.txHash}:${row.token}:${i}`;

/** The row as the shared timeline reads it; the card draws from the row by id. */
export function historyEvent(row: LidoHistoryRow, i: number, owner: string, label: string): BaseActivityEvent {
  return {
    id: historyRowId(row, i),
    txHash: row.txHash,
    blockNumber: row.block,
    timestamp: row.time,
    wallet: owner,
    actionType: transferKind(row),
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
