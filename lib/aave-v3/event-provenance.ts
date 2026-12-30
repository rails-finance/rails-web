// Aave V3 ON-CHAIN VALUES provenance vocabulary (template tier).
// ----------------------------------------------------------------------------
// The lean sibling of lib/aave-v3/position-provenance.ts. That file speaks the
// bespoke interpreted view's grammar (replayed snapshots, oracle USD pills,
// rate reads). This one speaks the chain-state tier's: every position
// value is a replayed sum of Aave V3 Pool event fields (Supply / Withdraw /
// Borrow / Repay / LiquidationCall `amount`), so it is `kind:"chain"` and IS the
// chain-state surface — health factor, USD, APR and liquidation price are absent
// (they are the interpreted layers, retained but off this baseline).
//
// A near-clone of lib/spark/event-provenance.ts — SparkLend is an Aave V3 fork,
// so the event fields named here are identical; only the contract (the V3 Pool,
// per market) differs.
//
// The running balances these receipts describe are the events replay's, which
// the backend serves as a sealed tail plus a live head (server mig 175; the old
// mv_aave_v3_events is dropped). Two care points the prose has to carry, both
// read off the replay's own CASE arms (server mig 272): the running total is
// held at zero rather than going negative, and a liquidation subtracts the
// seized collateral only when the liquidator did NOT take the aTokens — when it
// did, the aToken transfer row carries the same movement and subtracting both
// would count it twice. The card's balances come from a different lane (the
// scaled-delta reduction, decisions 0008/0011) and say so.

import { formatUsdValue } from "@/lib/utils/format";
import { allDigits } from "@/lib/shared/leg-rows";
import {
  laneBalanceRows,
  laneInterestRows,
  roundingLine,
  transferRows,
  type LaneRow,
} from "@/lib/aave-family/lane-rows";
import { interestRows } from "@/lib/shared/interest-rows";
import { aaveFamilyTermsOfPool } from "@/lib/aave-family/terms";
import type { CaptureSource } from "@/lib/shared/capture-source";
import type { V3PoolIdentity } from "./pool-context";
import type { Provenance, ProvInput, ProvScaling, ProvVerify } from "@/components/shared/provenance";
import type {
  AaveV3SwapDetail,
  AaveV3SwapLegAction,
  AaveV3SwapPoolEvent,
  OriginEnvelope,
} from "@/lib/shared/types/event-shape";
import { AAVE_V3_POOL, AAVE_V3_ORACLE, ORACLE_BY_MARKET } from "./asset-catalog";
import { explorerUrl, MAINNET_CHAIN_ID, type ChainId } from "@/lib/shared/chains";
import {
  getProtocolContract,
  GROWTHEPIE_ATTRIBUTION,
  GROWTHEPIE_READ,
  type ProtocolContract,
} from "@/lib/shared/known-infrastructure";
import type { RouterSale } from "@/lib/shared/tx-legs";
import { numberText } from "@/lib/utils/format";
import {
  AAVE_ACCOUNT_NOTES as ACCOUNT,
  inModeTerm,
  AAVE_EVENT_NOTES as NOTES,
  AAVE_POSITION_NOTES as POSITION,
  balanceNote,
  principalNote,
} from "@/lib/aave-family/receipt-notes";

// The DEFAULT Pool a receipt names. Event-level receipts override it from the
// coords (see `poolOf`), because the same cards render Core, Prime, EtherFi,
// Aave V3 Base and Seamless — five Pools on two chains. The tower-level
// receipts below take no coords and are overridden through the vocabulary seam
// (AaveV3TowerVocabulary) instead.
const POOL = { name: "Aave V3 Pool", address: AAVE_V3_POOL };

const poolOf = (coords?: V3Coords): { name: string; address: string } => coords?.pool ?? POOL;

// Custody, not origin — the via line's leading segment only (the embedded
// receipt renderer drops it; provenance-receipts-grammar §3). Summaries state
// what a value means on chain, never which store delivered it.
// Custody of an EVENT-level value: which store the decoded log reached the page
// through. The two lanes genuinely differ and the receipt has to say which one
// it is looking at — on Base there is no rails-server index behind these cards,
// there is a live sweep of the chain's own logs, and naming an index that does
// not exist is exactly the kind of claim a provenance receipt must never make.
const V3_INDEX_VIA = "rails-server index of decoded Aave V3 logs";
const V3_SWEEP_VIA = "live chunked eth_getLogs sweep of the Pool's own logs";
// Arbitrum's per-wallet store on rails-server: the body of the history from
// Etherscan's log index, or from an archive node (Tenderly's or Alchemy's;
// rails-ops TO-DO-arbitrum-scoping.md §7 item 1). The footer states whether a
// second witness has confirmed it. A receipt names the explorer, which a
// reader can check on, and no data vendor (receipts grammar, 23 Oct 2026).
const V3_ETHERSCAN_VIA = "the Pool's logs, indexed by Rails's server, body from Etherscan's log index";
const V3_ARCHIVE_VIA = "the Pool's logs, indexed by Rails's server, body from an archive node";

const captureVia = (coords?: V3Coords): string =>
  coords?.source === "sweep"
    ? V3_SWEEP_VIA
    : coords?.source === "etherscan"
      ? V3_ETHERSCAN_VIA
      : coords?.source === "tenderly" || coords?.source === "alchemy"
        ? V3_ARCHIVE_VIA
        : V3_INDEX_VIA;

export interface V3Coords {
  txHash?: string;
  blockNumber?: number;
  reserve?: string;
  wallet?: string;
  /** Which chain this event is on — decides which block explorer the "confirm
   *  in the tx event logs" link resolves against. Defaults to Ethereum, so
   *  every L1 call site renders the exact href it rendered before this
   *  existed. A Base card that omitted it would hand the reader a receipt that
   *  cannot be followed: an Etherscan URL for a transaction Etherscan has
   *  never seen. Components read it from the route's ChainProvider. */
  chainId?: ChainId;
  /** The Pool that emitted this event — what the receipt names as the contract
   *  and links to on the coords' chain. Defaults to Ethereum's Core Pool, which
   *  is what every pre-existing call site rendered. Components read it from the
   *  route's V3PoolProvider — the identity itself, so the prose can also read
   *  which protocol the Pool belongs to. */
  pool?: V3PoolIdentity;
  /** How the decoded log reached the page: through the rails-server index
   *  (default), or through a live chain sweep (Base, which has no index). Only
   *  the receipt's custody line differs — the value is the same log either
   *  way. */
  source?: CaptureSource;
  /** Set on the position-state receipts of the Base lane, whose account is
   *  read from the chain at the end of blocks N−1 and N. */
  stateRead?: "chain-at-block";
}

/** Log-anatomy via segment: `field: <raw>` when the index delivered the log's
 *  raw integer, plain `field` until it does (the Liquity fieldSeg pattern).
 *  Raws pass through untouched — never rebuilt from the rounded float. */
const fieldSeg = (field: string, raw?: string | null): string =>
  raw != null && raw !== "" ? `${field}: ${raw}` : field;

/** Log-anatomy via segment from the origin envelope (ctx.origin.*) when the
 *  transform stamped one — the envelope is AUTHORITATIVE (event · param · raw
 *  · ÷10^scale, declared beside the column projection); the hand-written
 *  fallback segment survives only for pre-envelope responses. */
const originSeg = (o: OriginEnvelope | null | undefined, fallback: string): string =>
  o ? `${o.event} log · ${fieldSeg(o.param, o.raw)} · ÷10^${o.scale}` : fallback;

/** The scaling sentence for a value that IS one delivered log field: the
 *  envelope's untouched integer and the reserve's decimals (receipts grammar
 *  §5). No envelope, no raw, no sentence — never rebuilt from the scaled
 *  float. A value summed from several logs carries none; its via states the
 *  sum. */
const scalingOf = (o: OriginEnvelope | null | undefined, sym: string): ProvScaling | undefined =>
  o?.raw == null || o.raw === ""
    ? undefined
    : { raw: o.raw, places: o.scale, why: `${sym} amounts have ${o.scale} decimal places` };

/** Block-explorer tx-logs link for an emitted event field — zero-RPC, link
 *  only. `kind: "etherscan"` names the RENDERER's link treatment, not the site:
 *  the href follows the coords' chain, so a Base event links to Basescan. */
const txVerify = (coords?: V3Coords): ProvVerify | undefined =>
  coords?.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(coords.chainId ?? MAINNET_CHAIN_ID, "tx-logs", coords.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;

function eventInputs(coords: V3Coords | undefined, extra: ProvInput[] = []): ProvInput[] {
  const inputs: ProvInput[] = [...extra];
  if (coords?.reserve)
    inputs.push({ label: "reserve", value: coords.reserve, kind: "chain", note: "reserve token address" });
  if (coords?.wallet) inputs.push({ label: "wallet", value: coords.wallet, kind: "chain", note: "position owner" });
  if (coords?.blockNumber != null)
    inputs.push({ label: "block", value: String(coords.blockNumber), kind: "chain", note: "event block" });
  if (coords?.txHash)
    inputs.push({
      label: "tx",
      value: coords.txHash,
      kind: "chain",
      note: "indexed log",
    });
  return inputs;
}

/** Signed amount of the reserve token this event moved (the event's `amount`).
 *  `raw` is the log's own uint256 string (ctx.raw.amount) — rendered on the
 *  via line when the index delivers it. */
export const assetsDeltaProv = (
  sym: string,
  side: "supply" | "debt",
  coords: V3Coords,
  raw?: string | null,
  origin?: OriginEnvelope | null,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: side === "supply" ? NOTES.suppliedMoved : NOTES.borrowedMoved,
  summary: `The ${sym} this operation moved on the ${side === "supply" ? "supplied" : "borrowed"} side — the amount the Pool wrote into this event's log.`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · ${originSeg(origin, fieldSeg("amount", raw))}`,
  scaling: scalingOf(origin, sym),
  inputs: eventInputs(coords),
});

/** Third-party action: the parties behind an event the owner didn't execute.
 *  Both leaves are chain facts — the transaction envelope's `from` and the
 *  event's own party param (Supply/Borrow `user`, Repay `repayer` = msg.sender
 *  at the Pool); the "someone else" judgment is their comparison against the
 *  owner, hence chain-derived. */
export const externalActorProv = (
  args: { eventType: string; owner: string; txFrom: string; poolCaller: string },
  coords: V3Coords,
): Provenance => ({
  kind: "chain-derived",
  pclass: "emitted",
  verify: txVerify(coords),
  words: NOTES.thirdParty,
  summary: `This ${args.eventType} was made by a third party — the account that signed the transaction and the account that called the Pool are both on the chain's record, and neither is the position's owner. A routed flow keeps the owner as the signer, and a contract-owned position keeps the owner as the Pool's caller; this event has the owner as neither.`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · tx envelope from + ${args.eventType === "repay" ? "repayer" : "user"} param vs owner`,
  inputs: eventInputs(coords, [
    { label: "position owner", value: args.owner, kind: "chain", note: "whose position this event moved (onBehalfOf)" },
    {
      label: "transaction sender",
      value: args.txFrom,
      kind: "chain",
      note: "signed the transaction (tx envelope from)",
    },
    {
      label: "Pool caller",
      value: args.poolCaller,
      kind: "chain",
      note: "msg.sender at the Pool (the event's party param)",
    },
  ]),
});

