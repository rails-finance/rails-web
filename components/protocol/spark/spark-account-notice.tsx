"use client";

// What a SparkLend account's page states above its strip: a Pool read that is
// out or disagrees with the index's balances, that an account with no debt cannot be
// liquidated, a debt with no collateral left, what happens next past the
// liquidation line, and the loan-to-value against the Max LTV. The words are
// content/spark/event-prose.yaml's `position_words`.

import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import type { SparkPositionChainResponse } from "@/lib/api/fetch-spark-position";
import type { SparkPositionView } from "@/components/protocol/spark/spark-position-card";
import { pct } from "@/components/shared/ratio-bar";
import { noCollateralLeft } from "@/lib/aave-family/liquidation-read";
import { aaveV3LiquidationTerms, aaveV3PastLine, SPARKLEND_RULES } from "@/lib/aave-v3/liquidation-terms";
import { H } from "@/lib/shared/explainer-prose";
import { pastLiquidationLine, sayKey } from "@/lib/shared/liquidation-next";
import { SPARK_WORDS } from "@/lib/spark/event-templates";
import { positionNodes } from "@/lib/spark/position-nodes";

/** Oxford-join asset symbols ("wstETH, WBTC and USDC"). */
function joinSymbols(syms: string[]): string {
  if (syms.length <= 1) return syms.join("");
  return `${syms.slice(0, -1).join(", ")} ${SPARK_WORDS.and} ${syms[syms.length - 1]}`;
}

export function SparkAccountNotice({
  view,
  chain,
}: {
  /** The account as the page shows it, with the live read's health factor. */
  view: SparkPositionView;
  chain: SparkPositionChainResponse | null;
}) {
  if (view.status !== "open") return null;
  if (!chain) return view.hfRead === "unread" ? <Line>{positionNodes("unread")}</Line> : null;
  const owes = chain.totalDebtUsd > 0;
  // The index's balances trail the live read: the Pool can read no debt where
  // the page still shows some.
  if (!owes && view.healthFactor == null && view.borrows.length > 0)
    return (
      <Line>
        <span data-spark-pool-no-debt="">
          {positionNodes("no_debt_read", { block: chain.blockNumber.toLocaleString("en-US") })}
        </span>
      </Line>
    );
  if (!owes) return chain.healthFactor == null ? <Line>{positionNodes("no_debt")}</Line> : null;
  if (noCollateralLeft(chain)) return <Line>{positionNodes("no_collateral")}</Line>;
  const limit = borrowLimit(chain);
  if (!pastLiquidationLine(chain.healthFactor)) return limit && <Line>{limit}</Line>;
  const says: ReactNode[] = [...pastLine(chain, chain.healthFactor!), ...(limit ? [limit] : [])];
  return (
    <div
      className="notice-caution flex items-start gap-2 p-3 text-caution-700 dark:text-caution-400"
      data-spark-past-line=""
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1 text-sm leading-relaxed">
        {says.map((s, i) => (
          <p key={i}>{s}</p>
        ))}
      </div>
    </div>
  );
}

const Line = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-rb-500" data-spark-account-notice="">
    {children}
  </p>
);

/** Where the borrowing stands against the most the account may borrow, naming
 *  its E-mode category where it is in one. */
function borrowLimit(chain: SparkPositionChainResponse): ReactNode {
  if (!(chain.totalCollateralUsd > 0)) return null;
  const ltv = <H>{pct(chain.totalDebtUsd / chain.totalCollateralUsd)}</H>;
  if (chain.ltv <= 0) return positionNodes("ltv_zero", { ltv });
  const max_ltv = <H>{pct(chain.ltv)}</H>;
  const emode = chain.emode;
  return emode && emode.id > 0
    ? positionNodes("ltv_emode", { ltv, max_ltv, emode: emode.label ?? String(emode.id) })
    : positionNodes("ltv", { ltv, max_ltv });
}

/** The sentences past the line, in order: SparkLend runs the V3.0 close rule
 *  and has no grace period (lib/aave-v3/liquidation-terms.ts). */
function pastLine(chain: SparkPositionChainResponse, hf: number): ReactNode[] {
  const emode = chain.emode && chain.emode.id > 0 ? chain.emode : null;
  const t = aaveV3LiquidationTerms(
    chain.reserves.map((r) => ({
      symbol: r.symbol,
      collateral: r.isCollateral && r.supplyBalanceRaw !== "0",
      debt: r.debtBalanceRaw !== "0",
      liquidationBonusBps: r.liquidationBonusBps,
      inEmode: emode != null && r.inEmode === true,
      active: r.active,
      paused: r.paused,
    })),
    emode?.liquidationBonusBps,
    hf,
  );
  return aaveV3PastLine(t, SPARKLEND_RULES, 4).map((say) =>
    positionNodes(
      sayKey(say.id, [
        "next_anyone_close_factor",
        "next_anyone_all",
        "bonus_figure",
        "bonus_range",
        "bonus_unread",
        "pause_off",
        "pause_unread",
        "pause_on_one",
        "pause_on_some",
        "inactive_one",
        "inactive_some",
        "stopped_some",
      ]),
      {
        bonus: <H>{say.vars.bonus}</H>,
        bonus_min: <H>{say.vars.bonus_min}</H>,
        bonus_max: <H>{say.vars.bonus_max}</H>,
        paused_syms: <H>{joinSymbols(say.syms)}</H>,
      },
    ),
  );
}
