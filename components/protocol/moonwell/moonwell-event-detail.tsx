"use client";

// Moonwell event cells (ui-jobs 309): the card's `cells` slot — the account's
// Collateral and Debt ledger cells (components/shared/ctoken-event-ledger.tsx),
// then the market's cells for the lanes the event touches, with
// before→after transitions:
//   supply rows  — mint, redeem and transfers: the supply balance (mTokens ×
//                  exchangeRateStored at the row's block, with the interest
//                  since the previous supply row beneath it) beside the mToken
//                  lane (slot-exact Transfer replay).
//   borrow/repay — the debt lane: after = the EMITTED accountBorrows (interest
//                  to this moment included), before = ∓ the event's own amount.
//   transfers    — the mToken lane (a position can arrive or leave by transfer).
//   liquidation  — the debt repaid + the collateral-market mTokens seized (the
//                  balance movements live on the paired repay/transfer rows),
//                  and beneath them the valued two-leg breakdown at the
//                  Comptroller's own oracle read at the block (mig 195) once
//                  the filler has priced it — token-only until then.
//   every row    — the event market's oracle-at-block price in the price row
//                  when the index carries it.

import type { MoonwellContext } from "@/lib/shared/types/event-shape";
import type { ReactNode } from "react";
import {
  chainTruthDeltaValue,
  compactAmount,
  reconstructTransition,
  type ChainTruthStat,
  type ChainTruthTransition,
} from "@/components/shared/chain-truth-event";
import { LiquidationForensics, type LiquidationForensicsProps } from "@/components/shared/liquidation-forensics";
import { useStatCells } from "@/components/shared/chain-truth-stat-cell";
import type { EventCardLedgers } from "@/components/shared/event-card";
import type { EventCells } from "@/components/shared/event-cells";
import type { EventPriceChip } from "@/components/shared/event-price-row";
import {
  assetsDeltaProv,
  mTokensDeltaProv,
  transferAmountProv,
  accountBorrowsProv,
  debtBeforeProv,
  seizeTokensProv,
  liqDebtRepaidProv,
  supplyAfterProv,
  supplyBeforeProv,
  supplyChangeProv,
  supplyInterestSincePreviousProv,
  mTokensAfterProv,
  mTokensBeforeProv,
  atBlockPriceProv,
  liqSeizedValueProv,
  liqClearedValueProv,
  liqPremiumProv,
  liqIncentiveRefProv,
  type MoonwellCoords,
} from "@/lib/moonwell/event-provenance";
import { useMoonwellCoords, useMoonwellDeployment } from "@/lib/moonwell/deployment-context";
import { BASE_CHAIN_ID } from "@/lib/shared/chains";
import { decimalSub, formatExact, formatExactFromString, formatNumber, formatUsdValue } from "@/lib/utils/format";
import { CTokenLiquidationBreakdown } from "@/components/shared/ctoken-liquidation-breakdown";
import { CTokenMembershipLine } from "@/components/shared/ctoken-membership-line";
import { pillPriceChips, useCTokenLedgerCells, useCTokenSoleAsset } from "@/components/shared/ctoken-event-ledger";
import { formatCompact } from "@/lib/shared/format-compact";
import { priceText } from "@/lib/shared/shown-usd";

export interface MoonwellCellsInput {
  ctx: MoonwellContext;
  txHash?: string;
  blockNumber?: number;
  wallet?: string;
  /** The timeline event, for the account cells' ledgers. */
  eventId: string;
  eventTs: number;
}

const fmt = (human?: string): string => (human == null ? "—" : formatNumber(Number(human)));

/** "oracle at block 47,020,084": the price pill names the block it was read at. */
const oracleNote = (block?: number) =>
  block != null ? `oracle at block ${block.toLocaleString("en-US")}` : "oracle at block";

/**
 * The valued two-leg liquidation breakdown at the Comptroller's OWN oracle
 * price captured at the event block (mig 195): the seized mTokens converted
 * through the collateral mToken's exchange rate at the block and valued at
 * that market's price, over the covered debt at its market's price. The
 * premium is a ratio of two same-block legs and reproduces the liquidation
 * incentive read at the same block (the self-audit beneath it).
 *
 * Undefined until the filler has priced BOTH legs at this block — the card
 * stays token-only meanwhile (partial fill is a safe state, and a half-valued
 * breakdown would invite a cross-leg comparison the data can't support).
 */
