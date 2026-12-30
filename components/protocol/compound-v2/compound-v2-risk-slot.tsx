"use client";

// The Compound V2 position card's risk headline and its panel rows, from the
// page's live Comptroller read:
//
//   • the headline: the debt's share of the liquidation line (debt value ÷ the
//     CF-weighted capacity, a replica of the Comptroller's walk). Compound V2
//     has ONE collateral factor per market, so the borrowing limit and the
//     liquidation line coincide;
//   • the panel: where the line sits in debt, the Comptroller's account
//     liquidity (the docs' word for the room left to borrow), and the drop the
//     collateral basket can take (1 − debt ÷ capacity, from the replica).
//
// The verdict in words is the account's notice (compound-v2-account-notice.tsx).

import { COMPTROLLER_POSITION_NOTES } from "@/lib/comptroller/receipt-notes";
import { usdRow } from "@/lib/shared/leg-rows";
import { enteredSupplyRows } from "@/lib/comptroller/entered-supply-rows";
import { priceFallText } from "@/lib/shared/price-fall";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { Prov } from "@/components/shared/provenance";
import type { PositionCardHead, PositionPanelRow } from "@/components/shared/position-card";
import { capacityShare } from "@/lib/shared/capacity-share";
import { formatCompactUsd } from "@/lib/shared/format-compact";
import {
  compoundV2CapacityProv,
  compoundV2UnreadProv,
  comptrollerVerdictProv,
} from "@/lib/compound-v2/position-provenance";
import type { CompoundV2ChainResponse } from "@/lib/api/fetch-compound-v2-position";

// "Liquidation line used" is Rails's name: Compound's docs give the account
// liquidity and its shortfall, and no ratio (ui-jobs 631, V2).
const LINE_TIP =
  "The debt as a share of the liquidation line: each market's collateral factor sets both the borrow limit and that line. At 100% the account can be liquidated. Rails's name for the ratio; Compound's docs state the account liquidity and its shortfall in dollars.";

/** The page's live Comptroller read as the card takes it: null while it is
 *  out, "failed" once it ended with no answer (a stale one or a throw). */
export type CompoundV2LiveRead = CompoundV2ChainResponse | null | "failed";

/** The read's answer, null while it is out or where it failed. */
export const compoundV2LiveAnswer = (live: CompoundV2LiveRead | undefined): CompoundV2ChainResponse | null =>
  live && live !== "failed" && !live.chainStale ? live : null;

const ROOM_TIP =
  "The room left to borrow: how many more dollars the account can borrow before the liquidation line, as the Comptroller's getAccountLiquidity states it at the latest block.";

const capacityRows = (debt: number, capacity: number) => [
  usdRow("debt value", debt, "Σ borrow × oracle price", true),
  usdRow("CF-weighted capacity", capacity, "Σ entered supply × price × collateral factor", true),
];

const DROP_TIP =
  "How far the collateral can fall in value, with the debt held, before the account reaches the liquidation line. Client arithmetic over the Comptroller's reads (a replica of its walk).";

/** A figure one of whose reads did not answer. */
const unreadCell = (what: string) => <Prov info={compoundV2UnreadProv(what)}>—</Prov>;

/** The risk headline for an account with debt; null without debt (a
 *  supply-only account has no line to stand against). Pending while the
 *  Comptroller read is out, a dash where it failed. */
export function compoundV2RiskHead(live: CompoundV2LiveRead, hasDebt: boolean): PositionCardHead | null {
  if (!hasDebt) return null;
  const head = { id: "liquidation-line-used", label: "Liquidation line used", labelTip: LINE_TIP };
  if (live === null) return { ...head, value: null, pending: true };
  const chain = compoundV2LiveAnswer(live);
  if (!chain) return { ...head, value: null };
  if (chain.debtValueUsd == null || chain.collateralCapacityUsd == null)
    return { ...head, value: unreadCell("The share of the liquidation line used") };
  // Debt with nothing counting toward the line: no share to state.
  if (chain.debtValueUsd <= 0 || chain.collateralCapacityUsd <= 0) return { ...head, value: null };
  const share = capacityShare(chain.debtValueUsd, chain.collateralCapacityUsd);
  return {
    ...head,
    value: (
      <Prov
        info={compoundV2CapacityProv(
          COMPTROLLER_POSITION_NOTES.limitUsed,
          "Debt share of the capacity line",
          "debt value ÷ CF-weighted capacity",
          capacityRows(chain.debtValueUsd, chain.collateralCapacityUsd),
          serverReadOf(chain),
        )}
      >
        {share.text}
      </Prov>
    ),
  };
}

