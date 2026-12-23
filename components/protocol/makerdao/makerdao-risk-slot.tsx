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
import { amountText, priceText, shownAmount } from "@/lib/shared/shown-usd";
import {
  makerBorrowRoom,
  makerCeilingSub,
  makerLiquidationPrice,
  makerVaultCollateralUsd,
} from "@/lib/makerdao/usd-receipt";
import { formatCompact } from "@/lib/shared/format-compact";
import { usdPrice } from "@/lib/makerdao/price-format";
import type { MakerVaultView } from "./makerdao-vault-card";
import { stampServerRead } from "@/lib/shared/server-head-read";

/** A minimum ratio at its own grain: 175%, 145%, 172.5%. */
const pctWhole = (m: number): string => `${Number((m * 100).toFixed(2))}%`;

/** The Clipper's breaker in one sentence. Under the minimum the page's notice
 *  carries what a sale would need (ui-jobs 894), so the tip stops here. */
const auctionsOffTip = (v: MakerVaultView): string =>
  `Governance has switched off liquidation auctions for ${v.ilk}: its auction contract refuses new auctions` +
  `${(v.auction?.stopped ?? 0) >= 3 ? " and bids" : ""}.`;

/** The room the vault has left to draw and what bounds it, for an open vault
 *  with debt that the chain read covers; null otherwise. */
function vaultRoom(v: MakerVaultView) {
  const coll = makerVaultCollateralUsd(v);
  if (v.source !== "chain" || v.status !== "open" || v.debtDai == null || v.debtDai <= 0) return null;
  if (coll == null || coll.usd <= 0 || v.matRatio == null) return null;
  return makerBorrowRoom(coll.usd, v.matRatio, v.debtDai, {
    line: v.lineDai ?? null,
    maxLine: v.maxLineDai ?? null,
    autoline: v.autoline ?? null,
    ilkDebt: v.ilkDebtDai ?? null,
    systemLine: v.systemLineDai ?? null,
    systemDebt: v.systemDebtDai ?? null,
  });
}

/** The debt ceiling that sets the room to borrow; undefined where the minimum
 *  ratio does. The overview's note states it (makerdao-vault-lines.tsx). */
export function makerVaultCeiling(v: MakerVaultView): string | undefined {
  const room = vaultRoom(v);
  return room ? makerCeilingSub(room, v.ilk, v.lineDai) : undefined;
}

/** The fee on today's debt over a year, from the debt and the rate as shown;
 *  null where the vault owes nothing. */
function yearlyFee(v: MakerVaultView): number | null {
  if (v.debtDai == null || v.debtDai <= 0 || v.stabilityFeeApr == null) return null;
  return shownAmount(v.debtDai) * (Number((v.stabilityFeeApr * 100).toFixed(2)) / 100);
}

/** How far Maker's price can fall before the vault can be liquidated: one
 *  decimal under 10%, whole above; null at or under the line. A fall that
 *  rounds to 100 while the liquidation price is above zero reads "over 99%". */
function fallText(price: number | null, liquidationPrice: number): string | null {
  if (price == null || !(price > liquidationPrice)) return null;
  const p = (1 - liquidationPrice / price) * 100;
  if (p >= 99.5) return "over 99%";
  if (p < 0.05) return "under 0.1%";
  return p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}

/** The panel's rows for an open vault. The live overlay supplies every row;
 *  on the replay summary alone the panel is empty and draws nothing. */
export function makerdaoPanelColumns(v: MakerVaultView): PositionPanelColumns {
  // DAI on CdpManager vaults, USDS on LockStake urns (asset-catalog).
  const dsym = ilkDebtSymbol(v.ilk);
  const left: PositionPanelRow[] = [];
  const right: PositionPanelRow[] = [];

  const yearly = yearlyFee(v);
  if (v.stabilityFeeApr != null)
    left.push({
      id: "stability-fee",
      label: "Stability fee",
      value: (
        <Prov
          info={stampServerRead(
            stabilityFeeAprProv(
              v.ilk,
              yearly != null
                ? {
                    debt: `${amountText(v.debtDai as number)} ${dsym}`,
                    yearly: `${amountText(Math.round(yearly * 100) / 100)} ${dsym}`,
                  }
                : undefined,
            ),
            v.readBy,
          )}
        >
          {(v.stabilityFeeApr * 100).toFixed(2)}%
        </Prov>
      ),
      tip: `The yearly rate ${v.ilk} debt grows at: the Jug's per-second fee, read from the chain at the latest block and compounded over a year. Governance can change it.${yearly != null ? ` On today's debt it comes to about ${formatCompact(yearly)} ${dsym} a year.` : ""}`,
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
  const fall = liq ? fallText(v.priceUsd, liq.price) : null;
  // LockStake's price is the lower of the cap and the oracle's.
  const capped = v.priceCap?.oracleUsd != null && v.priceCap.oracleUsd > v.priceCap.capUsd;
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
              fall ? { price: priceText(v.priceUsd as number), drop: fall } : undefined,
            ),
            v.readBy,
          )}
        >
          {usdPrice(liq.price)}
        </Prov>
      ),
      tip: `The ${v.collateralSymbol} price at which the vault crosses the Vat's safety line: its debt times the minimum ratio, divided by its collateral. Below it the vault can be liquidated.${fall ? ` ${capped ? "Maker's capped price" : "The price"} can fall ${fall} before liquidation.` : ""}`,
    });

  const room = vaultRoom(v);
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
                        autoline: room.autoline
                          ? {
                              maxLine: `${amountText(v.maxLineDai as number)} ${dsym}`,
                              ...(v.autoline && room.reach
                                ? {
                                    gap: `${amountText(v.autoline.gapDai)} ${dsym}`,
                                    ttl: `${v.autoline.ttlSeconds.toLocaleString("en-US")} s`,
                                    reach: `${amountText(room.reach.line)} ${dsym}`,
                                    liftReady: room.reach.liftReady,
                                    lifts: room.reach.lifts,
                                    atMax: room.reach.atMax,
                                  }
                                : {}),
                            }
                          : undefined,
                      }
                    : undefined,
                system:
                  room.systemRoom != null && v.systemLineDai != null && v.systemDebtDai != null
                    ? {
                        line: `${amountText(v.systemLineDai)} ${dsym}`,
                        debt: `${amountText(v.systemDebtDai)} ${dsym}`,
                        room: `${amountText(room.systemRoom)} ${dsym}`,
                        ...(room.systemLift > 0 ? { lift: `${amountText(room.systemLift)} ${dsym}` } : {}),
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
      tip: `The ${dsym} the vault could still draw: the least of the room above the ${pctWhole(v.matRatio)} minimum, the room under the ${v.ilk} ceiling (as high as one autoline lift raises it, where it has one) and the room under the global ceiling.`,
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
