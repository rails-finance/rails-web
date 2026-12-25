"use client";

// SparkLend event head (T1): the card's `head` slot, drawn by the shared
// ChainTruthRow.
//
// The timeline's head (mode "row", rails-ops decision 0045) is words: the
// past-participle kind (`aaveFamilyT1Kind`, lib/aave-v3/head-words.ts), a
// transfer's counterparty as its clause, and the chips for what the spine
// cannot show: the WETH gateway, the treasury, the "by" party. The spine
// carries the figures.
//
// The event page's card (mode "title") maps the signed amount(s) this event
// moved into the shared row spec, each traced via <Prov>.

import type { AssetFlow, SparkContext } from "@/lib/shared/types/event-shape";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { PartyChip, type ChainTruthDelta, type ChainTruthRowSpec } from "@/components/shared/chain-truth-event";
import { aaveFamilyT1Caption, aaveFamilyT1Kind } from "@/lib/aave-v3/head-words";
import { SPARK_HEAD_WORDS, SPARK_WORDS } from "@/lib/spark/event-templates";
import {
  assetsDeltaProv,
  seizedCollateralProv,
  debtRepaidProv,
  externalActorProv,
  transferDeltaProv,
  transferCounterpartyProv,
  gatewayCallerProv,
  type SparkCoords,
} from "@/lib/spark/event-provenance";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { getProtocolContract } from "@/lib/shared/known-infrastructure";
import { protocolIconSrc } from "@/lib/shared/protocols";
import { isGatewayAct, isGatewayWithdrawal } from "@/lib/spark/liquidation-fee";
import { SPARK_WETH_GATEWAY } from "@/lib/spark/flows-timeline";
import { sparkRowLabel } from "@/lib/spark/event-label";

export interface SparkEventHeaderProps {
  actionLabel: string;
  ctx: SparkContext;
  txHash?: string;
  blockNumber?: number;
  /** Third-party actor (the card's externalActor() verdict) — renders the pink
   *  "by 0x…" chip with the traced receipt. */
  externalBy?: string;
  /** The position owner, for the receipt's owner row (required with externalBy). */
  wallet?: string;
  /** The event's movements, consulted only for the moved reserve's contract.
   *  SparkContext names its reserves by symbol, and a symbol is not an
   *  identifier — the chip has to reach an address before it can ask either
   *  icon CDN anything, and the house table is the wrong place to ask when the
   *  event itself recorded the contract that moved. */
  flows?: AssetFlow[];
  /** Set on a fee transfer: the liquidation it belongs to, among the
   *  transaction's rows (lib/spark/liquidation-fee.ts). */
  feeOf?: SparkContext;
  /** "row": the timeline's head, in words; "title" (default): the event
   *  page's card, with the figures. */
  mode?: "row" | "title";
}

/** The timeline head's words as one line: the phone caption and the row's
 *  accessible name. */
export function sparkT1Caption(ctx: SparkContext, feeOf?: SparkContext): string {
  const gateway = !feeOf && isGatewayWithdrawal(ctx);
  const kind = aaveFamilyT1Kind({ eventType: ctx.eventType, fee: !!feeOf, gateway }, SPARK_HEAD_WORDS);
  const transfer = !feeOf && !gateway && (ctx.eventType === "transfer_in" || ctx.eventType === "transfer_out");
  if (!transfer || !ctx.counterparty) return kind;
  return aaveFamilyT1Caption(kind, SPARK_HEAD_WORDS, {
    lead: ctx.eventType === "transfer_out" ? SPARK_HEAD_WORDS.to : SPARK_HEAD_WORDS.from,
    address: ctx.counterparty,
    name: getProtocolContract(ctx.counterparty, MAINNET_CHAIN_ID)?.name,
  });
}

