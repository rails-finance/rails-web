// What a Lido wallet held after each of its transfers, and what the stake has
// earned, from the history's rows (lib/lido/history.ts) and the stake's read at
// the head (lib/lido/types.ts).
//
// RULES.
// - The walk starts at the head's shares and undoes the rows, newest first. A
//   wrap's two legs cancel, so a stake is stated once a transaction: what it
//   was after the transaction's last row.
// - It is stated only where the rows account for the stake: the walk meets the
//   shares read 30 days back, or, on a whole history whose every row has its
//   shares, ends at none. Where the index is behind the head (or the head's
//   read behind the index), the walk is counted from the shares read 30 days
//   back, and the stakes stand to the newest row (`apart`). Else no row's stake
//   is known.
// - Before a row with no shares (stETH before its share logs), and past the end
//   of a capped list, the stake is not known.
// - In ETH a stake takes the rate of its row's oracle report, as the row's own
//   worth does.
//
// Pure: scripts/test/lido-stake-after.test.mjs reads it.

import { ethIsLoggedAmount, type LidoHistoryRead, type LidoHistoryRow } from "./history";
import type { LidoStakeRead } from "./types";

const ZERO = BigInt(0);
/** What the wrapper's and the queue's conversions round off, a row. */
const ROUNDING_WEI = BigInt(10);

/** The read of the wallet's shares a stake is counted from. */
export interface StakeAnchor {
  block: number;
  stethShares: string;
  wstethBalance: string;
}

/** A stake in shares, wei, and in ETH where a report rates it. */
export interface StakeAt {
  shares: bigint;
  eth: bigint | null;
  from: StakeAnchor;
}

export interface RowStake {
  /** Before and after the row's whole transaction; null where not known. */
  before: StakeAt | null;
  after: StakeAt | null;
  /** The transaction before it, among the rows: its stake after, null where
   *  not known; undefined where no older row is held. */
  previous: { row: LidoHistoryRow; after: StakeAt | null } | undefined;
  /** The rows of its transaction, itself among them, the newest first. */
  tx: LidoHistoryRow[];
}

export interface LidoStakes {
  /** In the read's order, the newest first. */
  rows: RowStake[];
  /** Whether the rows account for the stake at the head. */
  accounts: boolean;
  /** Set where the rows and the head's shares stand at different blocks, the
   *  rows' the earlier (`behind`) or the later: the stakes run to the newest row. */
  apart: "behind" | "ahead" | null;
}

/** The shares a row moved the wallet by, signed; null before the share logs. */
export function shareMove(row: LidoHistoryRow): bigint | null {
  if (row.direction === "self") return ZERO;
  if (row.shares == null) return null;
  return row.direction === "in" ? BigInt(row.shares) : -BigInt(row.shares);
}

/** Shares in ETH at the rate of the row's report. */
export function ethAt(shares: bigint, row: LidoHistoryRow): bigint | null {
  if (!row.postTotalPooledEther || !row.postTotalShares || BigInt(row.postTotalShares) === ZERO) return null;
  return (shares * BigInt(row.postTotalPooledEther)) / BigInt(row.postTotalShares);
}

/** A row's worth in ETH, wei: its report's, else for stETH the logged amount. */
export const rowEth = (row: LidoHistoryRow): bigint | null =>
  row.eth != null ? BigInt(row.eth) : ethIsLoggedAmount(row) ? BigInt(row.amount) : null;

const abs = (v: bigint) => (v < ZERO ? -v : v);
const near = (a: bigint, b: bigint, rows: number) => abs(a - b) <= ROUNDING_WEI * BigInt(rows + 1);
/** What rounding leaves of an emptied stake is none. */
const floor = (v: bigint) => (v < ZERO ? ZERO : v);

/** The shares after each row, undone from `top`, the shares after the newest;
 *  null once a row has none to undo. */
function walk(rows: readonly LidoHistoryRow[], top: bigint) {
  const after: (bigint | null)[] = [];
  let at: bigint | null = top;
  for (const row of rows) {
    after.push(at);
    const move = shareMove(row);
    at = at == null || move == null ? null : at - move;
  }
  return { after, start: at };
}

/** The shares after the newest row, counted from the read 30 days back; null
 *  where the list does not reach that read, or the index did not. */
