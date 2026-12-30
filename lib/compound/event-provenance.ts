// Compound V3 (Comet) provenance vocabulary (chain-state tier).
// ----------------------------------------------------------------------------
// Every position value traces to a Comet event field or a truth-preserving sum of
// them (the replayed signed base / per-asset collateral balance) — so every
// Provenance here is `kind:"chain"`. This IS the chain-state surface. The
// interpreted figures Comet's own UI shows (current value WITH interest, health
// factor, borrow capacity, USD, APR) are deliberately absent: they would be
// `<Layer>`s, not part of this chain-direct baseline.
//
// Values replay the captured compound_v3_* events. The `contract` is the
// per-market Comet proxy (passed in as `coords.comet`), since each market is its
// own contract.
//
// Since the Base explorer (2026-08-25) the same receipts serve a second lane
// with no index behind it: the Comet's own logs, swept live for the request.
// Two things in a receipt are claims about THAT lane rather than about the
// event, and both ride on the coords rather than on a second vocabulary — the
// custody segment of the via line (`source`), and the chain the "confirm it
// yourself" link points at (`chainId`). Each defaults to what every existing
// call site meant, so the Ethereum receipts render byte-identical.

import { AAVE_EVENT_NOTES } from "@/lib/aave-family/receipt-notes";
import { COMET_EVENT_NOTES, COMET_POSITION_NOTES, cometBaseNote, cometSignedNote } from "@/lib/compound/receipt-notes";
import { interestRows } from "@/lib/shared/interest-rows";
import type { CaptureSource } from "@/lib/shared/capture-source";
import type { Provenance, ProvInput, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import type { CompoundContext } from "@/lib/shared/types/event-shape";
import { explorerUrl, MAINNET_CHAIN_ID, type ChainId } from "@/lib/shared/chains";

// Custody, not origin — the via line's leading segment only (the embedded
// receipt renderer drops it; provenance-receipts-grammar §3). Summaries state
// what a value means on chain, never which store delivered it.
const COMET_INDEX_VIA = "captured Comet events (compound_v3_*)";
const COMET_SWEEP_VIA = "live chunked eth_getLogs sweep of the Comet's own logs";
// Arbitrum's per-wallet store on rails-server: the body of the history from
// Etherscan's log index, or from an archive node (Tenderly's or Alchemy's;
// rails-ops TO-DO-arbitrum-scoping.md item 12). The footer states whether a
// second witness has confirmed it. A receipt names the explorer, which a
// reader can check on, and no data vendor (receipts grammar, 23 Oct 2026).
const COMET_ETHERSCAN_VIA = "the Comets' logs, indexed by Rails's server, body from Etherscan's log index";
const COMET_ARCHIVE_VIA = "the Comets' logs, indexed by Rails's server, body from an archive node";
const captureVia = (coords?: CompoundCoords): string =>
  coords?.source === "sweep"
    ? COMET_SWEEP_VIA
    : coords?.source === "etherscan"
      ? COMET_ETHERSCAN_VIA
      : coords?.source === "tenderly" || coords?.source === "alchemy"
        ? COMET_ARCHIVE_VIA
        : COMET_INDEX_VIA;

export interface CompoundCoords {
  txHash?: string;
  blockNumber?: number;
  /** The chain the event lives on — decides which explorer the tx-logs link
   *  opens. Ethereum when absent, which is what every pre-Base receipt meant. */
  chainId?: ChainId;
  /** How the decoded log reached the page: the rails-server index (default),
   *  a live sweep of the Comet's logs run for this request (the Base lane), or
   *  the Arbitrum lane's per-wallet store ("etherscan" | "tenderly" | "alchemy"). */
  source?: CaptureSource;
  /** The Comet proxy address for this market — the contract every value cites. */
  comet?: string;
  /** Market label, e.g. "cUSDCv3". */
  marketLabel?: string;
  /** The touched token address (base or collateral). */
  asset?: string;
  /** Position owner. */
  account?: string;
  /** An ETH-quoted market's absorb only: Comet's WETH/USD at the absorb block,
   *  which turned the emitted WETH figure into dollars. */
  quoteUsd?: string;
}

export const cometContract = (coords?: CompoundCoords) => ({
  name: coords?.marketLabel ? `Comet (${coords.marketLabel})` : "Comet",
  address: coords?.comet ?? "0x0000000000000000000000000000000000000000",
});

const atBlock = (coords?: CompoundCoords): string =>
  coords?.blockNumber != null ? ` at block ${coords.blockNumber}` : "";

/** The sentence an ETH-quoted market's dollar figure adds: the log's value is
 *  in WETH, converted at Comet's WETH/USD at the absorb block. */
const quoteNote = (coords?: CompoundCoords): string =>
  coords?.quoteUsd != null
    ? ` This market prices everything in WETH (its base feed is a constant 1), so the log's usdValue is in WETH; the dollar figure multiplies it by Comet's WETH/USD at the same block, $${coords.quoteUsd}, read from a USD market's WETH feed (getAssetInfoByAddress(WETH).priceFeed → getPrice).`
    : "";

/** Block-explorer tx-logs link for an emitted event field — zero-RPC, link
 *  only. Etherscan on Ethereum, Basescan on Base: a link a reader can follow
 *  is the whole point of it, and an Etherscan URL for a Base transaction opens
 *  on nothing. */
const txVerify = (coords?: CompoundCoords): ProvVerify | undefined =>
  coords?.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(coords.chainId ?? MAINNET_CHAIN_ID, "tx-logs", coords.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;

/** State-read proof: re-run the named Comet view yourself (an archive node for a
 *  historical block). For the LIVE reads (balanceOf / borrowBalanceOf) the re-run
 *  reproduces the value directly. */
const stateVerify = (method: string, block?: number | null): ProvVerify => ({
  kind: "recompute",
  text:
    block != null
      ? `Re-run the Comet.${method} eth_call at block ${block} against an archive node`
      : `Re-run the Comet.${method} eth_call against any node`,
});

/** Replay check: the collateral values are Σ event amounts, not slot reads — they
 *  match the non-accruing Comet slot when the captured history is complete. */
const replayCheck = (method: string, block?: number | null): ProvVerify => ({
  kind: "recompute",
  text:
    block != null
      ? `Check against the Comet.${method} eth_call at block ${block} (archive node) — the replay matches when the captured history is complete`
      : `Check against the Comet.${method} eth_call — the replay matches when the captured history is complete`,
});

function eventInputs(coords: CompoundCoords | undefined, extra: ProvInput[] = []): ProvInput[] {
  const inputs: ProvInput[] = [...extra];
  if (coords?.asset) inputs.push({ label: "asset", value: coords.asset, kind: "chain", note: "token address" });
  if (coords?.account) inputs.push({ label: "account", value: coords.account, kind: "chain", note: "position owner" });
  if (coords?.blockNumber != null)
    inputs.push({ label: "block", value: String(coords.blockNumber), kind: "chain", note: "event block" });
  if (coords?.txHash)
    inputs.push({
      label: "tx",
      value: coords.txHash,
      kind: "chain",
      note: "captured log",
    });
  return inputs;
}

// ── per-event deltas ─────────────────────────────────────────────────────────

/** Third-party action: the account owner neither signed the transaction nor
 *  provided the funds. Chain-derived over three chain facts — the tx
 *  envelope's sender, the event's own `from` param (the funder), and the
 *  account — each compared against the account. Only supply-side events carry
 *  a funder; withdraws' raw counterparty is a recipient and never marks. */
export const externalActorProv = (
  args: { eventType: string; owner: string; txFrom: string; funder: string },
  coords: CompoundCoords,
): Provenance => ({
  kind: "chain-derived",
  words: COMET_EVENT_NOTES.thirdParty,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `This ${args.eventType.replace(/_/g, " ")} was executed by a third party. The account owner neither signed the transaction nor provided the funds. The transaction sender and the event's own from param (the funder) are both chain facts${atBlock(coords)}; each is compared against the account. Routed flows (bulkers) keep the owner as signer and contract-owned positions keep the owner as funder — this event has the owner as neither.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · tx envelope from + ${args.eventType === "supply" ? "Supply" : "SupplyCollateral"} from param vs account`,
  inputs: eventInputs(coords, [
    { label: "account", value: args.owner, kind: "chain", note: "whose position this event moved (dst)" },
    {
      label: "transaction sender",
      value: args.txFrom,
      kind: "chain",
      note: "signed the transaction (tx envelope from)",
    },
    {
      label: "funder",
      value: args.funder,
      kind: "chain",
      note: "provided the tokens (the event's from param)",
    },
  ]),
});

/** Signed BASE amount this event moved (the Supply/Withdraw `amount`). */
export const baseDeltaProv = (sym: string, side: "supply" | "withdraw", coords: CompoundCoords): Provenance => ({
  kind: "chain",
  words: side === "supply" ? COMET_EVENT_NOTES.supplied : COMET_EVENT_NOTES.withdrawn,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The ${sym} base this operation moved — the amount the event itself carries, exactly as the Comet emitted it${atBlock(coords)}, scaled by the base asset's decimals. Base is signed: a supply lifts it toward lending, a withdraw drives it toward borrowing.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · ${side === "supply" ? "Supply" : "Withdraw"} log · amount`,
  inputs: eventInputs(coords),
});

/** Signed COLLATERAL amount this event moved (SupplyCollateral/WithdrawCollateral `amount`). */
export const collateralDeltaProv = (sym: string, side: "supply" | "withdraw", coords: CompoundCoords): Provenance => ({
  kind: "chain",
  words: COMET_EVENT_NOTES.heldMoved,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The ${sym} collateral this operation moved — the amount the event itself carries, exactly as the Comet emitted it${atBlock(coords)}, scaled by the token's decimals. Collateral is non-earning, so this is exact.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · ${side === "supply" ? "SupplyCollateral" : "WithdrawCollateral"} log · amount`,
  inputs: eventInputs(coords),
});

/** BASE amount moved by a Comet ERC20 transfer between two accounts (`Transfer`
 *  log `amount`). A position move, not a supply/withdraw — value changes custody
 *  without leaving the market. */
export const transferBaseProv = (sym: string, dir: "in" | "out", coords: CompoundCoords): Provenance => ({
  kind: "chain",
  words: dir === "in" ? COMET_EVENT_NOTES.received : COMET_EVENT_NOTES.sent,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The ${sym} base this transfer moved ${dir === "in" ? "into" : "out of"} the account — the amount the Comet's own ERC20 Transfer log carries${atBlock(coords)}, scaled by the base asset's decimals. A position move between two accounts: it changes the signed base balance without a supply or withdraw.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · Transfer log · amount`,
  inputs: eventInputs(coords),
});

/** COLLATERAL amount moved by a Comet `transferAsset` between two accounts
 *  (`TransferCollateral` log `amount`). */
export const transferCollateralProv = (sym: string, dir: "in" | "out", coords: CompoundCoords): Provenance => ({
  kind: "chain",
  words: dir === "in" ? COMET_EVENT_NOTES.collateralReceived : COMET_EVENT_NOTES.collateralSent,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The ${sym} collateral this transfer moved ${dir === "in" ? "into" : "out of"} the account — the amount the Comet's own TransferCollateral log carries${atBlock(coords)}, scaled by the token's decimals. Collateral custody moved to another account; nothing was withdrawn to a wallet.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · TransferCollateral log · amount`,
  inputs: eventInputs(coords),
});

/** The OTHER account in a position transfer — the recipient on an _out (the
 *  log's `to`), the sender on an _in (the log's `from`). A counterparty, not a
 *  verdict about who signed. */
export const transferCounterpartyProv = (
  dir: "in" | "out",
  collateral: boolean,
  coords: CompoundCoords,
): Provenance => ({
  kind: "chain",
  words: AAVE_EVENT_NOTES.transferParty,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The ${dir === "in" ? "sending" : "receiving"} account on the other side of this position transfer — the ${dir === "in" ? "from" : "to"} address the Comet's ${collateral ? "TransferCollateral" : "Transfer"} log carries${atBlock(coords)}. The counterparty of the move, not who signed the transaction.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · ${collateral ? "TransferCollateral" : "Transfer"} log · ${dir === "in" ? "from" : "to"}`,
  inputs: eventInputs(coords),
});

/** Base cleared on an AbsorbDebt liquidation (`basePaidOut`). */
export const absorbDebtProv = (sym: string, coords: CompoundCoords): Provenance => ({
  kind: "chain",
  words: COMET_EVENT_NOTES.credited,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The ${sym} the protocol paid out to the borrower in this liquidation — the AbsorbDebt event's basePaidOut${atBlock(coords)}, scaled by the base asset's decimals. It clears the borrower's negative base.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · AbsorbDebt log · basePaidOut`,
  inputs: eventInputs(coords),
});

/** Collateral seized on an AbsorbCollateral liquidation (`collateralAbsorbed`). */
export const absorbCollateralProv = (sym: string, coords: CompoundCoords): Provenance => ({
  kind: "chain",
  words: COMET_EVENT_NOTES.seized,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The ${sym} collateral seized in this liquidation — the AbsorbCollateral event's collateralAbsorbed${atBlock(coords)}, scaled by the token's decimals.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · AbsorbCollateral log · collateralAbsorbed`,
  inputs: eventInputs(coords),
});

/** The receipt for the single signed amount an event moved — the one the header
 *  registers as its change delta. Centralises the eventType → prov mapping so the
 *  spine flank can echo the SAME receipt (its `<Prov>` must match info/value/symbol).
 *  Returns undefined for event types that carry no single moved amount. */
export const movedDeltaProv = (
  eventType: CompoundContext["eventType"],
  sym: string,
  coords: CompoundCoords,
): Provenance | undefined => {
  switch (eventType) {
    case "supply":
      return baseDeltaProv(sym, "supply", coords);
    case "withdraw":
      return baseDeltaProv(sym, "withdraw", coords);
    case "absorb_debt":
      return absorbDebtProv(sym, coords);
    case "supply_collateral":
      return collateralDeltaProv(sym, "supply", coords);
    case "withdraw_collateral":
      return collateralDeltaProv(sym, "withdraw", coords);
    case "absorb_collateral":
      return absorbCollateralProv(sym, coords);
    case "transfer_in":
      return transferBaseProv(sym, "in", coords);
    case "transfer_out":
      return transferBaseProv(sym, "out", coords);
    case "transfer_collateral_in":
      return transferCollateralProv(sym, "in", coords);
    case "transfer_collateral_out":
      return transferCollateralProv(sym, "out", coords);
    default:
      return undefined;
  }
};

// ── absorption forensics (the valued legs) ───────────────────────────────────
//
// Comet's absorb events emit their own `usdValue` — the protocol's oracle
// reckoning of the leg at absorption time, 8-dec USD, in the log itself. So
// the forensics legs are CHAIN figures (emitted params), not an overlay
// oracle read: the cleared leg is AbsorbDebt.usdValue verbatim; the seized
// leg is the same-tx AbsorbCollateral usdValues summed (chain-derived only
// through addition).

/** The seized-collateral leg — Σ same-tx AbsorbCollateral usdValues. */
export const absorbSeizedUsdProv = (
  coords: CompoundCoords,
  legs: { symbol: string; amount: string; usdValue: string }[],
): Provenance => ({
  kind: legs.length > 1 ? "chain-derived" : "chain",
  words: COMET_EVENT_NOTES.seizedUsd,
  pclass: "emitted",
  formula: legs.length > 1 ? "Σ usdValue" : undefined,
  verify: txVerify(coords),
  summary:
    legs.length > 1
      ? `What the seized collateral was worth at the liquidation — the sum of each AbsorbCollateral event's usdValue in this transaction (one absorb call seizes every collateral asset). Each addend is the Comet's valuation at its prices, emitted in the log${atBlock(coords)}.${quoteNote(coords)}`
      : `What the seized collateral was worth at the liquidation — the AbsorbCollateral event's usdValue, the Comet's valuation at its price, emitted in the log${atBlock(coords)}.${quoteNote(coords)}`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · AbsorbCollateral log${legs.length > 1 ? "s" : ""} · usdValue`,
  inputs: eventInputs(
    coords,
    legs.map((l) => ({
      label: `${l.symbol} usdValue`,
      value: `$${l.usdValue}`,
      kind: "chain" as const,
      note: `AbsorbCollateral, for ${l.amount} ${l.symbol} seized`,
    })),
  ),
});

/** The implied at-fire price of one absorbed asset — usdValue ÷ amount. */
export const absorbPriceProv = (
  sym: string,
  coords: CompoundCoords,
  vals: { amount: string; usdValue: string },
): Provenance => ({
  kind: "chain-derived",
  words: COMET_EVENT_NOTES.liquidationPrice,
  pclass: "emitted",
  formula: "usdValue ÷ amount",
  verify: txVerify(coords),
  summary: `The price the protocol carried ${sym} at when it liquidated this account — the AbsorbCollateral or AbsorbDebt event's usdValue divided by the amount it moved, both emitted in the same log${atBlock(coords)}. This is the Comet's price at the liquidation, recovered from the event's two params.${quoteNote(coords)}`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · absorb log · usdValue ÷ amount`,
  inputs: eventInputs(coords, [
    { label: "amount", value: `${vals.amount} ${sym}`, kind: "chain", note: "emitted" },
    { label: "usdValue", value: `$${vals.usdValue}`, kind: "chain", note: "emitted" },
  ]),
});

/** The moved asset's USD price at the event's block, as the Lifetime flows
 *  panel reads it (/api/compound/prices-at, the archive for a block not
 *  stored yet). */
export const cometPriceAtBlockProv = (sym: string, coords: CompoundCoords): Provenance => ({
  kind: "chain",
  words: COMET_EVENT_NOTES.assetPrice,
  pclass: "oracle",
  verify: stateVerify("getPrice", coords.blockNumber),
  summary: `${sym} price in USD at this event's block — the Comet's \`getPrice\` on the asset's configured price feed${atBlock(coords)}, in the market's quote unit; an ETH-quoted market's figure is multiplied by Comet's WETH/USD at the same block.`,
  contract: cometContract(coords),
  via: `Comet · getAssetInfoByAddress(asset).priceFeed → getPrice${atBlock(coords)}`,
  inputs: eventInputs(coords),
});

/** An asset's price on the position page's price list: the Comet's own
 *  `getPrice` on the asset's configured feed, the price its liquidation engine
 *  reads, as the page's read returned it. */
export const cometPriceProv = (sym: string, coords?: CompoundCoords): Provenance => ({
  kind: "chain",
  words: COMET_POSITION_NOTES.price,
  pclass: "oracle",
  summary: `${sym} price in USD — the Comet's \`getPrice\` on the asset's configured price feed, the price its liquidation engine uses. An ETH-quoted market's figure is multiplied by Comet's WETH/USD.`,
  contract: cometContract(coords),
  via: "Comet · getAssetInfoByAddress(asset).priceFeed → getPrice",
});

// ── balances after an event (replay) ─────────────────────────────────────────

/** Signed BASE balance AFTER this event. Ethereum (the index): the chain's
 *  balance at the event's block, presentValue(principal, index) — the block's
 *  end state less the account's later moves in the same block. Base (the
 *  sweep): Σ signed base deltas up to this block. */
export const baseAfterProv = (sym: string, coords: CompoundCoords, side?: "lend" | "borrow"): Provenance => {
  const p = baseAfterSigned(sym, coords);
  const words = side && cometBaseNote(side, "after", coords.source === "sweep");
  return side === "borrow" ? owedProv(p, sym, words!) : { ...p, ...(words ? { words } : {}) };
};

/** A borrowed base balance stated as the amount owed (positive), as the Debt
 *  cell and its ledger state it: the signed receipt, its sign turned. */
const OWED_NOTE = (sym: string) =>
  `Stated as the ${sym} owed: the signed balance below with its sign turned, so a borrow raises it and a repayment lowers it. `;
function owedProv(p: Provenance, sym: string, words: ReceiptNote): Provenance {
  return { ...p, words, summary: `${OWED_NOTE(sym)}${p.summary}` };
}

const baseAfterSigned = (sym: string, coords: CompoundCoords): Provenance =>
  coords.source === "sweep"
    ? {
        kind: "chain",
        words: cometSignedNote("after", true),
        pclass: "indexed",
        summary: `The SIGNED ${sym} base balance the position held AFTER this event — the position's running base, replayed from its own on-chain events (supplies add, withdrawals subtract, a liquidation's cleared debt adds back) in log order up to this block${atBlock(coords)}. > 0 is net lending, < 0 is net borrowing. This is the nominal PRINCIPAL flow — interest the position earns/owes since each move is not added (that is a derived layer).`,
        contract: cometContract(coords),
        via: `${captureVia(coords)} · Σ ±amount across Supply/Withdraw/AbsorbDebt logs · in on-chain order`,
        inputs: eventInputs(coords),
      }
    : {
        kind: "chain",
        words: cometSignedNote("after", false),
        pclass: "state",
        verify: stateVerify("balanceOf − borrowBalanceOf", coords.blockNumber),
        summary: `The SIGNED ${sym} base balance the position held AFTER this event${atBlock(coords)}, interest included — what balanceOf minus borrowBalanceOf returns there. Comet stores a principal per account and two indexes per market; the balance is the principal at the supply index (≥ 0) or the borrow index (< 0), each read at this block. Where the account moved again later in the same block, those moves are taken back off the block's end balance. > 0 is net lending, < 0 is net borrowing.`,
        contract: cometContract(coords),
        via: `Comet · userBasic(account).principal and totalsBasic() indexes at the block · principal × index ÷ 1e15`,
        inputs: eventInputs(coords),
      };

/** Interest the base accrued since the account's previous row in this market:
 *  the balance just before this event less the balance just after the previous
 *  one, where no event moved it between. Ethereum only. */
export const baseInterestProv = (
  sym: string,
  side: "lend" | "borrow",
  coords: CompoundCoords,
  /** The interest and a balance either side of it, in token units. */
  balance: Parameters<typeof interestRows>[0],
): Provenance => ({
  kind: "chain-derived",
  words: side === "lend" ? AAVE_EVENT_NOTES.earnedSince : AAVE_EVENT_NOTES.chargedSince,
  pclass: "state",
  summary: `${side === "lend" ? "Interest the lent" : "Interest charged on the borrowed"} ${sym} since the account's previous event in this market — the previous event's principal at this block's ${side === "lend" ? "supply" : "borrow"} index, less the balance after the previous event${atBlock(coords)}. Comet accrues continuously and logs nothing for it, so it shows on the next event.`,
  contract: cometContract(coords),
  via: "principal at the previous event × (index here − index there) ÷ 1e15",
  formula: "before − previous after",
  inputs: [...interestRows(balance), ...eventInputs(coords)],
});

/** Collateral balance of one asset AFTER this event = Σ that asset's collateral deltas. */
export const collateralAfterProv = (sym: string, coords: CompoundCoords): Provenance => ({
  kind: "chain",
  words: COMET_EVENT_NOTES.collateralAfter,
  pclass: "state",
  verify: replayCheck("collateralBalanceOf", coords.blockNumber),
  summary: `The ${sym} collateral the position held AFTER this event — the position's running collateral in this asset, replayed from its own on-chain events (collateral supplies add, withdrawals and liquidations subtract) in log order up to this block${atBlock(coords)}. Collateral does not accrue in Comet, so the replay is exact.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · Σ ±amount across SupplyCollateral/WithdrawCollateral/AbsorbCollateral logs · in on-chain order`,
  inputs: eventInputs(coords),
});

// ── reconstructed before an event (after − change) ───────────────────────────

/** Signed BASE balance BEFORE this event = base after − the signed base amount
 *  this event moved. Arithmetic over two on-chain figures (the replayed after
 *  and the logged delta) — every leaf is on-chain, so chain-derived and it stays
 *  in the chain-state view. Same nominal-principal basis as the after (accrued
 *  interest is a separate layer). */
export const baseBeforeProv = (sym: string, coords: CompoundCoords, side?: "lend" | "borrow"): Provenance => {
  const p = baseBeforeSigned(sym, coords);
  const words = side && cometBaseNote(side, "before", coords.source === "sweep");
  return side === "borrow"
    ? {
        ...owedProv(p, sym, words!),
        inputs: eventInputs(coords, [
          { label: "after", kind: "chain", pclass: "indexed", note: `${sym} owed after this event` },
          {
            label: "change",
            kind: "chain",
            pclass: "emitted",
            note: "this event's base amount, as it moves the amount owed",
          },
        ]),
      }
    : { ...p, ...(words ? { words } : {}) };
};

const baseBeforeSigned = (sym: string, coords: CompoundCoords): Provenance => ({
  kind: "chain-derived",
  words: cometSignedNote("before", coords.source === "sweep"),
  pclass: "indexed",
  summary:
    coords.source === "sweep"
      ? `The SIGNED ${sym} base balance the position held BEFORE this event — the after-balance minus this event's own signed base amount (after − change), reconstructed in the browser from the replayed after and the logged delta. Nominal principal, same basis as the after (accrued interest is a separate layer).`
      : `The SIGNED ${sym} base balance the position held BEFORE this event — the after-balance minus this event's own signed base amount (after − change). The after is the chain's balance at the block, so this is too, interest to this block included.`,
  contract: cometContract(coords),
  via: "base after − signed amount",
  formula: "after − change",
  // Operand rows: the driver (reconstructTransition) fills the values it
  // actually subtracted; the vocabulary owns the labels + grain.
  inputs: eventInputs(coords, [
    { label: "after", kind: "chain", pclass: "indexed", note: `signed ${sym} base after this event` },
    { label: "change", kind: "chain", pclass: "emitted", note: "this event's signed base amount" },
  ]),
});

/** Collateral balance of one asset BEFORE this event = collateral after − the
 *  moved amount. Every leaf on-chain, so chain-derived; collateral is non-earning,
 *  so the reconstruction is exact. */
export const collateralBeforeProv = (sym: string, coords: CompoundCoords): Provenance => ({
  kind: "chain-derived",
  words: COMET_EVENT_NOTES.collateralBefore,
  pclass: "state",
  summary: `The ${sym} collateral the position held BEFORE this event — the after-balance minus this event's own collateral amount (after − change), reconstructed in the browser from the replayed after and the logged delta. Collateral doesn't accrue in Comet, so this is exact.`,
  contract: cometContract(coords),
  via: "collateral after − amount",
  formula: "after − change",
  inputs: eventInputs(coords, [
    { label: "after", kind: "chain", pclass: "state", note: `replayed ${sym} collateral after this event` },
    { label: "change", kind: "chain", pclass: "emitted", note: "this event's collateral amount (signed)" },
  ]),
});

// ── position-card balances ───────────────────────────────────────────────────

/** Position-card SIGNED base balance for a market. */
export const positionBaseProv = (sym: string, side: "lend" | "borrow", coords: CompoundCoords): Provenance => ({
  kind: "chain",
  words: side === "lend" ? COMET_POSITION_NOTES.lentLast : COMET_POSITION_NOTES.owedLast,
  pclass: "indexed",
  summary: `Base ${side === "lend" ? "lent" : "borrowed"} (${sym}) — the position's balance on chain at its last event, interest to then included (the last row of its timeline). ${side === "lend" ? "Positive base: it earns the supply rate." : "Negative base: it pays the borrow rate."}`,
  contract: cometContract(coords),
  via: `Comet · userBasic(account).principal × the index at the last event's block`,
  inputs: eventInputs(coords),
});

/** Position-card CURRENT base value WITH interest — the Slice-2 chain read.
 *  This is chain-DIRECT (a live `eth_call`), not a replay, so it shows even under
 *  on-chain-only; the principal/accrued split derived from it is the derived layer. */
export const currentBaseProv = (
  sym: string,
  side: "lend" | "borrow",
  coords: CompoundCoords,
  block: number | null,
): Provenance => ({
  kind: "chain",
  words: side === "lend" ? COMET_POSITION_NOTES.lent : COMET_POSITION_NOTES.owed,
  pclass: "state",
  verify: stateVerify(side === "lend" ? "balanceOf" : "borrowBalanceOf", block),
  summary: `Current ${sym} base with accrued interest — the ${side === "lend" ? "lent balance the position has earned to (supply rate applied)" : "debt the position owes (borrow rate applied)"}, read live from the Comet contract${block != null ? ` at block ${block}` : ""}. Unlike the event replay (principal only), this applies the live Comet index, so it is the true current amount. Maintained head-lagged by the chain refresher.`,
  contract: cometContract(coords),
  via: `Comet · ${side === "lend" ? "balanceOf" : "borrowBalanceOf"}`,
  inputs:
    block != null
      ? [{ label: "block", value: String(block), kind: "chain", pclass: "state", note: "chain read block" }]
      : [],
});

/** ACCRUED interest on the base — the split that lights up the economics tower.
 *  It is the live current value (chain, with interest) MINUS the principal
 *  reconstructed from the event replay — a difference of two chain-true
 *  quantities, so `chain-derived` (it survives the on-chain-only gate; the same
 *  ruling as the before-balance reconstruction above and Spark's debt-interest
 *  split). Exact when the event capture is complete from the position's genesis. */
export const accruedBaseProv = (sym: string, side: "lend" | "borrow", coords: CompoundCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `Interest ${side === "borrow" ? "accrued on the borrow" : "earned on the supply"} (${sym}) — the live current base value (which already includes interest) minus the nominal principal replayed from the position's own base moves. Exact when the captured event history is complete from the position's first base move.`,
  contract: cometContract(coords),
  via: `current (Comet ${side === "borrow" ? "borrowBalanceOf" : "balanceOf"}) − principal (Σ replayed base amounts)`,
  inputs: eventInputs(coords),
});

/** Position-card collateral balance for one asset. */
export const positionCollateralProv = (sym: string, coords: CompoundCoords): Provenance => ({
  kind: "chain",
  words: COMET_POSITION_NOTES.collateral,
  pclass: "state",
  verify: replayCheck("collateralBalanceOf", coords.blockNumber),
  summary: `The ${sym} collateral the position holds — replayed from the position's own collateral supplies and withdrawals (and liquidations) for this market. Non-earning, so exact.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · Σ ±amount across SupplyCollateral/WithdrawCollateral/AbsorbCollateral logs`,
  inputs: eventInputs(coords),
});

// ── closed-card peaks (highest recorded amounts) ─────────────────────────────

const peakBaseNote = (side: "lend" | "borrow", swept: boolean): ReceiptNote =>
  side === "lend"
    ? swept
      ? COMET_POSITION_NOTES.peakLentSwept
      : COMET_POSITION_NOTES.peakLent
    : swept
      ? COMET_POSITION_NOTES.peakOwedSwept
      : COMET_POSITION_NOTES.peakOwed;

/** Highest recorded base peak on a closed/liquidated card — the deepest (borrow)
 *  or highest (lend) excursion of the SIGNED base lane replayed from the
 *  position's own logs. A max over the replayed series, so chain-derived. */
export const peakBaseProv = (sym: string, side: "lend" | "borrow", coords: CompoundCoords): Provenance => ({
  kind: "chain-derived",
  words: peakBaseNote(side, coords.source === "sweep"),
  pclass: "indexed",
  summary:
    side === "borrow"
      ? `The highest ${sym} borrow this position ever recorded at an event — the deepest point of its signed base balance across its rows${coords.source === "sweep" ? ", replayed from its own Supply/Withdraw/AbsorbDebt logs (principal only: interest accrues with no log of its own, so the true peak debt can sit slightly above)" : ", each the chain's balance at its block, interest included"}. A residue at or below the market's dust threshold reads as zero.`
      : `The highest ${sym} lent balance this position ever recorded at an event — the highest point of its signed base balance across its rows${coords.source === "sweep" ? ", replayed from its own Supply/Withdraw/AbsorbDebt logs (principal only: interest earned between events has no log of its own)" : ", each the chain's balance at its block, interest included"}. A residue at or below the market's dust threshold reads as zero.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · ${side === "borrow" ? "floor(−min(base after))" : "floor(max(base after))"} across the replayed base lane · dust-clamped`,
  inputs: eventInputs(coords),
});

/** Highest recorded collateral for one asset on a closed/liquidated card. */
export const peakCollateralProv = (sym: string, coords: CompoundCoords): Provenance => ({
  kind: "chain-derived",
  words: COMET_POSITION_NOTES.peakCollateral,
  pclass: "indexed",
  summary: `The most ${sym} collateral this position ever held — the highest point of that asset's replayed collateral lane across its SupplyCollateral/WithdrawCollateral/TransferCollateral/AbsorbCollateral logs. Collateral doesn't accrue in Comet, so the replay is exact.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · floor(max(collateral after)) across the collateral lane`,
  inputs: eventInputs(coords),
});

// ── lifetime flows (economics tower) ─────────────────────────────────────────

/** The lifetime flow buckets the economics tower draws. Base flows are the
 *  zero-crossing decomposition of the running signed balance (Comet's own
 *  semantics: a supply into a negative balance repays first; a withdraw below
 *  zero is a borrow); collateral flows sum per asset. */
export type CompoundLifetimeFlow =
  | "deposited"
  | "withdrawn"
  | "borrowed"
  | "repaid"
  | "absorbed debt"
  | "absorb credit"
  | "interest earned"
  | "interest charged"
  | "supplied collateral"
  | "withdrawn collateral"
  | "absorbed collateral"
  | "received collateral"
  | "transferred collateral";

/** A flow's name in a receipt's opening words, where the key is an absorb
 *  word the docs reserve for the function. */
export const FLOW_NAME: Partial<Record<CompoundLifetimeFlow, string>> = {
  "absorbed debt": "debt cleared at liquidation",
  "absorb credit": "left over after the liquidation",
  "absorbed collateral": "collateral seized at liquidation",
};

const FLOW_STORY: Record<CompoundLifetimeFlow, string> = {
  deposited: "the base this position lent in (supplies while the running balance was ≥ 0)",
  withdrawn: "the lent base withdrawn back out (withdrawals down to a zero balance)",
  borrowed: "the base drawn below zero — Comet's borrow is a withdrawal past the account's own balance",
  repaid: "the base supplied back against a negative balance — Comet's repay is a supply that clears debt first",
  "absorbed debt":
    "the debt the protocol cleared for this account in liquidations: the part of each AbsorbDebt's basePaidOut that took the base balance from negative up to zero",
  "absorb credit":
    "the rest of each AbsorbDebt's basePaidOut: what the protocol paid out for the seized collateral past the debt, left to the account as a supplied balance",
  "interest earned": "the interest the lent base earned between the position's events, row by row",
  "interest charged": "the interest the borrowed base was charged between the position's events, row by row",
  "supplied collateral": "every collateral amount this position supplied",
  "withdrawn collateral": "every collateral amount this position withdrew back out",
  "absorbed collateral": "the collateral the protocol seized in liquidations (AbsorbCollateral)",
  "received collateral":
    "collateral moved IN from another Comet account (transferAsset) — custody arrived here without a fresh deposit",
  "transferred collateral":
    "collateral moved OUT to another Comet account (transferAsset) — custody left here without a withdrawal to a wallet",
};

/** A lifetime-flow total — Σ event amounts over the position's whole captured
 *  history, with base flows split at the running balance's zero crossings.
 *  Every leaf is an emitted on-chain amount and the split mirrors Comet's own
 *  supply-repays-first / withdraw-borrows semantics, so chain-derived. */
export const lifetimeFlowProv = (flow: CompoundLifetimeFlow, sym: string, coords: CompoundCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `Lifetime ${FLOW_NAME[flow] ?? flow} (${sym}) — ${FLOW_STORY[flow]}, summed over the position's whole captured history. Base flows split at the running balance's zero crossings — Comet's own semantics (a supply repays debt first; a withdraw past the balance is a borrow). Shown only when the replayed net matches the current balance (a complete capture).`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · Σ amount across the position's own logs · split at zero crossings`,
  inputs: eventInputs(coords),
});

