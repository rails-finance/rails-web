"use client";

// The "Claimed collateral" row on a Liquity-family Trove's timeline: the owner's
// claimCollateral() that paid this Trove's surplus out of the CollSurplusPool
// (lib/shared/liquity-coll-surplus-claim.ts builds the event). One card for
// Liquity V2, its forks and Liquity V1, on the shared chain-truth row grammar.
//
//   T1  "Claimed collateral" (rails-ops decision 0045); the amount rides the
//       spine toward the wallet.
//   T2  this Trove's claimable collateral going to zero, and what the claim
//       paid in all (the pool pays the owner's whole balance, so one claim can
//       cover several Troves), as cells; the collateral's price in the price
//       row (ui-jobs 309).
//   T3  the credit it paid out, and whether other Troves shared the claim.
//   T4  how the pool holds and pays a surplus.

import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import { EventLedgerContext, ROW_CELLS } from "@/components/shared/event-ledger-context";
import type { ChainTruthStat } from "@/components/shared/chain-truth-event";
import { useStatCells } from "@/components/shared/chain-truth-cells";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { Prov } from "@/components/shared/provenance";
import { H, ProseExplainer } from "@/lib/shared/explainer-prose";
import { formatDate } from "@/lib/date";
import { exactAbs, formatUnitsExact } from "@/lib/utils/format";
import { formatNum } from "@/lib/shared/format-event";
import type { BaseActivityEvent, CollSurplusClaimContext } from "@/lib/shared/types/event-shape";
import type { LiquityForkLearnMoreParams } from "@/lib/shared/learn-more-content";
import { liquityCollSurplusClaimContent } from "@/lib/shared/learn-more-content";
import { V1_WORDS, liquityV1ClaimLinks } from "@/lib/liquity-v1/event-templates";
import { claimOthers } from "@/lib/shared/liquity-coll-surplus-claim";
import {
  claimAmountProv,
  claimOthersProv,
  claimPaidProv,
  claimPaidUsdAtBlockProv,
  claimPriceProv,
} from "@/lib/shared/liquity-coll-surplus-provenance";
import { useLiquityV1EventReadState } from "@/lib/liquity-v1/use-event-read";
import { claimPaidUsdProv, eventPriceProv } from "@/lib/liquity-v1/event-provenance";
import { fmtUsd } from "@/lib/liquity-v1/event-figures";

export type CollSurplusClaimEvent = BaseActivityEvent & {
  context: { protocol: "liquity-coll-surplus-claim"; data: CollSurplusClaimContext };
};

/** Four decimals, as the liquidation header's "claimable" pill states it;
 *  below 0.01 (a BTC branch's surplus), five significant digits. */
const fig = (n: number) =>
  Math.abs(n) > 0 && Math.abs(n) < 0.01 ? n.toLocaleString("en-US", { maximumSignificantDigits: 5 }) : formatNum(n, 4);

/** A raw integer in the token's units as the receipt keys it: every digit, grouped. */
const exactOf = (raw: string, decimals: number): string => exactAbs(formatUnitsExact(raw, decimals));

