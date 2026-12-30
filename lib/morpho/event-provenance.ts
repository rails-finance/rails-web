// Morpho provenance vocabulary (chain-state tier).
// ----------------------------------------------------------------------------
// Every position value traces to a Morpho Blue event field or a sum of them
// (collateral, borrowed/supplied principal, share balances) — so every Provenance
// here is `kind:"chain"`. This IS the chain-state surface. The only derived figure
// (current debt WITH accrued interest = borrow shares × the market index, and any
// LTV) belongs to a later `<Layer>`, not this file — the dump's interest stream
// doesn't reach T, so that conversion can't be chain-direct here.
//
// Values replay the captured morpho_* events.

import { sinceOpened } from "@/lib/shared/event-notes";
import {
  MORPHO_EVENT_NOTES,
  MORPHO_MARKET_NOTES,
  MORPHO_POSITION_NOTES,
  morphoHealthNote,
  morphoOwedNote,
  morphoPrincipalNote,
} from "./receipt-notes";
import { decimalSub, DIFFERENCE_NOTE, formatExact, formatExactDecimal, groupDigits } from "@/lib/utils/format";
import type { MorphoContext } from "@/lib/shared/types/event-shape";
import type { CaptureSource } from "@/lib/shared/capture-source";
import type { Provenance, ProvInput, ProvVerify } from "@/components/shared/provenance";
import { explorerUrl, MAINNET_CHAIN_ID, type ChainId } from "@/lib/shared/chains";
import { MORPHO_ADDRESSES, morphoBlueContract } from "./asset-catalog";
import { formatDate } from "@/lib/date";
import { MORPHO_APY_FORMULA, morphoApy, morphoRatePerSecondRaw } from "./terms";
import { isCallsPrice, type MorphoPriceGives } from "./use-market-at-block";
import type { MorphoIndexRead, MorphoSupplyHeld } from "@/lib/sources/api/morpho-positions";

const MORPHO = { name: "Morpho Blue", address: MORPHO_ADDRESSES.MORPHO_BLUE };
/** The singleton on the receipt's chain (Arbitrum's is its own address). */
const blueOf = (coords?: MorphoCoords) => (coords?.chainId === 42161 ? morphoBlueContract(coords.chainId) : MORPHO);

// Custody, not origin — the via line's leading segment only (the embedded
// receipt renderer drops it; provenance-receipts-grammar §3). Summaries state
// what a value means on chain, never which store delivered it.
//
// Two custodies, because the same cards now serve two lanes. On Ethereum the
// decoded logs come out of the rails-server index; on Base there is no index
// and the route sweeps the singleton's own logs when the page asks. A receipt
// that named an index behind a Base page would be pointing the reader at
// something that does not exist, so the card passes which one it is on
// (`MorphoCoords.source`, from the page's CaptureSourceProvider).
const MORPHO_INDEX_VIA = "captured Morpho events (morpho_*)";
const MORPHO_SWEEP_VIA = "live chunked eth_getLogs sweep of the singleton's own logs";
const captureVia = (coords?: MorphoCoords): string =>
  coords?.source === "sweep" ? MORPHO_SWEEP_VIA : MORPHO_INDEX_VIA;

/** The Solidity event each timeline action decodes from — surfaced on the via
 *  line so the receipt names the actual log, not just the field. */
const MORPHO_LOG: Record<string, string> = {
  supply: "Supply",
  withdraw: "Withdraw",
  borrow: "Borrow",
  repay: "Repay",
  supply_collateral: "SupplyCollateral",
  withdraw_collateral: "WithdrawCollateral",
  liquidation: "Liquidate",
};

export interface MorphoCoords {
  txHash?: string;
  blockNumber?: number;
  marketId?: string;
  owner?: string;
  /** Which chain the value lives on — drives every "confirm it yourself"
   *  link. Ethereum when absent, so the L1 pages render as before. */
  chainId?: ChainId;
  /** How the decoded logs reached the page — the custody line. "index" when
   *  absent (the default every indexed page relies on). */
  source?: CaptureSource;
  /** The position's previous row, where the page holds it. */
  previous?: { debtAfter: string; block: number };
}

const atBlock = (coords?: MorphoCoords): string =>
  coords?.blockNumber != null ? ` at block ${coords.blockNumber}` : "";

/** Block-explorer tx-logs link for an emitted event field — zero-RPC, link
 *  only. The explorer is the chain's own (Basescan for a Base coordinate). */