/** Net lent PRINCIPAL — the tower's supply base line when the lender's
 *  interest split renders: Σ (deposited − withdrawn) from the position's own
 *  events; the earned segment sits on top (principal + interest = balanceOf). */
export const lendPrincipalProv = (sym: string, coords: CompoundCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `Lent ${sym} PRINCIPAL — the net of every supply and withdrawal the position's own events moved, across its whole captured history. The interest earned on it is the separate segment above it (principal + interest = the live Comet balanceOf).`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · Σ (deposited − withdrawn) · genesis → head`,
  inputs: eventInputs(coords),
});

/** Net borrowed PRINCIPAL — the tower's debt base line when the interest split
 *  renders: Σ (borrowed − repaid − absorbed debt) from the position's own
 *  events. Principal only; the accrued segment sits on top (principal +
 *  interest = the live borrowBalanceOf). */
export const debtPrincipalProv = (sym: string, coords: CompoundCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `Borrowed ${sym} PRINCIPAL — the net of every draw, repayment and liquidation the position's own events moved, across its whole captured history. Principal only — the interest accrued since each draw is the separate accrued segment above it (principal + interest = the live Comet borrowBalanceOf).`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · Σ (borrowed − repaid − absorbed) · genesis → head`,
  inputs: eventInputs(coords),
});