/** The row's head spec. */
export function sparkHeadSpec({
  actionLabel,
  ctx,
  txHash,
  blockNumber,
  externalBy,
  wallet,
  flows,
  feeOf,
  mode = "title",
}: SparkEventHeaderProps): ChainTruthRowSpec {
  const coords: SparkCoords = { txHash, blockNumber };
  const deltas: ChainTruthDelta[] = [];

  if (ctx.eventType === "liquidation") {
    const coll = Number(ctx.assetsDelta) || 0;
    if (coll !== 0 && ctx.collateralSymbol)
      deltas.push({
        value: coll,
        raw: ctx.assetsDelta,
        symbol: ctx.collateralSymbol,
        address: soleFlowAddress(flows, ctx.collateralSymbol),
        prov: seizedCollateralProv(ctx.collateralSymbol, coords),
        // The pair reads as collateral taken and debt repaid.
        label: SPARK_WORDS.t1_title_collateral,
      });
    const debt = Number(ctx.debtDelta ?? "0") || 0;
    if (debt !== 0)
      deltas.push({
        value: debt,
        raw: ctx.debtDelta ?? undefined,
        symbol: ctx.reserveSymbol,
        address: soleFlowAddress(flows, ctx.reserveSymbol),
        prov: debtRepaidProv(ctx.reserveSymbol, coords),
        label: SPARK_WORDS.t1_title_debt,
      });
  } else {
    const isTransfer = ctx.eventType === "transfer_in" || ctx.eventType === "transfer_out";
    const d = Number(ctx.assetsDelta) || 0;
    if (d !== 0)
      deltas.push({
        value: d,
        raw: ctx.assetsDelta,
        symbol: ctx.reserveSymbol,
        address: soleFlowAddress(flows, ctx.reserveSymbol),
        prov: isTransfer
          ? transferDeltaProv(ctx.reserveSymbol, ctx.eventType === "transfer_in" ? "in" : "out", coords, ctx)
          : assetsDeltaProv(ctx.reserveSymbol, ctx.side, coords),
      });
  }

  // A transfer's counterparty is a named party of the event itself, not a
  // verdict about who acted — the neutral to/from chip, never the pink. A known
  // protocol contract (lib/shared/known-infrastructure.ts) is named with its
  // mark; any other address by ENS where it has a reverse record.
  const transferOut = ctx.eventType === "transfer_out";
  // A transfer to the Spark WETH gateway is a withdrawal to ETH (the gateway
  // withdraws from the Pool and sends ETH on in the same transaction); one to
  // the Spark treasury inside a liquidation is its fee. Each row names itself so.
  const viaGateway = !feeOf && isGatewayWithdrawal(ctx);
  // A supply, borrow or repay through the gateway names it the same way
  // (rails-ops detail-page-anatomy, "Shared row rules").
  const gatewayAct = !feeOf && isGatewayAct(ctx);
  // A fee and a gateway withdrawal read as acts with their verbs, the amount on
  // the spine's outgoing flank; only a plain transfer is a custody move.
  const isTransferRow = !feeOf && !viaGateway && (transferOut || ctx.eventType === "transfer_in");
  const label = sparkRowLabel(ctx, actionLabel, feeOf);
  const named = getProtocolContract(ctx.counterparty, MAINNET_CHAIN_ID);
  const party = gatewayAct
    ? {
        prefix: "as ETH via",
        address: SPARK_WETH_GATEWAY,
        name: SPARK_HEAD_WORDS.gatewayName,
        prov: gatewayCallerProv(ctx.eventType, coords, SPARK_WETH_GATEWAY),
        ens: false,
      }
    : ctx.counterparty != null
      ? {
          prefix: viaGateway ? "as ETH via" : transferOut ? "to" : "from",
          address: ctx.counterparty,
          name: feeOf
            ? SPARK_HEAD_WORDS.treasury
            : (named?.name ?? (viaGateway ? SPARK_HEAD_WORDS.gatewayName : undefined)),
          icon: feeOf
            ? protocolIconSrc("spark")
            : named?.protocolIcon
              ? protocolIconSrc(named.protocolIcon)
              : undefined,
          glyph: feeOf ? undefined : named?.protocolGlyph,
          prov: transferCounterpartyProv(transferOut ? "out" : "in", coords, ctx.counterparty),
          ens: true,
        }
      : undefined;

  const externalActor =
    externalBy && wallet && ctx.txFrom && ctx.poolCaller
      ? {
          address: externalBy,
          prov: externalActorProv(
            { eventType: ctx.eventType, owner: wallet, txFrom: ctx.txFrom, poolCaller: ctx.poolCaller },
            coords,
          ),
        }
      : undefined;

  if (mode === "row")
    return {
      sameBlock: {
        off: "No same-block place is stated for this family's events yet.",
        standard: "S104",
      },
      label: aaveFamilyT1Kind({ eventType: ctx.eventType, fee: !!feeOf, gateway: viaGateway }, SPARK_HEAD_WORDS),
      critical: ctx.eventType === "liquidation",
      deltas: [],
      // A transfer's counterparty is the clause after "Transferred".
      clauses: isTransferRow && party ? [<PartyChip key="party" party={party} />] : undefined,
      party: isTransferRow ? undefined : party,
      externalActor,
    };

  return {
    sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
    label,
    critical: ctx.eventType === "liquidation",
    // A transfer is a custody row: `400 ◎ to 0x…` — the spine's paper
    // plane and the chip's to/from are the verb (see ChainTruthRowSpec).
    custody: isTransferRow,
    deltas,
    party,
    externalActor,
  };
}
