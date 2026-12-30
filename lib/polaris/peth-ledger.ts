// A Polaris pETH account (ui-jobs 865): the route's classified ledger rows
// as the page's words, its Type filter and its sums. Pure, and imports only
// types, so scripts/test/polaris-peth-ledger.test.mjs loads it directly
// (the three integer helpers are lib/polaris/sp-loan-math.ts's, restated).
//
// Each row carries a KIND (the rule the server picked for the transaction)
// and an EFFECT (what the kind does to the address's pETH: acquired, sold,
// paid as a fee, moved to another place it holds, earned, or gone). The
// timeline's Type filter offers the effects, each with its kinds beneath it
// (the shared umbrella legs, lib/shared/event-filter-helpers.ts), so a reader
// narrows by either.
//
// THE ETH FIGURES. ETH in and ETH out count only ETH and the reserve token
// (WETH) that left or reached the address. A PSM mint and a POLAR conversion
// carry an ETH valuation at their block, and a pETH arrival with no ETH
// (a gain, a reward, a plain receipt) its value at spot and at the floor at
// its block: each is labelled a valuation and never added into ETH out (Miles,
// 27 Nov 2026; the equity-at-the-feed ruling, TO-DO-polaris-scoping §10).

import { NATIVE } from "../shared/asset-roster.ts";
import { numberText, TINY_AMOUNT_FLOOR, TINY_AMOUNT_FLOOR_TEXT } from "../utils/format.ts";
import type {
  PethEffect,
  PethLedgerLine,
  PethLedgerRow,
  PethPlace,
  PolarisPethResponse,
} from "../sources/api/polaris-peth";
import type { BaseActivityEvent } from "../shared/types/event-shape";

export const ZERO = BigInt(0);
const E18 = BigInt("1000000000000000000");

export const big = (raw: string | null | undefined): bigint => {
  if (raw == null || raw === "") return ZERO;
  const i = raw.indexOf(".");
  return BigInt(i < 0 ? raw : raw.slice(0, i) || "0");
};

/** A raw 1e18 integer as a number of tokens. */
export const units = (v: bigint): number => {
  const neg = v < ZERO;
  const a = neg ? -v : v;
  const n = Number(a / E18) + Number(a % E18) / 1e18;
  return neg ? -n : n;
};

