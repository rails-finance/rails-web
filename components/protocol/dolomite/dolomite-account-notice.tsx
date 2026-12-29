"use client";

// What an open Dolomite account's page states above its strip: a live read
// that failed, a margin ratio under the account's line, with who may liquidate
// for what in Learn more, a status the core set, nothing owed, the account's risk override
// or its markets' margin premiums, what the supplies earn, that another
// address has acted on it, and a market with no price.

import { Fragment, type ReactNode } from "react";
import type { DolomitePositionView } from "@/components/protocol/dolomite/dolomite-position-card";
import {
  dolomiteHasRisk,
  dolomiteLiveAnswer,
  dolomiteSpread,
  type DolomiteLiveRead,
} from "@/components/protocol/dolomite/dolomite-risk-slot";
import { PositionNotice, type NoticeSentence } from "@/components/shared/position-page/position-notice";
import { Prov } from "@/components/shared/provenance";
import type { DolomiteChainResponse } from "@/lib/api/fetch-dolomite-position";
import {
  dolomiteGlobalLineProv,
  dolomiteMarginPremiumProv,
  dolomiteRequirementProv,
  dolomiteSpreadProv,
  dolomiteSupplyRateProv,
} from "@/lib/dolomite/live-provenance";
import { listWords } from "@/lib/shared/flows-sum";
import { serverReadOf } from "@/lib/shared/server-head-read";

const pct = (f: number, places = 2) => `${(f * 100).toFixed(places)}%`;

/** A figure that was not read is a dash. */
const pctRead = (f: number | null) => (f == null ? "—" : pct(f));

/** `listWords` over nodes. */
const listNodes = (xs: ReactNode[]): ReactNode =>
  xs.map((x, i) => (
    <Fragment key={i}>
      {i === 0 ? "" : i === xs.length - 1 ? " and " : ", "}
      {x}
    </Fragment>
  ));

/** The account's line, with its receipt. */
const lineFigure = (chain: DolomiteChainResponse) => (
  <Prov info={dolomiteRequirementProv(serverReadOf(chain))}>{pctRead(chain.requiredCollateralization)}</Prov>
);

/** What sets each stored status the core can hold beside Normal. */
const STATUS_SET_BY: Record<NonNullable<DolomiteChainResponse["accountStatusLabel"]>, string> = {
  Normal: "",
  Liquid: ", which a liquidation sets",
  Vapor: ", which a vaporization sets when it writes off a debt",
};

/** Whether the ratio is under the account's line, so it can be liquidated. */
const underLine = (chain: DolomiteChainResponse): boolean =>
  dolomiteHasRisk(chain) &&
  chain.requiredCollateralization != null &&
  chain.collateralization! < chain.requiredCollateralization;

/** That the account can be liquidated now. */
function pastLine(chain: DolomiteChainResponse): NoticeSentence[] {
  if (!underLine(chain)) return [];
  return [
    {
      id: "past",
      node: (
        <>
          The margin ratio is under this account&rsquo;s {lineFigure(chain)} line, so the account can be liquidated now.
        </>
      ),
    },
  ];
}

/** Learn more's words on it: who may act, how much they repay and what they
 *  take. The protocol's docs name no pause on liquidations, so none is stated. */
function pastText(chain: DolomiteChainResponse): ReactNode {
  if (!underLine(chain)) return null;
  const spread = dolomiteSpread(chain);
  return (
    <>
      Only liquidators Dolomite has approved can liquidate the account, taking collateral worth the repayment plus{" "}
      {spread.pct == null ? (
        "a liquidation spread that was not read"
      ) : (
        <>
          {spread.overridden ? "" : "at least "}
          <Prov info={dolomiteSpreadProv(spread.overridden, serverReadOf(chain))}>{spread.pct}</Prov>
        </>
      )}
      . They repay half the debt at a health factor of 0.95 or above where the market allows, otherwise all of it.
    </>
  );
}

/** What sets the account's line apart from the balances' dollar values: the
 *  account's risk override, which skips the premiums, or the premiums. */
