"use client";

// The Maker vault card's panel (ui-jobs 322): the stability fee and the ilk's
// minimum ratio on the left; where the live overlay landed, the price the
// Vat's safety line is crossed at, the room left to borrow before the minimum,
// and a switched-off auction contract on the right. Every row is a label and a
// value with its "?" tip; the price bar the card used to draw leaves, and its
// figure stays as "Liquidates at".
//
// Maker vaults are not redeemable, so there is no redemption row (unlike the
// Liquity family).

import { Prov } from "@/components/shared/provenance";
import type { PositionPanelColumns, PositionPanelRow } from "@/components/shared/position-card";
import {
  matProv,
  borrowHeadroomProv,
  liquidationPriceProv,
  stabilityFeeAprProv,
} from "@/lib/makerdao/event-provenance";
import { ilkDebtSymbol } from "@/lib/makerdao/asset-catalog";
import { formatExact, formatUsdValue } from "@/lib/utils/format";
import { amountText, priceText } from "@/lib/shared/shown-usd";
import { makerBorrowRoom, makerLiquidationPrice, makerVaultCollateralUsd } from "@/lib/makerdao/usd-receipt";
import { formatCompact } from "@/lib/shared/format-compact";
import { formatLiquidationPrice } from "@/lib/utils/liquidation-utils";
import type { MakerVaultView } from "./makerdao-vault-card";
import { stampServerRead } from "@/lib/shared/server-head-read";
import { auctionsOffNext } from "@/lib/makerdao/auctions-off";

/** A minimum ratio at its own grain: 175%, 145%, 172.5%. */
const pctWhole = (m: number): string => `${Number((m * 100).toFixed(2))}%`;

/** Under the ilk's minimum at Maker's price, from the figures the card shows. */
function belowMinimum(v: MakerVaultView): boolean {
  const coll = makerVaultCollateralUsd(v);
  return coll != null && v.debtDai != null && v.debtDai > 0 && v.matRatio != null && coll.usd / v.debtDai < v.matRatio;
}

/** Maker's price held at governance's cap: the oracle reads above it. */
const capBinds = (v: MakerVaultView): boolean =>
  v.priceCap != null && v.priceCap.oracleUsd != null && v.priceCap.oracleUsd > v.priceCap.capUsd;

/** A ceiling that sets the room, on the row's second line (ui-jobs 895). */
function ceilingSub(bound: "ratio" | "ilk" | "system", room: number, ilk: string): string | undefined {
  if (bound === "ratio") return undefined;
  const name = bound === "ilk" ? `the ${ilk} ceiling` : "the system ceiling";
  return room > 0 ? `up to ${name}` : `${name} is full`;
}

/** The Clipper's breaker in one sentence; under the minimum, what a sale
 *  would need (ui-jobs 894). */
const auctionsOffTip = (v: MakerVaultView): string => {
  const off =
    `Governance has switched ${v.ilk}'s auctions off: its auction contract refuses new auctions` +
    `${(v.auction?.stopped ?? 0) >= 3 ? " and bids" : ""}`;
  if (!belowMinimum(v)) return `${off}, so for now a vault under the minimum is not sold.`;
  return `${off}. ${auctionsOffNext(v.ilk, v.collateralSymbol, capBinds(v))}`;
};

/** The panel's rows for an open vault. The live overlay supplies every row;
 *  on the replay summary alone the panel is empty and draws nothing. */
