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
  /** The settlement transaction's trades, this one included; null on an ETH sell whose count was not read. */
  settlementTrades: number | null;
  /** The Aave position swap this trade served; null where it served none or its read failed (then
   *  `orderKind` is null too). Absent from an answer made before rails-server served it, and read as null. */
  aave?: CowTradeAaveSwap | null;
  /** The Trade log's owner, lowercase: the wallet, or on Aave's flash-loan adapter route the
   *  per-order proxy. Absent from an answer made before rails-server served it, and read as null. */
  owner?: string | null;
  /** Non-null where the owner is not the wallet: Aave V3's flash-loan adapter placed the order
   *  for the wallet, or the wallet placed an ETH sell through the Eth-flow contract ("ethflow"). Absent
   *  from an older answer, and read as null. */
  placedBy?: "aave-v3-adapter" | "ethflow" | null;
  /** The ROUTE (`CowRouteKind`): how the trade reached the wallet's list (rails-server cowRail.ts): the
   *  wallet's own order, one Aave's adapter placed for it, or an ETH sell it placed through the Eth-flow
   *  contract. On an ETH sell `sellToken` is 0xeeee… (the log sells WETH) and `owner` is the wallet. Present
   *  only with `?ethflow=1`; absent, `cowRouteKind` reads it from `placedBy`. Not the order's kind
   *  (`orderKind`), nor the Aave swap's (`aave.kind`). */
  kind?: CowRouteKind;
  /** Where the bought tokens went, where Rails reads it: an ETH sell's placement. Null on the others. */
  receiver?: string | null;
  /** The ORDER's kind (`CowOrderKind`): a sell order or a buy order, where the server reads it (rails-server
   *  291e3d68, not deployed yet); null or absent, the card says nothing of it. Top-level, never inside `aave`. */
  orderKind?: CowOrderKind | null;
  /** The trade's wallet-wide number, counted from the oldest, where the server serves it (a filtered read with
   *  `numbered=1`, not deployed yet); null where the numbering was too heavy. Absent today. */
  n?: number | null;
}

/** A trade's ROUTE onto the wallet's list (`CowTrade.kind`). */
export type CowRouteKind = "direct" | "aave_adapter" | "ethflow";

/** An ORDER's kind (`CowTrade.orderKind`): the order fixed its sell amount, or its buy amount. */
export type CowOrderKind = "sell" | "buy";

/** The sell token an ETH sell carries on its row (rails-server `NATIVE_ETH`). */
export const COW_NATIVE_ETH = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

/** A trade's route, from `kind` where the answer carries it, else from `placedBy`. */
export const cowRouteKind = (t: Pick<CowTrade, "kind" | "placedBy">): CowRouteKind =>
  t.kind ?? (t.placedBy === "aave-v3-adapter" ? "aave_adapter" : t.placedBy === "ethflow" ? "ethflow" : "direct");

/** Whether the answer read the wallet's ETH sells (`?ethflow=1`): "read", "unread", or "too_heavy" (more than
 *  20,000 Eth-flow orders: none listed). Absent where the flag was not sent. */
export type CowEthflowRead = "read" | "unread" | "too_heavy";

/** An Aave position swap's kind (`CowTradeAaveSwap.kind`). */
export type CowAaveSwapKind = string;

/** An Aave position swap a CoW trade served, keyed as the swap listings key it
 *  (lib/cow/aave-totals.ts `cowSwapEventHref`). */
export interface CowTradeAaveSwap {
  family: "aave-v3" | "aave-v4";
  /** The V3 market key, or the V4 spoke key. */
  market: string;
  /** The position's owner: on an adapter's or a clone's order, not the trade's owner. */
  wallet: string;
  swapKey: string;
  /** The Aave POSITION SWAP's kind (`CowAaveSwapKind`: `collateral_swap`, `supply_from_swap`, …): neither the
   *  trade's route (`CowTrade.kind`) nor its order's kind (`CowTrade.orderKind`). */
  kind: CowAaveSwapKind;
}

export interface CowTokenScale {
  symbol: string | null;
  decimals: number | null;
}

export interface CowTradesPage {
  chainId: 1;
  wallet: string;
  asOf: CowAsOf;
  /** The filter the page was read with; `kinds`, `since` and `until` (null where open) only when sent
   *  (lib/cow/trades-query.ts `COW_TRADES_SERVER_FILTERS`). */
  filter: { tokens: string[]; pair: boolean; kinds?: CowRouteKind[]; since?: number | null; until?: number | null };
  /** Trades matching the filter; null on a later page. */
  matched: number | null;
  trades: CowTrade[];
  next: string | null;
  tokens: Record<string, CowTokenScale>;
  /** "unread" where the server could not read which Aave adapter proxies are this wallet's, so trades
   *  Aave's adapter placed for it may be missing. Absent from an older answer, and read as "read". */
  adapterTrades?: "read" | "unread";
  ethflowTrades?: CowEthflowRead;
  /** Eth-flow orders whose order did not read or hash, so their trades are not found. */
  ethflowUnhashed?: number;
  /** A numbered read's state (`numbered=1`, not deployed yet): "ok" where its rows carry `n`; "too_heavy" or
   *  "unread", no numbers and no warning. Absent without the flag. */
  numbered?: "ok" | "too_heavy" | "unread";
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
  ethflowTrades?: CowEthflowRead;
  ethflowUnhashed?: number;
}

/** What the wallet view draws for CoW (W7): the summary and its block. */
export interface CowWalletEntry {
  summary: CowWalletSummary;
  asOf: CowAsOf;
}