const txVerify = (coords?: MorphoCoords): ProvVerify | undefined =>
  coords?.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(coords.chainId ?? MAINNET_CHAIN_ID, "tx-logs", coords.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;

/** State-read proof: re-run the Morpho.position eth_call yourself (an archive node
 *  for a historical block). Morpho's on-chain position struct stores collateral and
 *  borrowShares, so the replayed after-balances equal the slot and verify this way. */
const stateVerify = (coords?: MorphoCoords): ProvVerify => ({
  kind: "recompute",
  text:
    coords?.blockNumber != null
      ? `To check: ask any archive node for Morpho.position at block ${coords.blockNumber}.`
      : "To check: ask any node for Morpho.position.",
});

function eventInputs(coords: MorphoCoords | undefined, extra: ProvInput[] = []): ProvInput[] {
  const inputs: ProvInput[] = [...extra];
  if (coords?.marketId)
    inputs.push({ label: "market", value: coords.marketId, kind: "chain", note: "Morpho market id" });
  if (coords?.owner) inputs.push({ label: "owner", value: coords.owner, kind: "chain", note: "position owner" });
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

/** Signed amount of the token this event moved (collateral or loan asset).
 *  Pass `eventType` so the via names the actual log — a liquidation's
 *  collateral delta is the Liquidate log's `seizedAssets`, not an `assets`
 *  field (Liquidate carries no `assets`). */
export const assetsDeltaProv = (
  sym: string,
  side: "loan" | "collateral",
  coords: MorphoCoords,
  eventType?: string,
): Provenance => {
  const isLiq = eventType === "liquidation";
  const log = eventType ? MORPHO_LOG[eventType] : undefined;
  return {
    kind: "chain",
    // Lenders' rows are on Base, whose notes are not written yet.
    words: isLiq
      ? MORPHO_EVENT_NOTES.seized
      : side === "collateral"
        ? MORPHO_EVENT_NOTES.heldMoved
        : eventType === "borrow" || eventType === "repay"
          ? MORPHO_EVENT_NOTES.owedMoved
          : undefined,
    pclass: "emitted",
    verify: txVerify(coords),
    summary: isLiq
      ? `Collateral (${sym}) seized in this liquidation — the collateral the liquidator took, decoded from the log Morpho Blue emitted${atBlock(coords)} and scaled by the token's decimals.`
      : `The ${side === "loan" ? "loan" : "collateral"} asset (${sym}) this operation moved — the amount the event carries, decoded from the log Morpho Blue emitted${atBlock(coords)} and scaled by the token's decimals.`,
    contract: blueOf(coords),
    via: `${captureVia(coords)} · ${log ? `${log} log · ` : ""}${isLiq ? "seizedAssets" : "assets"}`,
    inputs: eventInputs(coords),
  };
};

/** Third-party action: the position owner neither signed the transaction nor
 *  made the Morpho call. Chain-derived over three chain facts — the tx
 *  envelope's sender, the event's own `caller` param, and the owner
 *  (on_behalf) — each compared against the owner. */
export const externalActorProv = (
  args: { eventType: string; owner: string; txFrom: string; caller: string },
  coords: MorphoCoords,
): Provenance => ({
  kind: "chain-derived",
  words: MORPHO_EVENT_NOTES.thirdParty,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `This ${args.eventType.replace(/_/g, " ")} was executed by a third party. The position owner neither signed the transaction nor made the Morpho call. The transaction sender and the event's caller param (msg.sender, authorized for the position) are both chain facts${atBlock(coords)}; each is compared against the owner. Bundler-routed flows keep the owner as signer and contract-owned positions keep the owner as caller.`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · tx envelope from + ${MORPHO_LOG[args.eventType] ?? args.eventType} caller param vs owner`,
  inputs: eventInputs(coords, [
    { label: "position owner", value: args.owner, kind: "chain", note: "whose position this event moved (onBehalf)" },
    {
      label: "transaction sender",
      value: args.txFrom,
      kind: "chain",
      note: "signed the transaction (tx envelope from)",
    },
    {
      label: "caller",
      value: args.caller,
      kind: "chain",
      note: "msg.sender at Morpho Blue (the event's caller param)",
    },
  ]),
});

/** Collateral the position holds AFTER this event = Σ collateral deltas. */
export const collateralAfterProv = (sym: string, coords: MorphoCoords): Provenance => ({
  kind: "chain",
  words: MORPHO_EVENT_NOTES.heldAfter,
  pclass: "state",
  verify: stateVerify(coords),
  summary: `Collateral (${sym}) the position held after this event — the position's running collateral, replayed from its on-chain events (deposits add, withdrawals and liquidation seizures subtract) in log order up to this block${atBlock(coords)}. Collateral doesn't accrue, so the replay is exact.`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · Σ ±assets across SupplyCollateral/WithdrawCollateral/Liquidate logs · in on-chain order`,
  inputs: eventInputs(coords),
});

/** Net borrowed PRINCIPAL after = Σ (borrow − repay) assets. */
export const borrowedAfterProv = (sym: string, coords: MorphoCoords): Provenance => ({
  kind: "chain",
  words: morphoPrincipalNote("after"),
  pclass: "indexed",
  summary: `Net borrowed principal (${sym}) after this event — the position's running loan-asset principal, replayed from its on-chain events (draws add; repayments and the debt a liquidation clears — bad debt included — subtract) in log order up to this block${atBlock(coords)}. Principal only: interest accrued since each draw is excluded.`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · Σ ±assets across Borrow/Repay/Liquidate logs · in on-chain order`,
  inputs: eventInputs(coords),
});

/** The values a debt is worked from, in the units the formula takes them. */
const debtWorkingRows = (sym: string, w: NonNullable<MorphoContext["debtWorking"]>): ProvInput[] => {
  const row = (label: string, raw: string, note: string): ProvInput => ({
    label,
    value: groupDigits(raw),
    kind: "chain-derived",
    pclass: "indexed",
    note,
  });
  return [
    row("shares", w.shares, "the position's borrow shares after this event"),
    row(
      "totalBorrowAssets",
      w.totalBorrowAssets,
      `the market's, in ${sym}'s smallest unit. The formula's result is in it too: ${groupDigits(`1${"0".repeat(w.decimals)}`)} make one ${sym}`,
    ),
    row("totalBorrowShares", w.totalBorrowShares, "the market's"),
  ];
};

/** Debt owed AFTER this event = borrow shares after × the market's totals at
 *  the row (toAssetsUp), server mig 352. */
export const debtAfterProv = (
  sym: string,
  coords: MorphoCoords,
  working: MorphoContext["debtWorking"],
): Provenance => ({
  kind: "chain-derived",
  words: morphoOwedNote("after"),
  pclass: "indexed",
  verify: stateVerify(coords),
  summary: `${sym} the position owed after this event${atBlock(coords)}. Its borrow shares after the event priced at the market's totalBorrowAssets ÷ totalBorrowShares there, rounded up as Morpho rounds a debt. Equals Morpho.position(id, user).borrowShares converted at Morpho.market(id) read at the block; the interest accrued up to the block is in it.${working || coords.source === "sweep" || (coords.chainId ?? 1) !== 1 ? "" : " The page does not hold the market's totals at this event."}`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · borrow shares × market totals replayed from Borrow/Repay/Liquidate/AccrueInterest logs`,
  formula: "ceil(shares × (totalBorrowAssets + 1) ÷ (totalBorrowShares + 10^6))",
  inputs: eventInputs(coords, working ? debtWorkingRows(sym, working) : []),
});

/** The debt fields of a row its debt receipts are worked from. */
export type MorphoDebtRow = Pick<MorphoContext, "debtBefore" | "debtAfter" | "debtChange" | "debtLast">;

const PREVIOUS_DEBT = "debt after the previous event";

const owedRow = (label: string, value: string | null | undefined, sym: string, note?: string): ProvInput => ({
  label,
  value: value != null ? `${formatExactDecimal(value)} ${sym}` : "—",
  kind: "chain-derived",
  pclass: "indexed",
  ...(note ? { note } : {}),
});

/** The debt after the previous event: that row's stored figure, or, where the
 *  page does not hold the row, a step worked back from this one's interest. */
const previousDebtRow = (row: MorphoDebtRow, sym: string, coords: MorphoCoords): ProvInput =>
  coords.previous
    ? owedRow(PREVIOUS_DEBT, coords.previous.debtAfter, sym, `that row's debt after, block ${coords.previous.block}`)
    : {
        ...owedRow(PREVIOUS_DEBT, row.debtLast, sym, "debt before less the interest: the previous row is not loaded"),
        kind: "derived",
        step: true,
      };

/** Debt owed BEFORE this event, on the same basis. */
export const debtBeforeProv = (sym: string, coords: MorphoCoords, row: MorphoDebtRow): Provenance => ({
  kind: "chain-derived",
  words: morphoOwedNote("before"),
  pclass: "indexed",
  summary: `${sym} the position owed just before this event. It includes the interest accrued since the previous row.`,
  contract: blueOf(coords),
  via: "borrow shares before × market totals before this event",
  formula: "after − change",
  inputs: eventInputs(coords, [
    owedRow("after", row.debtAfter, sym, "owed after this event"),
    owedRow("change", row.debtChange, sym, "the debt this event added or cleared (signed)"),
  ]),
});

/** The debt once the previous event had run: before this one less the
 *  interest between. */
export const debtLastProv = (sym: string, coords: MorphoCoords, row: MorphoDebtRow): Provenance => ({
  kind: "chain-derived",
  words: MORPHO_EVENT_NOTES.owedLast,
  pclass: "indexed",
  ...(coords.previous
    ? {
        summary: `${sym} owed at the last event. What the position owed once its previous event had run: that row's debt after, its borrow shares at the market's totals then.`,
        inputs: eventInputs(coords, [previousDebtRow(row, sym, coords)]),
      }
    : {
        summary: `${sym} owed at the last event. What the position owed once its previous event had run: the debt just before this event less the interest accrued between the two.`,
        formula: "debt before − interest since the previous event",
        inputs: eventInputs(coords, [
          owedRow("debt before", row.debtBefore, sym, "owed just before this event"),
          owedRow(
            "interest since the previous event",
            row.debtBefore != null && row.debtLast != null ? decimalSub(row.debtBefore, row.debtLast) : null,
            sym,
          ),
        ]),
      }),
});

/** The debt this event added or cleared = debt after − debt before. */
export const debtChangeProv = (sym: string, coords: MorphoCoords, row: MorphoDebtRow): Provenance => ({
  kind: "chain-derived",
  words: MORPHO_EVENT_NOTES.owedChange,
  pclass: "indexed",
  verify: txVerify(coords),
  summary: `${sym} of debt this event added or cleared${atBlock(coords)}. The debt after less the debt before, both at the market's totals. It matches the event's assets to within the one-unit rounding of the share conversion.`,
  contract: blueOf(coords),
  via: "debt after − debt before",
  formula: "debt after − debt before",
  inputs: eventInputs(coords, [owedRow("debt after", row.debtAfter, sym), owedRow("debt before", row.debtBefore, sym)]),
});

/** Interest accrued between the previous row and this one. */
export const interestSincePreviousProv = (sym: string, coords: MorphoCoords, row: MorphoDebtRow): Provenance => ({
  kind: "chain-derived",
  words: MORPHO_EVENT_NOTES.chargedSince,
  pclass: "indexed",
  summary: `${sym} of interest the debt accrued since the position's previous event, up to this one${atBlock(coords)}. The debt just before this event less the debt just after the previous one. The shares did not move between them, so this is the shares × the rise in the market's totalBorrowAssets ÷ totalBorrowShares.`,
  contract: blueOf(coords),
  via: "debt before this event − debt after the previous event",
  formula: "debt before this event − debt after the previous event",
  inputs: eventInputs(coords, [
    owedRow("debt before this event", row.debtBefore, sym),
    previousDebtRow(row, sym, coords),
  ]),
});

/** Net supplied PRINCIPAL after, on the LENDER side = Σ (supply − withdraw)
 *  assets. Only the swept lane replays this axis (the index carries no lender
 *  rows), so it renders only where a feeding lane set it. Principal only —
 *  the interest a supply earns accrues in the market index between events. */
export const suppliedAfterProv = (sym: string, coords: MorphoCoords): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  summary: `Net supplied principal (${sym}) after this event — the wallet's running lender-side principal in this market, replayed from its Supply and Withdraw logs in log order up to this block${atBlock(coords)}. Principal only: the interest the supply has earned since accrues in the market index and is excluded.`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · Σ ±assets across Supply/Withdraw logs · in on-chain order`,
  inputs: eventInputs(coords),
});

/** Net supplied PRINCIPAL BEFORE this event = supplied after − the moved
 *  amount — the same reconstruction the borrowed axis makes. */
export const suppliedBeforeProv = (sym: string, coords: MorphoCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `Net supplied principal (${sym}) before this event — the after-balance minus the amount this event moved (after − change), reconstructed in the browser from the replayed after and the logged delta. Principal only, same basis as the after.`,
  contract: blueOf(coords),
  via: "supplied after − this event's amount",
  formula: "after − change",
  inputs: eventInputs(coords, [
    { label: "after", kind: "chain", pclass: "indexed", note: `replayed supplied ${sym} principal after this event` },
    { label: "change", kind: "chain", pclass: "emitted", note: "the amount this event moved (signed)" },
  ]),
});

/** Supply AFTER this event = supply shares after × the market's totals at the
 *  row (toAssetsDown), rails-server mig 357 on the Base lane. */
export const supplyAfterProv = (sym: string, coords: MorphoCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  verify: stateVerify(coords),
  summary: `${sym} the position's supply stood at after this event${atBlock(coords)}. Its supply shares after the event priced at the market's totalSupplyAssets ÷ totalSupplyShares there, rounded down as Morpho rounds a lender's claim. Equals Morpho.position(id, user).supplyShares converted at Morpho.market(id) read at the block; the interest earned up to the block is in it.`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · supply shares × market totals replayed from Supply/Withdraw/Liquidate/AccrueInterest logs`,
  formula: "floor(shares × (totalSupplyAssets + 1) ÷ (totalSupplyShares + 10^6))",
  inputs: eventInputs(coords),
});

/** Supply BEFORE this event, on the same basis. */
export const supplyBeforeProv = (sym: string, coords: MorphoCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `${sym} the position's supply stood at just before this event. It includes the interest earned since the previous row.`,
  contract: blueOf(coords),
  via: "supply shares before × market totals before this event",
  formula: "after − change",
  inputs: eventInputs(coords, [
    { label: "after", kind: "chain-derived", pclass: "indexed", note: `${sym} supplied after this event` },
    {
      label: "change",
      kind: "chain-derived",
      pclass: "indexed",
      note: "the supply this event added or took out (signed)",
    },
  ]),
});

