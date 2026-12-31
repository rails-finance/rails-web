"use client";

// The fork Trove card's panel rows (Ebisu, Asymmetry, Basedollar) from the
// live branch read, in Liquity V2's panel order (rails-ops
// TO-DO-position-card 322): Debt in front and Troves in front on the left;
// Costs per year and the room to borrow on the right, where the shared card
// adds Liquidates at. The rows sit inside the card's receipts scope, so each
// figure keeps its receipt. A zombie Trove sits outside the redemption queue
// and carries one Redemption row instead.

import { liquityForkNotes } from "@/lib/shared/liquity-fork-notes";
import type { ReactNode } from "react";
import type { PositionPanelColumns, PositionPanelRow } from "@/components/shared/position-card";
import { forkLiveVocab, FORK_DEBT_SYMBOL, forkReadBy } from "@/lib/shared/liquity-fork-live-provenance";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { TokenFigure } from "@/components/shared/token-figure";
import { pct } from "@/components/shared/ratio-bar";
import { formatExact, formatUnitsExact } from "@/lib/utils/format";
import { figureReceipt } from "@/lib/shared/figure-receipt";
import { priceOperand } from "@/lib/shared/price-operand";
import type { LiquityForkTroveChainResponse } from "@/lib/api/fetch-liquity-fork-position";
import { formatCompact } from "@/lib/shared/format-compact";
import { fmtLtv, liquityFamilyTerms } from "@/lib/liquity/ltv";
import type { DelegateFee } from "@/lib/liquity-fork/delegate-fee";
import type { FirstViewTipFigure } from "@/components/shared/first-view/slots";
import { delegateCostTip, ROOM_LABEL } from "@/lib/liquity/trove-card-tips";
import { troveWords } from "@/lib/liquity/event-templates";
import { dormantRedemptionProv } from "@/lib/liquity/trove-queue-provenance";
import { printCount } from "@/lib/shared/plural";

// A debt-token figure: the figure, then the token's icon.
const amount = (figure: ReactNode, symbol: string) => <TokenFigure symbol={symbol}>{figure}</TokenFigure>;

/** `delegateFee`: the delegate's yearly fee, null where a delegate sets the rate
 *  and the page has not read it, undefined where none does. */
export function liquityForkPanelColumns(
  chain: LiquityForkTroveChainResponse,
  delegateFee?: DelegateFee | null,
): PositionPanelColumns {
  if (chain.chainStale || (chain.status !== "active" && chain.status !== "zombie")) return [[], []];
  const debtSym = FORK_DEBT_SYMBOL[chain.protocol] ?? "";
  const vocab = forkLiveVocab(chain.protocol, forkReadBy(chain));
  const terms = liquityFamilyTerms(chain.protocol);
  const notes = liquityForkNotes(terms);
  const left: PositionPanelRow[] = [];
  const right: PositionPanelRow[] = [];

  if (chain.status === "zombie") {
    // A dormant Trove is outside the rate-sorted list: redeemed first as the branch's
    // lastZombieTroveId, out of every redemption otherwise.
    left.push({
      id: "redemption",
      label: "Redemption",
      ...(chain.redeemedFirst == null
        ? { tip: `${troveWords("first_view_tip_redemption")} ${troveWords("first_view_queue_unread")}` }
        : {}),
      value:
        chain.redeemedFirst == null ? (
          "—"
        ) : (
          <Prov
            info={dormantRedemptionProv(
              vocab.troveStateProv(
                "Redemption",
                chain.entireDebt > 0 ? "lastZombieTroveId" : "entireDebt",
                chain.symbol,
              ),
              chain.entireDebt > 0,
              { noun: terms.dormantNoun, noDebt: notes.dormantNoDebt },
            )}
          >
            {troveWords(chain.redeemedFirst ? "first_view_redemption_first" : "first_view_redemption_none")}
          </Prov>
        ),
    });
  }
  if (chain.status === "active" && chain.debtInFront != null) {
    left.push({
      id: "debt-in-front",
      label: "Debt in front",
      value: amount(
        <Prov {...figureReceipt(vocab.debtInFrontProv(chain.symbol), chain.debtInFront)} symbol={debtSym}>
          {chain.debtInFront === 0 ? "0" : formatCompact(chain.debtInFront)}
        </Prov>,
        debtSym,
      ),
    });
    if (chain.trovesAhead != null) {
      left.push({
        id: "troves-in-front",
        label: "Troves in front",
        value: (
          <Prov info={vocab.trovesAheadProv(chain.symbol)} value={String(chain.trovesAhead)}>
            {printCount(chain.trovesAhead)}
          </Prov>
        ),
      });
    }
  }

  // The delegate charges their fee on the debt beside the interest.
  const feePct = delegateFee?.pct ?? 0;
  const annualCost = (chain.recordedDebt * (chain.annualInterestRatePct + feePct)) / 100;
  if (annualCost > 0) {
    const costsProv: Provenance = {
      kind: "derived",
      words: feePct > 0 ? notes.yearlyInterestDelegated : notes.yearlyInterest,
      summary:
        feePct > 0
          ? "Estimated cost per year. The recorded debt times the annual interest rate plus the delegate's management fee rate. It is a year's cost at today's rates; the rates can change."
          : "Estimated interest cost per year. The recorded debt times the annual interest rate, both read live. It is a year's interest at today's rate; the rate can change.",
      formula: feePct > 0 ? "recorded debt × (rate + management fee) ÷ 100" : "recorded debt × rate ÷ 100",
      inputs: [
        {
          label: "recorded debt",
          ...priceOperand(chain.recordedDebt, chain.recordedDebtExact, {
            unit: debtSym,
            note: "TroveManager.getLatestTroveData()",
          }),
          kind: "chain",
        },
        {
          label: "rate",
          value: `${formatUnitsExact(chain.annualInterestRateRaw, 16)}%`,
          kind: "chain",
          note: "TroveManager.getLatestTroveData()",
        },
        ...(feePct > 0
          ? [
              {
                label: "management fee",
                value: `${formatExact(feePct)}%`,
                kind: "chain" as const,
                note: "the batch's most recent BatchUpdated log",
              },
            ]
          : []),
      ],
    };
    right.push({
      id: "costs",
      label: "Costs per year",
      tip: delegateCostTip(delegateFee),
      value: amount(<Prov {...figureReceipt(costsProv, annualCost)}>~{formatCompact(annualCost)}</Prov>, debtSym),
    });
  }

  // Basedollar's card draws this row; the overview has it in the ratio's tip.
  const borrow = roomToBorrow(chain);
  if (borrow)
    right.push({
      id: "room-to-borrow",
      label: ROOM_LABEL,
      tip: terms.ltv
        ? `How much more ${debtSym} this Trove could borrow before its LTV rises to the branch's ${fmtLtv(100 / chain.mcr, 2)} Max LTV, at today's price. Above that Max LTV it can be liquidated.`
        : `How much more ${debtSym} this Trove could borrow before its ${terms.ratioText} falls to the branch's ${pct(chain.mcr)} ${terms.limitText}, at today's price. Below that ${terms.limitShort} it can be liquidated.`,
      value: amount(
        <Prov {...figureReceipt(borrow.info, borrow.room)} symbol={debtSym}>
          {formatCompact(borrow.room)}
        </Prov>,
        debtSym,
      ),
    });

  return [left, right];
}

