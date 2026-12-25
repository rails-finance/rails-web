"use client";

// The Dolomite position card's margin ratio and the panel rows that go with it,
// from the page's live core read. The ratio is the core's adjusted supply ÷
// adjusted borrow; the line is the core's requirement for this account (the
// risk override where one is set); the dollar line is the adjusted debt at
// which the ratio reaches it.

import { priceFallText } from "@/lib/shared/price-fall";
import { Prov } from "@/components/shared/provenance";
import type { PositionPanelRow } from "@/components/shared/position-card";
import {
  dolomiteRequirementProv,
  dolomiteCollateralizationProv,
  dolomiteDebtLineProv,
  dolomiteDropProv,
  dolomiteUnreadProv,
} from "@/lib/dolomite/live-provenance";
import { formatCompactUsd } from "@/lib/shared/format-compact";
import { formatUsd } from "@/lib/shared/format-event";
import type { DolomiteChainResponse } from "@/lib/api/fetch-dolomite-position";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { PanelFigure } from "@/components/shared/position-card-panel";

const pct2 = (f: number) => `${(f * 100).toFixed(2)}%`;

/** Whether the read carries a ratio to state: live debt, and a line that is
 *  set or was not read. */
export function dolomiteHasRisk(chain: DolomiteChainResponse): boolean {
  return (
    !chain.chainStale &&
    chain.collateralization != null &&
    chain.adjBorrowValueUsd > 0 &&
    (chain.requiredCollateralization == null || chain.requiredCollateralization > 0)
  );
}

/** The page's live core read as the overview takes it: null while it is out,
 *  "failed" once it ended with no answer (a stale one or a throw). */
export type DolomiteLiveRead = DolomiteChainResponse | null | "failed";

/** The read's answer, null while it is out or where it failed. */
export const dolomiteLiveAnswer = (live: DolomiteLiveRead): DolomiteChainResponse | null =>
  live && live !== "failed" && !live.chainStale ? live : null;

const DROP_TIP =
  "How far the collateral's value can fall, with the debt unchanged, before the margin ratio reaches the account's line. It is 1 minus the line divided by the margin ratio.";
const LINE_TIP =
  "The margin ratio this account must keep, read from the Dolomite core for this account: the account's override where one is set, the global ratio otherwise. Below it the account can be liquidated.";

/** The spread a liquidation pays over the debt it repays: the override's where
 *  it sets one, else the global one, which a market's spread premium can raise
 *  ("at least"). `pct` is null where the override, or the spread it leaves
 *  standing, was not read. */
export function dolomiteSpread(chain: DolomiteChainResponse): { overridden: boolean; pct: string | null } {
  const set = chain.override.active ? chain.override.liquidationSpread : null;
  const spread = chain.override.active == null ? null : (set ?? chain.liquidationSpread);
  return { overridden: set != null, pct: spread != null ? `${Number((spread * 100).toFixed(2))}%` : null };
}

function spreadWords(chain: DolomiteChainResponse): string {
  const { overridden, pct } = dolomiteSpread(chain);
  if (pct == null) return "a liquidation spread that was not read";
  return overridden ? pct : `at least ${pct}`;
}

const DEBT_TIP =
  "The debt, in dollars, at which the account can be liquidated: the supplies' value after Dolomite's risk adjustments divided by the liquidation line.";

/** The account is at or past its liquidation line. */
export const dolomitePastLine = (chain: DolomiteChainResponse): boolean =>
  chain.collateralization != null &&
  chain.requiredCollateralization != null &&
  chain.collateralization <= chain.requiredCollateralization;

/** The rows the overview of an account with debt holds before the read
 *  answers: a bar while it is out, a dash where it failed. */
export function dolomiteHeldRows(pending: boolean): PositionPanelRow[] {
  const cell = pending ? { value: null, pending: true } : { value: "—" };
  return [
    { id: "liquidates-on-drop", label: "Liquidates on a drop of", tip: DROP_TIP, ...cell },
    { id: "liquidation-line", label: "Liquidation line", tip: LINE_TIP, ...cell },
    { id: "liquidation-debt", label: "Liquidates at a debt of", tip: DEBT_TIP, ...cell },
  ];
}

/** The headline figure: the account's margin ratio. */
export function DolomiteMarginRatio({ chain }: { chain: DolomiteChainResponse }) {
  if (chain.collateralization == null) return null;
  return <Prov info={dolomiteCollateralizationProv(chain, serverReadOf(chain))}>{pct2(chain.collateralization)}</Prov>;
}

/** The panel's liquidation rows: the fall that reaches the account's line, and
 *  the line. */
export function dolomiteRiskRows(chain: DolomiteChainResponse): PositionPanelRow[] {
  const c = chain.collateralization;
  const req = chain.requiredCollateralization;
  if (c == null || (req != null && req <= 0)) return [];
  if (req == null) {
    const cell = (
      <Prov info={dolomiteUnreadProv("This account's liquidation line", "getMarginRatioForAccount")}>—</Prov>
    );
    return dolomiteHeldRows(false).map((r) => ({ ...r, value: cell }));
  }
  const fall = priceFallText(c, req);
  return [
    ...(fall != null
      ? [
          {
            id: "liquidates-on-drop",
            label: "Liquidates on a drop of",
            value: (
              <Prov info={dolomiteDropProv({ collateralisation: c, line: req }, serverReadOf(chain))}>{fall}</Prov>
            ),
            tip: DROP_TIP,
          },
        ]
      : []),
    {
      id: "liquidation-line",
      label: "Liquidation line",
      value: (
        <Prov info={dolomiteRequirementProv(serverReadOf(chain))}>
          <PanelFigure>{pct2(req)}</PanelFigure>
          {chain.override.active ? " (account override)" : ""}
        </Prov>
      ),
      tip: `${LINE_TIP} A liquidation repays half or all of the debt and takes collateral worth the repayment plus ${spreadWords(chain)}: half where the health factor is 0.95 or above and the collateral market allows it, all of it otherwise.`,
    },
    {
      id: "liquidation-debt",
      label: "Liquidates at a debt of",
      value: (
        <Prov
          info={dolomiteDebtLineProv({ adjSupplyValueUsd: chain.adjSupplyValueUsd, line: req }, serverReadOf(chain))}
        >
          {formatCompactUsd(chain.adjSupplyValueUsd / req)}
        </Prov>
      ),
      tip: `${DEBT_TIP} The debt after the same adjustments is ${formatUsd(chain.adjBorrowValueUsd)}.`,
    },
  ];
}