/** A raw 1e18 integer as an exact decimal string. */
export const exactUnits = (v: bigint): string => {
  const neg = v < ZERO;
  const a = neg ? -v : v;
  const frac = (a % E18).toString().padStart(18, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${(a / E18).toString()}${frac ? `.${frac}` : ""}`;
};

export const PETH_ACTION_PREFIX = "peth.";

/** Each effect, in the order the Type filter lists them, with its name there
 *  and the word a row's receipt uses. */
export const PETH_EFFECTS: { key: PethEffect; label: string }[] = [
  { key: "acquisition", label: "Acquired" },
  { key: "sale", label: "Sold" },
  { key: "income", label: "Earned" },
  { key: "change_of_place", label: "Moved between places" },
  { key: "exit", label: "Left the address" },
  { key: "fee", label: "Paid in fees" },
  { key: "not_decoded", label: "Not decoded" },
];

/** Each kind the server's classifier names (api/src/services/
 *  polaris-peth-ledger.ts, RULE_EFFECT), its effect and its row label. */
export const PETH_KINDS: Record<string, { effect: PethEffect; label: string }> = {
  curve_buy: { effect: "acquisition", label: "Bought on the curve" },
  curve_sell: { effect: "sale", label: "Sold to the curve" },
  curve_sell_fee: { effect: "fee", label: "Curve sale fee" },
  polar_conversion: { effect: "exit", label: "Converted to POLAR" },
  liquidation_income: { effect: "income", label: "Liquidation proceeds" },
  liquidated: { effect: "exit", label: "CDP liquidated" },
  psm_mint: { effect: "sale", label: "PSM mint" },
  psm_redeem: { effect: "acquisition", label: "PSM redemption" },
  cdp_deposit: { effect: "change_of_place", label: "Into a CDP" },
  cdp_withdraw: { effect: "change_of_place", label: "Out of a CDP" },
  sp_gain: { effect: "income", label: "Earn Pool gain" },
  svpeth_reward: { effect: "income", label: "svpETH reward" },
  svpeth_stake: { effect: "change_of_place", label: "Staked in svpETH" },
  svpeth_vpeth_in: { effect: "change_of_place", label: "Unstaked from svpETH" },
  svpeth_shares_in: { effect: "change_of_place", label: "svpETH minted" },
  svpeth_shares_out: { effect: "change_of_place", label: "svpETH redeemed" },
  morpho_vpeth_not_decoded: { effect: "not_decoded", label: "Morpho Blue market (not decoded)" },
  morpho_svpeth_not_decoded: { effect: "not_decoded", label: "Morpho Blue market (svpETH, not decoded)" },
  surplus_claim: { effect: "change_of_place", label: "Surplus claimed" },
  split: { effect: "change_of_place", label: "Split" },
  merge: { effect: "change_of_place", label: "Merge" },
  fp_buy: { effect: "acquisition", label: "fpETH bought" },
  fp_redeem: { effect: "exit", label: "fpETH redeemed" },
  loan_collateral: { effect: "change_of_place", label: "Floor Loan collateral" },
  lp_add: { effect: "change_of_place", label: "Liquidity added" },
  lp_remove: { effect: "change_of_place", label: "Liquidity removed" },
  lp_received: { effect: "acquisition", label: "Pool share received" },
  lp_sent: { effect: "exit", label: "Pool share sent" },
  venue_swap_in: { effect: "acquisition", label: "Bought on a pool" },
  venue_swap_out: { effect: "sale", label: "Sold on a pool" },
  zap_in: { effect: "acquisition", label: "Bought through the Swap router" },
  zap_out: { effect: "sale", label: "Sold through the Swap router" },
  wallet_receive: { effect: "acquisition", label: "Received from a wallet" },
  wallet_send: { effect: "exit", label: "Sent to a wallet" },
  contract_receive: { effect: "acquisition", label: "Received from a contract" },
  contract_send: { effect: "exit", label: "Sent to a contract" },
  transfer_in: { effect: "acquisition", label: "Received" },
  transfer_out: { effect: "exit", label: "Sent" },
  mint_other: { effect: "acquisition", label: "Minted" },
  burn_other: { effect: "exit", label: "Burned" },
  protocol_in: { effect: "acquisition", label: "From the protocol" },
  protocol_out: { effect: "exit", label: "To the protocol" },
};

const KIND_BY_LABEL = new Map(Object.entries(PETH_KINDS).map(([k, v]) => [v.label, k] as const));

/** A kind's row label; an unknown kind reads as its key. */
export const pethKindLabel = (kind: string): string => PETH_KINDS[kind]?.label ?? kind.replace(/_/g, " ");

/** The row's effect: the kind's, else the one the server sent. */
export const pethRowEffect = (r: Pick<PethLedgerRow, "kind" | "effect">): PethEffect =>
  PETH_KINDS[r.kind]?.effect ?? r.effect;

/** The Type filter's umbrella key for an effect. */
export const pethEffectKey = (effect: PethEffect): string => `${PETH_ACTION_PREFIX}${effect}`;

/** The umbrellas and their legs, for ACTION_LEGS: every kind under its effect. */
export const PETH_ACTION_LEGS: Record<string, { key: string; label: string }[]> = Object.fromEntries(
  PETH_EFFECTS.map((e) => [
    pethEffectKey(e.key),
    Object.entries(PETH_KINDS)
      .filter(([, v]) => v.effect === e.key)
      .map(([k, v]) => ({ key: `${pethEffectKey(e.key)}.${k}`, label: v.label })),
  ]),
);

/** The umbrellas' names in the Type filter. */
export const PETH_EFFECT_LABELS: Record<string, string> = Object.fromEntries(
  PETH_EFFECTS.map((e) => [pethEffectKey(e.key), e.label]),
);

/** An event's leg under its effect, read back from its row label; null for
 *  any event that is not a pETH ledger row. */
export function pethActionLegs(actionType: string, actionLabel: string): string[] | null {
  if (!actionType.startsWith(PETH_ACTION_PREFIX)) return null;
  const kind = KIND_BY_LABEL.get(actionLabel);
  return kind ? [`${actionType}.${kind}`] : null;
}

// ── Tokens ────────────────────────────────────────────────────────────────

export interface PethTokenNames {
  peth: { symbol: string; address: string };
  fpeth: { symbol: string; address: string };
  vpeth: { symbol: string; address: string };
  weth: { symbol: string; address: string };
  /** svpETH: a line names it "svpeth", or by address in shape 1's Swap router
   *  fallback. */
  svpeth?: { symbol: string; address: string };
  /** Every other token the deployment names (USDp, GOLDp, POLAR…),
   *  by lower-cased address, so a Swap router line never shows a raw address for one. */
  others?: Record<string, { symbol: string; address: string }>;
}

/** Native ETH by the address the shared icon draws its mark for; WETH's
 *  address draws WETH's. */
export const NATIVE_ETH = { symbol: "ETH", address: NATIVE };
/** The addresses a log names native ETH by. */
export const NATIVE_ADDRESSES = ["0x0000000000000000000000000000000000000000", NATIVE] as readonly string[];

/** A line's token as a symbol and address; an LP token names its venue's
 *  pool, and an address the deployment does not name stays an address. */
export function pethLineToken(
  token: string,
  names: PethTokenNames,
  venues: Record<string, { address: string }>,
): { symbol: string; address: string } {
  if (token === "peth" || token === "fpeth" || token === "vpeth") return names[token];
  if (token === "svpeth") return names.svpeth ?? { symbol: "svpETH", address: token };
  if (token.startsWith("lp_")) {
    // Each venue's LP token by its pool, so the Asset filter keeps them apart.
    const lp = {
      lp_tripool: { key: "venue_curve_tripool", symbol: "pETH/fpETH/vpETH LP" },
      lp_polar_peth: { key: "venue_univ2_polar_peth", symbol: "pETH/POLAR LP" },
      lp_peth_weth: { key: "venue_univ2_peth_weth", symbol: "pETH/WETH LP" },
    }[token];
    return { symbol: lp?.symbol ?? "LP", address: (lp && venues[lp.key]?.address) || token };
  }
  const t = token.toLowerCase();
  if (t === names.weth.address) return names.weth;
  for (const n of [names.peth, names.fpeth, names.vpeth, names.svpeth])
    if (n && t === n.address.toLowerCase()) return n;
  if (NATIVE_ADDRESSES.includes(t)) return NATIVE_ETH;
  const other = names.others?.[t];
  if (other) return other;
  return { symbol: `${t.slice(0, 6)}…${t.slice(-4)}`, address: t };
}

// ── Figures ───────────────────────────────────────────────────────────────

/** The headline figures, each null where its read did not answer: the
 *  ledger's while the lane reads the history, the head's without a chain
 *  read. */
export interface PethHeadlines {
  ethIn: bigint | null;
  ethOut: bigint | null;
  curveFees: bigint | null;
  pethHeld: bigint | null;
  atSpot: bigint | null;
  atFloor: bigint | null;
  spot: bigint | null;
  floor: bigint | null;
}

const orNull = (raw: string | null | undefined): bigint | null => (raw == null ? null : big(raw));

/** Whether the answer serves the ledger: its status is "ok" and the lane
 *  has read the whole history. An answer before the fix round states
 *  neither and served the whole ledger. */
export const pethLedgerComplete = (d: Pick<PolarisPethResponse, "ledger" | "status">): boolean =>
  (d.status == null || d.status === "ok") && d.ledger?.complete !== false;

/** The ledger is served with its freshness unchecked: the head was not read,
 *  so the lane's reach was not compared with it. */
export const pethLedgerUnchecked = (d: Pick<PolarisPethResponse, "ledger" | "status">): boolean =>
  pethLedgerComplete(d) && d.ledger != null && d.ledger.complete === null;

/** How far the stored ledger reaches. */
export const pethScannedTo = (d: Pick<PolarisPethResponse, "ledger" | "scanned_to_block">): string | null =>
  d.ledger?.scanned_to_block ?? d.scanned_to_block ?? null;

/** Why the ledger is not served: still being read, or too heavy to replay. */
export const pethLedgerGap = (d: Pick<PolarisPethResponse, "ledger" | "status">): "reading" | "too_heavy" | null =>
  d.status === "too_heavy" ? "too_heavy" : pethLedgerComplete(d) ? null : "reading";

/** Whether the head reads answered. */
export const pethHeadRead = (d: Pick<PolarisPethResponse, "head">): boolean => d.head != null && d.head.block != null;

export function pethHeadlines(d: PolarisPethResponse): PethHeadlines {
  const complete = pethLedgerComplete(d);
  const ledger = (raw: string | null | undefined) => (complete ? orNull(raw) : null);
  const held = orNull(d.figures.peth_held.head_raw ?? d.figures.peth_held.raw);
  const spot = orNull(d.prices.spot_raw);
  const floor = orNull(d.prices.floor_raw);
  return {
    ethIn: ledger(d.figures.eth_in.raw),
    ethOut: ledger(d.figures.eth_out.raw),
    curveFees: ledger(d.figures.curve_fees_paid.raw),
    pethHeld: held,
    atSpot: held != null && spot != null ? (held * spot) / E18 : null,
    atFloor: held != null && floor != null ? (held * floor) / E18 : null,
    spot,
    floor,
  };
}

// ── The places the pETH sits ──────────────────────────────────────────────

export interface PethPlaces {
  wallet: bigint | null;
  cdp: {
    total: bigint;
    items: { market: "usdp" | "goldp"; id: string; raw: bigint; block: string; tx: string }[];
  } | null;
  sp: {
    total: bigint;
    items: { market: "usdp" | "goldp"; id: string; raw: bigint; block: string; tx: string }[];
  } | null;
  loans: { total: bigint; items: { id: string; raw: bigint; block: string }[] } | null;
  /** `floor`: the curve's floor price at the same block. */
  fpeth: { raw: bigint; atFloor: bigint | null; floor: bigint | null } | null;
  lp: {
    venue: string;
    address: string;
    share: bigint | null;
    lp: bigint | null;
    /** The pool's LP tokens in all, and the pETH in it; null where not read. */
    supply: bigint | null;
    pool: bigint | null;
  }[];
  vpeth: bigint | null;
  /** svpETH shares, the vpETH they convert to, the vault's supply and the
   *  Fee router's claimable for the vault (`svpethRewardsOwed` reads the last
   *  two, lib/polaris/svpeth-rewards.ts); null where not read. */
  svpeth: { raw: bigint; vpeth: bigint | null; supply: bigint | null; claimable: bigint | null } | null;
}

export function pethPlaces(d: PolarisPethResponse): PethPlaces {
  const r = d.rollup;
  const items = <T>(xs: T[] | null | undefined): T[] | null => (xs == null ? null : xs);
  const cdp = items(r.cdp_collateral.items);
  const sp = items(r.sp_peth.items);
  const loans = items(r.loans_fpeth.items);
  const fp = orNull(r.wallet_fpeth.raw);
  return {
    wallet: orNull(r.wallet_peth.raw),
    cdp: cdp
      ? {
          total: big(r.cdp_collateral.raw),
          items: cdp.map((c) => ({
            market: c.market,
            id: c.cdp_id,
            raw: big(c.coll_raw),
            block: c.as_of_block,
            tx: c.as_of_tx,
          })),
        }
      : null,
    sp: sp
      ? {
          total: big(r.sp_peth.raw),
          items: sp.map((s) => ({
            market: s.market,
            id: s.token_id,
            raw: big(s.peth_raw),
            block: s.as_of_block,
            tx: s.as_of_tx,
          })),
        }
      : null,
    loans: loans
      ? {
          total: big(r.loans_fpeth.raw),
          items: loans.map((l) => ({ id: l.loan_id, raw: big(l.fpeth_raw), block: l.opened_block })),
        }
      : null,
    fpeth:
      fp == null ? null : { raw: fp, atFloor: orNull(r.wallet_fpeth.at_floor_raw), floor: orNull(d.prices.floor_raw) },
    lp: r.lp.map((x) => ({
      venue: x.venue,
      address: x.address,
      share: orNull(x.peth_share_raw),
      lp: orNull(x.lp_balance_raw),
      supply: orNull(x.lp_supply_raw),
      pool: orNull(x.pool_peth_raw),
    })),
    vpeth: orNull(r.wallet_vpeth.raw),
    svpeth:
      r.wallet_svpeth?.raw != null
        ? {
            raw: big(r.wallet_svpeth.raw),
            vpeth: orNull(r.wallet_svpeth.vpeth_raw),
            supply: orNull(r.wallet_svpeth.total_supply_raw),
            claimable: orNull(r.wallet_svpeth.router_claimable_raw),
          }
        : null,
  };
}

// ── A row ─────────────────────────────────────────────────────────────────

/** The row's key on the page: its transaction (one row per transaction). */
export const pethRowId = (r: Pick<PethLedgerRow, "tx_hash">): string => r.tx_hash.toLowerCase();

/** Chain order, newest first: block, then transaction index, then first
 *  log index (a missing index sorts after a present one), then hash. */
function newestFirst(x: PethLedgerRow, y: PethLedgerRow): number {
  const bx = BigInt(x.block_number);
  const by = BigInt(y.block_number);
  if (bx !== by) return bx > by ? -1 : 1;
  const ix = x.tx_index ?? Number.MAX_SAFE_INTEGER;
  const iy = y.tx_index ?? Number.MAX_SAFE_INTEGER;
  if (ix !== iy) return iy - ix;
  const lx = x.first_log_index ?? Number.MAX_SAFE_INTEGER;
  const ly = y.first_log_index ?? Number.MAX_SAFE_INTEGER;
  if (lx !== ly) return ly - lx;
  return x.tx_hash < y.tx_hash ? 1 : x.tx_hash > y.tx_hash ? -1 : 0;
}

/** The rows the account's timeline lists, oldest first, each transaction
 *  once: the ledger's rows read, the answer's protocol rows (Swap router trades into or out
 *  of USDp, GOLDp or POLAR alone, which no ledger figure counts; ui-jobs 931)
 *  and the pinned row. The protocol rows join in chain order. */
export function pethListedRows(
  reads: (PethLedgerRow[] | null | undefined)[],
  protocol: PethLedgerRow[] | null | undefined,
): PethLedgerRow[] {
  const seen = new Set<string>();
  const out: PethLedgerRow[] = [];
  for (const r of [...reads.flatMap((x) => x ?? []), ...(protocol ?? [])]) {
    const id = pethRowId(r);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(r);
  }
  return (protocol ?? []).length > 0 ? out.sort(newestFirst).reverse() : out.reverse();
}

/** The event page's read of a row by `tx` (peth-view.tsx), kept with the tx it
 *  was for, so a read for one pinned event never answers for the next. */
export type PethPinnedFetch = {
  tx: string;
  row: PethLedgerRow | null;
  read: "loading" | "done" | "failed";
  /** The answer's `tx_row_note`, read where it came back with no row. */
  note?: string | null;
  /** The answer's `shape`. */
  shape?: 2;
};

/** The route's `tx_row_note` for a transaction that is a Swap router trade moving no
 *  pETH-family token, which shape 2 does not list. */
export const PETH_DROPPED_ZAP_NOTE = "dropped_non_peth_zap";

/** The route's `tx_row_note` for a transaction above the lane's scan point
 *  (shape 2, ui-jobs 886): shape 2 lists it once the scan passes its block. */
export const PETH_ABOVE_WATERMARK_NOTE = "above_watermark";

/** Each row's shape, from the first answer that holds it, as the list keeps
 *  it. One page's rows can come from answers of both shapes while the api
 *  deploys (ui-jobs 881). */
export function pethRowShapes(
  reads: { rows: PethLedgerRow[] | null | undefined; shape?: 2 }[],
): Map<string, 2 | undefined> {
  const out = new Map<string, 2 | undefined>();
  for (const read of reads)
    for (const r of read.rows ?? []) if (!out.has(pethRowId(r))) out.set(pethRowId(r), read.shape);
  return out;
}

/** The pinned row's read for the timeline: "loading" (the skeleton) from the
 *  moment a pinned tx the page has not loaded is set until its read returns,
 *  "failed" where that read failed, and undefined where the page holds the
 *  row, the read returned (with or without a row) or the id is not a tx. */
export function pethPinnedRead(
  fetch: PethPinnedFetch | null,
  pinnedTx: string | null,
  pinnedLoaded: boolean,
): "loading" | "failed" | undefined {
  if (!pinnedTx || pinnedLoaded || !/^0x[0-9a-f]{64}$/.test(pinnedTx)) return undefined;
  const current = fetch?.tx === pinnedTx ? fetch : null;
  if (current?.row && pethRowId(current.row) === pinnedTx) return undefined;
  return current?.read === "failed" ? "failed" : current?.read === "done" ? undefined : "loading";
}

/** A token's lines that moved the address's wallet: a transfer backs each.
 *  The server's `liquidated` line (a CDP's collateral, which never sat in the
 *  wallet) and a MultiSwap-only Swap router line (no log of its own) are left out, so
 *  before + these = after on a balance sheet side. */
export const pethWalletLines = (r: PethLedgerRow, token: string): PethLedgerLine[] =>
  r.lines.filter(
    (l) => l.token === token && l.rule !== "liquidated" && l.log_index != null && big(l.amount_raw) > ZERO,
  );

/** The row's lines that draw, with an amount: every leg into or out of the
 *  address, a Swap router trade's ETH leg included. Its change draws none
 *  (reference/shared-event-card-spec.md §1, "a node is an order"): it is the
 *  Explanation's bullet and stays in the balance sheet. */
export const pethRowLines = (r: PethLedgerRow): PethLedgerLine[] =>
  r.lines.filter((l) => l.effect !== "change" && big(l.amount_raw) > ZERO);

/** A Swap router trade's leg read from its MultiSwap in a token the lane stores no transfer
 *  of: its ETH or reserve token ("eth_leg") or another token, such as POLAR,
 *  USDp or GOLDp ("swap_leg"). It draws and is never a primary line. */
export const pethIsZapLeg = (l: Pick<PethLedgerLine, "effect">): boolean =>
  l.effect === "eth_leg" || l.effect === "swap_leg";

/** A line of the row's kind that is neither a Swap router trade's leg nor its change: the
 *  lines whose amounts take the place's link and whose direction the place
 *  line reads (the server's placesOf primary line). */
export const pethIsPrimaryLine = (r: Pick<PethLedgerRow, "kind">, l: PethLedgerLine): boolean =>
  l.rule === r.kind && !pethIsZapLeg(l) && l.effect !== "change";

/** A line's label in T2: a Swap router trade's leg reads "WETH paid" or "USDp received";
 *  any other line its rule's label and its direction. */
export const pethLineLabel = (l: PethLedgerLine, symbol: string): string =>
  pethIsZapLeg(l)
    ? `${symbol} ${l.direction === "out" ? "paid" : "received"}`
    : `${pethKindLabel(l.rule)} (${l.direction === "in" ? "in" : "out"})`;

/** Words in a list: "A", "A and B", "A, B and C". */
const listWords = (xs: string[]): string =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** A raw amount (18 decimals unless `decimals` says otherwise) as the row,
 *  the rail map write it: four significant digits below one, up to four
 *  places from one, and "<0.000001" for less than that. */
export function pethAmountText(raw: bigint, decimals = 18): string {
  const a = raw < ZERO ? -raw : raw;
  const n = decimals === 18 ? units(a) : Number(a) / 10 ** decimals;
  if (n === 0) return "0";
  if (n < TINY_AMOUNT_FLOOR) return TINY_AMOUNT_FLOOR_TEXT;
  return n >= 1 ? numberText(n, { maximumFractionDigits: 4 }) : numberText(n, { maximumSignificantDigits: 4 });
}

/** The same in a sentence: "under 0.000001" for less than that. */
export const pethAmountWords = (raw: bigint): string =>
  pethAmountText(raw).replace(TINY_AMOUNT_FLOOR_TEXT, "under 0.000001");

/** The row's Explanation bullets, one fact each. */
export function pethRowBullets(r: PethLedgerRow, names: PethTokenNames): string[] {
  // A move Rails does not read: one bullet naming its token, and none of the sums.
  if (pethRowEffect(r) === "not_decoded") {
    // The not-decoded line's token, else the kind's.
    const l = r.lines.find((x) => x.effect === "not_decoded");
    const symbol = l
      ? pethLineToken(l.token, names, {}).symbol
      : r.kind === "morpho_svpeth_not_decoded"
        ? (names.svpeth?.symbol ?? "svpETH")
        : names.vpeth.symbol;
    return [`This ${symbol} move is in no ETH figure or valuation.`];
  }
  const out: string[] = [];
  if (r.kind === "lp_received")
    out.push("The pool minted this share to the address without a deposit from it in this transaction.");
  if (r.kind === "lp_sent") out.push("This address sent its pool share to another address.");
  const P = names.peth.symbol;
  const ethIn = big(r.eth_in_raw);
  const ethOut = big(r.eth_out_raw);
  const fee = big(r.curve_fee_raw);
  // A token the Swap router trade's change moved reads its other lines, gross, and the
  // change its own bullet below; a token only the change moved reads none.
  const change = r.lines.filter((l) => l.effect === "change" && big(l.amount_raw) > ZERO);
  const gross = (token: string, delta: bigint): bigint => {
    if (!change.some((l) => l.token === token)) return delta;
    return r.lines
      .filter((l) => l.token === token && l.effect !== "change")
      .reduce((s, l) => s + (l.direction === "in" ? big(l.amount_raw) : -big(l.amount_raw)), ZERO);
  };
  for (const [delta, sym, token] of [
    [big(r.peth_delta_raw), P, "peth"],
    [big(r.fpeth_delta_raw), names.fpeth.symbol, "fpeth"],
    [big(r.vpeth_delta_raw), names.vpeth.symbol, "vpeth"],
  ] as const) {
    const raw = gross(token, delta);
    if (raw > ZERO) out.push(`${pethAmountWords(raw)} ${sym} reached this address.`);
    if (raw < ZERO) out.push(`${pethAmountWords(raw)} ${sym} left this address.`);
  }
  if (change.length > 0)
    out.push(
      `The Swap router returned ${listWords(change.map((l) => `${pethAmountWords(big(l.amount_raw))} ${pethLineToken(l.token, names, {}).symbol}`))}.`,
    );
  // ETH in and ETH out count only Swap router trades into or out of pETH or fpETH (Miles,
  // 27 Nov 2026): a Swap router trade into or out of vpETH or a stablecoin is a separate
  // row and counts in no ETH figure.
  // The bullets key on the Swap router trade's tokens, so a row that also holds a curve
  // trade keeps its counted ETH.
  const lc = (t: string) => t.toLowerCase();
  const ethLike = (t: string) => NATIVE_ADDRESSES.includes(lc(t)) || lc(t) === names.weth.address;
  const notPeth = (t: string) => lc(t) !== names.peth.address && lc(t) !== names.fpeth.address;
  const symbolOf = (t: string) => pethLineToken(lc(t), names, {}).symbol;
  if (ethIn > ZERO) out.push(`This address paid ${pethAmountWords(ethIn)} ETH, counted in ETH in.`);
  if (r.zap && ethLike(r.zap.token_in) && notPeth(r.zap.token_out) && !ethLike(r.zap.token_out))
    out.push(`This Swap router trade to ${symbolOf(r.zap.token_out)} is in no ETH figure or valuation.`);
  if (ethOut > ZERO) out.push(`This address received ${pethAmountWords(ethOut)} ETH, counted in ETH out.`);
  if (r.zap && ethLike(r.zap.token_out) && notPeth(r.zap.token_in) && !ethLike(r.zap.token_in))
    out.push(`This Swap router trade from ${symbolOf(r.zap.token_in)} is in no ETH figure or valuation.`);
  if (fee > ZERO) out.push(`The curve took ${pethAmountWords(fee)} ${P} as its fee.`);
  const v = r.valuation;
  if (v) {
    if (!v.price_at_block_filled) out.push("This transaction's valuation is not stated yet.");
    else if (v.kind === "psm_mint" && v.eth_raw != null)
      out.push(
        `The stablecoin minted was worth ${pethAmountWords(big(v.eth_raw))} ETH then, which ETH out does not count.`,
      );
    else if (v.kind === "polar_conversion" && v.eth_raw != null)
      out.push(
        `The ${P} given up was worth ${pethAmountWords(big(v.eth_raw))} ETH at the floor then, which ETH out does not count.`,
      );
    else if (v.kind === "peth_arrival" && v.eth_at_spot_raw != null && v.eth_at_floor_raw != null)
      out.push(
        `The ${P} that arrived with no ETH paid was worth ${pethAmountWords(big(v.eth_at_spot_raw))} ETH at spot and ${pethAmountWords(big(v.eth_at_floor_raw))} ETH at the floor then.`,
      );
  }
  return out;
}

// ── Where a row's tokens went ─────────────────────────────────────────────

/** The names a place is given: each market's stablecoin and each venue's
 *  label, from the deployment's catalog. */
export interface PethPlaceNames {
  stable: Record<string, string>;
  venues: Record<string, { label: string }>;
}

/** The Place filter's key of a row with no place. */
export const PETH_NO_PLACE = "none";

/** A place as one key, the server's placeKey: kind, market, then the id or
 *  the address. */
export const pethPlaceKey = (p: PethPlace): string => [p.kind, p.market ?? "", p.id ?? p.address ?? ""].join(":");

/** What a place's "N events" applies: the Place keys to hide (every other
 *  place of the whole ledger, from the route's place_counts, and the rows
 *  with none), and whether the place has rows past those loaded, which the
 *  page reads first. Null where the place has no rows. */
export function pethPlaceView(
  counts: { place: PethPlace; rows: number }[],
  key: string,
  loaded: number,
  protocol = 0,
): { hide: string[]; rows: number; needsOlder: boolean } | null {
  const hit = counts.find((c) => pethPlaceKey(c.place) === key);
  if (!hit || hit.rows === 0) return null;
  const hide = [...counts.map((c) => pethPlaceKey(c.place)).filter((k) => k !== key), PETH_NO_PLACE];
  // `loaded` counts ledger rows, as the route's place_counts do; the protocol
  // rows listed at the place join the count the link states.
  return { hide, rows: hit.rows + protocol, needsOlder: loaded < hit.rows };
}

/** The listed rows at a place, by its key: the ledger's, which the route's
 *  place_counts count, apart from the protocol rows (ui-jobs 931), which
 *  they do not. */
export function pethPlaceLoaded(rows: PethLedgerRow[], key: string): { ledger: number; protocol: number } {
  let ledger = 0;
  let protocol = 0;
  for (const r of rows) {
    const ps = r.places && r.places.length > 0 ? r.places : r.place ? [r.place] : [];
    if (!ps.some((p) => pethPlaceKey(p) === key)) continue;
    if (r.scope === "protocol") protocol++;
    else ledger++;
  }
  return { ledger, protocol };
}

/** The place's name in a sentence ("USDp CDP #12", "the bonding curve"). */
export function pethPlaceName(p: PethPlace, names: PethPlaceNames): string {
  const stable = (m: string | undefined) => (m ? (names.stable[m] ?? m) : "");
  switch (p.kind) {
    case "cdp":
      return `${stable(p.market)} CDP #${p.id}`;
    case "loan":
      return `Floor Loan #${p.id}`;
    case "sp_deposit":
      return `${stable(p.market)} deposit #${p.id}`;
    case "venue":
      return `the ${(p.market && names.venues[p.market]?.label) || "pool"}`;
    case "svpeth":
      return "the svpETH vault";
    case "splitter":
      return "the splitter";
    case "curve":
      return "the bonding curve";
    case "morpho":
      return "Morpho Blue";
    case "zap":
      return "the Swap router";
  }
}