export function CollSurplusClaimCard({
  event,
  isLast,
  eventNumber,
  persistPrefix,
  fork,
}: {
  event: CollSurplusClaimEvent;
  isLast?: boolean;
  eventNumber?: number;
  /** The page's EventCard persist prefix ("liquity-v2", "asymmetry", …). */
  persistPrefix: string;
  /** A fork's learn-more links (Asymmetry, Ebisu, Basedollar). */
  fork?: LiquityForkLearnMoreParams;
}) {
  const d = event.context.data;
  const toCells = useStatCells();
  const at = { txHash: event.txHash, blockNumber: event.blockNumber };
  const amountProv = claimAmountProv(d, at);
  const others = claimOthers(d);
  const v1 = d.family === "liquity-v1";
  const pool = v1 ? `${d.protocolName}'s surplus pool` : `the ${d.symbol} branch's CollSurplusPool`;
  const credit = d.creditKind === "redemption" ? "fully redeemed" : "liquidated";
  // The claim is valued at the PriceFeed price at its block. Liquity V1 reads
  // it with the transaction's receipt (the event route); V2 and the forks
  // carry the branch feed's lastGoodPrice from the surplus read.
  const { read } = useLiquityV1EventReadState(v1 ? event.txHash : undefined, v1 ? d.owner : undefined);
  const price = v1
    ? read?.priceUsd != null && read.priceUsd > 0
      ? read.priceUsd
      : null
    : d.price != null && d.price > 0
      ? d.price
      : null;
  const priceProv = price == null ? null : v1 ? eventPriceProv(at, price) : claimPriceProv(d, at);
  // V1 waits on its event read; a V2-family claim whose read carried no price
  // shows no price cell.
  const showPrice = v1 || price != null;

  const stats: ChainTruthStat[] = [
    {
      label: "Claimable collateral",
      value: "0",
      symbol: d.symbol,
      prov: amountProv,
      transition: {
        before: fig(d.amount),
        beforeExact: formatUnitsExact(d.amountRaw, d.decimals),
        beforeProv: amountProv,
        change: `−${fig(d.amount)}`,
        changeExact: `−${formatUnitsExact(d.amountRaw, d.decimals)}`,
        changeProv: amountProv,
        shownAsIs: true,
      },
    },
    ...(d.paid != null
      ? [
          {
            label: "Paid to the owner",
            value: d.paidRaw != null ? exactOf(d.paidRaw, d.decimals) : fig(d.paid),
            display: fig(d.paid),
            symbol: d.symbol,
            prov: claimPaidProv(d, at),
            usd:
              price != null
                ? {
                    value: d.paid * price,
                    prov: v1
                      ? claimPaidUsdProv(at, {
                          eth: d.paid,
                          ethExact: d.paidRaw != null ? exactOf(d.paidRaw, d.decimals) : null,
                          priceUsd: price,
                        })
                      : claimPaidUsdAtBlockProv(d, price),
                  }
                : undefined,
            sub: others ? (
              <>
                incl.{" "}
                <Prov info={claimOthersProv(d, others.value)} value={exactOf(others.raw, d.decimals)}>
                  {fig(others.value)}
                </Prov>{" "}
                from other Troves
              </>
            ) : undefined,
          } satisfies ChainTruthStat,
        ]
      : []),
  ];

  const amountEcho = (
    <H>
      <Prov info={amountProv} value={exactOf(d.amountRaw, d.decimals)} echo>
        {fig(d.amount)}
      </Prov>{" "}
      {d.symbol}
    </H>
  );
  // Brief bullets, figure first (explanation-copy-charter §4).
  const lead = (
    <>
      {amountEcho} claimed by the owner from {pool}
    </>
  );
  const rest = [
    <>
      Left over when this Trove was {credit}
      {d.creditAt != null ? ` on ${formatDate(d.creditAt)}` : ""}
    </>,
    others && d.paid != null ? (
      <>
        <H>
          <Prov
            info={claimPaidProv(d, at)}
            value={d.paidRaw != null ? exactOf(d.paidRaw, d.decimals) : fig(d.paid)}
            echo
          >
            {fig(d.paid)}
          </Prov>{" "}
          {d.symbol}
        </H>{" "}
        paid in all, the owner&apos;s whole balance in the pool
      </>
    ) : d.paid != null ? (
      <>This Trove&apos;s surplus was the owner&apos;s whole balance in the pool</>
    ) : null,
    others ? (
      <>
        <H>
          <Prov info={claimOthersProv(d, others.value)} value={exactOf(others.raw, d.decimals)} echo>
            {fig(others.value)}
          </Prov>{" "}
          {d.symbol}
        </H>{" "}
        of it left over from the owner&apos;s other Troves
      </>
    ) : null,
  ].filter((n) => n != null);

  const learnMore = liquityCollSurplusClaimContent(
    fork
      ? { family: "fork", fork }
      : v1
        ? { family: "liquity-v1", protocolName: d.protocolName, links: liquityV1ClaimLinks() }
        : { family: "liquity-v2", protocolName: d.protocolName },
  );

  // Paid states its dollars at the claim's block as a chip after the figure.
  const cells: EventCellSpec[] = toCells(stats.map((st, i) => ({ ...st, key: i === 0 ? "claimable" : "paid" })));
  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: persistPrefix,
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine: {
      tokens: [{ symbol: d.symbol, direction: "left", value: d.amount, verb: "claimed", side: "collateral" }],
      isLast: !!isLast,
    },
    head: {
      sameBlock: {
        off: "No same-block place is stated for this family's events yet.",
        standard: "S104",
      },
      label: V1_WORDS.claim_head,
      deltas: [],
    },
    caption: V1_WORDS.claim_head,
    cells,
    ledgers: { none: "The claim pays out of the surplus pool, outside the Trove's flows.", standard: "S129" },
    // The collateral's price at the claim's block, from the branch's feed
    // (Liquity V1: Liquity's feed, read with the receipt).
    price: showPrice
      ? {
          prices:
            price != null && priceProv != null
              ? [
                  {
                    symbol: d.symbol,
                    usd: price,
                    format: fmtUsd,
                    info: priceProv,
                    title: `${v1 ? "Liquity's price feed" : `The ${d.symbol} branch's price feed`}, at this block`,
                  },
                ]
              : [],
        }
      : undefined,
    explainer: { body: rest.length > 0 ? <ProseExplainer items={rest} /> : null, first: lead },
    learnMore: <LearnMore inline content={learnMore} />,
  };

  return (
    <EventLedgerContext.Provider value={ROW_CELLS}>
      <EventCard slots={slots} avatar={null} />
    </EventLedgerContext.Provider>
  );
}
