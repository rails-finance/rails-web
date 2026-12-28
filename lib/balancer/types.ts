// The two rails-server routes behind Balancer V3 on Rails (rails-ops ui-jobs
// 569): a wallet's share of one pool, and the pools a wallet holds a share of,
// read at named blocks. Raw chain values; bigints as decimal strings. The web
// does the math (lib/balancer/position.ts).
//
// Pure, with no imports: the unit tests read the modules that use it.

export interface BalToken {
  address: string;
  symbol: string;
  decimals: number;
}

export interface BlockRef {
  block: number;
  /** Unix seconds. */
  time: number;
}

/** A pool's state in the Vault at one block. */
export interface BalPoolAt {
  totalSupply: string;
  /** The Vault's raw balance of each pool token, in token units. */
  balancesRaw: string[];
  /** Each balance scaled to 18 decimals and by its token's rate. */
  liveBalancesScaled18: string[] | null;
  /** The pool's value per share, 18 decimals, in the pool's rate-scaled units. */
  bptRate: string | null;
}

export interface BalFlow {
  kind: "add" | "remove";
  block: number;
  time: number;
  txHash: string;
  amountsRaw: string[];
  /** The event's own kind, 0 where every token moved in the pool's proportions.
   *  An add: 1 unbalanced, 2 single token, 3 donation, 4 custom. A remove: 1
   *  and 2 single token, 3 custom. */
  liquidityKind?: number;
  /** The BPT minted by an add or burned by a remove; null with `sharesWhy`. */
  sharesRaw?: string | null;
  /** The event is above the index's reach, older than the moves read, or its
   *  transaction's events and mints (burns) differ in number. */
  sharesWhy?: "above_reach" | "past_cap" | "unmatched" | null;
  /** Sorts `flows` and `transfers` together, in one answer. */
  order?: number;
  /** The entry's number among its list's in its transaction, for good. */
  orderInTx?: number;
}

/** A move of BPT into or out of the wallet that no add or remove states. */
export interface BalTransfer {
  from: string;
  to: string;
  sharesRaw: string;
  block: number;
  time: number;
  txHash: string;
  /** A mint or a burn no add or remove took. */
  unmatched: boolean;
  order: number;
  orderInTx: number;
}

/** GET /api/at-block/balancer/share-values: the pool's value per BPT after each
 *  block the wallet's events are in, newest first, at most 40. */
export interface BalShareValues {
  throughBlock: number;
  values: { block: number; bptRate: string | null; why: "refused" | "no_data" | "read_failed" | null }[];
  /** The older event blocks not read, and the events in them. */
  left: { blocks: number; events: number };
  complete: boolean;
}

/** GET /api/at-block/balancer/position */
export interface BalPositionRead {
  chainId: number;
  vault: string;
  pool: string;
  wallet: string;
  head: BlockRef;
  then: BlockRef;
  provider: string;
  name: string | null;
  symbol: string | null;
  tokens: (BalToken & { tokenType: number; rateProvider: string | null })[];
  paused: boolean | null;
  recoveryMode: boolean | null;
  /** 18 decimals: 1e18 is 100%. */
  swapFee: string | null;
  /** The wallet's pool shares now, 18 decimals. */
  balance: string;
  now: BalPoolAt;
  past: (BalPoolAt & { balance: string }) | null;
  /** The wallet's shares of this pool staked in its gauges at the head, where the server reads them. */
  staked?: BalStaked[];
  /** The wallet's adds and removes in this pool, oldest first: Rails's index, then the chain's logs above it. */
  flows: BalFlow[];
  /** The wallet's other moves of BPT, oldest first, through the index's reach;
   *  `complete` false where only the newest were read. Absent from an api that
   *  does not serve them yet. */
  transfers?: { throughBlock: number; complete: boolean; rows: BalTransfer[] };
  /** The blocks above the index's reach. `unread`: their adds and removes were
   *  not read, and `flows` ends before `from`. */
  tail?: { from: number; to: number; unread?: BalTailUnread };
  /** Every gauge of the pool this wallet has sent BPT to, the ones it has left
   *  included. */
  gauges?: string[];
  /** The index's reach from its coverage route, read beside the position by
   *  the web (lib/api/fetch-balancer.ts); null where coverage did not answer. */
  indexThrough?: number | null;
}

/** Why a route refused: the index has no reach from the deployment on the
 *  chain, or it is more than a day of blocks below the head. */
export type BalIndexRefusal = "index_unavailable" | "index_behind";

/** Where the wallet finder looked: "index", Rails's position index of the
 *  Vault's pool-share Transfer events from deployment through `to`; "tail",
 *  the Transfer logs read from the chain after the index, through the head. */
export type BalFinderSource = "index" | "tail";
/** Why the tail was not read: it took longer than the server's wait, or its read failed. */
export type BalTailUnread = "slow" | "failed";

/** Shares of a pool staked in its gauge: the gauge holds them for the wallet. */
export interface BalStaked {
  gauge: string;
  /** The wallet's staked shares, 18 decimals. */
  balance: string;
}

/** GET /api/at-block/balancer/positions */
export interface BalPositionsRead {
  chainId: number;
  vault: string;
  wallet: string;
  head: BlockRef;
  provider: string;
  /** `unread` on the tail: its logs were not read, and the positions are the index's alone. */
  sources: { source: BalFinderSource; from: number; to: number; logs: number; pools: number; unread?: BalTailUnread }[];
  checked: number;
  positions: {
    pool: string;
    name: string | null;
    symbol: string | null;
    /** The wallet's own pool shares, 18 decimals. */
    balance: string;
    totalSupply: string;
    tokens: BalToken[];
    balancesRaw: string[];
    /** Shares of this pool the wallet has staked in a gauge, where the server reads them. */
    staked?: BalStaked[];
  }[];
  truncated: boolean;
}

/** The Vault, the same address on Ethereum, Arbitrum and Base. */
export const BALANCER_VAULT = "0xbA1333333333a1BA1108E8412f11850A5C319bA9";