/** The seized collateral on a LiquidationCall (`liquidatedCollateralAmount`). */
export const seizedCollateralProv = (
  sym: string,
  coords: V3Coords,
  raw?: string | null,
  origin?: OriginEnvelope | null,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: NOTES.seized,
  summary: `Collateral (${sym}) seized in this liquidation — the amount the Pool wrote into the liquidation's log as the collateral the liquidator took.`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · ${originSeg(origin, `LiquidationCall log · ${fieldSeg("liquidatedCollateralAmount", raw)}`)}`,
  scaling: scalingOf(origin, sym),
  inputs: eventInputs(coords),
});

/** The debt covered on a LiquidationCall (`debtToCover`). */
export const debtRepaidProv = (
  sym: string,
  coords: V3Coords,
  raw?: string | null,
  origin?: OriginEnvelope | null,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: NOTES.cleared,
  summary: `Debt (${sym}) repaid by the liquidator — the amount the Pool wrote into the liquidation's log as the debt this call cleared.`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · ${originSeg(origin, `LiquidationCall log · ${fieldSeg("debtToCover", raw)}`)}`,
  scaling: scalingOf(origin, sym),
  inputs: eventInputs(coords),
});

/** The debt written off on a DeficitCreated (`amountCreated`): the part of a
 *  liquidated account's debt the Pool burned because no collateral was left
 *  to seize for it. Not a repayment by anyone. */
export const writtenOffDebtProv = (
  sym: string,
  coords: V3Coords,
  raw?: string | null,
  origin?: OriginEnvelope | null,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: NOTES.writtenOff,
  summary: `Debt (${sym}) the Pool wrote off as bad debt — the part of this position's debt that no collateral was left to cover, as the Pool wrote it into the log. Nobody repaid it: the debt tokens were burned and the amount stands as the reserve's deficit.`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · ${originSeg(origin, `DeficitCreated log · ${fieldSeg("amountCreated", raw)}`)}`,
  scaling: scalingOf(origin, sym),
  inputs: eventInputs(coords),
});

/** `row` lists the balances either side of the transfer, as its row stores them.
 *
 *  The underlying moved by an aToken transfer between two accounts — the
 *  BalanceTransfer log's scaled value × the liquidity index the SAME log
 *  emitted (the underlying worth of the aTokens at that moment). Both leaves
 *  are params of one log; the multiplication is ours, hence chain-derived.
 *  A position move, not a supply/withdraw — custody changes hands and the
 *  value never leaves the Pool. */
export const transferDeltaProv = (sym: string, dir: "in" | "out", coords: V3Coords, row?: LaneRow): Provenance => {
  const balances = row && transferRows(row, dir);
  return {
    kind: "chain-derived",
    pclass: "emitted",
    verify: txVerify(coords),
    words: dir === "in" ? NOTES.transferIn : NOTES.transferOut,
    summary: `The ${sym} this transfer moved ${dir === "in" ? "into" : "out of"} the position — the aToken's transfer log carries a scaled figure and the reserve's liquidity index at that moment; the two multiplied, rounded down, are the ${sym} the aTokens stood for. The position changed hands between two accounts: no supply, no withdrawal, and the value never left the Pool.`,
    contract: poolOf(coords),
    via: `${captureVia(coords)} · BalanceTransfer log · value × index`,
    formula: balances?.formula ?? "scaled value × index at transfer",
    inputs: eventInputs(
      coords,
      balances?.inputs ?? [
        { label: "value", kind: "chain", pclass: "emitted", note: "BalanceTransfer `value` (scaled units)" },
        { label: "index", kind: "chain", pclass: "emitted", note: "BalanceTransfer `index` (liquidity index, ray)" },
      ],
    ),
  };
};

/** The OTHER account in an aToken transfer — the sender on an _in (the log's
 *  `from`), the recipient on an _out (the log's `to`). A counterparty of the
 *  move itself, not a verdict about who signed. When the known-infrastructure
 *  registry names the address, the receipt adds where the name comes from: the
 *  address is the log's fact, the name is Rails' claim. */
export const transferCounterpartyProv = (dir: "in" | "out", coords: V3Coords, counterparty?: string): Provenance => {
  const chainId = coords.chainId ?? MAINNET_CHAIN_ID;
  const named = counterparty ? getProtocolContract(counterparty, chainId) : undefined;
  return {
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: NOTES.transferParty,
    summary: `The ${dir === "in" ? "sending" : "receiving"} account on the other side of this transfer — the address the aToken's transfer log names as the ${dir === "in" ? "sender" : "recipient"}. It is the other side of the move; who signed the transaction is a separate question.${named ? knownContractSentence(named) : ""}`,
    contract: poolOf(coords),
    via: `${captureVia(coords)} · BalanceTransfer log · ${dir === "in" ? "from" : "to"}`,
    inputs: eventInputs(
      coords,
      named && counterparty ? counterpartyNameInputs(named, explorerUrl(chainId, "address", counterparty)) : [],
    ),
  };
};

/** The known contract that called the Pool for the wallet on a supply, borrow
 *  or repay — the log's own party param (Supply/Borrow `user`, Repay
 *  `repayer` = msg.sender at the Pool). The address is the log's fact, the
 *  name is the registry's claim (`counterpartyNameInputs`). */
export const poolCallerProv = (eventType: string, coords: V3Coords, caller: string): Provenance => {
  const chainId = coords.chainId ?? MAINNET_CHAIN_ID;
  const named = getProtocolContract(caller, chainId);
  const param = eventType === "repay" ? "repayer" : "user";
  return {
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: NOTES.poolCaller,
    summary: `The contract that called the Pool for this wallet — the address the Pool wrote into this ${eventType}'s log as \`${param}\`, the account that made the call. The position is the wallet's; who signed the transaction is a separate question.${named ? knownContractSentence(named) : ""}`,
    contract: poolOf(coords),
    via: `${captureVia(coords)} · ${eventType === "repay" ? "Repay" : eventType === "borrow" ? "Borrow" : "Supply"} log · ${param}`,
    inputs: eventInputs(coords, named ? counterpartyNameInputs(named, explorerUrl(chainId, "address", caller)) : []),
  };
};

/** What came back to the wallet on a transfer out read as a sale through a
 *  router or settlement (lib/shared/tx-legs.ts, rails-ops TO-DO-ui-jobs 438):
 *  the other leg, read from the transaction's receipt. An ERC-20 leg is its
 *  Transfer log; the chain's native coin leaves no log, and its leg is the
 *  value transfer the transaction's internal transfers list (read from the
 *  stored call tree, or Alchemy's alchemy_getAssetTransfers on the chain's
 *  transfers endpoint).
 *  The `paired` leaf states the pairing as Rails' inference. */
/** The pairing as Rails' inference, with the rulings that chose the leg
 *  (lib/shared/tx-legs.ts): the largest of several, fee legs left out, a
 *  partial fill. */
function pairedNote(sale: RouterSale, sentSymbol: string, venueName: string): string {
  const which =
    sale.legsBack > 1
      ? `the largest of the ${sale.legsBack} legs paid back to this wallet in this transaction (by USD value at the block, from Aave's oracle, where their tokens differ)`
      : "the one leg paid back to this wallet in this transaction";
  const fees =
    sale.feeLegs > 0
      ? ` ${sale.feeLegs === 1 ? "A smaller leg" : `${sale.feeLegs} smaller legs`} under 1% of it ${sale.feeLegs === 1 ? "was" : "were"} left out as ${sale.feeLegs === 1 ? "a fee" : "fees"}.`
      : "";
  const partial = sale.partial
    ? ` Some of the ${sentSymbol} came back in the same transaction; the sale is the part that went.`
    : "";
  return `Rails' inference: ${which}, in a token other than the ${sentSymbol} it sent to ${venueName}.${fees}${partial} No protocol log joins the two legs.`;
}

export const saleLegProv = (sale: RouterSale, sentSymbol: string, coords: V3Coords): Provenance => {
  const chainId = coords.chainId ?? MAINNET_CHAIN_ID;
  const { leg } = sale;
  const venue = getProtocolContract(sale.via, chainId);
  const venueName = venue?.fullName ?? venue?.name ?? "the contract";
  const native = leg.source === "trace" || leg.source === "asset-transfers";
  const txHref = coords.txHash ? explorerUrl(chainId, native ? "tx" : "tx-logs", coords.txHash) : undefined;
  const legVerify: ProvVerify | undefined = txHref
    ? native
      ? { kind: "etherscan", href: txHref, text: "Confirm in the transaction's internal transfers" }
      : { kind: "etherscan", href: txHref, text: "Confirm in the tx event logs" }
    : undefined;
  return {
    kind: "chain",
    pclass: native ? "indexed" : "emitted",
    verify: legVerify,
    words: NOTES.sale,
    summary: native
      ? `The ${leg.symbol} paid to this wallet in the same transaction. A contract that pays out ${leg.symbol} writes no log for it: the payment is a value transfer inside the transaction, which the block explorer lists among the transaction's internal transfers. Rails paired it with the ${sentSymbol} this wallet sent to ${venueName}; no protocol log joins the two legs.`
      : `The ${leg.symbol} paid to this wallet in the same transaction — the ${leg.symbol} token's transfer log names this wallet as the recipient and carries the amount. Rails paired it with the ${sentSymbol} this wallet sent to ${venueName}; no protocol log joins the two legs.`,
    contract: native
      ? { name: leg.counterparty === sale.via ? venueName : "payer", address: leg.counterparty }
      : { name: leg.symbol, address: leg.token ?? undefined },
    via: native
      ? `the transaction's internal transfers · internal transfer to this wallet · value: ${leg.raw} · ÷10^${leg.decimals}`
      : `transaction receipt · Transfer log #${leg.logIndex} · value: ${leg.raw} · ÷10^${leg.decimals}`,
    scaling: {
      raw: leg.raw,
      from: native ? "transfer" : "log",
      places: leg.decimals,
      why: `${leg.symbol} amounts have ${leg.decimals} decimal places`,
    },
    source: { block: coords.blockNumber, txHash: coords.txHash },
    inputs: eventInputs(coords, [
      {
        label: "paired",
        value: "Rails paired it",
        kind: "derived",
        pclass: "indexed",
        note: pairedNote(sale, sentSymbol, venueName),
        ...(legVerify ? { verify: legVerify } : {}),
      },
    ]),
  };
};

/** The known contract a withdrawal was paid to — the Withdraw log's `to`.
 *  The Pool burns the aTokens of the account that calls withdraw, so the
 *  position's wallet made the call and named this recipient. The address is
 *  the log's fact, the name is the registry's claim (`counterpartyNameInputs`). */
export const withdrawRecipientProv = (coords: V3Coords, recipient: string): Provenance => {
  const chainId = coords.chainId ?? MAINNET_CHAIN_ID;
  const named = getProtocolContract(recipient, chainId);
  return {
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: NOTES.paidTo,
    summary: `The contract the Pool paid this withdrawal to — the address the Pool wrote into the withdraw's log as \`to\`. The Pool burns the aTokens of the account that calls withdraw, so the wallet made the call and named this recipient.${named ? knownContractSentence(named) : ""}`,
    contract: poolOf(coords),
    via: `${captureVia(coords)} · Withdraw log · to`,
    inputs: eventInputs(coords, named ? counterpartyNameInputs(named, explorerUrl(chainId, "address", recipient)) : []),
  };
};

/** A swap leg's sign on its own axis: aTokens sent and debt repaid shrink it;
 *  aTokens received, a supply and a borrow grow it. */
export const swapLegSign = (action: AaveV3SwapLegAction, kind?: AaveV3SwapDetail["kind"]): 1 | -1 =>
  action === "transfer_out" || action === "repay" || (action === "trade" && kind === "supply_from_swap") ? -1 : 1;