/** The supply this event added or took out = supply after − supply before. */
export const supplyChangeProv = (sym: string, coords: MorphoCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  verify: txVerify(coords),
  summary: `${sym} of supply this event added or took out${atBlock(coords)}. The supply after less the supply before, both at the market's totals. It matches the event's assets to within the one-unit rounding of the share conversion.`,
  contract: blueOf(coords),
  via: "supply after − supply before",
  inputs: eventInputs(coords),
});

/** The supply's move between the previous row and this one. */
export const supplyGapSincePreviousProv = (sym: string, coords: MorphoCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `${sym} the supply moved between the position's previous event and this one${atBlock(coords)}. The supply just before this event less the supply just after the previous one. The shares did not move between them, so this is the shares × the change in the market's totalSupplyAssets ÷ totalSupplyShares: the interest earned, less any bad debt a liquidation socialised in between.`,
  contract: blueOf(coords),
  via: "supply before this event − supply after the previous event",
  formula: "shares × (ratio now − ratio at the previous row)",
  inputs: eventInputs(coords),
});

/** Collateral BEFORE this event = collateral after − the moved amount. Arithmetic
 *  over two on-chain figures (the replayed after and the logged assets delta), so
 *  chain-derived — it shows in the chain-state view alongside the after it pairs
 *  with. Exact (collateral doesn't accrue). */
