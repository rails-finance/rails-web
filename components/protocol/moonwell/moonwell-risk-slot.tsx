"use client";

// The Moonwell position card's risk figures from the page's live Comptroller
// read (rails-ops TO-DO-position-card 322; ui-jobs 632), as slots of the
// shared card, in Moonwell's docs' words ("Credit and Liquidations"):
//
//   • the Credit remaining headline: the credit limit less the debt, over the
//     credit limit, the docs' percentage ("[$600 − $100] ÷ $600 = 83.3%"). The
//     credit limit is the collateral-factor-weighted capacity, proven exact
//     against getAccountLiquidity by scripts/verify-moonwell-chain.mjs;
//   • the panel's rows: the credit limit and the credit remaining in dollars
//     (the Comptroller's account liquidity, or its shortfall below zero). The
//     drop the collateral basket can take before liquidation is the headline's
//     share, so the panel does not repeat it.
//
// The verdict in words is the Explanation's.

import { COMPTROLLER_POSITION_NOTES } from "@/lib/comptroller/receipt-notes";
import { usdRow } from "@/lib/shared/leg-rows";
import { enteredSupplyRows } from "@/lib/comptroller/entered-supply-rows";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { Prov } from "@/components/shared/provenance";
import type { PositionCardHead, PositionPanelRow } from "@/components/shared/position-card";
import { formatCompactUsd } from "@/lib/shared/format-compact";
import { creditRemainingShare, creditRemainingText } from "@/lib/moonwell/credit-remaining";
import { moonwellCapacityProv, comptrollerVerdictProv, type MoonwellLane } from "@/lib/moonwell/position-provenance";
import { useMoonwellDeployment } from "@/lib/moonwell/deployment-context";
import type { MoonwellChainResponse } from "@/lib/api/fetch-moonwell-position";

const CREDIT_REMAINING_TIP =
  "The share of the credit limit still unborrowed: the credit limit less the debt, over the credit limit. The credit limit is each entered market's supply counted up to its collateral factor. At 0% the account can be liquidated.";

/** Which Comptroller, through which route, every receipt here names. */
function useLane(): MoonwellLane {
  const dep = useMoonwellDeployment();
  return { comptroller: dep.comptroller, positionRoute: dep.positionRoute };
}

function CreditShareValue({ share, chain }: { share: number; chain: MoonwellChainResponse }) {
  const lane = useLane();
  return (
    <Prov
      info={moonwellCapacityProv(
        COMPTROLLER_POSITION_NOTES.limitLeft,
        "Credit remaining",
        "(credit limit − debt value) ÷ credit limit",
        [
          usdRow("credit limit", chain.collateralCapacityUsd, "Σ entered supply × price × collateral factor", true),
          usdRow("debt value", chain.debtValueUsd, "Σ borrow × oracle price", true),
        ],
        lane,
        serverReadOf(chain),
      )}
    >
      {creditRemainingText(share)}
    </Prov>
  );
}

function LimitValue({ chain }: { chain: MoonwellChainResponse }) {
  const lane = useLane();
  return (
    <Prov
      info={moonwellCapacityProv(
        COMPTROLLER_POSITION_NOTES.limit,
        "Credit limit",
        "Σ entered supply × price × collateral factor",
        enteredSupplyRows(chain.markets),
        lane,
        serverReadOf(chain),
      )}
    >
      {formatCompactUsd(chain.collateralCapacityUsd)}
    </Prov>
  );
}

function RemainingValue({ chain }: { chain: MoonwellChainResponse }) {
  const lane = useLane();
  const short = chain.shortfallUsd > 0;
  return (
    <Prov info={comptrollerVerdictProv("Credit remaining", short, lane, serverReadOf(chain))}>
      {short ? `−${formatCompactUsd(chain.shortfallUsd)}` : formatCompactUsd(chain.liquidityUsd)}
    </Prov>
  );
}

/** The page's live Comptroller read as the card takes it: null while it is
 *  out, "failed" once it ended with no answer (a stale one or a throw). */
export type MoonwellLiveRead = MoonwellChainResponse | null | "failed";

/** The read's answer, null while it is out or where it failed. */
export const moonwellLiveAnswer = (live: MoonwellLiveRead | undefined): MoonwellChainResponse | null =>
  live && live !== "failed" && !live.chainStale ? live : null;

const LIMIT_TIP =
  "The most the account can borrow: each entered market's supply in dollars times its collateral factor, added up.";
const REMAINING_USD_TIP =
  "How many more dollars the account can borrow: the credit limit less the debt, as the Comptroller's account liquidity states it. Below zero it is the shortfall, and the account can be liquidated.";

/** The Credit remaining headline for an account with debt; null without debt.
 *  Pending while the read is out, a dash where it failed or the credit limit
 *  is zero. */
export function moonwellCreditHead(live: MoonwellLiveRead, hasDebt: boolean): PositionCardHead | null {
  if (!hasDebt) return null;
  const base = { id: "credit-remaining", label: "Credit remaining", labelTip: CREDIT_REMAINING_TIP };
  if (live === null) return { ...base, value: null, pending: true };
  const chain = moonwellLiveAnswer(live);
  if (!chain) return { ...base, value: null };
  const share = chain.debtValueUsd > 0 ? creditRemainingShare(chain.collateralCapacityUsd, chain.debtValueUsd) : null;
  if (share == null) return { ...base, value: null };
  return { ...base, value: <CreditShareValue share={share} chain={chain} /> };
}

/** The panel rows the read adds on the debt side: the credit limit and the
 *  credit remaining in dollars. `held`: an account with debt on a page that
 *  ends its read's wait holds them from first paint, a bar while the read is
 *  out and a dash where it failed. */
export function moonwellRiskRows(live: MoonwellLiveRead, held: boolean): PositionPanelRow[] {
  const cells = (cell: { value: null; pending: true } | { value: string }): PositionPanelRow[] => [
    { id: "credit-limit", label: "Credit limit", tip: LIMIT_TIP, ...cell },
    { id: "credit-remaining-usd", label: "Credit remaining", tip: REMAINING_USD_TIP, ...cell },
  ];
  const chain = moonwellLiveAnswer(live);
  if (!chain) return !held ? [] : live === null ? cells({ value: null, pending: true }) : cells({ value: "—" });
  if (!(chain.debtValueUsd > 0)) return [];
  return [
    { id: "credit-limit", label: "Credit limit", tip: LIMIT_TIP, value: <LimitValue chain={chain} /> },
    {
      id: "credit-remaining-usd",
      label: "Credit remaining",
      tip: REMAINING_USD_TIP,
      value: <RemainingValue chain={chain} />,
    },
  ];
}
