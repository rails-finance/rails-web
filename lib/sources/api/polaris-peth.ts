// One address's pETH account on Polaris — the wire shape of rails-server's
// GET /api/polaris/peth/:address (api/src/routes/polaris-peth.ts, mig 537;
// ui-jobs 865), and the one fetch both halves of the page read it with.
//
// The proxy at app/api/polaris/peth/[address] forwards `limit`, `offset` and
// `tx` (lib/api/polaris-peth-proxy.ts); a server render reads the box directly
// through `boxHop()` with the same query. `polarisPethQuery` builds every
// read's query, the shape flag included. Amounts are raw 1e18 decimal
// strings, blocks decimal strings. Nothing here scales them:
// lib/polaris/peth-ledger.ts does.
//
// The ledger lane may still be reading the history (`ledger.complete`
// false): the ledger's figures and rows are then null and the head reads
// still answer. With no chain read (`head` null, `head_unread_reason` set)
// the head figures are null and the stored ledger still answers.

/** A figure the ledger sums, with where it came from. */
export interface PethLedgerFigure {
  raw: string | null;
  source: string;
  block: string | null;
}

export interface PethHeadStamp {
  block: string | null;
  source: string | null;
}

export interface PethCdpPlace {
  market: "usdp" | "goldp";
  cdp_id: string;
  coll_raw: string;
  as_of_block: string;
  as_of_tx: string;
}

export interface PethSpPlace {
  market: "usdp" | "goldp";
  token_id: string;
  /** stashedBcTokens at the deposit's last operation. */
  peth_raw: string;
  deposit_raw: string;
  as_of_block: string;
  as_of_tx: string;
}

export interface PethLoanPlace {
  loan_id: string;
  fpeth_raw: string;
  opened_block: string;
}

export interface PethLpPlace extends PethHeadStamp {
  venue: "venue_curve_tripool" | "venue_univ2_polar_peth" | "venue_univ2_peth_weth";
  address: string;
  lp_balance_raw: string | null;
  lp_supply_raw: string | null;
  pool_peth_raw: string | null;
  peth_share_raw: string | null;
}

export interface PethRollup {
  wallet_peth: PethHeadStamp & { raw: string | null; at_spot_raw: string | null; at_floor_raw: string | null };
  cdp_collateral: { raw: string | null; source: string; items: PethCdpPlace[] | null };
  sp_peth: { raw: string | null; source: string; items: PethSpPlace[] | null };
  loans_fpeth: { raw: string | null; source: string; items: PethLoanPlace[] | null };
  wallet_fpeth: PethHeadStamp & { raw: string | null; at_floor_raw: string | null };
  lp: PethLpPlace[];
  wallet_vpeth: PethHeadStamp & { raw: string | null; valued: false };
  /** svpETH shares and the vpETH they convert to; absent on a server before
   *  47579eb0, null with the head unread. `total_supply_raw` and
   *  `router_claimable_raw` (the Fee router's getClaimableRewards(svpETH)),
   *  same head block: absent on a server before ui-jobs 928, null where the
   *  call failed. */
  wallet_svpeth?:
    | (PethHeadStamp & {
        raw: string | null;
        vpeth_raw: string | null;
        total_supply_raw?: string | null;
        router_claimable_raw?: string | null;
        valued: false;
      })
    | null;
  /** The address's USDp, GOLDp and POLAR balances at the head block (rails-server
   *  f7280c4e), each `raw` null where unread; absent before. */
  wallet_tokens?: Partial<
    Record<"usdp" | "goldp" | "polar", PethHeadStamp & { token: string | null; raw: string | null }>
  >;
}

/** `not_decoded`: a move Rails does not read yet (vpETH with Morpho Blue),
 *  which no figure counts. `change`: a token the Swap router hands back that
 *  no MultiSwap of the address delivers; it counts in the balances, has no
 *  place and is never the row's primary line. `eth_leg`: a Swap router trade's ETH or
 *  reserve-token side, read from its MultiSwap; it draws what the address
 *  paid or received and is never summed or the primary line (ui-jobs 881).
 *  `swap_leg`: the same, for a Swap router trade's leg in a token the lane stores no
 *  transfer of (POLAR, USDp, GOLDp). */
