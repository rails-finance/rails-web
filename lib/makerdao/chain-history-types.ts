// Wire shapes of the two MakerDAO history reads (lib/sources/chain/makerdao-history.ts),
// kept apart from the reader so client code can import them without the
// server-only RPC module.

/** An ilk's risk state at the end of one block. */
export interface MakerIlkAt {
  block: number;
  /** The OSM price the Vat judged vaults against: Vat spot × par × Spotter mat. */
  priceUsd: number | null;
  /** `priceUsd` in every digit; absent on an answer kept from before the server sent it. */
  priceExact?: string;
  /** What the price is worked from: Vat.ilks(ilk).spot, Spotter.par() and
   *  Spotter.ilks(ilk).mat, raw (1e27 each). Absent on an answer kept from
   *  before the server sent them; `matRaw` is null where `mat` is. */
  spotRaw?: string;
  parRaw?: string;
  matRaw?: string | null;
  /** The minimum collateral ratio as a multiplier (1.45 = 145%). */
  mat: number | null;
  /** The ilk's minimum debt per vault, DAI. */
  dustDai: number | null;
  /** LockStake's capped feed at the block: the cap and the OSM price behind
   *  it; `priceUsd` is the lower. Absent for a plain OSM. */
  priceCap?: { capUsd: number; oracleUsd: number | null };
}

export interface MakerIlkAtResponse {
  ilk: string;
  reads: Record<string, MakerIlkAt>;
}

/** One purchase from a Clipper auction. */
export interface MakerAuctionTake {
  block: number;
  txHash: string;
  /** DAI paid for this purchase (Take.owe, rad → decimal). */
  oweDai: string;
  /** Collateral bought (lot before − lot after), decimal. */
  soldInk: string;
  /** Price per unit of collateral the buyer paid, DAI. */
  priceDai: number;
}

/** How a Clipper auction started by a Dog.bark on this vault ran. Amounts are
 *  exact decimal strings (the chain's integers scaled). */
export interface MakerAuctionOutcome {
  kind: "clipper";
  txHash: string;
  urn: string;
  auctionId: string;
  clip: string;
  /** The Bark block. */
  block: number;
  /** Collateral seized into the auction (Bark.ink). */
  lot: string;
  /** The debt the bark cleared from the vault (Bark.due). */
  dueDai: string;
  /** What the auction had to raise: debt × the penalty factor (Kick.tab). */
  tabDai: string;
  /** tab − due: the liquidation penalty, in DAI. */
  penaltyDai: string;
  /** The minimum collateral ratio at the bark block (Spotter mat), a multiplier. */
  mat: number | null;
  takes: MakerAuctionTake[];
  /** Σ Take.owe. */
  raisedDai: string;
  /** Collateral sold across every take. */
  soldInk: string;
  /** Collateral handed back to the vault when the debt and penalty were covered
   *  (the last Take's remaining lot, sent to the urn by vat.flux). "0" when the
   *  whole lot sold. */
  leftoverInk: string;
  /** Debt left uncovered when the lot ran out first (the last Take's tab). */
  shortfallDai: string;
  /** True when a take closed the auction (tab or lot reached zero). */
  settled: boolean;
  /** The block and time of the take that closed it. */
  settledBlock: number | null;
  settledAt: number | null;
}

/** A liquidation with no Dog.Bark in its transaction: the older Cat/Flipper
 *  auctions, which this read does not cover. */
export interface MakerAuctionNotRead {
  kind: "not-read";
  txHash: string;
  urn: string;
}

export type MakerAuctionRead = MakerAuctionOutcome | MakerAuctionNotRead;

/** What a chain read shows one address in a vault's transaction to be. */
export interface MakerParty {
  address: string;
  /** "eoa": no code. "dsproxy": a DSProxy (owner() answers and the Proxy
   *  Registry maps that owner to it). "instadapp-account": an Instadapp smart
   *  account (instaIndex() answers the Instadapp index). "contract": code with
   *  none of those. */
  kind: "eoa" | "dsproxy" | "instadapp-account" | "contract";
  /** The DSProxy's owner(), or the Instadapp account's creator when the
   *  account was created in this transaction (the index's LogAccountCreated). */
  owner: string | null;
  /** Created in this transaction. */
  createdInTx: boolean;
}

/** One ERC-20 amount a listed address received in the transaction. */
export interface MakerTokenIn {
  to: string;
  from: string;
  token: string;
  /** The token's symbol at the transaction's block. */
  symbol: string;
  amount: string;
}

/** What one transaction around a vault's ownership did, read from its
 *  receipt and calldata (lib/sources/chain/makerdao-tx-context.ts). */
export interface MakerTxContext {
  txHash: string;
  block: number;
  from: string;
  to: string | null;
  parties: Record<string, MakerParty>;
  /** Known tools whose contracts logged in the transaction (DeFi Saver). */
  tools: string[];
  /** A DeFi Saver recipe's name, from the calldata. */
  recipe: string | null;
  /** A flash loan taken in the transaction: the lender and what it lent. */
  flashLoan: { lender: string; symbol: string; amount: string } | null;
  /** The Single-Collateral Dai CDP handed to Maker's migration contract. */
  migratedCup: string | null;
  /** ERC-20 received by an Instadapp account listed in `parties`. */
  tokensIn: MakerTokenIn[];
  /** DSProxies Maker's ProxyFactory built in the transaction, with the
   *  account each was built for (its Created log). */
  proxiesBuilt?: { owner: string; proxy: string }[];
}

/** A change to an ilk's minimum collateral ratio (Spotter file "mat"). */
export interface MakerMatChange {
  block: number;
  timestamp: number;
  txHash: string;
  /** The new minimum as a multiplier (1.45 = 145%). */
  mat: number;
}

export interface MakerMatChangesResponse {
  ilk: string;
  fromBlock: number;
  toBlock: number;
  changes: MakerMatChange[];
}
