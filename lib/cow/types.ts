// The CoW wallet routes' answers (rails-server api/src/routes/cow.ts): a
// wallet's trades and its tokens from victoria's Sieve, at the checkpoint
// block each answer names.

export interface CowAsOf {
  block: number;
  source: "sieve-checkpoint";
}

/** One `Trade` log of GPv2Settlement, amounts as the log's raw integers. */
export interface CowTrade {
  /** `<block>-<txIndex>-<logIndex>`, also the paging cursor. */
  id: string;
  blockNumber: number;
  timestamp: number;
  txHash: string;
  txIndex: number;
  /** Sieve's log index, counted within the transaction. */
  logIndex: number;
  /** The settlement transaction's sender (the solver's account). */
  txFrom: string;
  sellToken: string;
  buyToken: string;
  sellAmount: string;
  buyAmount: string;
  feeAmount: string;
  orderUid: string;
  /** The order's expiry, the UID's last four bytes (unix seconds). */
  validTo: number | null;
  /** The settlement transaction's trades, this one included. */
  settlementTrades: number;
  /** The Aave position swap this trade served; null where it served none. Absent from an
   *  answer made before rails-server served it, and read as null. */
  aave?: CowTradeAaveSwap | null;
  /** The Trade log's owner, lowercase: the wallet, or on Aave's flash-loan adapter route the
   *  per-order proxy. Absent from an answer made before rails-server served it, and read as null. */
  owner?: string | null;
  /** Non-null where the owner is not the wallet: Aave V3's flash-loan adapter placed the order
   *  for the wallet. Absent from an older answer, and read as null. */
  placedBy?: "aave-v3-adapter" | null;
}

/** An Aave position swap a CoW trade served, keyed as the swap listings key it
 *  (lib/cow/aave-totals.ts `cowSwapEventHref`). */
export interface CowTradeAaveSwap {
  family: "aave-v3" | "aave-v4";
  /** The V3 market key, or the V4 spoke key. */
  market: string;
  /** The position's owner: on an adapter's or a clone's order, not the trade's owner. */
  wallet: string;
  swapKey: string;
  /** The swap's kind (`collateral_swap`, `supply_from_swap`, …). */
  kind: string;
}

export interface CowTokenScale {
  symbol: string | null;
  decimals: number | null;
}

export interface CowTradesPage {
  chainId: 1;
  wallet: string;
  asOf: CowAsOf;
  filter: { tokens: string[]; pair: boolean };
  /** Trades matching the filter; null on a later page. */
  matched: number | null;
  trades: CowTrade[];
  next: string | null;
  tokens: Record<string, CowTokenScale>;
  /** "unread" where the server could not read which Aave adapter proxies are this wallet's, so trades
   *  Aave's adapter placed for it may be missing. Absent from an older answer, and read as "read". */
  adapterTrades?: "read" | "unread";
}

/** One token the wallet sold or bought. */
export interface CowWalletToken {
  address: string;
  trades: number;
  firstBlock: number;
  lastBlock: number;
  symbol: string | null;
  decimals: number | null;
  name: string | null;
  readAtBlock: number | null;
}

export interface CowWalletSummary {
  trades: number;
  firstBlock: number | null;
  firstTimestamp: number | null;
  lastBlock: number | null;
  lastTimestamp: number | null;
}

export interface CowWalletTokens {
  chainId: 1;
  wallet: string;
  asOf: CowAsOf;
  summary: CowWalletSummary;
  tokens: CowWalletToken[];
  /** As on `CowTradesPage`. */
  adapterTrades?: "read" | "unread";
}

/** What the wallet view draws for CoW (W7): the summary and its block. */
export interface CowWalletEntry {
  summary: CowWalletSummary;
  asOf: CowAsOf;
}
