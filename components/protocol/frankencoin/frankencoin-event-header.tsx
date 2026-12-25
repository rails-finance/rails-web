"use client";

// Frankencoin event header — adapter onto the shared ChainTruthRow grammar.
//
// The timeline's head (mode "row", rails-ops decision 0045) is words: the
// past-participle kind (`frankencoinT1Kind`, lib/frankencoin/head-words.ts)
// and one clause naming the row's party (a challenger, the vetoing address, a
// new owner). The spine carries the figures; a declared-price move's before →
// after is in the Figures sheet.
//
// The event page's card (mode "title") maps each event's own chain figures
// into the shared row spec; traces via
// <Prov>. The challenge rows carry NEUTRAL party chips whose prefixes say what
// happened ("challenged by") — a challenge is an act AGAINST the position, and
// the copy never reads as an act the owner performed. Deltas on the minting
// family are differences of two emitted absolutes (MintingUpdate carries no
// delta field) and their receipts say so. All units native: ZCHF debt, the
// position's own collateral token.

import type { AssetFlow, FrankencoinContext } from "@/lib/shared/types/event-shape";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { PartyChip, type ChainTruthDelta, type ChainTruthRowSpec } from "@/components/shared/chain-truth-event";
import { frankencoinT1Kind, frankencoinT1Party } from "@/lib/frankencoin/head-words";
import {
  changeProv,
  moveOf,
  challengeFigureProv,
  deniedProv,
  ownershipProv,
  forcedSaleProv,
  liqPriceAfterProv,
  type FrankencoinCoords,
} from "@/lib/frankencoin/event-provenance";
import { fmtFcPrice, movedExact } from "@/lib/frankencoin/figures";
import { formatCompact } from "@/lib/shared/format-compact";

export interface FrankencoinEventHeaderProps {
  actionLabel: string;
  ctx: FrankencoinContext;
  timestamp: number;
  txHash?: string;
  blockNumber?: number;
  eventNumber?: number;
  /** The event's own movements, consulted for the two contracts this header
   *  names. Frankencoin's positions are minted per collateral by anyone who
   *  puts up the initiative fee, so the collateral side is an open set the
   *  house symbol table was never going to keep up with; ZCHF is fixed and
   *  already resolves, and reads from the same place for consistency. */
  flows?: AssetFlow[];
  /** "row": the timeline's head, in words; "title" (default): the event
   *  page's card, with the figures. */
  mode?: "row" | "title";
  /** A settlement written in a forced sale's transaction. */
  forcedTx?: boolean;
}

const num = (s?: string): number => {
  const n = Number(s ?? "0");
  return Number.isFinite(n) ? n : 0;
};

