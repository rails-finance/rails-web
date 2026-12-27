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
//   shares, ends at none. Else every row's stake is not known (`why`).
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

/** A stake in shares, wei, and in ETH where a report rates it. */
export interface StakeAt {
  shares: bigint;
  eth: bigint | null;
}

export interface RowStake {
  /** Before and after the row's whole transaction; null where not known. */
  before: StakeAt | null;
  after: StakeAt | null;
  /** The transaction before it, among the rows: its stake after, null where
   *  not known; undefined where no older row is held. */
  previous: { row: LidoHistoryRow; after: StakeAt | null } | undefined;
  /** The rows of its transaction. */
  inTx: number;
}

export interface LidoStakes {
  /** In the read's order, the newest first. */
  rows: RowStake[];
  /** Whether the rows account for the stake at the head. */
  accounts: boolean;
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

export function lidoStakes(read: LidoHistoryRead, r: LidoStakeRead): LidoStakes {
  const { rows, truncated } = read;
  const head = BigInt(r.now.stethShares) + BigInt(r.now.wstethBalance);
  const past = BigInt(r.past.stethShares) + BigInt(r.past.wstethBalance);

  // Shares after each row; null once a row has none to undo.
  const after: (bigint | null)[] = [];
  let at: bigint | null = head;
  let pastMet: boolean | null = null;
  const meet = (shares: bigint | null, n: number) => {
    pastMet = shares != null && near(shares, past, n);
  };
  rows.forEach((row, i) => {
    if (pastMet == null && row.block <= r.then.block) meet(at, i);
    after.push(at);
    const move = shareMove(row);
    at = at == null || move == null ? null : at - move;
  });
  const start = at as bigint | null;
  if (pastMet == null && !truncated) meet(start, rows.length);
  const whole = !truncated && start != null;
  const accounts = whole ? near(start, ZERO, rows.length) : pastMet === true;

  const out: RowStake[] = [];
  let i = 0;
  while (i < rows.length) {
    // One transaction's rows stand together.
    let j = i;
    while (j < rows.length && rows[j].txHash === rows[i].txHash) j++;
    const stake = (shares: bigint | null | undefined, row: LidoHistoryRow): StakeAt | null =>
      !accounts || shares == null ? null : { shares: floor(shares), eth: ethAt(floor(shares), row) };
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
      inTx: j - i,
    };
    for (; i < j; i++) out.push(one);
  }
  return { rows: out, accounts };
}

/** What came in and left over the whole history, and what the stake earned:
 *  the stake now and what left, less what came in, in wei. Null where the list
 *  is capped, does not account for the stake, or holds a row no report rates.
 *  A wrap moves the stake nowhere; `staked-wrapped` comes in as wstETH. */
export function lidoLifetime(
  read: LidoHistoryRead,
  stakes: LidoStakes,
  r: LidoStakeRead,
  moves: (i: number) => boolean,
): { in: bigint; out: bigint; earned: bigint; since: number } | null {
  if (read.truncated || !stakes.accounts || read.rows.length === 0) return null;
  let came = ZERO;
  let left = ZERO;
  for (const [i, row] of read.rows.entries()) {
    if (!moves(i)) continue;
    const eth = rowEth(row);
    if (eth == null) return null;
    if (row.direction === "in") came += eth;
    else left += eth;
  }
  return { in: came, out: left, earned: BigInt(r.now.totalEth) + left - came, since: read.rows.at(-1)!.time };
}
