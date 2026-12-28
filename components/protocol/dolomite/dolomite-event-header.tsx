"use client";

// Dolomite event header — adapter onto the shared ChainTruthRow grammar.
// Maps this leg's emitted deltaWei into the shared row spec; traces via
// <Prov>. Genuinely external actions get the pink external-actor chip; the
// liquidation legs carry NEUTRAL party chips whose prefixes say what happened
// ("liquidated by" / "seized by" / "seized from") — the balance was TAKEN,
// and the copy never reads as an act the borrower performed.
//
// The timeline's head (mode "row", rails-ops decision 0045) is words
// (`dolomiteT1Kind`, lib/dolomite/head-words.ts): the past-participle kind, a
// transfer's counterparty as its clause, and the liquidation legs' party
// chips after the kind. The spine carries the figures. The event page's card
// (mode "title") keeps the signed amount.

import type { AssetFlow, BaseActivityEvent, DolomiteContext } from "@/lib/shared/types/event-shape";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { PartyChip, type ChainTruthDelta, type ChainTruthRowSpec } from "@/components/shared/chain-truth-event";
import { externalActor } from "@/lib/shared/external-actor";
import { DOLOMITE_HEAD_WORDS, dolomiteT1Caption, dolomiteT1Kind } from "@/lib/dolomite/head-words";
import {
  movedDeltaProv,
  liquidationDebtProv,
  liquidationLegProv,
  transferLegProv,
  externalActorProv,
  type DolomiteCoords,
} from "@/lib/dolomite/event-provenance";
import { otherAccountName } from "@/lib/dolomite/asset-catalog";

/** An address other than the owner's that made the move; a liquidation's legs name their party. */
export function dolomiteActedBy({ eventType, txFrom, caller }: DolomiteContext, wallet: string): string | null {
  return LIQUIDATION_LEGS.has(eventType) ? null : externalActor({ txFrom, poolCaller: caller }, wallet);
}

/** The row's words, a transfer's other account named as its chip names it. */
export function dolomiteRowCaption(event: BaseActivityEvent & { context: { data: DolomiteContext } }): string {
  const ctx = event.context.data;
  const own = ctx.counterparty != null && ctx.counterparty === event.wallet?.toLowerCase();
  return dolomiteT1Caption(
    ctx,
    event.actionLabel,
    own && ctx.counterpartyAccountNumber != null ? otherAccountName(ctx.counterpartyAccountNumber) : undefined,
  );
}

export interface DolomiteEventHeaderProps {
  actionLabel: string;
  ctx: DolomiteContext;
  txHash?: string;
  blockNumber?: number;
  /** Third-party actor (the card's externalActor() verdict). */
  externalBy?: string;
  /** The account owner, for the receipt's owner row. */
  wallet?: string;
  /** The event's own movements, read for the market asset's contract address.
   *  A Dolomite market is identified by a numeric id whose symbol is resolved
   *  separately, and the chip cannot ask a CDN about a symbol — it needs the
   *  ERC-20. The leg's flow states it, which beats looking it up in a table
   *  that has to be edited every time Dolomite lists a market. */
  flows?: AssetFlow[];
  /** "row": the timeline's head, in words; "title" (default): the event
   *  page's card, with the figures. */
  mode?: "row" | "title";
}

const LIQUIDATION_LEGS: ReadonlySet<string> = new Set(["liquidation", "seize_out", "seize_in", "liquidation_payout"]);

/** A liquidation leg's chip prefix after the kind, which names the act. */
const ROW_PREFIX: Partial<Record<DolomiteContext["eventType"], string>> = {
  seize_out: DOLOMITE_HEAD_WORDS.by,
  seize_in: DOLOMITE_HEAD_WORDS.from,
  liquidation_payout: DOLOMITE_HEAD_WORDS.for,
};

export function dolomiteHeadSpec({
  actionLabel,
  ctx,
  txHash,
  blockNumber,
  externalBy,
  wallet,
  flows,
  mode = "title",
}: DolomiteEventHeaderProps): ChainTruthRowSpec {
  const coords: DolomiteCoords = {
    txHash,
    blockNumber,
    owner: wallet,
    marketId: ctx.marketId,
  };
  const sym = ctx.marketSymbol;
  const raw = ctx.raw?.weiDelta;

  const deltas: ChainTruthDelta[] = [];
  const d = Number(ctx.weiDelta ?? "0") || 0;
  if (d !== 0)
    deltas.push({
      value: d,
      raw: ctx.weiDelta ?? undefined,
      symbol: sym,
      address: ctx.marketToken ?? soleFlowAddress(flows, sym),
      prov: movedDeltaProv(ctx.eventType, sym, coords, raw),
    });

  // Party chips. Transfer legs name the other Account.Info neutrally; the
  // liquidation legs name theirs with prefixes that say the balance was
  // TAKEN. A liquidation's indexed owner is the LIQUIDATOR — the borrower is
  // the unindexed one, and the prefixes keep that straight on both sides.
  const party =
    (ctx.eventType === "transfer_in" || ctx.eventType === "transfer_out") && ctx.counterparty
      ? {
          prefix: ctx.eventType === "transfer_in" ? "from" : "to",
          address: ctx.counterparty,
          prov: transferLegProv(sym, ctx.eventType === "transfer_in" ? "in" : "out", coords),
          // Between two accounts of the same wallet the address says nothing:
          // the chip names the other account number instead.
          name:
            wallet != null && ctx.counterparty === wallet.toLowerCase() && ctx.counterpartyAccountNumber != null
              ? otherAccountName(ctx.counterpartyAccountNumber)
              : undefined,
        }
      : ctx.eventType === "liquidation" && ctx.liquidator
        ? { prefix: "by", address: ctx.liquidator, prov: liquidationDebtProv(sym, coords, raw) }
        : ctx.eventType === "seize_out" && ctx.liquidator
          ? { prefix: "seized by", address: ctx.liquidator, prov: liquidationLegProv(sym, "seize_out", coords, raw) }
          : ctx.eventType === "seize_in" && ctx.counterparty
            ? {
                prefix: "seized from",
                address: ctx.counterparty,
                prov: liquidationLegProv(sym, "seize_in", coords, raw),
              }
            : ctx.eventType === "liquidation_payout" && ctx.counterparty
              ? {
                  prefix: "repaid for",
                  address: ctx.counterparty,
                  prov: liquidationLegProv(sym, "liquidation_payout", coords, raw),
                }
              : undefined;

  const externalActor =
    externalBy && wallet && ctx.txFrom && ctx.caller
      ? {
          address: externalBy,
          prov: externalActorProv(
            { eventType: ctx.eventType, owner: wallet, txFrom: ctx.txFrom, caller: ctx.caller },
            coords,
          ),
        }
      : undefined;
  const critical = ctx.eventType === "liquidation" || ctx.eventType === "seize_out";

  if (mode === "row") {
    const transfer = ctx.eventType === "transfer_in" || ctx.eventType === "transfer_out";
    const prefix = ROW_PREFIX[ctx.eventType];
    return {
      sameBlock: {
        off: "No same-block place is stated for this family's events yet.",
        standard: "S104",
      },
      label: dolomiteT1Kind(ctx, actionLabel),
      critical,
      deltas: [],
      // A transfer's counterparty is the clause after the kind.
      clauses: transfer && party ? [<PartyChip key="party" party={party} />] : undefined,
      party: transfer ? undefined : party && prefix ? { ...party, prefix } : party,
      externalActor,
    };
  }

  return {
    sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
    label: actionLabel,
    critical,
    deltas,
    externalActor,
    party,
  };
}