// A token symbol keeps its case ("svpETH vault").
const upperFirst = (t: string) => (/^[a-z]+[A-Z]/.test(t) ? t : t.charAt(0).toUpperCase() + t.slice(1));

/** The place as the Place filter's option: its name without the article. */
export const pethPlaceOption = (p: PethPlace, names: PethPlaceNames): string =>
  upperFirst(pethPlaceName(p, names).replace(/^the /, ""));

/** Which way the row's tokens moved with its place, from the row's primary
 *  lines (its kind's, a Swap router trade's ETH leg and change left out): "to" when any of
 *  them left the address, else "from"; a liquidated CDP's collateral was
 *  "seized" from it. A pool share's line (the LP token, which moves the other
 *  way) is read only where no other line of the kind stands. */
export function pethPlaceDirection(r: Pick<PethLedgerRow, "kind" | "lines">): "to" | "from" | "seized" {
  if (r.kind === "liquidated") return "seized";
  const own = r.lines.filter((l) => pethIsPrimaryLine(r, l));
  const tokens = own.filter((l) => !l.token.startsWith("lp_"));
  const read = tokens.length > 0 ? tokens : own;
  return read.some((l) => l.direction === "out") ? "to" : "from";
}

/** The link a row's amount on the spine takes: the place's page in Rails,
 *  or null, since the spine links Rails pages only (ui-jobs 878). */