export type PethEffect =
  | "acquisition"
  | "sale"
  | "fee"
  | "change_of_place"
  | "income"
  | "exit"
  | "not_decoded"
  | "change"
  | "eth_leg"
  | "swap_leg";

export interface PethLedgerLine {
  rule: string;
  effect: PethEffect;
  /** "peth" | "fpeth" | "vpeth" | "svpeth" | an LP token key | a token address. */
  token: string;
  direction: "in" | "out";
  amount_raw: string;
  counterparty: string;
  counterparty_role: string | null;
  counterparty_code_size: number | null;
  log_index: number | null;
  /** "multiswap": read from a MultiSwap, with no stored transfer behind it
   *  (log_index null), as a Swap router trade's ETH leg is. */
  source?: "multiswap";
  /** On an `eth_leg` only: true when the leg's figure is in the row's ETH in
   *  or ETH out (its Swap router trade's other side is pETH or fpETH). */
  counts_eth?: boolean;
  /** On an `eth_leg` only (rails-server 6cfa42d4): the other side of the
   *  leg's MultiSwap, "peth", "fpeth", "vpeth" or "svpeth", else the token's
   *  lowercase address (USDp, GOLDp, POLAR). Absent before 6cfa42d4. */
  zap_token?: string;
  /** Shape 2 (rails-server 3acfdacb): the line's place, as an index into the
   *  row's `places` (linePlaceIndexes), or null (a Swap router trade's change, or a row
   *  with no place). Absent on the older shape and before 3acfdacb. */
  place_index?: number | null;
}

/** One end of a move group: its first or last row, in chain order. */
export interface PethMoveEnd {
  tx_hash: string;
  block_number: string;
  block_timestamp: string | null;
}

/** One leg of a move group (rails-server services/move-groups.ts, from
 *  pethMoveRow in services/polaris-peth-ledger.ts), summed over the group's
 *  rows. `kind`: the place kind the leg sits at ("transfer" on a transfer
 *  row's line). `dir`: from the address, "out" when it paid. `measure`: a
 *  line at its place, a Swap router trade's ETH leg (`counts_eth`), the row's ETH in or out
 *  beyond its counted legs, the curve fee, or the Swap router's curve trades
 *  (`zap_curve`: "out" into the curve, reserveIn in the reserve token or
 *  bcTokenIn in pETH; "in" out of it, bcTokenOut in pETH or reserveOut in the
 *  reserve token; absent before rails-server fc22553e), or their fee
 *  (`zap_curve_fee`, from rails-server 1ba3b480). `raw`: a 1e18 decimal integer
 *  string, read with BigInt. Every field but `raw` is part of the group's key. */
export interface PethMoveLeg {
  kind: string;
  dir: "in" | "out";
  token: string;
  measure: "line" | "eth_leg" | "eth_rest" | "curve_fee" | "zap_curve" | "zap_curve_fee";
  raw: string;
  /** On a line leg: the line's effect. */
  effect?: PethEffect;
  /** On an eth_leg: whether the leg is in the row's ETH in or ETH out. */
  counts_eth?: boolean;
  /** On an eth_leg: its line's `zap_token`; absent before rails-server
   *  6cfa42d4. */
  zap_token?: string;
  /** On a liquidated CDP's exit line only. */
  liquidated?: true;
}

/** The rows of one move signature: their place kinds (sorted, once each),
 *  whether they are plain transfers, how many, the first and last, and the
 *  legs summed. A transfer group has `kinds: []`. */
export interface PethMoveGroup {
  kinds: string[];
  transfer: boolean;
  rows: number;
  first: PethMoveEnd;
  last: PethMoveEnd;
  legs: PethMoveLeg[];
}

/** Every ledger row grouped by move signature, at the ledger's watermark. */
export interface PethMoves {
  block: string | null;
  groups: PethMoveGroup[];
}

