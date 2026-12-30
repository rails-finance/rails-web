"use client";

// The Compound V3 (Comet) position card's risk figures from the page's live
// Comet read, as slots of the shared card (rails-ops TO-DO-position-card 322).
// Comet has two factors per collateral: the borrow factor sets the borrowing
// limit, the liquidate factor the line where an account is absorbed.
//
//   • the headline: the share of the borrowing limit used (debt value ÷ borrow
//     capacity);
//   • panel rows: how much more the account can borrow, where the absorb line
//     sits in base tokens and the share of it reached, and the drop the
//     collateral can take before it (1 − 1/HF, HF = liquidation capacity ÷
//     debt value).
//
// Every figure is in base-token terms, unit-safe in every market (the WETH
// market quotes in ETH). The verdict in words is the Explanation's.

import { COMET_POSITION_NOTES } from "@/lib/compound/receipt-notes";
import { priceFallText } from "@/lib/shared/price-fall";
import { figureReceipt } from "@/lib/shared/figure-receipt";
import { compoundPositionDigits } from "@/lib/compound/position-digits";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { Prov } from "@/components/shared/provenance";
import { AmountText } from "@/components/shared/amount-text";
import { TokenFigure } from "@/components/shared/token-figure";
import type { PositionCardHead, PositionPanelRow } from "@/components/shared/position-card";
import { capacityShare } from "@/lib/shared/capacity-share";
import { capacityProv, collateralTerms, contractVerdictProv, quoteTerm } from "@/lib/compound/position-provenance";
import { cvRateProv } from "@/lib/compound/markets-provenance";
import type { CompoundCoords } from "@/lib/compound/event-provenance";
import type { CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import { PanelFigure } from "@/components/shared/position-card-panel";

const LIMIT_TIP =
  "The borrow balance as a share of the account's borrowing capacity, which each collateral's Borrow CF (borrow collateral factor) sets. The account becomes liquidatable at a higher level, set by the Liquidation CFs (liquidation collateral factors).";

/** The level is Rails's coinage: Compound's docs name no line or point. */
const POINT_TIP =
  "Liquidation point is Rails's name; Compound's docs name no such level. It is the borrow balance at which the account becomes liquidatable: each collateral's value at the Comet's price feed times its Liquidation CF (liquidation collateral factor), in base tokens.";

const ROOM_TIP =
  "How much more of the base the account can borrow before it reaches its borrowing capacity, from the Comet's collateral balances, price feeds and Borrow CFs.";

const DROP_TIP =
  "How far the collateral's value can fall, every asset together, before the borrow balance reaches the liquidation point. Past it anyone may call absorb, which takes all of the collateral, clears the debt and credits the account any value left, after the liquidation penalty, as supplied base.";

const coordsOf = (chain: CompoundMarketChainResponse): CompoundCoords => ({
  comet: chain.comet,
  marketLabel: `c${chain.baseSymbol}v3`,
});

/** Base tokens from a quote-unit value (base price ≈ 1 in the market's own
 *  quote unit, verified on-chain). */
const toBase = (chain: CompoundMarketChainResponse, v: number) => (chain.basePrice > 0 ? v / chain.basePrice : v);

/** The page's live Comet read as the card takes it: null while it is out,
 *  "failed" once it ended with no answer (a stale one or a throw). */
export type CompoundLiveRead = CompoundMarketChainResponse | null | "failed";

/** The read's answer, null while it is out or where it failed. */
export const compoundLiveAnswer = (live: CompoundLiveRead | undefined): CompoundMarketChainResponse | null =>
  live && live !== "failed" && !live.chainStale ? live : null;

/** A borrower's risk figures: the "Borrowing limit used" headline and the
 *  panel rows on the debt side. While the read is out the headline waits
 *  with a bar; where it failed it is empty and the read's rows are absent.
 *  `hold`: the rows the overview names keep their place, a bar while the
 *  read is out and a dash where it failed (Ethereum's page, which ends the
 *  wait). `baseAddress` puts the base's icon beside the Liquidation point. */
export function compoundRiskSlots(
  live: CompoundLiveRead,
  baseAddress?: string,
  hold = true,
): {
  head: PositionCardHead;
  rows: PositionPanelRow[];
} {
  const base = { id: "borrowing-limit-used", label: "Borrowing capacity used", labelTip: LIMIT_TIP };
  // The rows the overview names keep their place from first paint: a bar
  // while the read is out, a dash where it failed.
  const held = (cell: { value: null; pending?: true } | { value: string }): PositionPanelRow[] =>
    !hold
      ? []
      : [
          { id: "room-to-borrow", label: "Room to borrow", tip: ROOM_TIP, ...cell },
          { id: "liquidates-on-drop", label: "Liquidates on a drop of", tip: DROP_TIP, ...cell },
        ];
  if (live === null)
    return { head: { ...base, value: null, pending: true }, rows: held({ value: null, pending: true }) };
  const chain = compoundLiveAnswer(live);
  if (!chain) return { head: { ...base, value: null }, rows: held({ value: "—" }) };
  if (chain.debtValue <= 0 || chain.borrowCapacity <= 0 || chain.liquidationCapacity <= 0)
    return { head: { ...base, value: null }, rows: [] };
  const coords = coordsOf(chain);
  const readBy = serverReadOf(chain);
  const used = capacityShare(chain.debtValue, chain.borrowCapacity);
  const line = capacityShare(chain.debtValue, chain.liquidationCapacity);
  const hf = chain.healthFactor;
  const fall = priceFallText(hf, 1);
  const digits = compoundPositionDigits(chain);
  const headroom = Math.max(0, toBase(chain, chain.borrowCapacity - chain.debtValue));
  const rows: PositionPanelRow[] = [
    {
      id: "room-to-borrow",
      label: "Room to borrow",
      tip: ROOM_TIP,
      value: (
        <>
          <Prov
            {...figureReceipt(
              capacityProv(
                COMET_POSITION_NOTES.room,
                "Available to borrow",
                chain.borrowCapacity < chain.debtValue
                  ? "max(0, (Σ collateral × price × borrow factor − debt value) ÷ base price)"
                  : "(Σ collateral × price × borrow factor − debt value) ÷ base price",
                [
                  ...collateralTerms(chain, "borrow factor"),
                  quoteTerm(chain, "debt value"),
                  quoteTerm(chain, "base price"),
                ],
                coords,
                readBy,
              ),
              headroom,
              digits.room,
            )}
            symbol={chain.baseSymbol}
          >
            <AmountText value={headroom} format="compact" />
          </Prov>{" "}
          {chain.baseSymbol}
        </>
      ),
    },
    {
      id: "absorbed-at",
      label: "Liquidation point",
      tip: POINT_TIP,
      value: (
        <>
          <TokenFigure
            symbol={chain.baseSymbol}
            address={baseAddress}
            figure={`${toBase(chain, chain.liquidationCapacity)} ${chain.baseSymbol}`}
          >
            <Prov
              {...figureReceipt(
                capacityProv(
                  COMET_POSITION_NOTES.point,
                  "Liquidation point",
                  "Σ collateral × price × Liquidation CF ÷ base price",
                  [...collateralTerms(chain, "Liquidation CF"), quoteTerm(chain, "base price")],
                  coords,
                  readBy,
                ),
                toBase(chain, chain.liquidationCapacity),
                digits.liquidationPoint,
              )}
            >
              <AmountText value={toBase(chain, chain.liquidationCapacity)} format="compact" />
            </Prov>
          </TokenFigure>{" "}
          of borrow balance
        </>
      ),
    },
    {
      id: "absorb-line-reached",
      label: "Liquidation point reached",
      tip: "The borrow balance as a share of the liquidation point, Rails's name for the level. The Comet's isLiquidatable says whether the account is liquidatable.",
      value: (
        <>
          <Prov
            info={capacityProv(
              COMET_POSITION_NOTES.pointReached,
              "Borrow balance share of the liquidation point",
              "debt value ÷ liquidation capacity",
              [quoteTerm(chain, "debt value"), quoteTerm(chain, "liquidation capacity")],
              coords,
              readBy,
            )}
          >
            <PanelFigure>{line.text}</PanelFigure>
          </Prov>{" "}
          <Prov info={contractVerdictProv("Liquidation point", "isLiquidatable", coords, readBy)}>
            {line.beyond ? "liquidatable" : "reached"}
          </Prov>
        </>
      ),
    },
  ];
  if (fall != null)
    rows.push({
      id: "liquidates-on-drop",
      label: "Liquidates on a drop of",
      tip: DROP_TIP,
      value: (
        <Prov
          info={capacityProv(
            COMET_POSITION_NOTES.drop,
            "Drop to the liquidation point",
            "1 − debt value ÷ liquidation capacity",
            [quoteTerm(chain, "debt value"), quoteTerm(chain, "liquidation capacity")],
            coords,
            readBy,
          )}
        >
          {fall}
        </Prov>
      ),
    });
  return {
    head: {
      ...base,
      value: (
        <Prov
          info={capacityProv(
            COMET_POSITION_NOTES.capacityUsed,
            "Share of the borrowing capacity used",
            "debt value ÷ borrow capacity",
            [quoteTerm(chain, "debt value"), quoteTerm(chain, "borrow capacity")],
            coords,
            readBy,
          )}
        >
          {used.text}
        </Prov>
      ),
    },
    rows,
  };
}

const RATE_TIP = {
  supply:
    "The yearly rate the market pays on supplied base now, from the Comet's per-second supply rate at its utilization. It moves with the market's use: more of the base borrowed raises it, more supplied lowers it.",
  borrow:
    "The yearly rate the market charges on the borrow balance now, from the Comet's per-second borrow rate at its utilization. It moves with the market's use: more of the base borrowed raises it, more supplied lowers it.",
} as const;

/** The market's rate on the account's side, a lender's Supply APR or a
 *  borrower's Borrow APR, from the live read: per-second rate ÷ 1e18 ×
 *  31,536,000, as lib/sources/chain/compound-position.ts annualizes it. A
 *  bar while the read is out, "—" where it failed. */
export function compoundRateRow(side: "supply" | "borrow", live: CompoundLiveRead): PositionPanelRow {
  const base = {
    id: side === "supply" ? "supply-apr" : "borrow-apr",
    label: side === "supply" ? "Supply APR" : "Borrow APR",
    tip: RATE_TIP[side],
  };
  if (live === null) return { ...base, value: null, pending: true };
  const chain = compoundLiveAnswer(live);
  if (!chain) return { ...base, value: "—" };
  const apr = side === "supply" ? chain.supplyApr : chain.borrowApr;
  const coords = {
    comet: chain.comet,
    baseSymbol: chain.baseSymbol,
    quoteUnit: chain.quoteUnit,
    blockNumber: chain.blockNumber,
    ratePerSecond: chain.ratePerSecond,
    readBy: serverReadOf(chain),
  };
  return { ...base, value: <Prov info={cvRateProv(side, coords)}>{(apr * 100).toFixed(2)}%</Prov> };
}