export function pethSpineAmountLink<T extends { external: boolean }>(place: T | null): T | null {
  return place && !place.external ? place : null;
}

/** The row's place line in T3, without its arrow: "Went to USDp CDP #12".
 *  With a line's direction, the words for that line's amount on the spine
 *  (ui-jobs 878): a CDP's collateral sent reads "Went to USDp CDP #12" and a
 *  Earn Pool deposit's gain paid "Came from USDp deposit #3"; a
 *  liquidation's lines all read "Seized from". */
export function pethPlaceWords(
  r: Pick<PethLedgerRow, "kind" | "lines">,
  p: PethPlace,
  names: PethPlaceNames,
  direction?: "in" | "out",
): string {
  const way = pethPlaceDirection(r);
  const verb = {
    to: "Went to",
    from: "Came from",
    seized: "Seized from",
  }[way === "seized" || !direction ? way : direction === "in" ? "from" : "to"];
  return `${verb} ${pethPlaceName(p, names)}`;
}

/** The places a row files under on the Place axis: each of its places, or
 *  "Other" where it has none. */
function pethRowPlaces(r: PethLedgerRow, names: PethPlaceNames): { key: string; label: string }[] {
  const places = r.places ?? (r.place ? [r.place] : []);
  if (places.length === 0) return [{ key: PETH_NO_PLACE, label: "Other" }];
  return places.map((p) => ({ key: pethPlaceKey(p), label: pethPlaceOption(p, names) }));
}