export interface PethValuation {
  kind: "polar_conversion" | "psm_mint" | "peth_arrival";
  peth_raw: string;
  basis: string;
  market?: string;
  stables_raw?: string;
  block: string;
  source: string;
  /** False until the price filler reaches the block. */
  price_at_block_filled: boolean;
  eth_raw: string | null;
  eth_at_spot_raw: string | null;
  eth_at_floor_raw: string | null;
}

export interface PethLedgerRow {
  tx_hash: string;
  block_number: string;
  block_timestamp: string | null;
  tx_index?: number | null;
  first_log_index?: number | null;
  kind: string;
  effect: PethEffect;
  lines: PethLedgerLine[];
  peth_delta_raw: string;
  fpeth_delta_raw: string;
  vpeth_delta_raw: string;
  eth_in_raw: string;
  eth_out_raw: string;
  curve_fee_raw: string;
  /** Shape 2, from rails-server 1ba3b480: the Swap router's curve trades in
   *  this address's Swap router trades into or out of pETH, fpETH, vpETH or svpETH (wider
   *  than `curve_fee_raw`, which counts only Swap router trades with a pETH or fpETH side;
   *  a Swap router trade into or out of POLAR, USDp or GOLDp alone has no row),
   *  summed per event field: BcTokensBought reserveIn and bcTokenOut,
   *  BcTokensSold bcTokenIn and reserveOut, and their feeAmount. */
  zap_curve_reserve_in_raw?: string;
  zap_curve_bc_token_out_raw?: string;
  zap_curve_bc_token_in_raw?: string;
  zap_curve_reserve_out_raw?: string;
  zap_curve_fee_raw?: string;
  /** Shape 2, from rails-server f7280c4e: the Swap router's PSM legs in this
   *  address's Swap router trades, matched to its MultiSwaps by log order, as each Minted
   *  (pETH in, the stablecoin minted) or Redeemed (the stablecoin in, pETH
   *  out) states them. Absent before f7280c4e. */
  zap_psm?: PethZapPsmLeg[];
  /** Shape 2, from f7280c4e: the Swap router's FeeBurnAndRebuy conversions of
   *  pETH into POLAR in this address's Swap router trades; `burnt_raw` counts the fee
   *  router's fee pETH burnt beside the router's. */
  zap_conversions?: { log_index: number; burnt_raw: string }[];
  /** Shape 2, from rails-server c0e458ff: the Swap router's splitter Split
   *  and Merge events in this address's Swap router trades, matched by log order as
   *  `zap_psm` is; `amount_raw` the pETH split or merged. `[]` where none;
   *  absent before c0e458ff. */
  zap_splits?: PethZapSplit[];
  /** "protocol" on a `protocol_rows` row (from f7280c4e): a Swap router trade of the
   *  address that moved no pETH-family token of its, in no ledger figure. */
  scope?: "protocol";
  /** ETH per pETH, 1e18, from the row's event (trade rows only). */
  event_price_raw: string | null;
  event_price_source: string | null;
  valuation: PethValuation | null;
  zap: { token_in: string; token_out: string; amount_in: string; amount_out: string } | null;
  /** The address's balance of each token just before and just after this
   *  transaction, from its stored transfers; null unless status is "ok".
   *  A token's entry may be null, which draws no side for it. */
  balances?: {
    peth: { before_raw: string; after_raw: string } | null;
    fpeth: { before_raw: string; after_raw: string } | null;
    vpeth?: { before_raw: string; after_raw: string } | null;
  } | null;
  /** ETH in, ETH out and curve fees through this transaction; null unless
   *  status is "ok". */
  to_date?: { eth_in_raw: string; eth_out_raw: string; curve_fees_raw: string } | null;
  /** Where the row's tokens went or came from: its primary line's place, or
   *  null; absent on a server before ui-jobs 872. */
  place?: PethPlace | null;
  /** Every place the row's lines touch, in line order, once each. */
  places?: PethPlace[];
}