/** A swap leg's figure, receipted as the index row it was: the BalanceTransfer
 *  derivation for an aToken leg, the Pool log's own amount for a Pool leg, and
 *  the Trade's `buyAmount` for a withdraw and swap's bought token. Pass `kind`
 *  on the given leg: a withdraw and swap's aTokens left the Pool. Pass `net`
 *  (swapLegNet) where a leftover nets into the leg: the figure is then the
 *  rows' difference. Pass `venue` (the swap) where its route decides the
 *  receipt: a ParaSwap withdraw and swap's aTokens went to the adapter, and what
 *  it bought is the adapter's Swapped log (server mig 254). */
export const swapLegProv = (
  sym: string,
  action: AaveV3SwapLegAction,
  coords: V3Coords,
  raw?: string | null,
  origin?: OriginEnvelope | null,
  kind?: AaveV3SwapDetail["kind"],
  net?: AaveV3SwapPoolEvent[],
  venue?: Pick<AaveV3SwapDetail, "route" | "adapter">,
): Provenance =>
  net
    ? swapNetProv(sym, action, coords, net)
    : action === "trade"
      ? kind === "supply_from_swap"
        ? swapSoldProv(sym, coords, raw)
        : venue?.route === "paraswap"
          ? swapParaswapBoughtProv(sym, coords, raw, venue.adapter)
          : swapBoughtProv(sym, coords, raw)
      : action === "transfer_out" && kind === "withdraw_and_swap"
        ? swapWithdrawnProv(sym, coords, venue?.route === "paraswap")
        : action === "transfer_in" && kind === "supply_from_swap"
          ? swapSuppliedProv(sym, coords)
          : action === "transfer_out" || action === "transfer_in"
            ? transferDeltaProv(sym, action === "transfer_in" ? "in" : "out", coords)
            : assetsDeltaProv(sym, action === "supply" ? "supply" : "debt", coords, raw, origin);

/** A leg's rows when a leftover nets into it (server mig 248), else undefined. */
export const swapLegNet = (swap: AaveV3SwapDetail, leg: "given" | "received"): AaveV3SwapPoolEvent[] | undefined =>
  swap.events?.some((e) => e.leg === leg && e.leftover) ? swap.events.filter((e) => e.leg === leg) : undefined;

const POOL_LOG: Record<AaveV3SwapPoolEvent["action"], string> = {
  transfer_out: "BalanceTransfer",
  supply: "Supply",
  borrow: "Borrow",
  repay: "Repay",
};

/** A netted leg: its own row less the leftover that returned what the swap did
 *  not use. Every operand is a log's figure; the subtraction is ours. */
const swapNetProv = (
  sym: string,
  action: AaveV3SwapLegAction,
  coords: V3Coords,
  rows: AaveV3SwapPoolEvent[],
): Provenance => {
  const borrowed = action === "borrow";
  return {
    kind: "chain-derived",
    pclass: "emitted",
    verify: txVerify(coords),
    words: borrowed ? NOTES.swapBorrowed : NOTES.swapSent,
    summary: borrowed
      ? `The ${sym} this debt swap left borrowed — the amount the Pool wrote into the borrow's log, less the ${sym} the ParaSwap adapter repaid at once out of what the swap did not use. It is the change in this position's ${sym} debt across the swap.`
      : `The ${sym} this swap took from the position — the aTokens sent to the ParaSwap adapter (the transfer log's scaled figure times the reserve's liquidity index at that moment), less the ${sym} the adapter supplied back out of what the swap did not use. It is the change in this position's supplied ${sym} across the swap.`,
    contract: poolOf(coords),
    via: `${captureVia(coords)} · ${rows.map((r) => `${POOL_LOG[r.action]} log`).join(" − ")}`,
    formula: borrowed ? "borrowed − repaid back" : "sent − supplied back",
    inputs: eventInputs(
      coords,
      rows.map((r) => ({
        label: r.leftover ? (r.action === "repay" ? "repaid back" : "supplied back") : borrowed ? "borrowed" : "sent",
        ...(r.raw ? { value: r.raw } : {}),
        kind: "chain" as const,
        pclass: "emitted" as const,
        note:
          r.action === "transfer_out"
            ? "BalanceTransfer `value` × `index` (underlying units)"
            : `${POOL_LOG[r.action]} \`amount\``,
      })),
    ),
  };
};

/** A withdraw and swap's given leg: the aTokens sent to CoW Protocol's
 *  settlement, or to ParaSwap's withdraw swap adapter (server mig 254), which
 *  withdrew the underlying in its own name and sold it. */
const swapWithdrawnProv = (sym: string, coords: V3Coords, paraswap: boolean): Provenance => ({
  kind: "chain-derived",
  pclass: "emitted",
  verify: txVerify(coords),
  words: NOTES.swapWithdrawn,
  summary: `The ${sym} this withdraw and swap took out of the position — the aToken's transfer log carries a scaled figure and the reserve's liquidity index at that moment; the two multiplied are the ${sym} the aTokens stood for. ${
    paraswap
      ? `The aTokens went to ParaSwap's withdraw swap adapter, which drew the ${sym} out of the Pool under its name and sold it through ParaSwap.`
      : `The aTokens went to CoW's settlement under the order the wallet signed, and the settlement drew the ${sym} out of the Pool under its name and sold it.`
  }`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · BalanceTransfer log · value × index`,
  formula: "scaled value × index at transfer",
  inputs: eventInputs(coords, [
    { label: "value", kind: "chain", pclass: "emitted", note: "BalanceTransfer `value` (scaled units)" },
    { label: "index", kind: "chain", pclass: "emitted", note: "BalanceTransfer `index` (liquidity index, ray)" },
  ]),
});

/** What a withdraw and swap's order bought: the Trade log's `buyAmount`. It went
 *  to the order's receiver, outside the position. */
const swapBoughtProv = (sym: string, coords: V3Coords, raw?: string | null): Provenance => {
  const named = getProtocolContract(GPV2_SETTLEMENT, coords.chainId ?? MAINNET_CHAIN_ID);
  return {
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: NOTES.swapBought,
    summary: `The ${sym} the order bought — the amount CoW's settlement wrote into its trade log as bought. It went to the order's receiver, so no balance in this position moved by it.`,
    contract: { name: named?.name ?? "GPv2Settlement", address: GPV2_SETTLEMENT },
    via: `rails-server index of GPv2Settlement Trade logs · Trade log · ${fieldSeg("buyAmount", raw)}`,
    inputs: eventInputs(coords, [
      ...(raw
        ? [
            {
              label: "buyAmount",
              value: raw,
              kind: "chain" as const,
              pclass: "emitted" as const,
              note: "Trade `buyAmount`",
            },
          ]
        : []),
    ]),
  };
};

/** What a ParaSwap withdraw and swap bought: the withdraw swap adapter's Swapped
 *  log `receivedAmount`, which the adapter sent to the caller's wallet (server mig 254). */
const swapParaswapBoughtProv = (sym: string, coords: V3Coords, raw?: string | null, adapter?: string): Provenance => {
  const named = adapter ? getProtocolContract(adapter, coords.chainId ?? MAINNET_CHAIN_ID) : undefined;
  return {
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: NOTES.swapBought,
    summary: `The ${sym} the swap bought — the amount ParaSwap's withdraw swap adapter wrote into the log it keeps as received. The adapter sent it to the wallet, so no balance in this position moved by it.`,
    contract: { name: named?.name ?? "ParaSwap adapter", address: adapter ?? "" },
    via: `rails-server index of the adapter's Swapped logs · Swapped log · ${fieldSeg("receivedAmount", raw)}`,
    inputs: eventInputs(
      coords,
      raw
        ? [
            {
              label: "receivedAmount",
              value: raw,
              kind: "chain" as const,
              pclass: "emitted" as const,
              note: "Swapped `receivedAmount`",
            },
          ]
        : [],
    ),
  };
};

/** A supply from a swap's one row: the aTokens CoW's settlement sent to
 *  the position under the order its owner signed (server mig 250). */
