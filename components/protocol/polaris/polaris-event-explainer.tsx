"use client";

// The Explanation pane (zone Z2) of a Polaris event: the generator's sentences
// (lib/polaris/event-prose.ts, its strings in content/polaris/event-prose.yaml),
// one bullet each. The card shows the first as its teaser and this pane the
// rest; a grouped explanation has no teaser, every bullet sits under its
// group's heading. Each moved amount the header or the detail grid also prints
// echoes that receipt.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import type { PolarisContext } from "@/lib/shared/types/event-shape";
import { polarisPsmShareValue } from "@/lib/polaris/economics";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import { ProseSentenceText, type ProseEcho } from "@/components/shared/prose-sentence-text";
import { formatNumber } from "@/lib/utils/format";
import { formatPeth } from "@/lib/polaris/figure-format";
import { ledgerFieldProv, psmShareNetProv, type PolarisCoords } from "@/lib/polaris/event-provenance";
import { polarisSurplusClaimProv, polarisSurplusCreditProv } from "@/lib/polaris/surplus-claim";
import { dateTimeText } from "@/lib/frankencoin/figures";
import {
  polarisEventProse,
  polarisExplanationRuns,
  type PolarisEchoKey,
  type PolarisEventProse,
} from "@/lib/polaris/event-prose";

export interface PolarisEventExplainerProps {
  ctx: PolarisContext;
  txHash?: string;
  blockNumber?: number;
  /** The row's sender is not the CDP's holder (a keeper's touch). */
  sentByOther?: boolean;
}

const num = (s?: string): number => {
  const n = Number(s ?? "0");
  return Number.isFinite(n) ? n : 0;
};

/** The coords every figure cites: the same subset the header and detail build,
 *  so an explainer echo collapses onto their primary receipt. */
export function polarisEchoCoords(ctx: PolarisContext, txHash?: string, blockNumber?: number): PolarisCoords {
  return { txHash, blockNumber, market: ctx.market, cdpId: ctx.cdpId };
}

/** A ledger field's magnitude as its decimal string, as the sheet and the grid key it. */
export const exactLeg = (v: string | undefined): string => chainTruthDeltaValue(Math.abs(num(v)), true, v);

/** The receipt each echoed figure registers against: the header's per-axis
 *  amounts (a bare magnitude on a labelled axis, signed on a close), the
 *  detail grid's settled-to-zero row, the sheet's two PSM share legs, and the
 *  PSM share's net at the block's price, which only the explanation states. */
export function polarisEchoFor(
  d: PolarisDeployment,
  key: PolarisEchoKey,
  ctx: PolarisContext,
  coords: PolarisCoords,
): ProseEcho | null {
  const labeled = ctx.eventType !== "close";
  switch (key) {
    case "coll":
      return {
        info: ledgerFieldProv(d, "collChange", coords, ctx.raw?.collChange),
        value: chainTruthDeltaValue(num(ctx.collChange), labeled, ctx.collChange ?? undefined),
        symbol: "pETH",
      };
    case "debt":
      return {
        info: ledgerFieldProv(d, "debtChange", coords, ctx.raw?.debtChange),
        value: chainTruthDeltaValue(num(ctx.debtChange), labeled, ctx.debtChange ?? undefined),
        symbol: ctx.stableSymbol,
      };
    case "zero":
      return {
        info: ledgerFieldProv(d, "stablesMintedToEnsureZeroDebt", coords, ctx.raw?.stablesMintedToEnsureZeroDebt),
        value: exactLeg(ctx.stablesMintedToEnsureZeroDebt),
      };
    case "psm_coll":
      return {
        info: ledgerFieldProv(d, "mintRedeemCollGain", coords, ctx.raw?.mintRedeemCollGain),
        value: exactLeg(ctx.mintRedeemCollGain),
        symbol: "pETH",
      };
    case "psm_debt":
      return {
        info: ledgerFieldProv(d, "mintRedeemDebtGain", coords, ctx.raw?.mintRedeemDebtGain),
        value: exactLeg(ctx.mintRedeemDebtGain),
        symbol: ctx.stableSymbol,
      };
    case "surplus":
      return ctx.surplus
        ? {
            info: polarisSurplusCreditProv(d, coords, ctx.surplus),
            value: formatPeth(num(ctx.surplus.credit)),
            symbol: "pETH",
          }
        : null;
    case "claimed": {
      const info = ctx.surplus ? polarisSurplusClaimProv(d, coords, ctx.surplus) : null;
      return info && ctx.surplus?.claim ? { info, value: dateTimeText(ctx.surplus.claim.timestamp) } : null;
    }
    case "psm_net": {
      const price = ctx.priceAtBlock?.pethInDebt;
      if (price == null || price <= 0) return null;
      const coll = num(ctx.mintRedeemCollGain);
      const debt = num(ctx.mintRedeemDebtGain);
      return {
        info: psmShareNetProv(d, coords, {
          coll,
          debt,
          price,
          collRaw: ctx.raw?.mintRedeemCollGain,
          debtRaw: ctx.raw?.mintRedeemDebtGain,
          priceRaw: ctx.priceAtBlock?.raw,
        }),
        value: formatNumber(Math.abs(polarisPsmShareValue(coll, debt, price))),
        symbol: ctx.stableSymbol,
      };
    }
  }
}

/** The explanation draws its groups' headings. */
export const isGroupedExplanation = (prose: PolarisEventProse) => prose.L4.some((s) => s.group);

/** The card's teaser: the first sentence. */
export function PolarisExplainerTeaser({
  prose,
  echo,
}: {
  prose: PolarisEventProse;
  echo: (key: PolarisEchoKey) => ProseEcho | null;
}) {
  const deployment = usePolarisDeployment();
  const lead = prose.L4[0];
  return lead ? <ProseSentenceText s={lead} echo={echo} holderOf={deployment.session} /> : null;
}

export function PolarisEventExplainer({ ctx, txHash, blockNumber, sentByOther }: PolarisEventExplainerProps) {
  const deployment = usePolarisDeployment();
  const prose = polarisEventProse({ ctx, sentByOther });
  const coords = polarisEchoCoords(ctx, txHash, blockNumber);
  const echo = (key: PolarisEchoKey) => polarisEchoFor(deployment, key, ctx, coords);
  const sentence = (s: PolarisEventProse["L4"][number]) => (
    <ProseSentenceText key={s.sentence_id} s={s} echo={echo} holderOf={deployment.session} />
  );

  if (isGroupedExplanation(prose))
    return (
      <ProseExplainer
        items={polarisExplanationRuns(prose).flatMap((run) =>
          run.sentences.map((s) => ({ group: run.heading ?? "", node: sentence(s) })),
        )}
      />
    );
  return <ProseExplainer items={prose.L4.slice(1).map(sentence)} />;
}