export function makerdaoPanelColumns(v: MakerVaultView): PositionPanelColumns {
  // DAI on CdpManager vaults, USDS on LockStake urns (asset-catalog).
  const dsym = ilkDebtSymbol(v.ilk);
  const left: PositionPanelRow[] = [];
  const right: PositionPanelRow[] = [];

  if (v.stabilityFeeApr != null)
    left.push({
      id: "stability-fee",
      label: "Stability fee",
      value: (
        <Prov info={stampServerRead(stabilityFeeAprProv(v.ilk), v.readBy)}>
          {(v.stabilityFeeApr * 100).toFixed(2)}%
        </Prov>
      ),
      tip: `The yearly rate ${v.ilk} debt grows at: the Jug's per-second fee, read from the chain at the latest block and compounded over a year. Governance can change it.`,
    });
  if (v.matRatio != null)
    left.push({
      id: "minimum-ratio",
      label: "Minimum ratio",
      value: <Prov info={stampServerRead(matProv(v.ilk), v.readBy)}>{pctWhole(v.matRatio)}</Prov>,
      tip: `The collateral ratio ${v.ilk} vaults must keep: the Spotter's liquidation ratio for the collateral type, read from the chain. Below it the vault can be liquidated.`,
    });

  // The price from the inputs as the receipt shows them (ui-jobs 743).
  const liq =
    v.liquidationPriceUsd != null && v.liquidationPriceUsd > 0 && v.debtDai != null && v.matRatio != null
      ? makerLiquidationPrice(v.debtDai, v.matRatio, v.ink)
      : null;
  if (liq)
    right.push({
      id: "liquidates-at",
      label: "Liquidates at",
      value: (
        <Prov
          info={stampServerRead(
            liquidationPriceProv(
              `${liq.debt} ${dsym}`,
              liq.mat,
              `${liq.ink} ${v.collateralSymbol}`,
              priceText(liq.price),
            ),
            v.readBy,
          )}
        >
          {formatLiquidationPrice(liq.price)}
        </Prov>
      ),
      tip: `The ${v.collateralSymbol} price at which the vault crosses the Vat's safety line: its debt times the minimum ratio, divided by its collateral. Below it the vault can be liquidated.`,
    });

  // Meaningful only for an open vault with debt and the live overlay landed.
  const collUsd = makerVaultCollateralUsd(v);
  const room =
    v.source === "chain" &&
    v.status === "open" &&
    v.debtDai != null &&
    v.debtDai > 0 &&
    collUsd != null &&
    collUsd.usd > 0 &&
    v.matRatio != null
      ? makerBorrowRoom(collUsd.usd, v.matRatio, v.debtDai, {
          line: v.lineDai ?? null,
          ilkDebt: v.ilkDebtDai ?? null,
          systemLine: v.systemLineDai ?? null,
          systemDebt: v.systemDebtDai ?? null,
        })
      : null;
  if (room && v.matRatio != null) {
    // How much more the vault could draw before crossing the ilk's minimum,
    // from the figures as the receipt shows them.
    const headroom = room.room;
    right.push({
      id: "room-to-borrow",
      label: "Room to borrow",
      value: (
        <Prov
          info={stampServerRead(
            borrowHeadroomProv(room.mat, {
              collateralUsd: formatUsdValue(room.collateralUsd),
              debt: `${room.debt} ${dsym}`,
              result: `${amountText(headroom)} ${dsym}`,
              ceilings: {
                ilk: v.ilk,
                bound: room.bound,
                ratioRoom: `${amountText(room.ratioRoom)} ${dsym}`,
                ilkLine:
                  room.ilkRoom != null && v.lineDai != null && v.ilkDebtDai != null
                    ? {
                        line: `${amountText(v.lineDai)} ${dsym}`,
                        ilkDebt: `${amountText(v.ilkDebtDai)} ${dsym}`,
                        room: `${amountText(room.ilkRoom)} ${dsym}`,
                      }
                    : undefined,
                system:
                  room.systemRoom != null && v.systemLineDai != null && v.systemDebtDai != null
                    ? {
                        line: `${amountText(v.systemLineDai)} ${dsym}`,
                        debt: `${amountText(v.systemDebtDai)} ${dsym}`,
                        room: `${amountText(room.systemRoom)} ${dsym}`,
                      }
                    : undefined,
              },
            }),
            v.readBy,
          )}
        >
          {formatCompact(headroom)}
        </Prov>
      ),
      asset: { symbol: dsym, figure: `${formatExact(headroom)} ${dsym}` },
      sub: ceilingSub(room.bound, room.room, v.ilk),
      tip:
        `The ${dsym} the vault could still draw: the least of the room before its collateral ratio falls to the ${pctWhole(v.matRatio)} minimum,` +
        ` the room left under the ${v.ilk} debt ceiling and the room left under the system debt ceiling.`,
    });
  }

  if (v.auction != null && v.auction.stopped > 0)
    right.push({
      id: "auctions",
      label: "Auctions",
      value: "Off",
      tip: auctionsOffTip(v),
    });

  return [left, right];
}
