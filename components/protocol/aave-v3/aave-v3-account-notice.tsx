"use client";

// What an Aave V3 account's page states above its strip, one short sentence
// each and only where it applies (ui-jobs 1286): the Pool read failed, a paused
// or inactive reserve past the liquidation line, a debt with no collateral left,
// a Max LTV of 0, and a supply that backs no borrowing. Who can liquidate and
// for how much is in Learn more and the copy (lib/aave-v3/past-line.ts). The
// words are content/aave-v3/event-prose.yaml's `position_words`.

import type { AaveV3PositionChainResponse } from "@/lib/api/fetch-aave-v3-position";
import type { AaveV3PositionView } from "@/components/protocol/aave-v3/aave-v3-position-card";
import { PositionNotice, type NoticeSentence } from "@/components/shared/position-page/position-notice";
import { noCollateralLeft } from "@/lib/aave-family/liquidation-read";
import { saysStopped } from "@/lib/aave-family/past-line";
import { aaveV3PastSays } from "@/lib/aave-v3/past-line";
import { positionNodes } from "@/lib/aave-v3/position-nodes";
import { H } from "@/lib/shared/explainer-prose";
import { listWords } from "@/lib/shared/flows-sum";
import { sayKey } from "@/lib/shared/liquidation-next";

export function AaveV3AccountNotice({
  view,
  chain: served,
  settled,
}: {
  view: AaveV3PositionView;
  /** The live Pool read; null while it is out and where it failed. */
  chain: AaveV3PositionChainResponse | null;
  /** The live read has answered or failed. */
  settled: boolean;
}) {
  // An account with a later event says the read failed under its balances
  // (components/protocol/aave-family/later-event-notice.tsx).
  if (!settled || view.indexTrails || view.status === "closed" || view.status === "liquidated") return null;
  const chain = served && !served.chainStale ? served : null;
  if (!chain) return <PositionNotice caution={[]} lines={[{ id: "unread", node: positionNodes("account_unread") }]} />;

  const caution: NoticeSentence[] = aaveV3PastSays(chain, view.priceByAddress)
    .filter(saysStopped)
    .map((say) => ({
      id: "stopped",
      node: positionNodes(
        sayKey(say.id, ["pause_on_one", "pause_on_some", "inactive_one", "inactive_some", "stopped_some"]),
        { paused_syms: <H>{listWords(say.syms)}</H> },
      ),
    }));

  const lines: NoticeSentence[] = [];
  const owes = chain.totalDebtUsd > 0;
  if (noCollateralLeft(chain)) lines.push({ id: "accrues", node: positionNodes("debt_accrues") });
  else if (owes && chain.totalCollateralUsd > 0 && chain.ltv <= 0)
    lines.push({ id: "ltv-zero", node: positionNodes("ltv_zero") });
  const inert = chain.reserves
    .filter((r) => r.supplyBalanceRaw !== "0")
    .filter((r) => (chain.emode && r.emodeCollateral ? chain.emode.lt : r.lt) === 0)
    .map((r) => r.symbol);
  if (inert.length > 0)
    lines.push({
      id: "inert",
      node: positionNodes(inert.length === 1 ? "inert" : "inert_many", { inert_assets: <H>{listWords(inert)}</H> }),
    });
  return <PositionNotice caution={caution} lines={lines} />;
}
