"use client";

// What a reader of a Polaris CDP is told under the overview: a ratio under the
// minimum, the market's defensive mode, a debt below zero, a live read that did
// not answer or came late, and collateral a liquidation left the holder. The
// words are content/polaris/event-prose.yaml's `position_words`.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import type { ReactNode } from "react";
import { AmountText } from "@/components/shared/amount-text";
import { BlockRef } from "@/components/shared/block-ref";
import { LinkedTx } from "@/components/shared/linked-tx";
import { PositionNotice, type NoticeSentence } from "@/components/shared/position-page/position-notice";
import { Prov } from "@/components/shared/provenance";
import type { PolarisPositionView } from "@/components/protocol/polaris/polaris-position-card";
import type { PolarisChainResponse } from "@/lib/api/fetch-polaris-position";
import { PETH } from "@/lib/polaris/asset-catalog";
import { polarisDebtOwed } from "@/lib/polaris/economics";
import { polarisLiquidationLine } from "@/lib/polaris/liquidation-line";
import { liveDefensiveMcrProv, liveEntireProv, liveMcrProv } from "@/lib/polaris/live-provenance";
import { positionNodes } from "@/lib/polaris/position-nodes";
import {
  polarisClaimPaidWholeBalance,
  polarisSurplusClaimProv,
  polarisSurplusCreditProv,
  polarisSurplusState,
  polarisSurplusUnreadProv,
} from "@/lib/polaris/surplus-claim";
import { formatDate } from "@/lib/date";
import { formatExact } from "@/lib/utils/format";

const whole = (f: number) => `${Math.round(f * 100)}%`;

/** What became of the collateral a liquidation left over. */
function surplusSentences(d: PolarisDeployment, v: PolarisPositionView): NoticeSentence[] {
  const info = v.surplusInfo;
  const credit = info?.ctx ? Number(info.ctx.credit) : (v.surplus ?? 0);
  if (!info || !(credit > 0)) return [];
  const coords = { market: v.market, cdpId: v.cdpId, txHash: info.txHash, blockNumber: info.blockNumber };
  const amount: ReactNode = <AmountText value={credit} />;
  const surplus = info.ctx ? (
    <Prov info={polarisSurplusCreditProv(d, coords, info.ctx)} value={formatExact(credit)} symbol={PETH.symbol}>
      {amount}
    </Prov>
  ) : (
    amount
  );
  const state = polarisSurplusState(info.ctx);
  if (state === "claimed" && info.ctx?.claim) {
    const prov = polarisSurplusClaimProv(d, coords, info.ctx);
    const on = formatDate(info.ctx.claim.timestamp);
    return [
      {
        id: "surplus-claimed",
        node: positionNodes(polarisClaimPaidWholeBalance(info.ctx) ? "surplus_claimed_all" : "surplus_claimed", {
          surplus,
          claimed: prov ? <Prov info={prov}>{on}</Prov> : on,
          tx: <LinkedTx txHash={info.ctx.claim.txHash} />,
        }),
      },
    ];
  }
  if (state === "unclaimed") return [{ id: "surplus-waiting", node: positionNodes("surplus_waiting", { surplus }) }];
  return [
    { id: "surplus-left", node: positionNodes("surplus_left", { surplus }) },
    {
      id: "surplus-claim-unread",
      node: <Prov info={polarisSurplusUnreadProv(d, coords, info.ctx)}>{positionNodes("surplus_unread_claim")}</Prov>,
    },
  ];
}

export function PolarisPositionNotice({
  v,
  chain,
  chainSettled,
  late,
}: {
  v: PolarisPositionView;
  chain: PolarisChainResponse | null;
  chainSettled: boolean;
  /** The live read landed after the page had stood on the last event. */
  late: boolean;
}) {
  const deployment = usePolarisDeployment();
  const caution: NoticeSentence[] = [];
  const lines: NoticeSentence[] = [];
  if (v.status === "open") {
    if (chain) {
      const past = polarisLiquidationLine({ icr: chain.icr, mcr: chain.mcr, pethInDebt: null }).state === "past";
      if (past && chain.mcr != null)
        caution.push({
          id: "below",
          node: positionNodes("below", {
            mcr: <Prov info={liveMcrProv(deployment, chain.defensiveMode, chain.market)}>{whole(chain.mcr)}</Prov>,
          }),
        });
      if (chain.defensiveMode == null) lines.push({ id: "mode-unread", node: positionNodes("mode_unread") });
      if (chain.defensiveMode)
        lines.push({
          id: "defensive",
          node: positionNodes("mode_defensive", {
            defensive: (
              <Prov info={liveDefensiveMcrProv(deployment, chain.market)}>
                {chain.defensiveMcr != null ? whole(chain.defensiveMcr) : "—"}
              </Prov>
            ),
          }),
        });
      const owed = polarisDebtOwed(chain.entireDebt);
      if (owed > 0)
        lines.push({
          id: "owed",
          node: positionNodes("owed", {
            owed: (
              <Prov
                info={liveEntireProv(deployment, "debt", chain.market)}
                value={formatExact(owed)}
                symbol={v.stableSymbol}
              >
                <AmountText value={owed} />
              </Prov>
            ),
            stable: v.stableSymbol,
          }),
        });
      // It takes the line the page gave to the read's failure.
      if (late)
        lines.push({ id: "late", node: positionNodes("late", { block: <BlockRef block={chain.blockNumber} /> }) });
    } else if (chainSettled) {
      lines.push({
        id: "unread",
        node: positionNodes("unread", { last: v.lastActivityAt ? formatDate(v.lastActivityAt) : "—" }),
      });
    }
  }
  if (v.status === "liquidated") lines.push(...surplusSentences(deployment, v));
  return <PositionNotice caution={caution} lines={lines} />;
}
