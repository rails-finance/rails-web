"use client";

// Lido Lend position — the card, then the timeline
// (standards/detail-page-anatomy.md). Every figure is the index's; the card
// merges the sides the account holds in the market.

import { useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { CHAIN_TRUTH_DISPLAY_ITEMS } from "@/components/shared/timeline-toolbar";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { LidoLendPositionCard } from "@/components/protocol/lido-lend/lido-lend-position-card";
import { LidoLendEventCard, type LidoLendEvent } from "@/components/protocol/lido-lend/lido-lend-event-card";
import { LidoLendFixtureNote } from "@/components/protocol/lido-lend/lido-lend-fixture-note";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { isLidoLendEvent } from "@/lib/shared/types/event-shape";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { lidoLendMarketHref } from "@/lib/lido-lend/deployment";
import { lidoLendExplorer } from "@/lib/lido-lend/explorer";
import { amountWords } from "@/lib/lido-lend/words";
import type { LidoLendPositionPage } from "@/lib/lido-lend/page-data";
import type { LidoLendPositionSummary } from "@/lib/lido-lend/rows";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards it composes (LidoLendPositionCard and the timeline's cards), which hold the receipts scopes";

/** The card's explanation: what the position holds and owes, in sentences. */
function positionSentences(p: LidoLendPositionSummary, label: string): string[] {
  const out: string[] = [];
  if (p.isVault)
    out.push(
      `This account is the market's lender vault: its one supply position stands for every depositor in the ${label} market.`,
    );
  const b = p.borrow;
  if (b && b.collateral.n > 0) {
    out.push(`The position holds ${amountWords(b.collateral.text, "wstETH")} of collateral.`);
    out.push(
      "How much of it is active and how much still activating is a read of the market's controller that comes later; the timeline shows each activation step.",
    );
  }
  if (b?.debt && b.debt.n > 0) out.push(`It owes ${amountWords(b.debt.text, "WETH")}, interest included.`);
  if (p.lend?.supplied && p.lend.supplied.n > 0)
    out.push(`It has ${amountWords(p.lend.supplied.text, "WETH")} supplied, interest earned included.`);
  if (p.vault && p.vault.shares.n > 0)
    out.push(`It holds ${amountWords(p.vault.shares.text, "shares")} of the market's lender vault.`);
  if (p.status === "liquidated") out.push("A liquidation closed it.");
  if (p.status === "settled") out.push("A settlement closed it.");
  return out;
}

export default function LidoLendPositionView({ data }: { data: LidoLendPositionPage }) {
  const { market, account, position, timeline } = data;
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const events = useMemo(() => (timeline?.events ?? []).filter(isLidoLendEvent) as LidoLendEvent[], [timeline]);
  const total = timeline?.totalEvents ?? events.length;
  const tl = useTimelineEvents(events, {
    storageKey: `lido-lend-${market.id}-${account}`,
    protocolKey: "lido-lend",
    olderCount: Math.max(0, total - events.length),
  });
  const open = position?.status === "open";

  return (
    <div className="py-8 space-y-6">
      {data.fixtures && <LidoLendFixtureNote />}
      <DetailTopRow
        session="lido-lend"
        wallet={account}
        owner={{ wallet: account }}
        assets={[]}
        priceReason={ORACLE_USD_REASON["lido-lend"]}
        tools={false}
      />

      {!onEventPage && (
        <p className="text-xs text-rb-500">
          Lido Lend ·{" "}
          <Link className={INLINE_LINK} href={lidoLendMarketHref(market.id)} prefetch={false}>
            {market.label} market
          </Link>{" "}
          on Ethereum
        </p>
      )}

      {!onEventPage && position && (
        <LidoLendPositionCard
          p={position}
          surface="detail"
          explanation={<ProseExplainer items={positionSentences(position, market.label)} />}
        />
      )}

      <ChainTruthTimeline
        persistKeyPrefix="lido-lend"
        eventPage={(slot) => lidoLendExplorer.eventPage({ ...slot, marketId: market.id, account })}
        closed={!open}
        tl={tl}
        displayItems={CHAIN_TRUTH_DISPLAY_ITEMS}
        emptyLabel="No Lido Lend event names this position."
        renderCard={(event, meta) =>
          isLidoLendEvent(event) ? (
            <LidoLendEventCard event={event as LidoLendEvent} eventNumber={meta.eventNumber} isLast={meta.isLast} />
          ) : null
        }
      />
      <ProvInspectorLayer />
    </div>
  );
}
