"use client";

// What an open Dolomite account's page states above its strip: a live read
// that failed, a margin ratio under the account's line and who may liquidate
// for what, a status the core set, nothing owed, the account's risk override
// or its markets' margin premiums, what the supplies earn, that another
// address has acted on it, and a market with no price.

import type { DolomitePositionView } from "@/components/protocol/dolomite/dolomite-position-card";
import {
  dolomiteHasRisk,
  dolomiteLiveAnswer,
  dolomiteSpreadWords,
  type DolomiteLiveRead,
} from "@/components/protocol/dolomite/dolomite-risk-slot";
import { PositionNotice, type NoticeSentence } from "@/components/shared/position-page/position-notice";
import type { DolomiteChainResponse } from "@/lib/api/fetch-dolomite-position";
import { listWords } from "@/lib/shared/flows-sum";

const pct = (f: number, places = 2) => `${(f * 100).toFixed(places)}%`;

/** Whether the ratio is under the account's line, so it can be liquidated. */
const underLine = (chain: DolomiteChainResponse): boolean =>
  dolomiteHasRisk(chain) && chain.collateralization! < chain.requiredCollateralization;

/** Under the line: who may act, how much they repay and what they take. The
 *  protocol's docs name no pause on liquidations, so none is stated. */
function pastLine(chain: DolomiteChainResponse): NoticeSentence[] {
  if (!underLine(chain)) return [];
  return [
    {
      id: "past",
      node: `The margin ratio is under this account's ${pct(chain.requiredCollateralization)} line, so the account can be liquidated now.`,
    },
    {
      id: "next",
      node: `Only liquidators Dolomite has approved can do it, taking collateral worth the repayment plus ${dolomiteSpreadWords(chain)}.`,
    },
    {
      id: "next-repay",
      node: "They repay half the debt at a health factor of 0.95 or above where the market allows, otherwise all of it.",
    },
  ];
}

/** What sets the account's line apart from the balances' dollar values: the
 *  account's risk override, which skips the premiums, or the premiums. */
function riskTerms(chain: DolomiteChainResponse): NoticeSentence[] {
  if (chain.override.active) {
    const line = pct(chain.requiredCollateralization);
    const global = pct(1 + chain.marginRatio);
    return [
      {
        id: "override",
        node:
          line === global
            ? "Dolomite sets risk terms for this account's pair of assets: its markets' margin premiums are not applied."
            : `Dolomite sets risk terms for this account's pair of assets: its line is ${line} in place of the global ${global}, and its markets' margin premiums are not applied.`,
      },
    ];
  }
  const premiums = chain.balances.filter((b) => b.wei !== 0 && b.marginPremium > 0);
  if (premiums.length === 0) return [];
  const each = listWords(premiums.map((b) => `${b.symbol} (${pct(b.marginPremium, 1)})`));
  return [
    {
      id: "premiums",
      node: `Dolomite's margin premium on ${each} lowers what a supply counts for and raises what a debt counts for in the margin ratio.`,
    },
  ];
}

export function DolomiteAccountNotice({
  view,
  live,
  actedByOther,
}: {
  view: DolomitePositionView;
  live: DolomiteLiveRead;
  /** An address other than the owner has executed an event here. */
  actedByOther: boolean;
}) {
  if (view.status !== "open" || live === null) return null;
  const chain = dolomiteLiveAnswer(live);
  const owes = chain ? chain.balances.some((b) => b.wei < 0) : view.borrows.length > 0;
  const top = Math.max(0, ...(chain?.balances ?? []).filter((b) => b.wei > 0).map((b) => b.supplyAprPct ?? 0));
  const unpriced = [
    ...new Set(
      [...view.supplies, ...view.borrows]
        .filter((r) => !((view.priceByMarket?.[String(r.marketId)] ?? 0) > 0))
        .map((r) => r.symbol),
    ),
  ];
  const lines: NoticeSentence[] = [
    ...(!chain
      ? [
          {
            id: "unread",
            node: owes
              ? "The account was not read from the Dolomite core, so whether it can be liquidated is not stated here. Reload to try again."
              : "The account was not read from the Dolomite core. Reload to try again.",
          },
        ]
      : []),
    ...(!owes ? [{ id: "no-debt", node: "This account owes nothing, so nothing in it can be liquidated." }] : []),
    ...(chain && chain.accountStatus !== 0
      ? [
          {
            id: "status",
            node: `Dolomite's stored status for the account is ${chain.accountStatusLabel}, which a liquidation sets.`,
          },
        ]
      : []),
    ...(chain && owes ? riskTerms(chain) : []),
    ...(top > 0 ? [{ id: "earns", node: `The supplied markets earn up to ${top.toFixed(2)}% APR.` }] : []),
    ...(actedByOther
      ? [
          {
            id: "operators",
            node: "Another address has acted on this account. An operator the owner registered, or one Dolomite's admin approved for every account, may deposit, withdraw, transfer and trade here.",
          },
        ]
      : []),
    ...(unpriced.length > 0
      ? [
          {
            id: "no-price",
            node: `${listWords(unpriced)} ${unpriced.length === 1 ? "has" : "have"} no price at this read, so ${unpriced.length === 1 ? "its side is" : "their sides are"} stated in tokens with no dollar total.`,
          },
        ]
      : []),
  ];
  return <PositionNotice caution={chain ? pastLine(chain) : []} lines={lines} />;
}