// ── the absorb, split into what it cleared and what it credited ─────────────
// Comet's AbsorbDebt emits one figure, basePaidOut: the new base balance less
// the old. The debt the absorb cleared is the part of it that took a negative
// balance up to zero; the rest is credit left to the account as a lent balance.

/** The debt the absorb cleared: min(basePaidOut, −balance before). */
export const absorbDebtClearedProv = (
  sym: string,
  coords: CompoundCoords,
  vals: { paidOut: string; before: string },
): Provenance => ({
  kind: "chain-derived",
  words: COMET_EVENT_NOTES.cleared,
  pclass: "emitted",
  formula: "min(basePaidOut, −balance before)",
  verify: txVerify(coords),
  summary: `Debt paid off by the market (${sym}) — the part of the AbsorbDebt event's basePaidOut that took the account's base balance from negative up to zero${atBlock(coords)}.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · AbsorbDebt log · basePaidOut, less any part past zero`,
  inputs: eventInputs(coords, [
    { label: "basePaidOut", value: vals.paidOut, kind: "chain", note: "AbsorbDebt" },
    { label: "balance before", value: vals.before, kind: "chain-derived", note: "balance after − basePaidOut" },
  ]),
});

/** The credit past the debt: basePaidOut − debt cleared, left as a lent balance. */
export const absorbCreditProv = (
  sym: string,
  coords: CompoundCoords,
  vals: { paidOut: string; cleared: string },
): Provenance => ({
  kind: "chain-derived",
  words: COMET_EVENT_NOTES.leftOver,
  pclass: "emitted",
  formula: "basePaidOut − debt cleared",
  verify: txVerify(coords),
  summary: `Left over, credited to this address (${sym}) — what the protocol paid out for the seized collateral was larger than the debt${atBlock(coords)}, and the difference stays with the account as a supplied balance that earns interest and can be withdrawn.`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · AbsorbDebt log · basePaidOut − debt cleared`,
  inputs: eventInputs(coords, [
    { label: "basePaidOut", value: vals.paidOut, kind: "chain", note: "AbsorbDebt" },
    {
      label: "debt cleared",
      value: vals.cleared,
      kind: "chain-derived",
      note: "the part of basePaidOut that took the balance up to zero",
      step: true,
    },
  ]),
});

/** The total credited, in dollars: the AbsorbDebt event's usdValue. */
export const absorbCreditedUsdProv = (sym: string, coords: CompoundCoords, vals: { paidOut: string }): Provenance => ({
  kind: "chain",
  words: COMET_EVENT_NOTES.creditedUsd,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `What the protocol paid out for the seized collateral, in dollars. The AbsorbDebt event's usdValue${atBlock(coords)}, which is basePaidOut valued at the Comet's ${sym} price. Comet computes it as each seized asset's value times that asset's liquidation factor, added up.${quoteNote(coords)}`,
  contract: cometContract(coords),
  via: `${captureVia(coords)} · AbsorbDebt log · usdValue`,
  inputs: eventInputs(coords, [{ label: "basePaidOut", value: vals.paidOut, kind: "chain", note: "AbsorbDebt" }]),
});

/** What the protocol kept: seized value − credited value, both emitted.
 *  `short`: it credited more than it took, and its reserves paid the rest. */
export const absorbKeptProv = (
  coords: CompoundCoords,
  vals: { seizedUsd: string; creditedUsd: string; short: boolean },
): Provenance => ({
  kind: "chain-derived",
  words: vals.short ? COMET_EVENT_NOTES.reservesPaid : COMET_EVENT_NOTES.penalty,
  pclass: "emitted",
  formula: "seized − paid out",
  verify: txVerify(coords),
  summary: `The liquidation penalty — the part of the seized collateral's value the protocol did not pay out to the account, which stays with the protocol${atBlock(coords)}. It is what the liquidation cost the account: collateral worth the seized value went out, and debt cleared plus any balance left over, worth the paid-out value, came back.`,
  contract: cometContract(coords),
  via: "Σ AbsorbCollateral usdValue − AbsorbDebt usdValue",
  inputs: eventInputs(coords, [
    { label: "seized", value: vals.seizedUsd, kind: "chain", note: "Σ AbsorbCollateral usdValue" },
    { label: "paid out", value: vals.creditedUsd, kind: "chain", note: "AbsorbDebt usdValue" },
  ]),
});