function buildMoonwellLiqForensics(
  ctx: MoonwellContext,
  coords: MoonwellCoords,
  comptroller: string,
): LiquidationForensicsProps | undefined {
  const repaid = ctx.assetsDelta != null ? Math.abs(Number(ctx.assetsDelta)) : NaN;
  const seized = ctx.seizedUnderlyingAtBlock != null ? Number(ctx.seizedUnderlyingAtBlock) : NaN;
  const collPrice = ctx.collateralPriceAtBlock?.usd;
  const debtPrice = ctx.priceAtBlock?.usd;
  if (
    !Number.isFinite(repaid) ||
    !Number.isFinite(seized) ||
    collPrice == null ||
    debtPrice == null ||
    ctx.incentiveAtBlock == null ||
    !ctx.collateralSymbol
  )
    return undefined;
  const seizedValue = seized * collPrice;
  const clearedValue = repaid * debtPrice;
  if (!Number.isFinite(seizedValue) || !Number.isFinite(clearedValue) || seizedValue <= 0 || clearedValue <= 0)
    return undefined;
  const collSym = ctx.collateralSymbol;
  const debtSym = ctx.marketSymbol;
  return {
    seized: {
      symbol: collSym,
      usd: seizedValue,
      usdProv: liqSeizedValueProv(collSym, coords, {
        amount: `${formatNumber(seized)} ${collSym}`,
        price: formatNumber(collPrice),
      }),
    },
    cleared: {
      symbol: debtSym,
      usd: clearedValue,
      usdProv: liqClearedValueProv(debtSym, coords, {
        amount: `${formatNumber(repaid)} ${debtSym}`,
        price: formatNumber(debtPrice),
      }),
    },
    premium: seizedValue / clearedValue - 1,
    premiumProv: liqPremiumProv(coords, { seized: formatUsdValue(seizedValue), cleared: formatUsdValue(clearedValue) }),
    premiumReference: {
      label: "Liquidation incentive",
      value: `${ctx.incentiveAtBlock.toFixed(2)}×`,
      prov: liqIncentiveRefProv(coords, comptroller, ctx.raw?.incentiveRaw),
    },
    pricePills: [
      {
        symbol: collSym,
        priceUsd: collPrice,
        priceProv: atBlockPriceProv(collSym, coords, ctx.oracleAtBlock, ctx.raw?.collateralPriceRaw),
        note: oracleNote(coords.blockNumber),
      },
      {
        symbol: debtSym,
        priceUsd: debtPrice,
        priceProv: atBlockPriceProv(debtSym, coords, ctx.oracleAtBlock, ctx.raw?.priceRaw),
        note: oracleNote(coords.blockNumber),
      },
    ],
  };
}

/** The supply balance stat on a supply-side row: after, the transition from
 *  the before at the same block's rate, and the interest since the previous
 *  supply row. Undefined when the row's block has no rate read. */
function supplyStat(ctx: MoonwellContext, mSym: string, coords: MoonwellCoords): ChainTruthStat | undefined {
  if (ctx.supplyAfter == null || ctx.supplyBefore == null) return undefined;
  const afterN = Number(ctx.supplyAfter);
  const beforeN = Number(ctx.supplyBefore);
  let transition: ChainTruthTransition | undefined;
  // The change from the two decimal strings exactly: a float subtraction
  // prints digits the token never had ("+10,345.805595999991").
  const changeStr = decimalSub(ctx.supplyAfter, ctx.supplyBefore);
  const changeN = changeStr != null ? Number(changeStr) : afterN - beforeN;
  if (Number.isFinite(changeN) && changeN !== 0) {
    const sign = changeN >= 0 ? "+" : "−";
    transition = {
      before: formatCompact(beforeN),
      beforeExact: formatExactFromString(ctx.supplyBefore, beforeN),
      beforeProv: supplyBeforeProv(ctx.marketSymbol, mSym, coords),
      change: `${sign}${formatCompact(Math.abs(changeN))}`,
      changeExact: `${sign}${changeStr != null ? formatExactFromString(changeStr.replace(/^-/, ""), Math.abs(changeN)) : formatExact(Math.abs(changeN))}`,
      changeProv: supplyChangeProv(ctx.marketSymbol, mSym, coords, {
        after: ctx.supplyAfter,
        before: ctx.supplyBefore,
      }),
    };
  }
  return {
    label: "Supplied",
    value: fmt(ctx.supplyAfter),
    symbol: ctx.marketSymbol,
    prov: supplyAfterProv(ctx.marketSymbol, mSym, coords, ctx.raw?.supplyAfter),
    transition,
    ...(ctx.interestSincePrevious
      ? {
          interestSincePrevious: {
            value: ctx.interestSincePrevious,
            prov: supplyInterestSincePreviousProv(ctx.marketSymbol, mSym, coords),
          },
        }
      : {}),
  };
}

