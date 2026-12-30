"use client";

// The Liquity V1 Trove card's collateral ratio and panel rows (ui-jobs 209,
// TO-DO-position-card 322), from the page's live read, inside the card's
// receipts scope:
//
//   • the third headline: TroveManager.getCurrentICR, computed on the contract;
//   • the panel's queue rows: redemptions take the lowest-ratio Troves first,
//     so the ratio sets the Trove's place (the debt and Troves in front);
//   • "Liquidates at" the ETH price that brings the ratio to the 110% minimum;
//   • the room left to borrow before the active minimum.
//
// Recovery Mode is the position page's notice (liquity-v1-position-notice.tsx);
// the redemption fees live on the system view.

import { figureReceipt } from "@/lib/shared/figure-receipt";
import { Prov } from "@/components/shared/provenance";
import { pct } from "@/components/shared/ratio-bar";
import { AmountText } from "@/components/shared/amount-text";
import { TokenFigure } from "@/components/shared/token-figure";
import { FadeNumber } from "@/components/ui/FadeNumber";
import { fmtLusd } from "@/lib/liquity-v1/event-figures";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { fmtPrice } from "@/components/shared/price-pill";
import type { PositionPanelColumns } from "@/components/shared/position-card";
import {
  icrProv,
  borrowHeadroomProv,
  liquidationPriceProv,
  queueShareProv,
  debtInFrontProv,
  trovesAheadProv,
} from "@/lib/liquity-v1/position-provenance";
import { COLLATERAL_ADDRESS, COLLATERAL_SYMBOL, DEBT_SYMBOL } from "@/lib/liquity-v1/asset-catalog";
import { V1_WORDS } from "@/lib/liquity-v1/event-templates";
import type { LiquityV1PositionChainResponse } from "@/lib/api/fetch-liquity-v1-position";
import { serverReadOf, stampServerRead } from "@/lib/shared/server-head-read";
import { priceFallText } from "@/lib/shared/price-fall";
import { PanelFigure } from "@/components/shared/position-card-panel";

/** Whether the read describes an active Trove with debt and a live ratio. */
export function liquityV1HasRisk(chain: LiquityV1PositionChainResponse): boolean {
  return !chain.chainStale && chain.troveStatus === "active" && chain.debt > 0 && chain.icr != null;
}

/** The headline: the Trove's collateral ratio. */
export function LiquityV1RiskHeadline({ chain }: { chain: LiquityV1PositionChainResponse }) {
  if (chain.icr == null) return null;
  return (
    <Prov info={stampServerRead(icrProv({ ...chain, stale: chain.priceStale }), serverReadOf(chain))}>
      <FadeNumber value={chain.icr * 100} decimals={1} />%
    </Prov>
  );
}

/** The panel: the redemption queue on the left, the liquidation price and the
 *  room to borrow on the right. */