/** A collateral asset's factors, read from the Comet one block before the absorb. */
export const absorbFactorProv = (
  sym: string,
  which: "liquidate factor" | "liquidation factor",
  coords: CompoundCoords,
  vals: { value: string; readBlock: number },
): Provenance => ({
  kind: "chain",
  words: which === "liquidate factor" ? COMET_EVENT_NOTES.liquidateFactor : COMET_EVENT_NOTES.creditFactor,
  pclass: "state",
  verify: stateVerify("getAssetInfoByAddress", vals.readBlock),
  summary: `${sym}'s ${which} in this market, ${vals.value}, read from the Comet's asset settings at block ${vals.readBlock}, the block before the liquidation. ${which === "liquidate factor" ? "The share of the asset's value that counts toward the liquidation point." : "The share of the asset's value paid out to the account when it is liquidated."}`,
  contract: cometContract(coords),
  via: `Comet.getAssetInfoByAddress(${sym}) · block ${vals.readBlock}`,
  inputs: eventInputs(coords),
});

/** The liquidation line at the absorb: Σ seized value × liquidate factor. */
export const absorbLineProv = (coords: CompoundCoords, vals: { terms: string; readBlock: number }): Provenance => ({
  kind: "chain-derived",
  words: COMET_EVENT_NOTES.point,
  pclass: "state",
  formula: "Σ collateral value × liquidate factor",
  verify: txVerify(coords),
  summary: `The account's liquidation point at the liquidation. Each collateral asset's value at the liquidation's prices (its AbsorbCollateral usdValue) times its liquidate factor, read at block ${vals.readBlock}, added up. Debt worth more than this is what lets anyone call absorb.`,
  contract: cometContract(coords),
  via: `${vals.terms}`,
  inputs: eventInputs(coords),
});

/** The debt in dollars at the absorb: debt cleared × the base oracle price. */
export const absorbDebtUsdAtLineProv = (sym: string, coords: CompoundCoords, vals: { debt: string }): Provenance => ({
  kind: "chain-derived",
  words: COMET_EVENT_NOTES.debtAtPoint,
  pclass: "emitted",
  formula: "debt × base price",
  verify: txVerify(coords),
  summary: `Debt at the liquidation, in dollars (${sym}) — the debt the liquidation cleared times the ${sym} price the AbsorbDebt event carries (its usdValue over basePaidOut)${atBlock(coords)}, as Comet compares it with the liquidation point.${quoteNote(coords)}`,
  contract: cometContract(coords),
  via: `debt ${vals.debt} ${sym} × AbsorbDebt usdValue ÷ basePaidOut`,
  inputs: eventInputs(coords),
});