const swapSuppliedProv = (sym: string, coords: V3Coords): Provenance => ({
  kind: "chain-derived",
  pclass: "emitted",
  verify: txVerify(coords),
  words: NOTES.swapSupplied,
  summary: `The ${sym} this supply from a swap put into the position — the aToken's transfer log carries a scaled figure and the reserve's liquidity index at that moment; the two multiplied are the ${sym} the aTokens stood for. CoW's settlement bought the aTokens under the order the wallet signed and sent them here.`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · BalanceTransfer log · value × index`,
  formula: "scaled value × index at transfer",
  inputs: eventInputs(coords, [
    { label: "value", kind: "chain", pclass: "emitted", note: "BalanceTransfer `value` (scaled units)" },
    { label: "index", kind: "chain", pclass: "emitted", note: "BalanceTransfer `index` (liquidity index, ray)" },
  ]),
});

/** What a supply from a swap's order sold: the Trade log's `sellAmount`, which
 *  includes its `feeAmount` and left the owner's wallet, not the position
 *  (migs 250, 472). */
const swapSoldProv = (sym: string, coords: V3Coords, raw?: string | null): Provenance => {
  const named = getProtocolContract(GPV2_SETTLEMENT, coords.chainId ?? MAINNET_CHAIN_ID);
  return {
    kind: "chain-derived",
    pclass: "emitted",
    verify: txVerify(coords),
    words: NOTES.swapSold,
    summary: `The ${sym} the order sold — the amount CoW's settlement wrote into its trade log as sold, which includes CoW's fee. It came out of the wallet, so no balance in this position moved by it.`,
    contract: { name: named?.name ?? "GPv2Settlement", address: GPV2_SETTLEMENT },
    via: `rails-server index of GPv2Settlement Trade logs · Trade log · sellAmount${raw ? ` = ${raw}` : ""}`,
    formula: "sellAmount (feeAmount inside it)",
    inputs: eventInputs(
      coords,
      raw
        ? [
            {
              label: "sold",
              value: raw,
              kind: "chain" as const,
              pclass: "emitted" as const,
              note: "Trade `sellAmount`, the fee included",
            },
          ]
        : [],
    ),
  };
};

/** Who owned a swap's Trade, and how its amounts bound the position's legs, per
 *  kind (server migs 243, 245). */
const SWAP_OWNER: Record<AaveV3SwapDetail["kind"], string> = {
  collateral_swap:
    "the owner is a one-order contract created for the order, which took this position's aTokens and supplied what it bought back to the position",
  debt_swap:
    "the owner is a one-order contract created for the order, which borrowed on this position's behalf and repaid its other debt with what it bought",
  repay_with_collateral:
    "the owner is a one-order contract created for the order, which took this position's aTokens and repaid its debt with what it bought",
  withdraw_and_swap: "the owner is this position's wallet, which signed the order",
  supply_from_swap: "the owner is this position's wallet, which signed the order",
};
const swapAmountRule = (swap: AaveV3SwapDetail): string =>
  swap.kind === "debt_swap"
    ? `the Trade sold no more than the position borrowed and bought no less than it repaid, each to within 2 wei${swap.exact ? " (here, both to the wei)" : ""}`
    : swap.kind === "repay_with_collateral"
      ? `the Trade sold no more than the aTokens the position gave and bought no less than it repaid, each to within 2 wei${swap.exact ? " (here, both to the wei)" : ""}`
      : swap.kind === "withdraw_and_swap"
        ? `the aTokens the position gave equal the Trade's sell amount to within 2 wei${swap.exact ? " (here, to the wei)" : ""}, and the Trade bought a token that is no Aave aToken`
        : swap.kind === "supply_from_swap"
          ? `the aTokens the position received equal the Trade's buy amount to within 2 wei${swap.exact ? " (here, to the wei)" : ""}, and the Trade sold a token that is no Aave aToken`
          : `each leg equals the Trade to within 2 wei${swap.exact ? " (here, to the wei)" : ""}`;

/** GPv2Settlement, whose Trade log pairs a CoW position swap's two legs. */
export const GPV2_SETTLEMENT = "0x9008d19f58aabd9ed0d60971565aa8510560ab41";

/** The party a swap's venue chip names: CoW's settlement, or on the
 *  ParaSwap route the adapter that made the legs, read as "ParaSwap". */
export const swapVenueParty = (
  swap: AaveV3SwapDetail,
  chainId: ChainId,
): { address: string; name: string; protocolIcon?: string; protocolGlyph?: string } => {
  if (swap.route === "paraswap" && swap.adapter)
    return { address: swap.adapter, name: "ParaSwap", protocolIcon: "paraswap" };
  return cowVenueParty(chainId);
};

/** CoW's settlement as a swap's venue party ("via CoW"): the Aave V3 and V4 swap cards' chip. */
export const cowVenueParty = (
  chainId: ChainId,
): { address: string; name: string; protocolIcon?: string; protocolGlyph?: string } => {
  const named = getProtocolContract(GPV2_SETTLEMENT, chainId);
  return {
    address: GPV2_SETTLEMENT,
    name: named?.name ?? "CoW",
    protocolIcon: named?.protocolIcon,
    protocolGlyph: named?.protocolGlyph ?? "cow",
  };
};

/** What a ParaSwap adapter did for the position, per kind (server mig 248). */
const PARASWAP_SHAPE: Record<AaveV3SwapDetail["kind"], string> = {
  collateral_swap: "it took this position's aTokens in one reserve and supplied another reserve back to it",
  debt_swap: "it borrowed one reserve on this position's behalf and repaid the position's debt in another",
  repay_with_collateral: "it took this position's aTokens in one reserve and repaid the position's debt in another",
  withdraw_and_swap: "it took this position's aTokens",
  supply_from_swap: "it put aTokens into this position",
};
const PARASWAP_LEFTOVER: Partial<Record<AaveV3SwapDetail["kind"], string>> = {
  debt_swap:
    "What the swap did not use, it repaid at once in the borrowed reserve; the card nets that repay into the borrow.",
  repay_with_collateral:
    "What the swap did not use, it supplied back in the same reserve; the card nets that supply into the aTokens sent.",
};

/** A ParaSwap swap's venue: the adapter that made both legs' Pool calls, which
 *  emits no trade log, so its identity is the pairing (server mig 248). */
const paraswapVenueProv = (coords: V3Coords, swap: AaveV3SwapDetail, adapter: string): Provenance => {
  const chainId = coords.chainId ?? MAINNET_CHAIN_ID;
  const named = getProtocolContract(adapter, chainId);
  const nameInput = named ? counterpartyNameInputs(named, explorerUrl(chainId, "address", adapter)) : [];
  // The withdraw swap adapter does emit a log: its row pairs to that (mig 254).
  if (swap.kind === "withdraw_and_swap")
    return {
      kind: "chain",
      pclass: "emitted",
      verify: txVerify(coords),
      words: NOTES.swapVenue,
      summary: `The ParaSwap adapter that carried this swap — the adapter's log names the token it swapped, the token it bought and both amounts, and this position's row is paired to that log: the aTokens the wallet sent the adapter are the token the log names as swapped, and match the amount it names to within two wei${swap.exact ? " (here, to the wei)" : ""}, in the same transaction. A shared transaction alone does not make the pairing.`,
      contract: { name: named?.name ?? "ParaSwap adapter", address: adapter },
      via: "rails-server index of the adapter's Swapped logs · paired to the position's row by transaction, token and amount",
      inputs: eventInputs(coords, nameInput),
    };
  const leftover = swap.events?.some((e) => e.leftover) ? PARASWAP_LEFTOVER[swap.kind] : undefined;
  return {
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: NOTES.swapAdapter,
    summary: `The ParaSwap adapter that carried this swap — the adapter writes no trade log, so this position's rows are paired by what the adapter did: ${PARASWAP_SHAPE[swap.kind]}, for the wallet in one transaction, and made no other call for it there.${leftover ? ` ${leftover}` : ""} A shared transaction alone does not make the pairing.`,
    contract: { name: named?.name ?? "ParaSwap adapter", address: adapter },
    via: `${captureVia(coords)} · paired by the adapter that made every leg's call`,
    inputs: eventInputs(coords, named ? counterpartyNameInputs(named, explorerUrl(chainId, "address", adapter)) : []),
  };
};

/** The venue of a position swap — the settlement whose Trade log pairs the two
 *  position rows (server migs 243, 245), or the ParaSwap adapter that made them
 *  (mig 248). The per-order adapter contract that owns the Trade on the CoW
 *  adapter route is described, never named. */
export const swapVenueProv = (coords: V3Coords, swap: AaveV3SwapDetail): Provenance => {
  if (swap.route === "paraswap" && swap.adapter) return paraswapVenueProv(coords, swap, swap.adapter);
  return cowVenueProv(coords, {
    rows: swap.kind === "withdraw_and_swap" || swap.kind === "supply_from_swap" ? "row is" : "two rows are",
    owner:
      swap.route === "cow_adapter"
        ? SWAP_OWNER[swap.kind]
        : "the owner is this position's wallet, which signed the order",
    amounts: swapAmountRule(swap),
    orderUid: swap.orderUid,
    sellAmount: swap.raw.tradeSellAmount,
    buyAmount: swap.raw.tradeBuyAmount,
  });
};

/** The "via CoW" chip's receipt, for any family's swap paired to a CoW Trade log: the log names the order's owner,
 *  the tokens and both amounts, and the position's rows are paired to it by `owner` and `amounts`. */
export const cowVenueProv = (
  coords: V3Coords,
  pairing: {
    /** "row is" or "two rows are". */
    rows: string;
    /** Who the Trade's owner is, as a clause ("the owner is …"). */
    owner: string;
    /** How the legs' amounts match the Trade's, as a clause. */
    amounts: string;
    orderUid?: string;
    /** The Trade's owner, where the card states it as a leaf (an order's one-order contract is never the chip). */
    ownerAddress?: string;
    sellAmount?: string;
    buyAmount?: string;
  },
): Provenance => {
  const chainId = coords.chainId ?? MAINNET_CHAIN_ID;
  const named = getProtocolContract(GPV2_SETTLEMENT, chainId);
  const trade = (label: string, value: string | undefined, param: string): ProvInput[] =>
    value ? [{ label, value, kind: "chain", pclass: "emitted", note: `Trade \`${param}\`` }] : [];
  return {
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: NOTES.swapVenue,
    summary: `The CoW settlement that carried this swap — the settlement's trade log names the order's owner, the tokens sold and bought and both amounts, and this position's ${pairing.rows} paired to that log: ${pairing.owner}, and ${pairing.amounts}. A shared transaction alone does not make the pairing.`,
    contract: { name: named?.name ?? "GPv2Settlement", address: GPV2_SETTLEMENT },
    via: "rails-server index of GPv2Settlement Trade logs · paired to the position's rows by owner, tokens and amounts",
    inputs: eventInputs(coords, [
      ...trade("orderUid", pairing.orderUid, "orderUid"),
      ...trade("order owner", pairing.ownerAddress, "owner"),
      ...trade("sellAmount", pairing.sellAmount, "sellAmount"),
      ...trade("buyAmount", pairing.buyAmount, "buyAmount"),
      ...(named ? counterpartyNameInputs(named, explorerUrl(chainId, "address", GPV2_SETTLEMENT)) : []),
    ]),
  };
};

/** The sentence a receipt's summary adds for a named contract: growthepie's
 *  owner where it labels one, the verified source behind it. */
export const knownContractSentence = (named: ProtocolContract): string =>
  ` Rails names the address ${named.fullName ?? named.name}${named.growthepie?.owner ? `, which growthepie labels ${named.growthepie.owner}` : ""}: its verified contract source is \`${named.contractName}\`, ${named.role}.`;

/** The receipt leaves for a registry name, in the order the registry consults
 *  its sources (its header): growthepie's label where it has one, credited as
 *  CC BY 4.0 asks, then the name from Rails' registry with the explorer's
 *  verified-source page as the reader's check. */
export const counterpartyNameInputs = (named: ProtocolContract, addressHref: string): ProvInput[] => [
  ...(named.growthepie
    ? [
        {
          label: "label",
          value: [named.growthepie.owner, named.growthepie.contractName && `\`${named.growthepie.contractName}\``]
            .filter(Boolean)
            .join(" · "),
          kind: "offchain" as const,
          pclass: "offchain" as const,
          note: `growthepie's contract labels (CC BY 4.0) · read ${GROWTHEPIE_READ}`,
          verify: { kind: "link" as const, ...GROWTHEPIE_ATTRIBUTION },
        },
      ]
    : []),
  {
    label: "name",
    value: named.entryName ?? named.name,
    kind: "offchain",
    pclass: "offchain",
    note: `Rails' registry of known contracts · verified source \`${named.contractName}\``,
    verify: { kind: "etherscan", href: `${addressHref}#code`, text: "Confirm the verified contract source" },
  },
  ...(named.brandSource
    ? [
        {
          label: "owner",
          value: named.name,
          kind: "offchain" as const,
          pclass: "offchain" as const,
          note: `The product the contract belongs to, from ${named.brandSource}`,
        },
      ]
    : []),
];

/** Supplied balance of a reserve AFTER this event = Σ supply/withdraw/transfer/seizure deltas.
 *  `raw` is the MV's integer-valued running sum (ctx.raw.supplyAfter). */
export const supplyAfterProv = (sym: string, coords: V3Coords, raw?: string | null): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  words: principalNote("supply", "after"),
  summary: `Supplied ${sym} after this event — the running total of what this position's events moved on this reserve, in log order up to this one: a supply or an aToken transfer in adds, a withdrawal or a transfer out subtracts, and a liquidation subtracts the collateral it seized, unless the liquidator took the aTokens, where the transfer out carries it. The total is held at zero if it would go below. It counts the amounts the logs carry, so the interest the aToken earns on top is missing from it, and a repayment made with aTokens does not come off it.`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · Σ ±amount across Supply/Withdraw/BalanceTransfer/LiquidationCall logs${raw ? ` = ${raw}` : ""}`,
  inputs: eventInputs(coords),
});

/** Borrowed balance of a reserve AFTER this event = Σ (borrow − repay −
 *  liquidation cover − bad debt written off) deltas, floored at zero. */
export const debtAfterProv = (sym: string, coords: V3Coords, raw?: string | null): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  words: principalNote("debt", "after"),
  summary: `Borrowed ${sym} after this event — the running total of what this position's events moved on this reserve's debt, in log order up to this one: a draw adds, and a repayment, the debt a liquidation covered and the debt the Pool wrote off subtract. The total is held at zero if it would go below. It counts the amounts the logs carry, so the interest charged since each draw is missing from it.`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · Σ ±amount across Borrow/Repay/LiquidationCall/DeficitCreated logs${raw ? ` = ${raw}` : ""}`,
  inputs: eventInputs(coords),
});

/** Supplied balance of a reserve BEFORE this event = supply after − the moved
 *  amount. Arithmetic over two on-chain figures (the replayed after and the
 *  logged amount) — every leaf is on-chain, so it is chain-derived and stays in
 *  the chain-state view. The `indexed` pclass still marks it a Rails replay. */