export const collateralBeforeProv = (
  sym: string,
  coords: MorphoCoords,
  row: { after?: string; change: string },
): Provenance => ({
  kind: "chain-derived",
  words: MORPHO_EVENT_NOTES.heldBefore,
  pclass: "state",
  summary: `Collateral (${sym}) the position held before this event — the after-balance minus the amount this event moved (after − change), reconstructed in the browser from the replayed after and the logged delta. Collateral doesn't accrue, so this is exact.`,
  contract: blueOf(coords),
  via: "collateral after − this event's amount",
  formula: "after − change",
  inputs: eventInputs(coords, [
    {
      label: "after",
      value: row.after,
      kind: "chain",
      pclass: "state",
      note: `replayed ${sym} collateral after this event`,
    },
    {
      label: "change",
      value: row.change,
      kind: "chain",
      pclass: "emitted",
      note: "the amount this event moved (signed)",
    },
  ]),
});

/** Net borrowed PRINCIPAL BEFORE this event = borrowed after − the moved amount.
 *  Chain-derived on the same principal basis as the after (both replayed from the
 *  on-chain borrow/repay deltas); it shows in the chain-state view alongside that
 *  after. The pclass stays `indexed` — the inspector still narrates that it is a
 *  Rails replay, no single-slot third-party proof — but on-chain provenance, not
 *  step count, is what admits it to the chain-state view. */
export const borrowedBeforeProv = (
  sym: string,
  coords: MorphoCoords,
  row: { after?: string; change: string },
): Provenance => ({
  kind: "chain-derived",
  words: morphoPrincipalNote("before"),
  pclass: "indexed",
  summary: `Net borrowed principal (${sym}) before this event — the after-balance minus the amount this event moved (after − change), reconstructed in the browser from the replayed after and the logged delta. Principal only, same basis as the after (interest since each draw is a derived layer).`,
  contract: blueOf(coords),
  via: "borrowed after − this event's amount",
  formula: "after − change",
  inputs: eventInputs(coords, [
    {
      label: "after",
      value: row.after,
      kind: "chain",
      pclass: "indexed",
      note: `replayed borrowed ${sym} principal after this event`,
    },
    {
      label: "change",
      value: row.change,
      kind: "chain",
      pclass: "emitted",
      note: "the amount this event moved (signed)",
    },
  ]),
});

/** Position-card collateral. */
export const positionCollateralProv = (sym: string, atBlockNum?: number, coords?: MorphoCoords): Provenance => ({
  kind: "chain",
  words: MORPHO_POSITION_NOTES.collateral,
  pclass: "state",
  verify: stateVerify({ blockNumber: atBlockNum }),
  summary: `Collateral (${sym}) the position holds — replayed from the position's collateral deposits and withdrawals (and liquidation seizures)${atBlockNum ? ` at block ${atBlockNum}` : ""}. Exact (collateral doesn't accrue).`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · Σ ±assets across SupplyCollateral/WithdrawCollateral/Liquidate logs`,
});

/** Position-card borrowed principal. */
export const positionBorrowedProv = (sym: string, atBlockNum?: number, coords?: MorphoCoords): Provenance => ({
  kind: "chain",
  words: MORPHO_POSITION_NOTES.borrowed,
  pclass: "indexed",
  summary: `Net borrowed principal (${sym}) — replayed from the position's draws and repayments (and the debt a liquidation cleared)${atBlockNum ? ` at block ${atBlockNum}` : ""}. Principal only; current debt with interest is a derived layer.`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · Σ ±assets across Borrow/Repay/Liquidate logs`,
});