/** A row as the shared timeline's event: its effect is the Type filter's
 *  umbrella, its kind the label (and the leg beneath), its lines the flows
 *  the Asset filter reads. */
export function pethTimelineEvent(
  r: PethLedgerRow,
  names: PethTokenNames,
  venues: Record<string, { address: string }>,
  placeNames?: PethPlaceNames,
): BaseActivityEvent {
  return {
    // The Place axis: every row files under each place its lines touch, or
    // under "Other".
    ...(placeNames ? { places: pethRowPlaces(r, placeNames) } : {}),
    id: pethRowId(r),
    txHash: r.tx_hash,
    blockNumber: Number(r.block_number),
    timestamp: Number(r.block_timestamp ?? 0),
    wallet: "",
    actionType: pethEffectKey(pethRowEffect(r)),
    actionLabel: pethKindLabel(r.kind),
    flows: pethRowLines(r).map((l) => {
      const t = pethLineToken(l.token, names, venues);
      return {
        token: t.address,
        tokenSymbol: t.symbol,
        tokenDecimals: 18,
        amount: l.amount_raw,
        amountFormatted: units(big(l.amount_raw)),
        direction: l.direction,
        counterparty: l.counterparty,
      };
    }),
    etherscanUrl: `https://sepolia.etherscan.io/tx/${r.tx_hash}`,
  };
}