export const supplyBeforeProv = (sym: string, coords: V3Coords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: principalNote("supply", "before"),
  summary: `Supplied ${sym} before this event — the balance after this event, less what this event moved on this side: the amount its log carries, or on a liquidation the collateral it seized. Same basis as the after-balance: the amounts the logs carry, without the interest the aToken earns on top.`,
  contract: poolOf(coords),
  via: "supply after − amount",
  formula: "after − change",
  // Operand rows: the driver (reconstructTransition) fills the values it
  // actually subtracted; the vocabulary owns the labels + grain.
  inputs: eventInputs(coords, [
    { label: "after", kind: "chain", pclass: "indexed", note: `replayed supplied ${sym} after this event` },
    { label: "change", kind: "chain", pclass: "emitted", note: "the amount this event's log carries (signed)" },
  ]),
});

/** Borrowed PRINCIPAL of a reserve BEFORE this event = debt after − the moved
 *  amount. Every leaf on-chain, so chain-derived; principal basis. */
export const debtBeforeProv = (sym: string, coords: V3Coords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: principalNote("debt", "before"),
  summary: `Borrowed ${sym} before this event — the debt after this event, less what this event moved on the debt side: the amount its log carries, or on a liquidation the debt it covered. Same basis as the after-balance: the amounts the logs carry, without the interest charged since each draw.`,
  contract: poolOf(coords),
  via: "debt after − amount",
  formula: "after − change",
  inputs: eventInputs(coords, [
    { label: "after", kind: "chain", pclass: "indexed", note: `replayed borrowed ${sym} principal after this event` },
    { label: "change", kind: "chain", pclass: "emitted", note: "the amount this event's log carries (signed)" },
  ]),
});

/** An asset's USD price AT THIS EVENT'S BLOCK — the market's own IAaveOracle
 *  read at the block by the oracle-price filler (archive `getAssetPrice`,
 *  8-dec USD) and captured into the index. A chain read pinned to the event's
 *  block: the same figure the Pool itself was pricing with when it validated
 *  the operation — not a market feed, and not today's price. */
export const atBlockPriceProv = (sym: string, coords: V3Coords, priceUsd: number): Provenance => ({
  kind: "chain",
  pclass: "oracle",
  words: NOTES.price,
  summary: `${sym} priced in US dollars at this event's block — the price the Pool's oracle answered with when it was asked at this exact block, which is the price the Pool was pricing collateral and liquidations with here. Each Pool keeps a separate oracle, resolved from that Pool's addresses provider, so two Pools can differ on the same token at the same block. The oracle gives the price in US dollars with 8 decimal places.`,
  contract: { name: "Aave V3 market oracle (IAaveOracle)" },
  via: `${captureVia(coords)} · IAaveOracle getAssetPrice at the event's block = $${priceUsd}`,
  inputs: eventInputs(coords),
});

/** The touched reserve's after-balance valued at the block's own oracle price
 *  — the replayed after-balance × the captured at-block price. Both operands
 *  on-chain (a truth-preserving sum of logged amounts, a pinned oracle read),
 *  so the product is chain-derived. The debt side is PRINCIPAL, the same basis
 *  as the balance it prices (interest since each draw is a derived layer). */
export const snapshotUsdProv = (
  sym: string,
  side: "supply" | "debt",
  coords: V3Coords,
  vals: { amount: string; priceUsd: number },
): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  verify: txVerify(coords),
  words: NOTES.heldUsd,
  summary: `The ${side === "supply" ? "supplied" : "borrowed"} ${sym} balance after this event, in US dollars — the running balance times the price the Pool's oracle answered with at this event's block. It is what the balance was worth at that moment, at the price the Pool was reading.${side === "debt" ? " Both figures are on the same basis: the amounts the logs carry, without the interest charged since each draw." : ""}`,
  contract: poolOf(coords),
  via: "after-balance × oracle price at the event's block",
  formula: "after × price at block",
  inputs: eventInputs(coords, [
    {
      label: "after",
      value: `${vals.amount} ${sym}`,
      kind: "chain",
      pclass: "indexed",
      note: `replayed ${side === "supply" ? "supplied" : "borrowed"} ${sym}${side === "debt" ? " principal" : ""} after this event`,
    },
    {
      label: "price at block",
      value: `$${vals.priceUsd}`,
      kind: "chain",
      pclass: "oracle",
      note: "IAaveOracle getAssetPrice at the event's block",
    },
  ]),
});

/** One liquidation leg valued at the block's own oracle price — the emitted
 *  amount × the captured at-block price. Both legs on-chain (an emitted log
 *  field, a pinned oracle read), so the product is chain-derived. */
export const liqLegUsdProv = (
  leg: "seized collateral" | "cleared debt",
  sym: string,
  coords: V3Coords,
  vals: { amount: string; priceUsd: number },
): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  verify: txVerify(coords),
  words: NOTES.heldUsd,
  summary: `The ${leg} (${sym}) in US dollars — the amount the liquidation's log carries for this leg, times the price the Pool's oracle answered with at this event's block. It is what the leg was worth when the liquidation ran, at the price the Pool was reading.`,
  contract: poolOf(coords),
  via: "emitted amount × oracle price at the event's block",
  formula: "amount × price at block",
  inputs: eventInputs(coords, [
    {
      label: "amount",
      value: vals.amount,
      kind: "chain",
      pclass: "emitted",
      note: `LiquidationCall ${leg === "seized collateral" ? "liquidatedCollateralAmount" : "debtToCover"} (${sym})`,
    },
    {
      label: "price at block",
      value: `$${vals.priceUsd}`,
      kind: "chain",
      pclass: "oracle",
      note: "IAaveOracle getAssetPrice at the event's block",
    },
  ]),
});

/** The liquidator's realized premium — seized-leg value over cleared-leg value,
 *  both at the block's own oracle prices. Pure arithmetic over two
 *  chain-derived figures. This is the liquidation bonus as this call actually
 *  realized it, not the market's configured bonus parameter. */
export const liqPremiumProv = (coords: V3Coords, vals: { seizedUsd: string; clearedUsd: string }): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  verify: txVerify(coords),
  words: NOTES.premium,
  summary: `The premium the liquidator took — what the seized collateral was worth less what the cleared debt was worth, as a share of the debt cleared, both at the prices the Pool's oracle gave at this block. Aave sets a bonus per reserve to make liquidating worth doing; this is what the bonus came to on this call.`,
  via: "(seized value − cleared value) ÷ cleared value, both at the block's oracle prices",
  formula: "seized ÷ cleared − 1",
  inputs: eventInputs(coords, [
    {
      label: "seized value",
      value: vals.seizedUsd,
      kind: "chain-derived",
      pclass: "oracle",
      note: "seized collateral × oracle price at block",
    },
    {
      label: "cleared value",
      value: vals.clearedUsd,
      kind: "chain-derived",
      pclass: "oracle",
      note: "cleared debt × oracle price at block",
    },
  ]),
});

/** The Pool's own liquidation bonus for the seized reserve, read from the
 *  reserve's configuration word at the event's block — the constant the
 *  contract computed this seizure with, rendered under the realized premium
 *  as its reference. Where the protocol keeps a share of the bonus, the
 *  liquidator's realized premium is the bonus less that share. */
export const liqBonusRefProv = (coords: V3Coords, vals: { bonusBps: number; protocolFeeBps: number }): Provenance => ({
  kind: "chain",
  pclass: "state",
  words: vals.protocolFeeBps > 0 ? NOTES.bonusSetShared : NOTES.bonusSet,
  summary: `The liquidation bonus on the seized reserve — the extra collateral a liquidator gets over the debt they repay, as the Pool's configuration set it at this event's block, and the figure the Pool sizes the seizure with. The configuration stores it as 10000 plus the bonus in hundredths of a percent, so ${vals.bonusBps} is a bonus of ${((vals.bonusBps - 10000) / 100).toFixed(2).replace(/\.?0+$/, "")}%.${vals.protocolFeeBps > 0 ? ` The treasury keeps ${vals.protocolFeeBps / 100}% of the bonus part, so the liquidator is left with the rest.` : " This reserve charges no protocol fee, so the liquidator keeps the whole bonus."}`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · Pool getConfiguration at the event's block · bits 32-47 (liquidationBonus) = ${vals.bonusBps}${vals.protocolFeeBps > 0 ? ` · bits 152-167 (liquidationProtocolFee) = ${vals.protocolFeeBps}` : ""}`,
  inputs: eventInputs(coords),
});

// ── Position state around the event's transaction (rails-ops TO-DO-ui-jobs §19) ──
// The Ethereum explorer's open card reads the account as it stood immediately
// before and once the event's transaction had run: exact balances from the
// scaled-delta reduction (decision 0008), collateral switches and eMode from the
// Pool's own events, prices and settings read from the chain at the block, and
// Aave's own account arithmetic over them. Base and Seamless keep the principal
// replay above.

const SIDE_TOKEN = { supply: "aToken", debt: "variableDebtToken" } as const;
const SIDE_INDEX = { supply: "liquidity index", debt: "variable borrow index" } as const;
/** What the scaled-balance reduction counts on each side, as the reducer does
 *  it: every flow divided by the reserve's index as it stood at that flow, and
 *  the two care points the arithmetic turns on — a seizure the liquidator took
 *  as aTokens is carried by the transfer, and a bad-debt write-off settles the
 *  reserve's debt to zero instead of subtracting an amount. */
const SCALED_ROSTER = {
  supply:
    "Every supply, withdrawal, aToken transfer and repayment made with aTokens is first divided by the index as it stood at that moment, and so is the collateral a liquidation seized, unless the liquidator took the aTokens, where the transfer carries it.",
  debt: "Every draw, repayment and liquidation cover is first divided by the index as it stood at that moment; a debt the Pool writes off as bad settles the reserve's debt to zero.",
} as const;
const ACCOUNT_RULE = "Aave's own account arithmetic (GenericLogic.calculateUserAccountData)";
const upTo = (when: "before" | "after"): string => (when === "before" ? "before" : "up to and including");
const orderCut = (when: "before" | "after"): string => (when === "before" ? "<" : "≤");

/** The Base lane's version of a position-state receipt (coords.stateRead):
 *  the same figure, read from the chain at the end of block N−1 (before) or N
 *  (after) instead of reduced from the index. */
function atBlockLane(
  coords: V3Coords,
  when: "before" | "after",
  read: string,
  leg: { raw: string; scaled: string; index: string; decimals: number } | null,
  prov: Provenance,
): Provenance {
  if (coords.stateRead !== "chain-at-block") return prov;
  const n = coords.blockNumber;
  const at = n == null ? "the event's block" : `block ${when === "before" ? n - 1 : n}`;
  const base = { ...prov, kind: "chain" as const, pclass: "state" as const };
  if (!leg)
    return {
      ...base,
      via: `${read}, read at the end of ${at}${when === "before" ? ", the block before this event's" : ""}`,
    };
  return {
    ...base,
    summary: `${prov.summary.split(" — ")[0]} — the scaled balance at the end of ${at}, times the reserve's index at this event's block, so the figures before and after stand at one index and their difference is this transaction's. Interest to this moment is inside the figure.`,
    via: `${read}; scaled balance read at the end of ${at} = ${leg.scaled} · index = ${leg.index} · ÷10^${leg.decimals} = ${leg.raw}`,
    formula: "scaled × index",
    inputs: eventInputs(coords, [
      {
        label: "scaled",
        value: leg.scaled,
        kind: "chain",
        pclass: "state",
        note: `scaledBalanceOf at the end of ${at}`,
      },
      {
        label: "index",
        value: leg.index,
        kind: "chain",
        pclass: "state",
        note: "the reserve's normalized index at this event's block",
      },
    ]),
  };
}