/** A peak's reach: the whole record, or the time since the position last
 *  opened. */
const peakReach = (openedAt?: number) =>
  openedAt == null ? "ever recorded" : `recorded since it last opened on ${formatDate(openedAt)}`;
const peakSpan = (openedAt?: number) => (openedAt == null ? "open → close" : "last open → close");

/** Terminal-card peak collateral — the MAX of the running collateral balance
 *  after each captured event. Collateral only moves when an event touches it
 *  (it doesn't accrue), so the recorded maximum IS the true lifetime peak. */
export const morphoPeakCollateralProv = (sym: string, coords?: MorphoCoords, openedAt?: number): Provenance => ({
  kind: "chain",
  words: openedAt == null ? MORPHO_POSITION_NOTES.peakCollateral : sinceOpened(MORPHO_POSITION_NOTES.peakCollateral),
  pclass: "indexed",
  summary: `The highest ${sym} collateral this position ${peakReach(openedAt)} — the maximum of the running balance after each captured event (deposits, withdrawals, liquidation seizures). Exact: collateral only moves when an event touches it, so the recorded maximum is the true peak.`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · max(collateral after each event) · ${peakSpan(openedAt)}${coords?.marketId ? ` · market ${coords.marketId.slice(0, 10)}…` : ""}`,
});

/** Terminal-card peak borrowed principal — the MAX of the running net borrowed
 *  PRINCIPAL after each captured event. Interest accrues in the market index
 *  between events and is excluded by construction, so the debt actually owed at
 *  that moment sat above this figure by the interest accrued to then. */
export const morphoPeakBorrowedProv = (sym: string, coords?: MorphoCoords): Provenance => ({
  kind: "chain",
  words: MORPHO_POSITION_NOTES.peakBorrowed,
  pclass: "indexed",
  summary: `The highest net borrowed principal (${sym}) this position ever recorded — the maximum of the running principal after each captured event (draws, repayments, debt a liquidation cleared). Principal only: interest accrues in the market index between events, so the debt owed at that moment sat above this figure by the interest accrued to then.`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · max(net principal after each event) · open → close${coords?.marketId ? ` · market ${coords.marketId.slice(0, 10)}…` : ""}`,
});

/** Terminal-card peak debt OWED — the MAX of the debt after each captured
 *  event, each one the borrow shares at the market's totals at that event, so
 *  interest accrued to then is included (the figure the events show). */