/** One splitter op of the Swap router's in this address's Swap router trades. */
export interface PethZapSplit {
  log_index: number;
  op: "split" | "merge";
  amount_raw: string;
}

/** One PSM leg of the Swap router's in this address's Swap router trades. */
export interface PethZapPsmLeg {
  log_index: number;
  market: string;
  kind: "minted" | "redeemed";
  /** pETH: paid in on a mint, paid out on a redeem. */
  coll_raw: string;
  /** The stablecoin: minted on a mint, paid in on a redeem. */
  stables_raw: string;
  fee_raw: string;
}

/** A row's place (api services/polaris-peth-ledger.ts, placesOf): a CDP, a
 *  reserve loan or a Stability Pool deposit by its id (and market), or a
 *  contract of the deployment by its address (a venue with its deployment
 *  column in `market`). */
export interface PethPlace {
  kind: "cdp" | "loan" | "sp_deposit" | "venue" | "svpeth" | "splitter" | "curve" | "morpho" | "zap";
  id?: string;
  market?: string;
  address?: string;
}

/** How far the ledger lane has read (the server's fix round, 27 Nov 2026). */
export interface PethLedgerState {
  /** True or false where the head was read; null where it was not, and the
   *  stored ledger is served unchecked for freshness. */
  complete: boolean | null;
  scanned_to_block: string | null;
  deploy_block: string | null;
  head_block: string | null;
  /** The time of the last block the lane read, ISO 8601 UTC
   *  ("2026-11-27T17:57:24.000Z"), or null: the date a stored holding is
   *  "as of" when the head is unread. Absent on a server before 86173773. */
  scanned_to_timestamp?: string | null;
  /** How far behind the head the lane may sit and still read as complete. */
  fresh_within_blocks?: number;
}

/** The answer's state: "ok" serves the ledger; "incomplete" (the lane is
 *  still reading) and "too_heavy" (too many rows to replay) serve the head
 *  reads alone, with the ledger's figures and rows null. */
export type PethStatus = "ok" | "incomplete" | "too_heavy";

export interface PolarisPethResponse {
  address: string;
  deployment_id: string;
  /** 2 where the read sent PETH_SHAPE_FLAG and the server serves it (a
   *  Swap router trade's ETH leg and its change on the rows); absent on the older shape. */
  shape?: 2;
  /** Absent on a server before the fix round, which always served the ledger. */
  status?: PethStatus;
  /** Why the status is not "ok"; null when it is. */
  reason?: string | null;
  /** Gone from the server after the fix round: read `ledger.scanned_to_block`. */
  scanned_to_block?: string | null;
  /** Absent on a server before the fix round, which read the whole ledger. */
  ledger?: PethLedgerState | null;
  head: PethHeadStamp | null;
  head_unread_reason?: string | null;
  prices: PethHeadStamp & { spot_raw: string | null; floor_raw: string | null };
  figures: {
    eth_in: PethLedgerFigure;
    eth_out: PethLedgerFigure;
    curve_fees_paid: PethLedgerFigure;
    peth_held: PethHeadStamp & {
      raw: string | null;
      head_raw: string | null;
      stored_raw: string | null;
      stored_block: string | null;
    };
  };
  rollup: PethRollup;
  total_rows: number | null;
  limit: number;
  offset: number;
  rows: PethLedgerRow[] | null;
  /** The ledger's rows per place, over every row, a row counted under each
   *  of its places; null unless status is "ok", absent on a server before
   *  ui-jobs 872. */
  place_counts?: { place: PethPlace; rows: number }[] | null;
  /** With `?shape=2` only, on an "ok" first page (offset 0, no `tx`): the
   *  whole ledger's rows grouped by move signature (rails-server 3acfdacb).
   *  Absent in every other case. */
  moves?: PethMoves;
  /** Sent with `moves` (rails-server f7280c4e): the address's Swap router trades the
   *  ledger leaves out, those that moved no pETH-family token of its (WETH
   *  into USDp, GOLDp or POLAR), newest first, each `scope: "protocol"`.
   *  No figure, to_date, total_rows, place count or move counts them. */
  protocol_rows?: PethLedgerRow[];
  /** With `?tx=`: the hash asked for, and on a too-heavy address why the
   *  row's balances and figures to date are null. */
  tx?: string;
  tx_row_note?: string | null;
  code_sizes_read?: {
    read: number;
    cap?: number;
    page_outside_counterparties: number;
    capped: boolean;
    unread_reason?: string | null;
  };
}