/** The inputs one exact balance is built from. */
export interface V3ExactLeg {
  /** The balance itself, raw underlying units. */
  raw: string;
  scaled: string;
  index: string;
  rduBlock: number;
  rduTxHash: string;
  rduTimestamp: number;
  rate: string;
  blockTimestamp: number;
  decimals: number;
}

/** A reserve balance around this event's transaction — the position's scaled
 *  balance × the reserve index accrued to the block's timestamp. Every leg is a
 *  chain event or Aave's own index formula, so chain-derived; the sum is Rails'
 *  own reduction, hence `indexed`. */
export const exactBalanceProv = (
  sym: string,
  side: "supply" | "debt",
  when: "before" | "after",
  coords: V3Coords,
  leg: V3ExactLeg,
): Provenance =>
  atBlockLane(
    coords,
    when,
    `${SIDE_TOKEN[side]} scaledBalanceOf × Pool ${side === "supply" ? "getReserveNormalizedIncome" : "getReserveNormalizedVariableDebt"} at block ${coords.blockNumber ?? "of the event"}`,
    leg,
    {
      kind: "chain-derived",
      pclass: "indexed",
      verify: txVerify(coords),
      words: balanceNote(side, when, "transaction"),
      summary: `${side === "supply" ? "Supplied" : "Borrowed"} ${sym} ${when} this transaction — the position's scaled balance ${upTo(when)} this transaction, times the reserve's ${SIDE_INDEX[side]} carried forward to this block's timestamp. ${SCALED_ROSTER[side]} The interest to this moment is inside the figure: it is the balance the ${SIDE_TOKEN[side]} reported then.${when === "after" ? " Every event in the same transaction shares it." : ""}`,
      contract: poolOf(coords),
      via: `${V3_INDEX_VIA} · Σ scaled deltas ${orderCut(when)} (block, tx index) × ${SIDE_INDEX[side]} accrued · ÷10^${leg.decimals} = ${leg.raw}`,
      formula: "scaled × index accrued to block time",
      inputs: eventInputs(coords, [
        {
          label: "scaled",
          value: leg.scaled,
          kind: "chain-derived",
          pclass: "indexed",
          note: `Σ the position's scaled ${SIDE_TOKEN[side]} changes ${upTo(when)} this transaction, ordered by block and transaction index`,
        },
        {
          label: "index accrued to block time",
          value: leg.index,
          kind: "chain-derived",
          pclass: "emitted",
          note: `ReserveDataUpdated ${side === "supply" ? "liquidityIndex" : "variableBorrowIndex"} at block ${leg.rduBlock}, ${side === "supply" ? "linearly" : "compounded"} over ${Math.max(0, leg.blockTimestamp - leg.rduTimestamp)}s at rate ${leg.rate} (ray)`,
        },
        {
          label: "index update",
          value: leg.rduTxHash,
          kind: "chain",
          pclass: "emitted",
          note: `the reserve's ReserveDataUpdated log at block ${leg.rduBlock}`,
        },
      ]),
    },
  );

/** The change in one balance across this event's transaction — after − before,
 *  both exact at the same block's index. */
export const exactBalanceChangeProv = (
  sym: string,
  side: "supply" | "debt",
  coords: V3Coords,
  vals: { before: string; after: string },
): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: NOTES.acrossTransaction,
  summary: `Change in ${side === "supply" ? "supplied" : "borrowed"} ${sym} across this transaction — the balance once the transaction had run, less the balance immediately before it, both at this block's index. It parts from the amount the event's log carries where the transaction moved this reserve more than once, or by the few wei the Pool's rounding leaves.`,
  contract: poolOf(coords),
  via: "exact after − exact before",
  formula: "after − before",
  inputs: eventInputs(coords, [
    { label: "after", value: vals.after, kind: "chain-derived", pclass: "indexed", note: "exact balance after" },
    { label: "before", value: vals.before, kind: "chain-derived", pclass: "indexed", note: "exact balance before" },
  ]),
});

/** One exact balance valued at the market oracle's price read at the block. */
export const positionUsdProv = (
  sym: string,
  side: "supply" | "debt",
  when: "before" | "after",
  coords: V3Coords,
  vals: { amount: string; priceUsd: string; readBlock: number | null },
): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  verify: txVerify(coords),
  words: NOTES.heldUsd,
  summary: `${side === "supply" ? "Supplied" : "Borrowed"} ${sym} ${when} this transaction, in US dollars — the balance times the ${sym} price the Pool's oracle answered with at this event's block. It is what the balance was worth at that moment, at the price the Pool was reading. The oracle gives the price in US dollars with 8 decimal places.`,
  contract: poolOf(coords),
  via: `exact balance × IAaveOracle getAssetPrice read at block ${vals.readBlock ?? coords.blockNumber ?? "of the event"}`,
  formula: `${when} × price at block`,
  inputs: eventInputs(coords, [
    {
      label: when,
      value: `${vals.amount} ${sym}`,
      kind: "chain-derived",
      pclass: "indexed",
      note: `exact ${side === "supply" ? "supplied" : "borrowed"} ${sym} ${when} this transaction`,
    },
    {
      label: "price at block",
      value: `$${vals.priceUsd}`,
      kind: "chain",
      pclass: "oracle",
      note: "IAaveOracle getAssetPrice (8-decimal USD), read at the event's block",
    },
  ]),
});

/** Whether a reserve counted as collateral — the Pool's own collateral switch
 *  events for this position and reserve. */
export const collateralFlagProv = (sym: string, when: "before" | "after", on: boolean, coords: V3Coords): Provenance =>
  atBlockLane(coords, when, "Pool getUserConfiguration, bit 2 × reserve id + 1", null, {
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: ACCOUNT.collateralSwitch,
    summary: `${sym} as collateral ${when} this transaction — ${on ? "on" : "off"}, the way the position's collateral switch for this reserve stood ${upTo(when)} this transaction. A reserve counts toward borrowing power and the health factor only while its switch is on.`,
    contract: poolOf(coords),
    via: `${V3_INDEX_VIA} · last ReserveUsedAsCollateralEnabled / ReserveUsedAsCollateralDisabled log ${orderCut(when)} (block, tx index)`,
    inputs: eventInputs(coords),
  });

/** The position's eMode category — its own UserEModeSet events; the category's
 *  label is read from the Pool at the block. */
export const emodeCategoryProv = (
  when: "before" | "after",
  vals: { id: number; name: string; generation: "bitmap" | "legacy" | null },
  coords: V3Coords,
): Provenance =>
  atBlockLane(coords, when, "Pool getUserEMode", null, {
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: inModeTerm(ACCOUNT.efficiencyMode, aaveFamilyTermsOfPool(coords.pool).emode),
    summary: `${aaveFamilyTermsOfPool(coords.pool).emode} ${when} this transaction — ${vals.id === 0 ? "no category" : vals.name}: the ${aaveFamilyTermsOfPool(coords.pool).emode} category the position had chosen ${upTo(when)} this transaction. A reserve in the category is borrowed against at the category's loan-to-value and liquidation threshold, in place of the ones set on the reserve.`,
    contract: poolOf(coords),
    via: `${V3_INDEX_VIA} · last UserEModeSet log ${orderCut(when)} (block, tx index)${vals.id === 0 ? "" : ` · label: Pool ${vals.generation === "legacy" ? "getEModeCategoryData" : "getEModeCategoryLabel"} read at the block`}`,
    inputs: eventInputs(coords, [
      {
        label: "categoryId",
        value: String(vals.id),
        kind: "chain",
        pclass: "emitted",
        note: "UserEModeSet `categoryId`",
      },
      ...(vals.id === 0
        ? []
        : [
            {
              label: "label",
              value: vals.name,
              kind: "chain" as const,
              pclass: "state" as const,
              note: "the category's label, read from the Pool at the block",
            },
          ]),
    ]),
  });

/** The account's total collateral or total debt in USD — Aave's own sum over
 *  the exact balances, the switches and the prices and settings at the block. */
export const accountTotalProv = (
  what: "collateral" | "debt",
  when: "before" | "after",
  coords: V3Coords,
  vals: { base: string; poolRevision: number | null },
): Provenance =>
  atBlockLane(
    coords,
    when,
    `Pool getUserAccountData ${what === "collateral" ? "totalCollateralBase" : "totalDebtBase"}`,
    null,
    {
      kind: "chain-derived",
      pclass: "oracle",
      words:
        what === "debt"
          ? ACCOUNT.debtTotal
          : vals.poolRevision != null && vals.poolRevision < 10
            ? ACCOUNT.collateralTotalCounted
            : ACCOUNT.collateralTotal,
      summary: `Total ${what} ${when} this transaction — ${
        what === "collateral"
          ? `every reserve the position has a balance in and its collateral switch on, valued at the oracle's price at this block and added up in US dollars${vals.poolRevision != null && vals.poolRevision < 10 ? ", leaving out a reserve whose liquidation threshold is zero" : ""}`
          : "every borrowed balance valued at the oracle's price at this block and added up in US dollars; variable-rate debt only, because the Pool's stable-rate debt is not modelled here"
      }, the way ${ACCOUNT_RULE} adds it. The total is carried in US dollars with 8 decimal places.`,
      contract: poolOf(coords),
      via: `Σ exact balance × price ÷ 10^decimals over the position's reserves${vals.poolRevision != null ? `, Pool revision ${vals.poolRevision}` : ""} = ${vals.base} (8-decimal USD)`,
      formula: what === "collateral" ? "Σ collateral × price" : "Σ debt × price",
      inputs: eventInputs(coords, [
        {
          label: what === "collateral" ? "collateral balances" : "debt balances",
          kind: "chain-derived",
          pclass: "indexed",
          note: "exact balances, scaled × index",
        },
        { label: "prices", kind: "chain", pclass: "oracle", note: "IAaveOracle getAssetPrice read at the block" },
        ...(what === "collateral"
          ? [
              {
                label: "collateral switches",
                kind: "chain" as const,
                pclass: "emitted" as const,
                note: "the position's collateral switch events",
              },
              {
                label: "liquidation thresholds",
                kind: "chain" as const,
                pclass: "state" as const,
                note: `each reserve's configuration, or its ${aaveFamilyTermsOfPool(coords.pool).emode} category's, read at the block`,
              },
            ]
          : []),
      ]),
    },
  );

/** The account's loan-to-value as it stands: total debt ÷ total collateral. */
export const currentLtvProv = (
  when: "before" | "after",
  coords: V3Coords,
  vals: { debtUsd: number; collateralUsd: number },
): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  words: ACCOUNT.ltv,
  summary: `Current loan to value ${when} this transaction — the total debt divided by the total collateral, both in US dollars at the block's oracle prices (${numberText(vals.debtUsd, { maximumFractionDigits: 2 })} ÷ ${numberText(vals.collateralUsd, { maximumFractionDigits: 2 })}). The account can borrow until it reaches the weighted max LTV.`,
  contract: poolOf(coords),
  via: "total debt ÷ total collateral, the position's figures above",
  formula: "debt ÷ collateral",
  inputs: eventInputs(coords, [
    {
      label: "debt",
      value: `$${numberText(vals.debtUsd, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      kind: "chain-derived",
      pclass: "oracle",
    },
    {
      label: "collateral",
      value: `$${numberText(vals.collateralUsd, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      kind: "chain-derived",
      pclass: "oracle",
    },
  ]),
});