function topFromPast({ rows, truncated, checkpoint }: LidoHistoryRead, r: LidoStakeRead, past: bigint): bigint | null {
  if (checkpoint.block < r.then.block || (truncated && !rows.some((x) => x.block <= r.then.block))) return null;
  let top = past;
  for (const row of rows) {
    if (row.block <= r.then.block) break;
    const move = shareMove(row);
    if (move == null) return null;
    top += move;
  }
  return top;
}

const apartOf = ({ rows, checkpoint }: LidoHistoryRead, r: LidoStakeRead): "behind" | "ahead" | null =>
  rows.length > 0 && rows[0].block > r.head.block ? "ahead" : checkpoint.block < r.head.block ? "behind" : null;

export function lidoStakes(read: LidoHistoryRead, r: LidoStakeRead): LidoStakes {
  const { rows, truncated } = read;
  const head = BigInt(r.now.stethShares) + BigInt(r.now.wstethBalance);
  const past = BigInt(r.past.stethShares) + BigInt(r.past.wstethBalance);

  let { after, start } = walk(rows, head);
  const reach = rows.findIndex((row) => row.block <= r.then.block);
  const then = reach >= 0 ? after[reach] : truncated ? null : start;
  const whole = !truncated && start != null;
  let accounts = whole
    ? near(start!, ZERO, rows.length)
    : then != null && near(then, past, reach < 0 ? rows.length : reach);

  // The two answers can stand at different blocks: the rows are then counted
  // from the shares read 30 days back.
  let apart: LidoStakes["apart"] = null;
  const why = accounts || rows.length === 0 ? null : apartOf(read, r);
  const top = why && topFromPast(read, r, past);
  if (why && top != null) {
    const again = walk(rows, top);
    const least = -ROUNDING_WEI * BigInt(rows.length + 1);
    if (
      again.after.every((v) => v == null || v >= least) &&
      (truncated || again.start == null || near(again.start, ZERO, rows.length))
    ) {
      ({ after, start } = again);
      accounts = true;
      apart = why;
    }
  }
  const from: StakeAnchor = apart ? { ...r.past, block: r.then.block } : { ...r.now, block: r.head.block };

  const out: RowStake[] = [];
  let i = 0;
  while (i < rows.length) {
    // One transaction's rows stand together.
    let j = i;
    while (j < rows.length && rows[j].txHash === rows[i].txHash) j++;
    const stake = (shares: bigint | null | undefined, row: LidoHistoryRow): StakeAt | null =>
      !accounts || shares == null ? null : { shares: floor(shares), eth: ethAt(floor(shares), row), from };
    const rated = rows.slice(i, j).find((x) => x.postTotalPooledEther) ?? rows[i];
    const before = j < rows.length ? after[j] : start;
    const older = rows[j];
    const one: RowStake = {
      before: stake(before, rated),
      after: stake(after[i], rated),
      previous: older && {
        row: older,
        after: stake(after[j], rows.slice(j).find((x) => x.txHash === older.txHash && x.postTotalPooledEther) ?? older),
      },
      tx: rows.slice(i, j),
    };
    for (; i < j; i++) out.push(one);
  }
  return { rows: out, accounts, apart };
}

/** What came in and left over the whole history, and what the stake earned:
 *  the stake now and what left, less what came in, in wei; to the newest row's
 *  time where the reads stand apart (`asOf`). Null where the list
 *  is capped, does not account for the stake, or holds a row no report rates.
 *  A wrap moves the stake nowhere; `staked-wrapped` comes in as wstETH. */
export function lidoLifetime(
  read: LidoHistoryRead,
  stakes: LidoStakes,
  r: LidoStakeRead,
  moves: (i: number) => boolean,
): { in: bigint; out: bigint; earned: bigint; since: number; asOf: number | null } | null {
  if (read.truncated || !stakes.accounts || read.rows.length === 0) return null;
  const held = stakes.apart ? stakes.rows[0].after?.eth : BigInt(r.now.totalEth);
  if (held == null) return null;
  let came = ZERO;
  let left = ZERO;
  for (const [i, row] of read.rows.entries()) {
    if (!moves(i)) continue;
    const eth = rowEth(row);
    if (eth == null) return null;
    if (row.direction === "in") came += eth;
    else left += eth;
  }
  return {
    in: came,
    out: left,
    earned: held + left - came,
    since: read.rows.at(-1)!.time,
    asOf: stakes.apart ? read.rows[0].time : null,
  };
}
