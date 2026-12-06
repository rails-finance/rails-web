"use client";

// Lido Lend position — the card, then the timeline
// (standards/detail-page-anatomy.md). The index's balances, merged over the
// sides the account holds in the market, and the head read
// (/api/chain/lido-lend/position, lib/lido-lend/head.ts) for the LTV, the
// liquidation price, borrow capacity, the controller's collateral split and
// the oracle's price. The card's ⋮ exports the position (Copy for LLM,
// Markdown, CSV).

import { useEffect, useMemo, useState } from "react";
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
import { amountWords, CONTROL_KINDS, timeWords } from "@/lib/lido-lend/words";
import { fetchLidoLendHead } from "@/lib/api/fetch-lido-lend-head";
import type { LidoLendHeadResponse } from "@/lib/lido-lend/head";
import { headOraclePriceProv } from "@/lib/lido-lend/provenance";
import { lidoLendExports } from "@/components/protocol/lido-lend/lido-lend-export-menu";
import { operatorLead, summariseExternalActors, type ExternalActorSummary } from "@/lib/shared/external-actor";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import type { LidoLendPositionPage } from "@/lib/lido-lend/page-data";
import type { LidoLendPositionSummary } from "@/lib/lido-lend/rows";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards it composes (LidoLendPositionCard and the timeline's cards), which hold the receipts scopes";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const pctWords = (f: number) => `${(f * 100).toFixed(1)}%`;

/** The card's explanation: what the position holds and owes, in sentences. */
function positionSentences(
  p: LidoLendPositionSummary,
  label: string,
  live: LidoLendHeadResponse | null,
  ext: ExternalActorSummary,
  where: string,
): string[] {
  const out: string[] = [];
  if (p.isVault)
    out.push(
      `This account is the market's lender vault: its one supply position stands for every depositor in the ${label} market.`,
    );
  const b = p.borrow;
  const h = live?.position && live.user === p.account ? live.position : null;
  if (b && b.collateral.n > 0) {
    out.push(`The position holds ${amountWords(b.collateral.text, "wstETH")} of collateral.`);
    const sp = h?.split;
    if (sp)
      out.push(
        sp.activating.n > 0 || sp.dust.n > 0
          ? `Of it, ${amountWords(sp.active.n, "wstETH")} is active and backs borrowing${sp.activating.n > 0 ? `, ${amountWords(sp.activating.n, "wstETH")} is activating${sp.unlockTime != null ? ` and can become active from ${timeWords(sp.unlockTime)}` : ""}` : ""}${sp.dust.n > 0 ? `, and ${amountWords(sp.dust.n, "wstETH")} is held as dust` : ""}.`
          : "All of it is active and backs borrowing.",
      );
    else out.push("The timeline shows each step of its activation.");
  }
  if (h && h.ltv != null && h.liquidationPrice != null && live)
    out.push(
      `Its LTV is ${pctWords(h.ltv)} against all of its collateral; it can be liquidated if one wstETH falls below ${h.liquidationPrice.toFixed(4)} WETH at the market's oracle, which reads ${live.market.oraclePrice.toFixed(4)} WETH now.`,
    );
  if (h?.capacity && h.debt.n > 0 && h.roomToBorrow)
    out.push(
      h.belowActivation
        ? "Its active collateral is under the amount that starts activation, so it backs no further borrowing."
        : `Its active collateral backs ${amountWords(h.capacity.n, "WETH")} of debt, ${amountWords(h.roomToBorrow.n, "WETH")} more than it owes.`,
    );
  if (h?.isNextToSettle) out.push("It is next in the settlement queue: a lender's settlement reaches it first.");
  if (h?.banned)
    out.push("The market's guardians have banned it: it cannot borrow, and activating collateral stays inactive.");
  if (b?.debt && b.debt.n > 0) out.push(`It owes ${amountWords(b.debt.text, "WETH")}, interest included.`);
  if (p.lend?.supplied && p.lend.supplied.n > 0)
    out.push(`It has ${amountWords(p.lend.supplied.text, "WETH")} supplied, interest earned included.`);
  if (p.vault && p.vault.shares.n > 0)
    out.push(`It holds ${amountWords(p.vault.shares.text, "shares")} of the market's lender vault.`);
  if (p.status === "liquidated") out.push("A liquidation closed it.");
  if (p.status === "settled") out.push("A settlement closed it.");
  // Who acted for the position: Morpho's operator line (lib/shared/external-actor.ts).
  if (ext.external > 0) {
    const lead = ext.actors[0];
    const one = ext.actors.length === 1;
    out.push(
      `${operatorLead(ext, null, where)}${ext.external.toLocaleString("en-US")} ${ext.external === 1 ? "was" : "were"} run by another account, ${one ? "all of them" : "most of them"} through ${short(lead.address)}.`,
    );
  }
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

  // The head read: the position page only, off the critical render path.
  const [live, setLive] = useState<LidoLendHeadResponse | null>(null);
  const [liveFailed, setLiveFailed] = useState(false);
  useEffect(() => {
    if (onEventPage || !position) return;
    let cancelled = false;
    fetchLidoLendHead({ market: market.id, user: account })
      .then((r) => !cancelled && setLive(r))
      .catch(() => !cancelled && setLiveFailed(true));
    return () => {
      cancelled = true;
    };
  }, [onEventPage, position, market.id, account]);

  // The card's stamp names the head read's block once it lands.
  useReportPositionRead(
    live && !live.fixture
      ? readOfHeadAnswer({ blockNumber: live.market.blockNumber, timestamp: live.market.timestamp })
      : null,
  );

  // Who ran the position's events: the timeline's own actor test, over the
  // account's own rows (the market's controls, a guardian ban, a liquidation
  // and a settlement on the borrower are another account's acts by design).
  const ext = useMemo(
    () =>
      summariseExternalActors(
        events
          .filter((e) => {
            const d = e.context.data;
            return (
              !CONTROL_KINDS.has(d.src) && d.src !== "liquidation" && !(d.src === "settle" && d.role === "borrower")
            );
          })
          .map((e) => ({
            txFrom: e.context.data.tx_from ?? undefined,
            poolCaller: e.context.data.caller ?? undefined,
            wallet: e.wallet,
          })),
      ),
    [events],
  );
  const where = events.length < total ? "loaded on this page" : "recorded on this position";

  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    const C = market.collateral;
    const L = market.loan;
    const price = live && live.market.oraclePrice > 0 ? live.market.oraclePrice : undefined;
    return [
      {
        symbol: C.symbol,
        address: C.address,
        price,
        unit: price ? L.symbol : undefined,
        label: `${C.symbol} in ${L.symbol} (the market's oracle)`,
        info: live && price ? headOraclePriceProv(market, live.market.blockNumber, live.market.priceRaw) : undefined,
      },
      { symbol: L.symbol, address: L.address, label: `${L.symbol}, the market's loan asset` },
    ];
  }, [live, market]);

  const exports = position
    ? lidoLendExports({
        market,
        position,
        live,
        events,
        csvFilename: `lido-lend-${account.slice(0, 10)}-activity.csv`,
        ...(events.length < total
          ? {
              history: { totalEvents: total, firstTimestamp: null, folderMembers: 0 },
              scopeNote: `The rows cover the newest ${events.length.toLocaleString("en-US")} of this position's ${total.toLocaleString("en-US")} events.`,
            }
          : {}),
      })
    : null;

  return (
    <div className="py-8 space-y-6">
      {data.fixtures && <LidoLendFixtureNote />}
      <DetailTopRow
        session="lido-lend"
        wallet={account}
        owner={{ wallet: account }}
        assets={stripAssets}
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
          live={liveFailed ? undefined : live}
          exports={exports}
          explanation={<ProseExplainer items={positionSentences(position, market.label, live, ext, where)} />}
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