/** What the account could still borrow once the transaction had run: the
 *  weighted max LTV × the total collateral − the total debt, floored at zero. */
export const borrowableProv = (
  coords: V3Coords,
  vals: { ltvBps: number; collateralUsd: number; debtUsd: number; resultUsd: number },
): Provenance => {
  const usd = (n: number) => `$${numberText(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ACCOUNT.borrowable,
    summary: `Still borrowable after this transaction — the weighted max LTV times the total collateral, less the total debt, and zero where the debt is already past that line. It is the Pool's availableBorrowsBase arithmetic over the account figures on this card, at the block's oracle prices.`,
    contract: poolOf(coords),
    via: `${(vals.ltvBps / 100).toFixed(2)}% × ${usd(vals.collateralUsd)} − ${usd(vals.debtUsd)} = ${usd(vals.resultUsd)}`,
    formula: "max LTV × collateral − debt",
    inputs: eventInputs(coords, [
      { label: "max LTV", value: `${vals.ltvBps} bps`, kind: "chain-derived", pclass: "state" },
      { label: "collateral", value: usd(vals.collateralUsd), kind: "chain-derived", pclass: "oracle" },
      { label: "debt", value: usd(vals.debtUsd), kind: "chain-derived", pclass: "oracle" },
    ]),
  };
};

/** A reserve's oracle price as the position read took it at the block: the
 *  price every US-dollar figure on the card uses for that reserve. */
export const stateReadPriceProv = (
  sym: string,
  coords: V3Coords,
  vals: { priceUsd: string; readBlock: number | null },
): Provenance => ({
  kind: "chain",
  pclass: "oracle",
  words: NOTES.price,
  summary: `${sym} price at this block — the price the Pool's oracle answered with at block ${vals.readBlock ?? coords.blockNumber ?? "N"}, which every US-dollar figure on this card uses for ${sym}. The oracle gives it in US dollars with 8 decimal places; the chip prints it to the decimals that reproduce those figures.`,
  contract: {
    name: coords.pool ? `${coords.pool.name}'s oracle (IAaveOracle)` : "Aave V3 market oracle (IAaveOracle)",
  },
  via: `IAaveOracle getAssetPrice read at block ${vals.readBlock ?? coords.blockNumber ?? "of the event"} = $${vals.priceUsd}`,
  inputs: eventInputs(coords),
});

/** The account's weighted LTV or liquidation threshold. */
export const accountRatioProv = (
  which: "ltv" | "lt",
  when: "before" | "after",
  coords: V3Coords,
  vals: { bps: number; emode: boolean },
): Provenance =>
  atBlockLane(
    coords,
    when,
    `Pool getUserAccountData ${which === "ltv" ? "ltv" : "currentLiquidationThreshold"}`,
    null,
    {
      kind: "chain-derived",
      pclass: "state",
      words: inModeTerm(which === "ltv" ? ACCOUNT.maxLtv : ACCOUNT.threshold, aaveFamilyTermsOfPool(coords.pool).emode),
      summary: `${which === "ltv" ? "Loan to value" : "Liquidation threshold"} ${when} this transaction — each collateral reserve's ${which === "ltv" ? "loan-to-value" : "liquidation threshold"} averaged by what that reserve is worth in US dollars, the way ${ACCOUNT_RULE} averages it.${vals.emode ? ` A reserve in the position's ${aaveFamilyTermsOfPool(coords.pool).emode} category counts at the category's figure.` : ""} ${which === "ltv" ? "It is the share of the collateral the position could borrow against." : "Debt above this share of the collateral makes the position liquidatable."} The Pool writes the share in hundredths of a percent, so ${vals.bps} stands for ${(vals.bps / 100).toFixed(2).replace(/\.?0+$/, "")}%.`,
      contract: poolOf(coords),
      via: `Σ (collateral value × ${which === "ltv" ? "LTV" : "liquidation threshold"}) ÷ Σ collateral value, configuration read at the block = ${vals.bps} bps`,
      formula: which === "ltv" ? "Σ value × LTV ÷ Σ value" : "Σ value × threshold ÷ Σ value",
      inputs: eventInputs(coords, [
        {
          label: "collateral values",
          kind: "chain-derived",
          pclass: "oracle",
          note: "exact balance × price at the block",
        },
        {
          label: which === "ltv" ? "LTVs" : "liquidation thresholds",
          kind: "chain",
          pclass: "state",
          note: `each reserve's configuration, or its ${aaveFamilyTermsOfPool(coords.pool).emode} category's, read at the block`,
        },
      ]),
    },
  );

/** The account's health factor — collateral × weighted liquidation threshold ÷
 *  debt, Aave's own formula over the figures above. */
export const healthFactorProv = (
  when: "before" | "after",
  coords: V3Coords,
  vals: { wad: string | null; collateralBase: string; debtBase: string; thresholdBps: number },
): Provenance =>
  atBlockLane(coords, when, "Pool getUserAccountData healthFactor", null, {
    kind: "chain-derived",
    pclass: "state",
    words: vals.wad == null ? ACCOUNT.healthNoDebt : ACCOUNT.health,
    summary: `Health factor ${when} this transaction — the total collateral times the weighted liquidation threshold, divided by the total debt, the way ${ACCOUNT_RULE} works it out. Below 1 the position can be liquidated.${vals.wad == null ? " The position had no debt, so the factor has no finite value." : " The Pool writes a health factor with 18 decimal places, so 10^18 stands for a factor of 1."}`,
    contract: poolOf(coords),
    via: `collateral.percentMul(threshold).wadDiv(debt)${vals.wad != null ? ` = ${vals.wad}, ÷10^18` : ""}`,
    formula: "collateral × threshold ÷ debt",
    inputs: eventInputs(coords, [
      {
        label: "collateral",
        value: vals.collateralBase,
        kind: "chain-derived",
        pclass: "oracle",
        note: "total collateral, 8-decimal USD",
      },
      {
        label: "threshold",
        value: `${vals.thresholdBps} bps`,
        kind: "chain-derived",
        pclass: "state",
        note: "weighted liquidation threshold",
      },
      {
        label: "debt",
        value: vals.debtBase,
        kind: "chain-derived",
        pclass: "oracle",
        note: "total debt, 8-decimal USD",
      },
    ]),
  });

/** Position-card supplied balance for one reserve — the scaled-balance reduction
 *  (0008/0011): every leg a chain event or the on-chain index formula, so
 *  chain-derived, and the figure INCLUDES accrued interest (it equals the
 *  aToken's `balanceOf` at the indexed head). */
export const positionSupplyProv = (sym: string, atBlockNum?: number): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: POSITION.supplied,
  summary: `Supplied ${sym} the position holds${atBlockNum ? ` at block ${atBlockNum}` : ""} — ${SCALED_ROSTER.supply} The divided amounts are added up and multiplied back by the reserve's liquidity index, carried forward to the latest Aave V3 event on record. The interest earned since each deposit is inside the figure: it is the balance the aToken reports. Interest after the account's last event is included.`,
  contract: POOL,
  via: `${V3_INDEX_VIA} · Σ scaled deltas × liquidity index accrued to the latest event (ReserveDataUpdated)`,
});

/** Position-card borrowed balance for one reserve — the scaled-balance reduction
 *  (0008/0011) on the variable-debt side; interest included (equals the
 *  variableDebtToken's `balanceOf` at the indexed head). */
export const positionDebtProv = (sym: string, atBlockNum?: number): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: POSITION.owed,
  summary: `Borrowed ${sym} the position owes${atBlockNum ? ` at block ${atBlockNum}` : ""} — ${SCALED_ROSTER.debt} The divided amounts are added up and multiplied back by the reserve's variable borrow index, carried forward to the latest Aave V3 event on record. The interest charged since each draw is inside the figure: it is the debt the variableDebtToken reports. Interest after the account's last event is included.`,
  contract: POOL,
  via: `${V3_INDEX_VIA} · Σ scaled deltas × variable borrow index accrued to the latest event (ReserveDataUpdated)`,
});

/** Terminal-card peak supplied balance for one reserve — the largest running
 *  balance the scaled-delta reducer (0008/0011) records: every captured flow
 *  (supplies, withdrawals, aToken transfers in and out, collateral a
 *  liquidation seized) ÷ the reserve's liquidity index at its block, summed,
 *  with the largest claim valued × the index at the moment it stood. Interest
 *  accrued to that moment is included — the balance the aToken's balanceOf
 *  showed then. */
export const aaveV3PeakSupplyProv = (sym: string): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: POSITION.peakSupplied,
  summary: `The peak supplied ${sym} balance this position recorded — ${SCALED_ROSTER.supply} The divided amounts are added up in order and the largest running total is multiplied back by the reserve's liquidity index as it stood at that event. It is the balance the aToken reported then, interest to that moment included. The index kept climbing between events, so the true high-water mark can sit a little above a figure read at event boundaries.`,
  contract: POOL,
  via: `${V3_INDEX_VIA} · max running Σ scaled deltas × liquidity index accrued to the peak event`,
});

/** Terminal-card peak borrowed balance for one reserve — the largest running
 *  debt the scaled-delta reducer (0008/0011) records: Borrow/Repay/
 *  LiquidationCall amounts ÷ the borrow index at each block, summed, with the
 *  largest scaled debt valued × the index at the moment it stood. Interest
 *  accrued to that moment is included — the debt the variableDebtToken's
 *  balanceOf showed then. */
export const aaveV3PeakBorrowProv = (sym: string): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: POSITION.peakOwed,
  summary: `The highest borrowed ${sym} balance this position recorded — ${SCALED_ROSTER.debt} The divided amounts are added up in order and the largest running total is multiplied back by the reserve's variable borrow index as it stood at that event. It is the debt the variableDebtToken reported then, interest to that moment included. The index kept climbing between events, so the debt just before a repayment can sit a little above a figure read at event boundaries.`,
  contract: POOL,
  via: `${V3_INDEX_VIA} · max running Σ scaled deltas × variable borrow index accrued to the peak event`,
});

/** The market's IAaveOracle — the oracle its Pool reads to price collateral and
 *  compute health factors (Core's when no market is named). */
export const v3Oracle = (market?: string) => ({
  name: "Aave V3 IAaveOracle",
  address: (market && ORACLE_BY_MARKET[market]) || AAVE_V3_ORACLE,
});

/** Lifetime gross flow on one reserve — Σ every amount the position's own Pool
 *  events moved on that side, across its whole captured history. The tower's
 *  hatched withdrawn/repaid + liquidated segments. Pool flows only — aToken
 *  transfers (captured and shown on the timeline as their own events) move
 *  custody without a Pool flow: they are neither deposits nor withdrawals,
 *  so they stay out of these sums (stated, not hidden). */
export type AaveV3LifetimeFlow =
  | "borrowed"
  | "withdrawn"
  | "repaid"
  | "liquidated collateral"
  | "liquidated debt"
  | "written off"
  | "sold to repay"
  | "used to repay"
  | "withdrawn and swapped"
  | "swapped out"
  | "swapped in"
  | "transferred in"
  | "transferred out"
  | "repaid by a debt swap";