/** The flag every read sends for the row shape with a Swap router trade's ETH leg and its
 *  change (ui-jobs 881): `?shape=2`. The route serves the older shape without
 *  it or with `shape=1`, and refuses any other value (400 INVALID_SHAPE). */
export const PETH_SHAPE_FLAG = { name: "shape", value: "2" } as const;

/** The params the proxy forwards. */
export const POLARIS_PETH_PARAMS = ["limit", "offset"] as const;
/** `tx`: one transaction's row (ui-jobs 872), for an event page whose row
 *  is past the pages read. */
const TX_RE = /^0x[0-9a-fA-F]{64}$/;

export function polarisPethQuery(params: URLSearchParams | Record<string, string | undefined>): string {
  const get = (k: string) => (params instanceof URLSearchParams ? params.get(k) : params[k]);
  const qs = new URLSearchParams();
  for (const k of POLARIS_PETH_PARAMS) {
    const v = get(k);
    if (v != null && v !== "" && /^\d+$/.test(v)) qs.set(k, v);
  }
  const tx = get("tx");
  if (tx != null && TX_RE.test(tx)) qs.set("tx", tx.toLowerCase());
  qs.set(PETH_SHAPE_FLAG.name, PETH_SHAPE_FLAG.value);
  return qs.toString();
}

/** A read that reached the backend and came back not-ok. A 400 carries the
 *  route's reason (a protocol contract, an address too heavy to replay); the
 *  page states it. */
export class PolarisPethHttpError extends Error {
  readonly status: number;
  readonly reason: string | null;
  readonly code: string | null;
  constructor(status: number, statusText: string, reason: string | null = null, code: string | null = null) {
    super(`Polaris pETH account read failed: ${status} ${statusText}`);
    this.name = "PolarisPethHttpError";
    this.status = status;
    this.reason = reason;
    this.code = code;
  }
}

/** The reason and code a not-ok answer's body states, where it states one. */
export function pethErrorBody(body: unknown): { reason: string | null; code: string | null } {
  if (!body || typeof body !== "object") return { reason: null, code: null };
  const b = body as Record<string, unknown>;
  const details = Array.isArray(b.details) ? (b.details[0] as Record<string, unknown> | undefined) : undefined;
  const reason =
    (typeof b.reason === "string" && b.reason) ||
    (typeof details?.message === "string" && details.message) ||
    (typeof b.error === "string" && b.error) ||
    null;
  const code =
    (typeof b.status === "string" && b.status) ||
    (typeof b.code === "string" && b.code) ||
    (typeof details?.code === "string" && details.code) ||
    null;
  return { reason, code };
}

/** One read of the route: through the proxy from the browser (`baseUrl`
 *  absent), or the box from a server render. */
export async function readPolarisPeth(
  address: string,
  params: Record<string, string | undefined>,
  opts: { baseUrl?: string; headers?: HeadersInit; signal?: AbortSignal } = {},
): Promise<PolarisPethResponse> {
  const qs = polarisPethQuery(params);
  const url = `${opts.baseUrl ?? ""}/api/polaris/peth/${address}${qs ? `?${qs}` : ""}`;
  const res = await fetch(url, { cache: "no-store", headers: opts.headers, signal: opts.signal });
  if (!res.ok) {
    const { reason, code } = pethErrorBody(await res.json().catch(() => null));
    throw new PolarisPethHttpError(res.status, res.statusText, reason, code);
  }
  return (await res.json()) as PolarisPethResponse;
}