export const morphoPeakOwedProv = (sym: string, coords?: MorphoCoords, openedAt?: number): Provenance => ({
  kind: "chain-derived",
  words: openedAt == null ? MORPHO_POSITION_NOTES.peakOwed : sinceOpened(MORPHO_POSITION_NOTES.peakOwed),
  pclass: "indexed",
  summary: `The highest ${sym} debt this position owed at any of its events${openedAt == null ? "" : ` since it last opened on ${formatDate(openedAt)}`} — the maximum of the debt after each captured event, each one the borrow shares at the market's totals at that event, so the interest accrued to then is included. Between events the debt kept growing with interest until the next one.`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · max(debt after each event) · ${peakSpan(openedAt)}${coords?.marketId ? ` · market ${coords.marketId.slice(0, 10)}…` : ""}`,
});

/** Current debt WITH accrued interest = borrow shares converted to assets via
 *  the LIVE market index (toAssetsUp). Unlike the frozen dump (which couldn't
 *  reach the index at T), the `api` arm reads the live per-market index, so this
 *  is the same chain-direct multiply as Maker's art × rate — both operands are
 *  chain reads. The accrued-interest figure is this minus the principal. */
export const morphoCurrentDebtProv = (
  sym: string,
  sharesHuman: string,
  totalBorrowAssets: string,
  totalBorrowShares: string,
  coords?: MorphoCoords,
  index?: MorphoIndexRead,
): Provenance => {
  const totalsAt = !index
    ? "the live per-market totals"
    : index.atHead
      ? `the market's totals from this visit's head read at block ${index.block.toLocaleString("en-US")}, interest accrued to that block`
      : `the market's totals at block ${index.block.toLocaleString("en-US")}`;
  const slotNote = !index
    ? "market slot — live"
    : index.atHead
      ? `market slot at block ${index.block}, accrued to that block (this visit's head read)`
      : `market slot at block ${index.block}`;
  return {
    kind: "chain",
    words: index && !index.atHead ? MORPHO_POSITION_NOTES.owedToRead : MORPHO_POSITION_NOTES.owed,
    pclass: "state",
    summary:
      `Current debt (${sym}) with accrued interest — the position's borrow shares converted to assets through Morpho's share index (toAssetsUp), reading ${totalsAt}. Both operands are chain reads, with no forward projection; the accrued-interest portion is this minus the Σ(borrow − repay) principal.` +
      (index?.stale
        ? ` Rails read those totals on ${formatDate(index.readAt)} and has not refreshed them since, so interest after that date is missing from this figure.`
        : ""),
    source: index ? { block: index.block } : undefined,
    contract: blueOf(coords),
    via: `${captureVia(coords)} · borrowShares → assets (toAssetsUp)${index?.atHead ? " · totals read at the chain head on this visit" : ""}`,
    formula: "shares × (totalBorrowAssets + 1) ÷ (totalBorrowShares + 1e6), rounded up",
    inputs: [
      {
        label: "borrowShares",
        value: sharesHuman,
        kind: "chain",
        pclass: "state",
        note: "position.borrowShares slot (Σ borrow − repay − liquidation shares)",
      },
      { label: "totalBorrowAssets", value: totalBorrowAssets, kind: "chain", pclass: "state", note: slotNote },
      { label: "totalBorrowShares", value: totalBorrowShares, kind: "chain", pclass: "state", note: slotNote },
    ],
  };
};

/** What the position has lent to its market, on a listing or wallet row. */
export const morphoSupplyHeldProv = (
  sym: string,
  supply: Pick<MorphoSupplyHeld, "sharesRaw" | "totalSupplyAssets" | "totalSupplyShares" | "index">,
  coords?: MorphoCoords,
): Provenance => {
  const { index } = supply;
  const at = index ? ` at block ${index.block.toLocaleString("en-US")}` : "";
  const slotNote = `market slot${index ? ` at block ${index.block}` : ""}${index?.atHead ? ", accrued to that block (this visit's head read)" : ""}`;
  return {
    kind: "chain-derived",
    words: index && !index.atHead ? MORPHO_POSITION_NOTES.suppliedToRead : MORPHO_POSITION_NOTES.supplied,
    pclass: "state",
    summary:
      `Supplied (${sym}), interest included. The position's supply shares converted to assets at the market's supply totals${at}, rounded down as Morpho rounds a lender's claim.` +
      (index?.stale
        ? ` Rails read those totals on ${formatDate(index.readAt)} and has not refreshed them since, so interest after that date is missing from this figure.`
        : ""),
    source: index ? { block: index.block } : undefined,
    contract: blueOf(coords),
    via: index?.atHead
      ? "Rails · position(id, user).supplyShares × market(id) supply totals, read at the chain head on this visit"
      : `${captureVia(coords)} · Supply − Withdraw shares → assets (toAssetsDown)`,
    formula: "floor(shares × (totalSupplyAssets + 1) ÷ (totalSupplyShares + 10^6))",
    inputs: [
      {
        label: "supply shares",
        value: supply.sharesRaw,
        kind: "chain",
        pclass: "state",
        note: index?.atHead ? "position slot" : "Σ Supply − Withdraw shares",
      },
      {
        label: "totalSupplyAssets",
        value: supply.totalSupplyAssets ?? "—",
        kind: "chain",
        pclass: "state",
        note: slotNote,
      },
      {
        label: "totalSupplyShares",
        value: supply.totalSupplyShares ?? "—",
        kind: "chain",
        pclass: "state",
        note: slotNote,
      },
    ],
  };
};

// ── Liquidation forensics (the valued legs — loan-token denominated) ─────────
//
// Morpho Blue prices collateral IN THE LOAN TOKEN (IOracle.price(), 1e36) and
// has no USD anywhere — so the forensics legs are valued in the market's own
// loan token, never dollars. The oracle figure is the market's own, read at
// the event's block (mig 112 capture): the exact price the LLTV test and the
// liquidation-incentive math acted on.

/** An oracle price as a receipt takes it: the read's digits as a string,
 *  or a number where they are not held, which the receipt says is approximate. */
export type MorphoPrice = string | number;
const priceNote = (price: MorphoPrice): string => (typeof price === "string" ? "" : ` ${DIFFERENCE_NOTE}`);

/** The market's own oracle at the event's block (loan per 1 collateral).
 *  `before`: the earlier block the price was read at the end of, where it is
 *  the price going into the event. */
export const atBlockOraclePriceProv = (
  collSym: string,
  loanSym: string,
  coords: MorphoCoords,
  price: MorphoPrice,
  before?: number,
): Provenance => ({
  kind: "chain",
  words: before != null ? MORPHO_EVENT_NOTES.priceBefore : MORPHO_EVENT_NOTES.priceAt,
  pclass: "oracle",
  verify: {
    kind: "recompute",
    text:
      (before ?? coords.blockNumber) != null
        ? `To check: ask any archive node for the market oracle's price() at block ${before ?? coords.blockNumber} (the oracle address is in the market's immutable params).`
        : "To check: ask any archive node for the market oracle's price().",
  },
  summary:
    before != null
      ? `${collSym} priced in ${loanSym} at the end of block ${before}, before this event ran, by the market's oracle (IOracle.price(), fixed in the market's immutable params at creation). No USD figure is stated.${priceNote(price)}`
      : `${collSym} priced in ${loanSym} at this event's block — the market's oracle (IOracle.price(), fixed in the market's immutable params at creation), ${coords.source === "sweep" ? "asked for its answer at that block" : "read at the block and captured into the index"}. Morpho's LLTV test and liquidation-incentive math acted on this figure. No USD figure is stated.${priceNote(price)}`,
  contract: blueOf(coords),
  via: `market oracle · price() eth_call at ${before != null ? `block ${before}` : "the event's block"} · 1e36-scaled, decimals-adjusted`,
  inputs: [
    {
      label: `${collSym} price`,
      value: `${price} ${loanSym}`,
      kind: "chain",
      note: before != null ? `oracle price(), end of block ${before}` : "oracle price(), at block",
    },
    ...eventInputs(coords),
  ],
});

/** The seized-collateral leg — seizedAssets × the at-block oracle price. */
export const liqSeizedValueProv = (
  collSym: string,
  loanSym: string,
  coords: MorphoCoords,
  vals: { amount: string; price: MorphoPrice },
): Provenance => ({
  kind: "chain-derived",
  words: MORPHO_EVENT_NOTES.seizedWorth,
  pclass: "oracle",
  formula: "seized × price at block",
  verify: txVerify(coords),
  summary: `What the seized collateral was worth at the moment of the liquidation — in the market's loan asset: the Liquidate log's seizedAssets times the market oracle's price at the event's block. Both factors are chain values pinned to this block; the denomination is the loan asset because that is the only unit Morpho prices in.${priceNote(vals.price)}`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · Liquidate log · seizedAssets × oracle price at block`,
  inputs: [
    { label: "seized", value: `${vals.amount} ${collSym}`, kind: "chain", note: "Liquidate · seizedAssets" },
    { label: "price at block", value: `${vals.price} ${loanSym}`, kind: "chain", note: "market oracle price()" },
    ...eventInputs(coords),
  ],
});

/** The cleared-loan leg — repaidAssets (+ any bad debt), already loan units. */
export const liqClearedValueProv = (loanSym: string, coords: MorphoCoords, vals: { amount: string }): Provenance => ({
  kind: "chain",
  words: MORPHO_EVENT_NOTES.cleared,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The ${loanSym} debt this liquidation cleared — the Liquidate log's repaid assets plus any bad debt the market socialized in the same event, as emitted. No price is applied to this leg.`,
  contract: blueOf(coords),
  via: `${captureVia(coords)} · Liquidate log · repaidAssets + badDebtAssets`,
  inputs: [
    { label: "cleared", value: `${vals.amount} ${loanSym}`, kind: "chain", note: "repaid + bad debt, emitted" },
    ...eventInputs(coords),
  ],
});

/** The realized premium — seized value ÷ cleared − 1, loan-token terms. */
export const liqPremiumProv = (
  loanSym: string,
  coords: MorphoCoords,
  vals: { seized: string; cleared: string },
): Provenance => ({
  kind: "chain-derived",
  words: MORPHO_EVENT_NOTES.premium,
  pclass: "oracle",
  formula: "seized ÷ cleared − 1",
  verify: txVerify(coords),
  summary: `The premium realized on this liquidation — seized collateral value (at the market oracle's price this block, in ${loanSym}) over the loan cleared, minus one. This reproduces the market's Liquidation Incentive Factor as realized by the liquidator; when the event also socialized bad debt, the cleared leg includes it and the figure can fall below the incentive or go negative.`,
  contract: blueOf(coords),
  via: "seized ÷ cleared − 1 · both legs in the market's loan asset",
  inputs: [
    { label: "seized", value: vals.seized, kind: "chain", note: "seizedAssets × price at block" },
    { label: "cleared", value: vals.cleared, kind: "chain", note: "repaid + bad debt" },
    ...eventInputs(coords),
  ],
});

// ── The market around an event (/api/chain/morpho/at-block) ─────────────────

const oracleReadVerify = (block: number): ProvVerify => ({
  kind: "recompute",
  text: `To check: ask any archive node for the market oracle's price() at block ${block} (the oracle address is in the market's immutable params).`,
});

/** Said of a liquidation's price that does not give the seized amount. Nothing
 *  where that could not be worked out. */
const priceMissText = (gives: Exclude<MorphoPriceGives, "seized"> | undefined): string =>
  gives == null
    ? ""
    : ` With the debt cleared and the market's Liquidation Incentive Factor, it does not give the seized amount${
        gives === "written-off" ? ", because part of that debt was written off as bad debt" : ""
      }.`;

/** The health factor or LTV either side of an event: the row's collateral and
 *  debt, both valued at the market oracle at the end of the block before. */
export const morphoHealthAtEventProv = (
  metric: "health factor" | "LTV",
  side: "before" | "after",
  collSym: string,
  loanSym: string,
  coords: MorphoCoords,
  vals: {
    collateral: string;
    debt: string;
    price: MorphoPrice;
    priceBlock: number;
    lltv: number;
    liquidation?: boolean;
    gives?: MorphoPriceGives;
    /** This side of the event owed nothing, so there is no ratio to work out. */
    noDebt?: boolean;
  },
): Provenance => ({
  kind: "chain-derived",
  words: morphoHealthNote(metric, side, !!vals.noDebt),
  pclass: "oracle",
  verify: oracleReadVerify(vals.priceBlock),
  summary: vals.liquidation
    ? `The position's ${metric} ${side} this liquidation. Its ${collSym} collateral and ${loanSym} debt ${side} it, as this row states them, with the collateral valued at ${isCallsPrice(vals.gives) ? `the oracle price the liquidation ran at — the read, at the end of block ${vals.priceBlock}, that reproduces seized = repaid × Liquidation Incentive Factor ÷ price.` : `the market's oracle price at the end of block ${vals.priceBlock}.${priceMissText(vals.gives)}`} Both sides use that one price, so the move is the liquidation's alone.${priceNote(vals.price)}`
    : `The position's ${metric} ${side} this event. Its ${collSym} collateral and ${loanSym} debt ${side} the event, as this row states them, with the collateral valued at the market's oracle price at the end of block ${vals.priceBlock}. Both sides use that one price, so the move is the event's alone.${priceNote(vals.price)}`,
  contract: blueOf(coords),
  via: `market oracle price() at block ${vals.priceBlock} · row collateral and debt`,
  formula: vals.noDebt
    ? undefined
    : metric === "health factor"
      ? "collateral × price × LLTV ÷ debt"
      : "debt ÷ (collateral × price)",
  inputs: [
    { label: "collateral", value: `${vals.collateral} ${collSym}`, kind: "chain", note: `row, ${side} the event` },
    { label: "debt", value: `${vals.debt} ${loanSym}`, kind: "chain", note: `row, ${side} the event` },
    { label: "price", value: `${vals.price} ${loanSym}`, kind: "chain", note: `oracle, block ${vals.priceBlock}` },
    ...(metric === "health factor"
      ? [{ label: "LLTV", value: String(vals.lltv), kind: "chain" as const, note: "market params" }]
      : []),
    ...eventInputs(coords),
  ],
});

/** The inputs of a Borrow APY receipt: the IRM's per-second rate as it
 *  returned it, and the APY the docs compound from it. */
const apyInputs = (yearly: number, note: string) => [
  {
    label: "borrowRateView",
    value: morphoRatePerSecondRaw(yearly),
    kind: "chain" as const,
    pclass: "state" as const,
    note: `per second, WAD, ${note}`,
  },
  {
    label: "Borrow APY",
    value: `${(morphoApy(yearly) * 100).toFixed(2)}%`,
    kind: "chain-derived" as const,
    pclass: "state" as const,
    note: MORPHO_APY_FORMULA,
  },
];

/** The market's Borrow APY at the end of the event's block. */
export const morphoBorrowRateAtBlockProv = (coords: MorphoCoords, block: number, apr: number): Provenance => ({
  kind: "chain-derived",
  words: MORPHO_EVENT_NOTES.borrowRate,
  pclass: "state",
  verify: {
    kind: "recompute",
    text: `To check: ask any archive node for the market IRM's borrowRateView at block ${block}, with the market's params and its market() slots at that block.`,
  },
  summary: `Borrow APY at the end of block ${block}. The interest rate model's per-second rate for the market's state there, compounded over a year as Morpho's docs state it. It moves with the market's utilization, so the debt accrued at this rate only until the next change.`,
  contract: blueOf(coords),
  via: `market IRM · borrowRateView at block ${block} · ${MORPHO_APY_FORMULA}`,
  formula: MORPHO_APY_FORMULA,
  inputs: [...apyInputs(apr, `block ${block}`), ...eventInputs(coords)],
});

/** The market's liquidation incentive factor, from its LLTV. */
export const morphoLifProv = (coords: MorphoCoords, lltv: number, lif: number): Provenance => ({
  kind: "chain-derived",
  words: MORPHO_MARKET_NOTES.incentive,
  pclass: "state",
  verify: txVerify(coords),
  summary: `Liquidation Incentive Factor — the collateral value a liquidator may seize per unit of debt repaid, fixed by the market's LLTV. The whole bonus, the factor less 1, goes to the liquidator.`,
  contract: blueOf(coords),
  via: "Morpho Blue liquidate() · min(1.15, 1 ÷ (0.3 × LLTV + 0.7))",
  formula: "min(1.15, 1 ÷ (0.3 × LLTV + 0.7))",
  inputs: [
    { label: "LLTV", value: String(lltv), kind: "chain", note: "market params" },
    { label: "Liquidation Incentive Factor", value: String(lif), kind: "chain", note: "derived" },
    ...eventInputs(coords),
  ],
});

/** The oracle price a liquidation is valued at: of the reads at the end of the
 *  block before and of its own block, the one that reproduces seized = repaid ×
 *  incentive ÷ price, or the one recorded for the block where neither does. */
export const liqPriceUsedProv = (
  collSym: string,
  loanSym: string,
  coords: MorphoCoords,
  price: MorphoPrice,
  block: number,
  gives: MorphoPriceGives | undefined,
): Provenance => ({
  kind: "chain",
  words: MORPHO_EVENT_NOTES.priceUsed,
  pclass: "oracle",
  verify: oracleReadVerify(block),
  summary: `${collSym} priced in ${loanSym} by the market's oracle at the end of block ${block}, ${
    coords.blockNumber != null && block !== coords.blockNumber
      ? "the block before the liquidation"
      : "the liquidation's block"
  }.${
    !isCallsPrice(gives)
      ? priceMissText(gives)
      : coords.blockNumber != null && block !== coords.blockNumber
        ? ` The oracle updated later in block ${coords.blockNumber}, after the liquidation had run; this earlier price is the one that reproduces the seized amount from the repaid amount and the market's Liquidation Incentive Factor.`
        : " It reproduces the seized amount from the repaid amount and the market's Liquidation Incentive Factor."
  }${priceNote(price)}`,
  contract: blueOf(coords),
  via: `market oracle · price() eth_call at block ${block} · 1e36-scaled, decimals-adjusted`,
  inputs: [
    { label: `${collSym} price`, value: `${price} ${loanSym}`, kind: "chain", note: `oracle price(), block ${block}` },
    ...eventInputs(coords),
  ],
});

/** The market's Borrow APY now, from the live chain read. */
export const morphoBorrowRateNowProv = (apr: number): Provenance => ({
  kind: "chain-derived",
  words: MORPHO_POSITION_NOTES.borrowRate,
  pclass: "state",
  summary: `Borrow APY now. The market's interest rate model's per-second rate for the market's current state (borrowRateView, the rate Morpho Blue charges over the time since the market's last update), compounded over a year as Morpho's docs state it. It moves with the market's utilization; the yearly cost beside it is the debt now times this APY, which holds only while the rate does.`,
  contract: MORPHO,
  via: `market IRM · borrowRateView at head · ${MORPHO_APY_FORMULA}`,
  formula: MORPHO_APY_FORMULA,
  inputs: apyInputs(apr, "live read"),
});

/** The Borrow APY where its tip states the yearly cost: the rate's receipt,
 *  with the cost's arithmetic among its inputs. */
export const morphoBorrowRateAndCostProv = (
  apr: number,
  p: { debt: number; cost: number; loanSymbol: string },
): Provenance => ({
  ...morphoBorrowRateNowProv(apr),
  summary: `Borrow APY now. The market's interest rate model's per-second rate for the market's current state (borrowRateView, the rate Morpho Blue charges over the time since the market's last update), compounded over a year as Morpho's docs state it. It moves with the market's utilization. The yearly cost in the figure's tip is the debt now times this APY, which holds only while the rate does.`,
  inputs: [
    ...apyInputs(apr, "live read"),
    {
      label: "debt now",
      value: `${formatExact(p.debt)} ${p.loanSymbol}`,
      kind: "chain",
      pclass: "state",
      note: "the debt figure on this page",
    },
    {
      label: "costs per year",
      value: `${formatExact(p.cost)} ${p.loanSymbol}`,
      kind: "chain-derived",
      note: "debt now × Borrow APY",
    },
  ],
});

/** Costs per year — the debt the card states now times the Borrow APY beside
 *  it. A projection: it holds only while the rate does. */
export const morphoYearlyCostProv = (sym: string, apr: number, debt: number): Provenance => ({
  kind: "chain-derived",
  words: MORPHO_POSITION_NOTES.yearlyCost,
  pclass: "state",
  summary: `Costs per year (${sym}) — the debt now times the market's Borrow APY now: what a year of interest comes to while the rate holds.`,
  contract: MORPHO,
  via: `debt now × Borrow APY (${MORPHO_APY_FORMULA}, borrowRateView at head)`,
  formula: "debt now × Borrow APY",
  inputs: [
    {
      label: "debt now",
      value: `${formatExact(debt)} ${sym}`,
      kind: "chain",
      pclass: "state",
      note: "the debt figure on this card",
    },
    ...apyInputs(apr, "at head"),
  ],
});