/** T1's head row spec (the card's `head` slot). */
export function useFrankencoinHeadSpec({
  actionLabel,
  ctx,
  timestamp,
  txHash,
  blockNumber,
  eventNumber,
  flows,
  mode = "title",
  forcedTx,
}: FrankencoinEventHeaderProps): ChainTruthRowSpec {
  const coords: FrankencoinCoords = { txHash, blockNumber, position: ctx.position, hub: ctx.hub };
  const sym = ctx.collateralSymbol;
  const collAddr = soleFlowAddress(flows, sym);
  const zchfAddr = soleFlowAddress(flows, "ZCHF");

  // Opens (open / clone) + owner adjusts get V2's per-axis grammar: each axis its
  // own imperative verb (Add/Withdraw collateral, Mint/Repay ZCHF), so an open
  // shows a green pill + labeled axes and a combined adjust drops the merged verb.
  // A close keeps its "Close Position" label (per the seam's no-deltas/close rule),
  // and the challenge/auction/forced-sale rows keep their caution labels. Rate
  // pill: skipped this pass — Frankencoin's fixed-at-mint rate isn't on the event
  // context (it lives only in the head overlay).
  const isOpen = ctx.eventType === "open" || ctx.eventType === "clone";
  const isAdjust =
    ctx.eventType === "mint" ||
    ctx.eventType === "repay" ||
    ctx.eventType === "add_collateral" ||
    ctx.eventType === "withdraw_collateral" ||
    ctx.eventType === "adjust";
  const collVerb = (d: number): string => (d > 0 ? "Add" : "Withdraw");
  const debtVerb = (d: number): string => (d > 0 ? "Mint" : "Repay");

  const deltas: ChainTruthDelta[] = [];
  const dMint = ctx.minted != null && ctx.mintedBefore != null ? num(ctx.minted) - num(ctx.mintedBefore) : null;
  // The V1 clone-creation lie: an understated emitted collateral figure must
  // never surface as a moved amount.
  const dColl =
    !ctx.collateralUnderstated && ctx.collateral != null && ctx.collateralBefore != null
      ? num(ctx.collateral) - num(ctx.collateralBefore)
      : null;
  // Each move as the decimal string the cells' transitions and the explanation key on.
  const dMintRaw = dMint != null ? movedExact(ctx.minted, ctx.mintedBefore) : undefined;
  const dCollRaw = dColl != null ? movedExact(ctx.collateral, ctx.collateralBefore) : undefined;

  switch (ctx.eventType) {
    case "open":
    case "clone":
      // The opening absolutes ARE the deltas (the ledger starts at zero) — both
      // positive, so the per-axis verbs read Add / Mint beside the green pill.
      if (num(ctx.collateral) > 0)
        deltas.push({
          value: num(ctx.collateral),
          raw: ctx.collateral ?? undefined,
          symbol: sym,
          address: collAddr,
          label: collVerb(1),
          axisVerb: true,
          prov: changeProv("collateral", sym, coords, moveOf(ctx, "collateral")),
        });
      if (num(ctx.minted) > 0)
        deltas.push({
          value: num(ctx.minted),
          raw: ctx.minted ?? undefined,
          symbol: "ZCHF",
          address: zchfAddr,
          label: debtVerb(1),
          axisVerb: true,
          prov: changeProv("minted", sym, coords, moveOf(ctx, "minted")),
        });
      break;
    case "mint":
    case "repay":
      if (dMint != null && dMint !== 0)
        deltas.push({
          value: dMint,
          raw: dMintRaw,
          symbol: "ZCHF",
          address: zchfAddr,
          label: debtVerb(dMint),
          axisVerb: true,
          prov: changeProv("minted", sym, coords, moveOf(ctx, "minted")),
        });
      break;
    case "add_collateral":
    case "withdraw_collateral":
      if (dColl != null && dColl !== 0)
        deltas.push({
          value: dColl,
          raw: dCollRaw,
          symbol: sym,
          address: collAddr,
          label: collVerb(dColl),
          axisVerb: true,
          prov: changeProv("collateral", sym, coords, moveOf(ctx, "collateral")),
        });
      break;
    case "adjust":
      // Combined owner move: each axis carries its own verb, no merged row label.
      if (dColl != null && dColl !== 0)
        deltas.push({
          value: dColl,
          raw: dCollRaw,
          symbol: sym,
          address: collAddr,
          label: collVerb(dColl),
          axisVerb: true,
          prov: changeProv("collateral", sym, coords, moveOf(ctx, "collateral")),
        });
      if (dMint != null && dMint !== 0)
        deltas.push({
          value: dMint,
          raw: dMintRaw,
          symbol: "ZCHF",
          address: zchfAddr,
          label: debtVerb(dMint),
          axisVerb: true,
          prov: changeProv("minted", sym, coords, moveOf(ctx, "minted")),
        });
      break;
    case "close":
      // Close keeps its "Close Position" row label + signed deltas.
      if (dColl != null && dColl !== 0)
        deltas.push({
          value: dColl,
          raw: dCollRaw,
          symbol: sym,
          address: collAddr,
          prov: changeProv("collateral", sym, coords, moveOf(ctx, "collateral")),
        });
      if (dMint != null && dMint !== 0)
        deltas.push({
          value: dMint,
          raw: dMintRaw,
          symbol: "ZCHF",
          address: zchfAddr,
          prov: changeProv("minted", sym, coords, moveOf(ctx, "minted")),
        });
      break;
    case "auction_settlement":
      // The protocol writing the auction down — labeled magnitudes, no signs
      // that could read as acts of the owner. The warning spine draws no token
      // flank on this row or on the challenge / forced-sale rows below, so
      // their amounts stay in the row at every width (noSpineCounterpart).
      if (dColl != null && dColl !== 0)
        deltas.push({
          value: dColl,
          raw: dCollRaw,
          symbol: sym,
          address: collAddr,
          label: "Collateral",
          tone: "caution",
          noSpineCounterpart: true,
          prov: changeProv("collateral", sym, coords, moveOf(ctx, "collateral")),
        });
      if (dMint != null && dMint !== 0)
        deltas.push({
          value: dMint,
          raw: dMintRaw,
          symbol: "ZCHF",
          address: zchfAddr,
          label: "Debt cleared",
          tone: "caution",
          noSpineCounterpart: true,
          prov: changeProv("minted", sym, coords, moveOf(ctx, "minted")),
        });
      break;
    case "adjust_price":
      // The moved axis is the declared price — carried in the detail grid's
      // transition; the header stays a bare action.
      break;
    case "challenge_started":
      if (num(ctx.challengeSize) > 0)
        deltas.push({
          value: num(ctx.challengeSize),
          raw: ctx.challengeSize ?? undefined,
          symbol: sym,
          address: collAddr,
          label: "Challenged",
          tone: "caution",
          noSpineCounterpart: true,
          prov: challengeFigureProv("size", "started", sym, coords, ctx.raw?.size),
        });
      break;
    case "challenge_averted":
      if (num(ctx.challengeSize) > 0)
        deltas.push({
          value: num(ctx.challengeSize),
          raw: ctx.challengeSize ?? undefined,
          symbol: sym,
          address: collAddr,
          label: "Averted",
          noSpineCounterpart: true,
          prov: challengeFigureProv("size", "averted", sym, coords, ctx.raw?.size),
        });
      break;
    case "challenge_succeeded":
      if (num(ctx.acquiredCollateral) > 0)
        deltas.push({
          value: num(ctx.acquiredCollateral),
          raw: ctx.acquiredCollateral ?? undefined,
          symbol: sym,
          address: collAddr,
          label: "Sold",
          prov: challengeFigureProv("acquiredCollateral", "succeeded", sym, coords, ctx.raw?.acquiredCollateral),
        });
      if (num(ctx.bid) > 0)
        deltas.push({
          value: num(ctx.bid),
          raw: ctx.bid ?? undefined,
          symbol: "ZCHF",
          address: zchfAddr,
          label: "Bid",
          prov: challengeFigureProv("bid", "succeeded", sym, coords, ctx.raw?.bid),
        });
      break;
    case "forced_sale":
      if (num(ctx.forcedSaleAmount) > 0)
        deltas.push({
          value: num(ctx.forcedSaleAmount),
          raw: ctx.forcedSaleAmount ?? undefined,
          symbol: sym,
          address: collAddr,
          label: "Sold",
          tone: "caution",
          noSpineCounterpart: true,
          prov: forcedSaleProv(sym, coords, ctx.raw?.size),
        });
      break;
    default:
      break;
  }

  // Party chips — the event's own named counterparty, neutral tint.
  const party =
    ctx.eventType === "challenge_started" && ctx.challenger
      ? {
          prefix: "challenged by",
          address: ctx.challenger,
          prov: challengeFigureProv("size", "started", sym, coords, ctx.raw?.size),
        }
      : ctx.eventType === "denied" && ctx.deniedBy
        ? { prefix: "vetoed by", address: ctx.deniedBy, prov: deniedProv(coords) }
        : ctx.eventType === "ownership_transferred" && ctx.newOwner
          ? { prefix: "to", address: ctx.newOwner, prov: ownershipProv(coords) }
          : undefined;

  if (mode === "row") {
    const p = frankencoinT1Party(ctx);
    return {
      sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
      label: frankencoinT1Kind(ctx, { forcedTx }),
      status: isOpen ? "open" : undefined,
      critical: ctx.eventType === "challenge_succeeded" || ctx.eventType === "denied",
      deltas: [],
      clauses: p && party ? [<PartyChip key="party" party={{ ...party, prefix: p.lead }} />] : undefined,
    };
  }

  // A declared-price move names its direction in the row (a raise starts the
  // minting cooldown, a cut does not) and carries its before → after, on a
  // price-only row and on a combined adjust alike. The figure echoes the
  // detail grid's price receipt.
  const priceBefore = ctx.liqPriceBefore != null ? num(ctx.liqPriceBefore) : null;
  const priceAfter = ctx.liqPrice != null ? num(ctx.liqPrice) : null;
  const priceMoved =
    (ctx.eventType === "adjust_price" || ctx.eventType === "adjust") &&
    priceBefore != null &&
    priceAfter != null &&
    priceBefore !== priceAfter;
  const priceLabel = priceMoved ? `${priceAfter! > priceBefore! ? "Raise" : "Lower"} Liq. Price` : null;
  const priceChip = priceMoved
    ? {
        text: `${ctx.eventType === "adjust" ? `${priceLabel!.toLowerCase()} ` : ""}${formatCompact(priceBefore!)} → ${formatCompact(priceAfter!)} ZCHF/${sym}`,
        value: fmtFcPrice(priceAfter!),
        prov: liqPriceAfterProv(sym, ctx.collateralDecimals, coords, ctx.raw?.price),
      }
    : undefined;

  return {
    sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
    label: isOpen
      ? "Open"
      : ctx.eventType === "adjust_price" && priceLabel
        ? priceLabel
        : isAdjust && deltas.length > 0
          ? ""
          : actionLabel,
    ratioChip: priceChip,
    status: isOpen ? "open" : undefined,
    // Terminal-adverse rows tint critical; the challenge's start and the
    // forced sale carry the caution spine from the card composer instead.
    critical: ctx.eventType === "challenge_succeeded" || ctx.eventType === "denied",
    deltas,
    party,
  };
}