export function liquityV1Panel(chain: LiquityV1PositionChainResponse): PositionPanelColumns {
  if (!liquityV1HasRisk(chain)) return [[], []];
  const liqPrice = chain.coll > 0 ? (chain.debt * chain.mcr) / chain.coll : null;
  // In Recovery Mode a Trove under the total ratio can be liquidated now
  // (liquity-v1-position-notice.tsx), so no fall is stated.
  const open = chain.recoveryMode && chain.icr != null && chain.icr < chain.tcr;
  const fall = liqPrice != null && !open ? priceFallText(chain.price, liqPrice) : null;
  // Headroom to the ACTIVE minimum: 110% normally; while the system is in
  // Recovery Mode a Trove below 150% is at risk, so that becomes the line.
  const activeRatio = chain.recoveryMode ? chain.ccr : chain.mcr;
  const activeLabel = pct(activeRatio);
  const headroomLusd = Math.max(0, (chain.coll * chain.price) / activeRatio - chain.debt);
  const share =
    chain.debtInFront != null && chain.queueDebtTotal != null && chain.queueDebtTotal > 0
      ? Math.min(1, chain.debtInFront / chain.queueDebtTotal)
      : null;
  return [
    [
      ...(chain.debtInFront != null
        ? [
            {
              id: "debt-in-front",
              label: "Debt in front",
              tip: V1_WORDS.tip_debt_in_front,
              value: (
                <>
                  <TokenFigure symbol={DEBT_SYMBOL} figure={`${fmtLusd(chain.debtInFront)} ${DEBT_SYMBOL}`}>
                    <Prov
                      {...figureReceipt(
                        stampServerRead(debtInFrontProv(chain.trovesAhead), serverReadOf(chain)),
                        chain.debtInFront,
                      )}
                    >
                      <AmountText value={chain.debtInFront} format="compact" />
                    </Prov>
                  </TokenFigure>
                  {share != null && (
                    <>
                      {" "}
                      ·{" "}
                      <Prov
                        info={stampServerRead(
                          queueShareProv({ debtInFront: chain.debtInFront, queueTotal: chain.queueDebtTotal! }),
                          serverReadOf(chain),
                        )}
                      >
                        <PanelFigure>{pct(share)}</PanelFigure>
                      </Prov>{" "}
                      of the queue
                    </>
                  )}
                </>
              ),
            },
          ]
        : []),
      ...(chain.trovesAhead != null
        ? [
            {
              id: "troves-in-front",
              label: "Troves in front",
              tip: "How many Troves are ahead of this one in line for redemption, counted from the same sweep of the protocol's sorted Trove list.",
              value: (
                <Prov info={stampServerRead(trovesAheadProv(chain.trovesAhead), serverReadOf(chain))}>
                  {chain.trovesAhead.toLocaleString("en-US")}
                </Prov>
              ),
            },
          ]
        : []),
    ],
    [
      ...(liqPrice != null
        ? [
            {
              id: "liquidates-at",
              label: "Liquidates at",
              tip: `The ETH price at which this Trove's collateral ratio reaches the 110% minimum: its debt times 110% over its collateral, from the TroveManager's reads at the latest block.${fall ? ` ETH can fall ${fall} before liquidation.` : ""}${chain.recoveryMode || !(chain.tcr > 0) ? "" : ` Recovery Mode would allow it sooner: if the total collateral ratio of all Troves, ${pct(chain.tcr)} now, falls below ${Math.round(chain.ccr * 100)}%, any Trove below that total can be liquidated.`}`,
              value: (
                <span className="inline-flex items-center gap-1">
                  <TokenChipIcon symbol={COLLATERAL_SYMBOL} address={COLLATERAL_ADDRESS} size={14} filterable={false} />
                  <Prov
                    info={stampServerRead(
                      liquidationPriceProv({
                        debt: chain.debt,
                        coll: chain.coll,
                        recoveryMode: chain.recoveryMode,
                        ...(fall
                          ? { fall: { price: fmtPrice(chain.price), drop: fall, stale: chain.priceStale ?? false } }
                          : {}),
                      }),
                      serverReadOf(chain),
                    )}
                  >
                    {fmtPrice(liqPrice)}
                  </Prov>
                </span>
              ),
            },
          ]
        : []),
      {
        id: "room-to-borrow",
        label: "Room to borrow",
        tip: `The LUSD this Trove could still owe before its ratio falls to the ${activeLabel} minimum${chain.recoveryMode ? " that Recovery Mode applies" : ""}, from its collateral at the PriceFeed price at the latest block.`,
        value: (
          <Prov
            {...figureReceipt(
              stampServerRead(
                borrowHeadroomProv(activeLabel, {
                  coll: chain.coll,
                  price: chain.price,
                  debt: chain.debt,
                  stale: chain.priceStale ?? false,
                  recoveryMode: chain.recoveryMode,
                }),
                serverReadOf(chain),
              ),
              headroomLusd,
            )}
          >
            <AmountText value={headroomLusd} format="compact" /> {DEBT_SYMBOL}
          </Prov>
        ),
      },
    ],
  ];
}