/** The panel rows the Comptroller read adds: the liquidation line on the
 *  collateral side; the account liquidity and the drop to liquidation on the debt
 *  side. An account with debt holds the debt side's rows with a bar while
 *  the read is out and a dash where it failed; empty for an account with
 *  nothing counting toward the line. */
export function compoundV2LineRows(
  live: CompoundV2LiveRead,
  hasDebt: boolean,
): {
  collateral: PositionPanelRow[];
  debt: PositionPanelRow[];
} {
  const none = { collateral: [], debt: [] };
  // The debt side's rows keep their place from first paint: a bar while the
  // read is out, a dash where it failed.
  const held = (cell: { value: null; pending?: true } | { value: string }) => ({
    collateral: [],
    debt: [
      { id: "room-to-borrow", label: "Account liquidity", tip: ROOM_TIP, ...cell },
      { id: "liquidation-drop", label: "Liquidates on a drop of", tip: DROP_TIP, ...cell },
    ],
  });
  const chain = compoundV2LiveAnswer(live);
  if (!chain) return !hasDebt ? none : live === null ? held({ value: null, pending: true }) : held({ value: "—" });
  const { debtValueUsd: debt, collateralCapacityUsd: capacity } = chain;
  const unread = debt == null || capacity == null;
  if (unread ? !hasDebt : debt <= 0 || capacity <= 0) return none;
  const hf = chain.healthReplica;
  // Past the line is the Comptroller's word: the replica can sit a hair from it.
  const past = chain.shortfallUsd > 0;
  const drop = past ? "Past the line" : hf == null ? null : (priceFallText(hf, 1) ?? "0%");
  const showDrop = drop != null || unread;
  return {
    collateral: [
      {
        id: "liquidation-line",
        label: "Liquidation line",
        value:
          capacity == null ? (
            unreadCell("The liquidation line")
          ) : (
            <Prov
              info={compoundV2CapacityProv(
                COMPTROLLER_POSITION_NOTES.limit,
                "Liquidation line",
                "Σ entered supply × price × collateral factor",
                enteredSupplyRows(chain.markets),
                serverReadOf(chain),
              )}
            >
              {formatCompactUsd(capacity)}
            </Prov>
          ),
        tip: "The debt, in dollars, at which the account can be liquidated: each entered market's supply times its price times its collateral factor, added up from the Comptroller's reads.",
      },
    ],
    debt: [
      {
        id: "room-to-borrow",
        label: "Account liquidity",
        value: (
          <Prov info={comptrollerVerdictProv("Account liquidity", false, serverReadOf(chain))}>
            {formatCompactUsd(chain.liquidityUsd)}
          </Prov>
        ),
        tip: ROOM_TIP,
      },
      ...(showDrop
        ? [
            {
              id: "liquidation-drop",
              label: "Liquidates on a drop of",
              value:
                drop == null ? (
                  unreadCell("The drop to liquidation")
                ) : (
                  <Prov
                    info={
                      past
                        ? comptrollerVerdictProv("Past the line", true, serverReadOf(chain))
                        : compoundV2CapacityProv(
                            COMPTROLLER_POSITION_NOTES.drop,
                            "Drop to liquidation",
                            "1 − debt value ÷ CF-weighted capacity",
                            capacityRows(debt ?? 0, capacity ?? 0),
                            serverReadOf(chain),
                          )
                    }
                  >
                    {drop}
                  </Prov>
                ),
              tip: DROP_TIP,
            },
          ]
        : []),
    ],
  };
}