/** The verb a lifetime-flow receipt uses for its Σ. */
export const lifetimeFlowVerb = (flow: AaveV3LifetimeFlow): string =>
  ({
    borrowed: "borrowed",
    withdrawn:
      "withdrew (a transfer to a WETH gateway included: the gateway withdraws it as ETH in the same transaction)",
    repaid: "repaid",
    "written off": "had written off as bad debt, the debt a liquidation left no collateral to cover",
    "liquidated collateral": "moved in liquidations",
    "liquidated debt": "moved in liquidations",
    "sold to repay": "sold in a repay with collateral, net of what the adapter supplied back unused",
    "used to repay": "used to repay debt in the same asset, burning its aTokens in place of tokens from the wallet",
    "withdrawn and swapped": "withdrew and swapped to the wallet in a withdraw and swap",
    "swapped out": "swapped into another reserve under an order the owner signed",
    "swapped in":
      "bought into this reserve by a swap the owner signed (a collateral swap, or aTokens from a swap order)",
    "repaid by a debt swap":
      "repaid in a debt swap: the old debt the swap paid off, and the part of the new debt the adapter returned unused",
    "transferred in": "received as aToken transfers from another account",
    "transferred out": "sent as aToken transfers to another account",
  })[flow];

export const aaveV3LifetimeFlowProv = (flow: AaveV3LifetimeFlow, sym: string): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `Lifetime ${flow} (${sym}) — the sum of every ${sym} amount this position ${lifetimeFlowVerb(flow)}, across the whole history on record for it.`,
  contract: POOL,
  via: `${V3_INDEX_VIA} · Σ amount across the position's logs · the history on record`,
});

/** Net borrowed PRINCIPAL on one reserve across the captured history —
 *  Σ (borrow − repay − liquidation cover − written off) from the position's
 *  own Pool events. The tower's debt base line when the interest split
 *  renders: principal only, the accrued segment sits on top (principal +
 *  interest = the rebased balanceOf). Every input an on-chain event amount →
 *  chain-derived. */
export const aaveV3DebtPrincipalProv = (sym: string): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `Borrowed ${sym} principal — every draw, less every repayment, the debt a liquidation covered and the debt the Pool wrote off, across the whole history on record for this position. The interest charged on top of it is the segment above this one.`,
  contract: POOL,
  via: `${V3_INDEX_VIA} · Σ (borrow − repay − liquidation cover − written off) · the history on record`,
});

/** Accrued interest on the debt leg — the current rebased debt (scaled-balance
 *  reduction, = variableDebtToken balanceOf) minus the net borrowed principal
 *  replayed from the position's own Pool events. Both legs chain-derived, so the
 *  difference is too. Gated by the caller (only shown when the arithmetic is
 *  attributable — see legInterest in lib/aave-v3/chain-truth-tower.ts). */
export const aaveV3DebtInterestProv = (sym: string): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `Accrued interest on the ${sym} debt — the debt the variableDebtToken reports now, less what its events account for: every draw, less every repayment, the debt a liquidation covered and the debt the Pool wrote off. The debt token's balance climbs with the reserve's borrow index and records nothing when it does, so what it says is owed above what the events moved is the interest.`,
  contract: POOL,
  via: "debt the token reports − Σ (borrow − repay − liquidation cover − written off)",
  formula: "current − net principal",
  inputs: [
    {
      label: "current",
      kind: "chain-derived",
      pclass: "indexed",
      note: "scaled-balance reduction (interest included)",
    },
    { label: "net principal", kind: "chain-derived", pclass: "indexed", note: "Σ signed Pool event amounts" },
  ],
});

// ── Row balances at the chain's figure (decision 0033) ───────────────────────

/** A row's balance where the index states what the token held: the scaled
 *  balance (Σ the scaled amounts of the position's own logs on this reserve)
 *  times the reserve's index at the event's transaction. `v` carries the
 *  integers the receipt shows. */
export const rowChainBalanceProv = (
  sym: string,
  side: "supply" | "debt",
  when: "before" | "after",
  coords: V3Coords,
  v: { raw?: string | null; places?: number | null } & Pick<
    Parameters<typeof laneBalanceRows>[0],
    "scaled" | "index" | "other" | "change" | "stated"
  > = {},
): Provenance => {
  const token = side === "supply" ? `a${sym}` : `the variable debt token of ${sym}`;
  const index = side === "supply" ? "liquidity index" : "variable borrow index";
  const working = laneBalanceRows({ ...v, when, indexWord: index });
  return {
    kind: "chain-derived",
    pclass: "indexed",
    words: balanceNote(side, when, "event"),
    summary: `${side === "supply" ? "Supplied" : "Borrowed"} ${sym} ${when} this event — what ${token} held${
      when === "after" ? " once this event's log had applied" : " just before this event's log"
    }, interest included: the position's scaled balance on this reserve (the scaled amounts of its Supply, Withdraw, Borrow, Repay, BalanceTransfer and LiquidationCall logs, summed in log order) times the reserve's ${index} at this transaction, which its ReserveDataUpdated log states. It equals balanceOf at that point.${roundingLine(
      when === "before"
        ? { before: v.stated, after: v.other, change: v.change, places: v.places }
        : { before: v.other, after: v.stated, change: v.change, places: v.places },
    )}`,
    contract: poolOf(coords),
    via: `${captureVia(coords)} · scaled × ${index} ÷ 1e27${
      v.scaled && v.index ? ` = ${v.scaled} × ${v.index} ÷ 1e27` : ""
    }${v.raw ? ` = ${v.raw}` : ""}`,
    formula: working.formula,
    inputs: eventInputs(coords, working.inputs),
  };
};

/** A balance of zero before the event, on a row that states no index for it. */
export const zeroBeforeProv = (
  sym: string,
  side: "supply" | "debt",
  coords: V3Coords,
  moved: { after?: string | null; change?: string | null; places?: number | null },
): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: side === "supply" ? NOTES.noneSupplied : NOTES.noneOwed,
  summary: `${side === "supply" ? "Supplied" : "Borrowed"} ${sym} before this event. It is 0: the scaled amounts of the position's logs on this reserve summed to zero until then.${roundingLine({ before: "0", ...moved })}`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · scaled balance = 0`,
  inputs: eventInputs(coords),
});

/** Interest a row's lane accrued between the transaction that last moved it
 *  and this event. */
export const rowInterestProv = (
  sym: string,
  side: "supply" | "debt",
  coords: V3Coords,
  lane: Parameters<typeof laneInterestRows>[0],
): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: side === "supply" ? NOTES.earnedSinceMoved : NOTES.chargedSinceMoved,
  summary: `${side === "supply" ? "Supply" : "Borrow"} interest on ${sym} since this balance last moved — the scaled balance held since the last transaction that moved it, valued at this transaction's ${
    side === "supply" ? "liquidity" : "variable borrow"
  } index, less the same balance at the index of that transaction.`,
  contract: poolOf(coords),
  via: `${captureVia(coords)} · scaled × (index now − index then) ÷ 1e27`,
  formula: "scaled × index now ÷ 1e27 − scaled × index then ÷ 1e27",
  inputs: eventInputs(coords, laneInterestRows(lane)),
});

/** Interest one balance accrued between the previous event on the timeline and
 *  this one: this event's exact balance before, less the previous event's
 *  exact balance after (decision 0025's position reads). */
export const prevEventInterestProv = (
  sym: string,
  side: "supply" | "debt",
  coords: V3Coords,
  /** The interest and a balance either side of it, in token units. */
  balance: Parameters<typeof interestRows>[0],
): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: side === "supply" ? NOTES.earnedSince : NOTES.chargedSince,
  summary: `${side === "supply" ? "Supply" : "Borrow"} interest on ${sym} since the previous event — the balance immediately before this transaction, less the balance once the previous transaction on this timeline had run. Both are exact balances, interest included, from the position's scaled balances and the reserve index at each block.`,
  contract: poolOf(coords),
  via: "exact balance before this transaction − exact balance after the previous one",
  formula: "before − previous after",
  inputs: [...interestRows(balance), ...eventInputs(coords)],
});

/** The interest a held balance carries over the position's life: the balance
 *  now less the net of every amount its events moved on the reserve, aToken
 *  transfers included (decision 0033's lane figures). */
export const laneInterestProv = (sym: string, side: "supply" | "debt"): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `Interest the ${sym} ${side === "supply" ? "supply has earned" : "debt has accrued"} over the position's life — the balance held now less the net of every amount the position's logs moved on this reserve: ${
    side === "supply"
      ? "supplies and aToken transfers in, less withdrawals, transfers out, repayments made with aTokens and collateral seized"
      : "borrows, less repayments, the debt liquidations covered and any the Pool wrote off"
  }.`,
  via: "balance now − Σ signed amounts of the position's logs on this reserve",
  formula: "balance now − net moved",
  inputs: [
    { label: "balance now", kind: "chain", note: "the token's balanceOf for this position" },
    { label: "net moved", kind: "chain", pclass: "indexed", note: "the position's own logs on this reserve, summed" },
  ],
});

/** What the position's events moved into a held balance, net: the part of it
 *  that is not interest. */
export const laneNetProv = (sym: string, side: "supply" | "debt"): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  summary: `${side === "supply" ? "Supplied" : "Borrowed"} ${sym}, net of every amount the position's logs moved on this reserve (${
    side === "supply"
      ? "aToken transfers and repayments made with aTokens included"
      : "liquidation cover and write-offs included"
  }). The balance held now is this plus the interest on top.`,
  via: "Σ signed amounts of the position's logs on this reserve",
  inputs: [
    { label: "net moved", kind: "chain", pclass: "indexed", note: "the position's own logs on this reserve, summed" },
  ],
});

/** What the position held once the transaction had run, every supplied
 *  reserve counted: the lifetime sum's total on the event card, where some
 *  supply has its collateral switch off (the Pool's total leaves it out). */
export const heldAtEventProv = (
  coords: V3Coords,
  vals: { parts: { symbol: string; usd: number }[]; total: number },
  when: "after" | "before" = "after",
): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: ACCOUNT.suppliedTotal,
  summary: `Held ${when === "before" ? "before" : "at"} this event — every supplied balance ${when === "before" ? "before this transaction ran" : "once this transaction had run"}, its collateral switch on or off, at the oracle's price at this block, added up in US dollars. The lifetime flows count every supply, so the sum lands here.`,
  contract: poolOf(coords),
  via: `${vals.parts.map((p) => `${p.symbol} $${p.usd.toFixed(2)}`).join(" + ")} = $${vals.total.toFixed(2)}`,
  formula: "Σ supplied × price",
  inputs: eventInputs(
    coords,
    vals.parts.map((p) => ({
      label: `${p.symbol} supplied × price`,
      value: formatUsdValue(p.usd),
      kind: "chain-derived" as const,
      pclass: "oracle" as const,
    })),
  ),
});

/** The move in a side's total at this event: after less before, both the
 *  Pool's totals at the oracle's prices at this block. */
export const sideChangeProv = (
  what: "collateral" | "debt",
  coords: V3Coords,
  vals: { before: number; after: number },
): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: NOTES.changeAtPrice,
  summary: `Change in total ${what} at this event — the total once this transaction had run less the total before it, each at the oracle's prices at this block; the asset in brackets is the balance the event moved.`,
  contract: poolOf(coords),
  via: `$${vals.after.toFixed(2)} − $${vals.before.toFixed(2)} = $${(vals.after - vals.before).toFixed(2)}`,
  formula: "after − before",
  inputs: eventInputs(coords, [
    {
      label: "after",
      value: `$${allDigits(vals.after)}`,
      kind: "chain-derived",
      pclass: "oracle",
      note: "once this transaction had run",
    },
    {
      label: "before",
      value: `$${allDigits(vals.before)}`,
      kind: "chain-derived",
      pclass: "oracle",
      note: "just before this transaction",
    },
  ]),
});
