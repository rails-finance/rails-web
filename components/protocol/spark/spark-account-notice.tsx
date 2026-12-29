"use client";

// What a SparkLend account's page states above its strip: a Pool read that
// failed, that an account with no debt cannot be liquidated, a debt with no
// collateral left, a paused or inactive reserve past the liquidation line, and
// the loan-to-value against the Max LTV. The words are content/spark/event-prose.yaml's `position_words`.

import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import type { SparkPositionChainResponse } from "@/lib/api/fetch-spark-position";
import type { SparkPositionView } from "@/components/protocol/spark/spark-position-card";
import { pct } from "@/components/shared/ratio-bar";
import { noCollateralLeft } from "@/lib/aave-family/liquidation-read";
import { saysStopped } from "@/lib/aave-family/past-line";
import { sparkPastSays } from "@/lib/spark/past-line";
import { H } from "@/lib/shared/explainer-prose";
import { listWords } from "@/lib/shared/flows-sum";
import { sayKey } from "@/lib/shared/liquidation-next";
import { positionText, positionWords } from "@/lib/spark/event-templates";
import { positionNodes } from "@/lib/spark/position-nodes";
import { RevealTip } from "@/components/shared/reveal-tip";

export function SparkAccountNotice({
  view,
  chain,
}: {
  /** The account as the page shows it, with the live read's health factor. */
  view: SparkPositionView;
  chain: SparkPositionChainResponse | null;
}) {
  // The overview's line says it with the later event (later-event-notice.tsx).
  if (view.indexTrails) return null;
  if (view.status !== "open") return null;
  if (!chain) return view.hfRead === "unread" ? <Line read>{positionNodes("unread")}</Line> : null;
  const owes = chain.totalDebtUsd > 0;
  // The Pool reads no debt where the page still shows one: the overview says so
  // under the balances (components/shared/first-view/live-differs.tsx).
  if (!owes && view.healthFactor == null && view.borrows.length > 0) return null;
  if (!owes) return chain.healthFactor == null ? <Line>{positionNodes("no_debt")}</Line> : null;
  if (noCollateralLeft(chain)) return <Line>{positionNodes("no_collateral")}</Line>;
  const limit = borrowLimit(chain);
  // The figures read "liquidatable now"; who can repay and for how much is in
  // Learn more and the copy (lib/spark/past-line.ts, ui-jobs 1286).
  const stopped = sparkPastSays(chain).filter(saysStopped);
  if (stopped.length === 0) return limit && <Line>{limit}</Line>;
  return (
    <div className="space-y-3">
      <div
        className="notice-caution flex items-start gap-2 p-3 text-caution-700 dark:text-caution-400"
        data-spark-past-line=""
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1 text-sm leading-relaxed">
          {stopped.map((say) => (
            <p key={say.id}>
              {positionNodes(
                sayKey(say.id, ["pause_on_one", "pause_on_some", "inactive_one", "inactive_some", "stopped_some"]),
                { paused_syms: <H>{listWords(say.syms)}</H> },
              )}
            </p>
          ))}
        </div>
      </div>
      {limit && <Line>{limit}</Line>}
    </div>
  );
}

/** `read`: the line says the account's read failed, in the secondary grey. */
const Line = ({ children, read }: { children: ReactNode; read?: boolean }) => (
  <p className={`text-sm ${read ? "text-rb-500" : "text-ink-body"}`} data-spark-account-notice="">
    {children}
  </p>
);

/** Where the borrowing stands against the most the account may borrow, naming
 *  its E-mode category where it is in one. */
function borrowLimit(chain: SparkPositionChainResponse): ReactNode {
  if (!(chain.totalCollateralUsd > 0)) return null;
  const share = pct(chain.totalDebtUsd / chain.totalCollateralUsd);
  const ltv = <H>{share}</H>;
  // The protocol's term stands in the tip (ui-jobs 1199).
  if (chain.ltv <= 0)
    return positionNodes("ltv_zero", {
      ltv,
      no_more: (
        <RevealTip tip={positionText("ltv_zero_tip")} wrap focusable label={positionText("ltv_zero_name")}>
          {positionText("ltv_zero_more")}
        </RevealTip>
      ),
    });
  const emode = chain.emode;
  const inEmode = emode != null && emode.id > 0;
  const max = pct(chain.ltv);
  const category = inEmode ? (emode.label ?? String(emode.id)) : "";
  // The account's Max LTV can differ from its E-mode category's: collateral
  // outside the category keeps its own.
  const tip = !inEmode
    ? positionText("max_ltv_tip")
    : emode.ltv != null
      ? positionWords("max_ltv_emode_tip", { emode: category, emode_ltv: pct(emode.ltv) })
      : positionWords("max_ltv_emode_unread_tip", { emode: category });
  const max_ltv = (
    <RevealTip tip={tip} wrap focusable label={positionWords("max_ltv_name", { max_ltv: max })}>
      <H>{max}</H>
    </RevealTip>
  );
  return inEmode ? positionNodes("ltv_emode", { ltv, max_ltv }) : positionNodes("ltv", { ltv, max_ltv });
}