function riskTerms(chain: DolomiteChainResponse): NoticeSentence[] {
  if (chain.override.active) {
    const global = pctRead(chain.marginRatio != null ? 1 + chain.marginRatio : null);
    const same = pctRead(chain.requiredCollateralization) === global;
    return [
      {
        id: "override",
        node: same ? (
          "Dolomite sets risk terms for this account's pair of assets: its markets' margin premiums are not applied."
        ) : (
          <>
            Dolomite sets risk terms for this account&rsquo;s pair of assets: its line is {lineFigure(chain)} in place
            of the global <Prov info={dolomiteGlobalLineProv(serverReadOf(chain))}>{global}</Prov>, and its
            markets&rsquo; margin premiums are not applied.
          </>
        ),
      },
    ];
  }
  // Unread, the override may skip the premiums.
  if (chain.override.active == null) return [];
  const premiums = chain.balances.filter((b) => b.wei !== 0 && (b.marginPremium ?? 0) > 0);
  if (premiums.length === 0) return [];
  const each = listNodes(
    premiums.map((b) => (
      <>
        {b.symbol} (
        <Prov info={dolomiteMarginPremiumProv(b.symbol, b.marketId, serverReadOf(chain))}>
          {pct(b.marginPremium!, 1)}
        </Prov>
        )
      </>
    )),
  );
  return [
    {
      id: "premiums",
      node: (
        <>
          Dolomite&rsquo;s margin premium on {each} lowers what a supply counts for and raises what a debt counts for in
          the margin ratio.
        </>
      ),
    },
  ];
}

/** Whether a term the account is judged by was not read. */
const termsUnread = (chain: DolomiteChainResponse): boolean =>
  chain.override.active == null ||
  chain.requiredCollateralization == null ||
  dolomiteSpread(chain).pct == null ||
  (!chain.override.active && chain.balances.some((b) => b.wei !== 0 && b.marginPremium == null));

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
  const held = (chain?.balances ?? []).filter((b) => b.wei > 0);
  const rateUnread = held.filter((b) => b.supplyAprPct == null).map((b) => b.symbol);
  // The supply that earns the most.
  const top = held
    .filter((b) => (b.supplyAprPct ?? 0) > 0)
    .sort((a, b) => b.supplyAprPct! - a.supplyAprPct!)
    .at(0);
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
    ...(chain && owes && termsUnread(chain)
      ? [
          {
            id: "unread-terms",
            node: "The live read left out part of this account's risk terms, so what needs them is a dash or is not stated. Reload to try again.",
          },
        ]
      : []),
    ...(chain && chain.accountStatusLabel == null
      ? [{ id: "status-unread", node: "Dolomite's stored status for the account was not read." }]
      : []),
    ...(chain && chain.accountStatusLabel != null && chain.accountStatus !== 0
      ? [
          {
            id: "status",
            node: `Dolomite's stored status for the account is ${chain.accountStatusLabel}${STATUS_SET_BY[chain.accountStatusLabel]}.`,
          },
        ]
      : []),
    ...(chain && owes ? riskTerms(chain) : []),
    ...(rateUnread.length > 0
      ? [
          {
            id: "rate-unread",
            node: `${rateUnread.length === 1 ? "The supply rate" : "The supply rates"} of ${listWords(rateUnread)} ${rateUnread.length === 1 ? "was" : "were"} not read, so what the supplied markets earn is not stated.`,
          },
        ]
      : []),
    ...(chain && top && rateUnread.length === 0
      ? [
          {
            id: "earns",
            node: (
              <>
                The supplied markets earn up to{" "}
                <Prov
                  info={dolomiteSupplyRateProv(
                    top.symbol,
                    top.marketId,
                    { ...top, earningsRate: chain.earningsRate },
                    serverReadOf(chain),
                  )}
                >
                  {top.supplyAprPct!.toFixed(2)}%
                </Prov>{" "}
                APR.
              </>
            ),
          },
        ]
      : []),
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
            node: `${listWords(unpriced)} ${unpriced.length === 1 ? "has" : "have"} no price now, so ${unpriced.length === 1 ? "its side is" : "their sides are"} shown in tokens with no dollar total.`,
          },
        ]
      : []),
  ];
  return (
    <PositionNotice caution={chain ? pastLine(chain) : []} lines={lines} pastLine={chain ? pastText(chain) : null} />
  );
}