/** The card's cells, ledgers, notes and prices. */
export function useMoonwellCells({ ctx, txHash, blockNumber, wallet, eventId, eventTs }: MoonwellCellsInput): {
  cells: EventCells;
  ledgers: EventCardLedgers;
  notes: ReactNode;
  prices: EventPriceChip[];
} {
  const dep = useMoonwellDeployment();
  const coords = useMoonwellCoords({ market: ctx.market, symbol: ctx.marketSymbol, txHash, blockNumber, wallet });
  const mSym = coords.marketLabel ?? `m${ctx.marketSymbol}`;
  const stats: ChainTruthStat[] = [];
  // Where the page ties its timeline to the Lifetime flows panel, the card
  // opens with the account's Collateral and Debt cells; a market's own
  // balance cell goes where its side holds that market alone, since the
  // account cell states the same tokens.
  const soleSupply = useCTokenSoleAsset(eventId, "collateral");
  const soleDebt = useCTokenSoleAsset(eventId, "debt");
  const account = useCTokenLedgerCells(eventId, eventTs);

  const supply = ctx.side === "supply" && soleSupply !== ctx.marketSymbol ? supplyStat(ctx, mSym, coords) : undefined;
  if (supply) stats.push(supply);

  if (ctx.eventType === "mint" || ctx.eventType === "redeem") {
    stats.push({
      label: "mToken balance",
      value: fmt(ctx.mTokensAfter),
      symbol: mSym,
      prov: mTokensAfterProv(mSym, coords, ctx.raw?.mTokensAfter),
      transition: reconstructTransition({
        after: ctx.mTokensAfter,
        change: ctx.mTokensDelta,
        changeProv: mTokensDeltaProv(mSym, ctx.eventType, coords, ctx.raw?.mTokens),
        beforeProv: mTokensBeforeProv(mSym, coords),
      }),
    });
  } else if ((ctx.eventType === "borrow" || ctx.eventType === "repay") && soleDebt !== ctx.marketSymbol) {
    stats.push({
      label: "Borrowed",
      value: fmt(ctx.debtAfter),
      symbol: ctx.marketSymbol,
      prov: accountBorrowsProv(ctx.marketSymbol, coords, ctx.raw?.accountBorrows),
      transition: reconstructTransition({
        after: ctx.debtAfter,
        change: ctx.assetsDelta,
        changeProv: assetsDeltaProv(ctx.marketSymbol, ctx.eventType, coords, ctx.raw?.amount),
        beforeProv: debtBeforeProv(ctx.marketSymbol, ctx.eventType, coords),
      }),
    });
  } else if (ctx.eventType === "transfer_in" || ctx.eventType === "transfer_out") {
    stats.push({
      label: "mToken balance",
      value: fmt(ctx.mTokensAfter),
      symbol: mSym,
      prov: mTokensAfterProv(mSym, coords, ctx.raw?.mTokensAfter),
      transition: reconstructTransition({
        after: ctx.mTokensAfter,
        change: ctx.mTokensDelta,
        changeProv: transferAmountProv(mSym, ctx.eventType === "transfer_in" ? "in" : "out", coords, ctx.raw?.mTokens),
        beforeProv: mTokensBeforeProv(mSym, coords),
      }),
    });
  } else if (ctx.eventType === "liquidation") {
    const collMSym = ctx.collateralMarket
      ? dep.market(ctx.collateralMarket, ctx.collateralSymbol).mSymbol
      : ctx.collateralSymbol
        ? `m${ctx.collateralSymbol}`
        : "—";
    // No transitions here: the debt movement lands in the paired RepayBorrow
    // row and the seize in the paired transfer rows — this row carries the
    // liquidation's own emitted facts.
    stats.push({
      label: "Debt repaid",
      // Each figure is the head's exact one (chainTruthDeltaValue), shown as before.
      value: ctx.assetsDelta != null ? chainTruthDeltaValue(Number(ctx.assetsDelta), true, ctx.assetsDelta) : "—",
      display: compactAmount(fmt(ctx.assetsDelta != null ? String(Math.abs(Number(ctx.assetsDelta))) : undefined)),
      symbol: ctx.marketSymbol,
      prov: liqDebtRepaidProv(ctx.marketSymbol, coords, ctx.raw?.amount),
    });
    stats.push({
      label: "Collateral seized",
      value: ctx.seizeTokens != null ? chainTruthDeltaValue(Number(ctx.seizeTokens), true, ctx.seizeTokens) : "—",
      display: compactAmount(fmt(ctx.seizeTokens)),
      symbol: collMSym,
      prov: seizeTokensProv(collMSym, coords, ctx.raw?.seizeTokens),
    });
  }

  // The valued two-leg breakdown beneath the grid once BOTH legs are priced
  // at the block. The price row carries its two legs' prices, else the
  // market's price at the block.
  const forensics =
    ctx.eventType === "liquidation" ? buildMoonwellLiqForensics(ctx, coords, dep.comptroller.address) : undefined;
  const prices: EventPriceChip[] = pillPriceChips(
    forensics
      ? // Collateral seized in the market whose debt was repaid has one price.
        // Base's card keeps its two chips.
        forensics.pricePills.slice(
          0,
          coords.chainId !== BASE_CHAIN_ID && ctx.collateralMarket === ctx.market ? 1 : undefined,
        )
      : ctx.priceAtBlock
        ? [
            {
              symbol: ctx.marketSymbol,
              priceUsd: ctx.priceAtBlock.usd,
              priceProv: atBlockPriceProv(ctx.marketSymbol, coords, ctx.oracleAtBlock, ctx.raw?.priceRaw),
              note: oracleNote(blockNumber),
            },
          ]
        : [],
    "Moonwell",
    priceText,
  );
  const statCells = useStatCells(stats);

  const collMSym =
    ctx.eventType === "liquidation" && ctx.collateralMarket
      ? dep.market(ctx.collateralMarket, ctx.collateralSymbol).mSymbol
      : `m${ctx.collateralSymbol ?? ""}`;

  const notes = (
    <>
      {forensics && <LiquidationForensics {...forensics} pricePills={[]} />}
      {ctx.eventType === "liquidation" && wallet && blockNumber != null && ctx.collateralMarket && (
        <CTokenLiquidationBreakdown
          protocol={coords.chainId === BASE_CHAIN_ID ? "moonwell-base" : "moonwell"}
          brand="Moonwell"
          wallet={wallet}
          block={blockNumber}
          comptroller={{ name: dep.comptroller.name, address: dep.comptroller.address }}
          collateralKey={ctx.collateralMarket}
          debtKey={ctx.market}
          repaidRaw={ctx.raw?.amount}
          debtSymbol={ctx.marketSymbol}
          repaid={Math.abs(Number(ctx.assetsDelta ?? "0"))}
          debtBefore={null}
          seizeTokens={Number(ctx.seizeTokens ?? "0")}
          seizeSymbol={collMSym}
          seizedValue={forensics?.seized.usd ?? null}
          clearedValue={forensics?.cleared.usd ?? null}
          incentive={ctx.incentiveAtBlock != null ? ctx.incentiveAtBlock - 1 : null}
          protocolShareRow={`to the ${collMSym} market`}
        />
      )}
      {ctx.eventType === "mint" && wallet && blockNumber != null && (
        <CTokenMembershipLine
          protocol={coords.chainId === BASE_CHAIN_ID ? "moonwell-base" : "moonwell"}
          brand="Moonwell"
          wallet={wallet}
          block={blockNumber}
          market={ctx.market}
          symbol={ctx.marketSymbol}
          comptroller={{ name: dep.comptroller.name, address: dep.comptroller.address }}
        />
      )}
    </>
  );
  const cells = [...account.cells, ...statCells];
  return {
    cells: cells.length > 0 ? cells : { none: "The event moved no balance." },
    ledgers: account.ledgers,
    notes,
    prices,
  };
}