/** What the Trove could still borrow. Null where the live read has no price or
 *  the Trove no debt. */
function roomToBorrow(chain: LiquityForkTroveChainResponse): { room: number; info: Provenance } | null {
  const debtSym = FORK_DEBT_SYMBOL[chain.protocol] ?? "";
  const terms = liquityFamilyTerms(chain.protocol);
  if (chain.chainStale || chain.entireDebt <= 0 || chain.icr == null || chain.priceUsd == null) return null;
  const room = Math.max(0, (chain.entireColl * chain.priceUsd) / chain.mcr - chain.entireDebt);
  const roomProv: Provenance = {
    kind: "derived",
    words: liquityForkNotes(terms).room,
    summary: terms.ltv
      ? `Room to borrow. The further ${debtSym} debt this Trove could carry before its LTV reaches the ${chain.symbol} branch's ${fmtLtv(100 / chain.mcr, 2)} Max LTV, at today's price: the collateral's worth times the Max LTV (1 ÷ MCR), less the debt.`
      : `Room to borrow. The further ${debtSym} debt this Trove could carry before its ${terms.ratioText} reaches the ${chain.symbol} branch's ${pct(chain.mcr)} ${terms.limitText}, at today's price: the collateral's worth divided by the MCR, less the debt.`,
    formula: terms.ltv ? "collateral × price × Max LTV − debt" : "collateral × price ÷ MCR − debt",
    inputs: [
      {
        label: "collateral",
        ...priceOperand(chain.entireColl, formatUnitsExact(chain.entireCollRaw, chain.collDecimals), {
          unit: chain.symbol,
        }),
        kind: "chain",
        pclass: "state",
      },
      {
        label: "price",
        ...priceOperand(chain.priceUsd, chain.priceExact, { before: "$" }),
        kind: "chain",
        pclass: "oracle",
      },
      ...(terms.ltv
        ? [{ label: "Max LTV", value: fmtLtv(100 / chain.mcr, 2), kind: "derived" as const, note: "1 ÷ MCR" }]
        : []),
      { label: "MCR", value: pct(chain.mcr), kind: "chain", pclass: "indexed", note: "branch constant" },
      {
        label: "debt",
        ...priceOperand(chain.entireDebt, formatUnitsExact(chain.entireDebtRaw, 18), { unit: debtSym }),
        kind: "chain",
        pclass: "state",
      },
    ],
  };
  return { room, info: roomProv };
}

/** The room to borrow for the ratio's tip in the overview: a seventh figure
 *  would stand alone in its row. */
export function forkRoomToBorrow(chain: LiquityForkTroveChainResponse): FirstViewTipFigure | null {
  const borrow = roomToBorrow(chain);
  return (
    borrow && {
      label: ROOM_LABEL,
      value: `${formatCompact(borrow.room)} ${FORK_DEBT_SYMBOL[chain.protocol] ?? ""}`,
      info: borrow.info,
    }
  );
}
