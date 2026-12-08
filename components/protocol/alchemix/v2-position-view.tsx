"use client";

// One Alchemix V2 position. The client half; the page above it is a server
// component that has already read the account and its whole event stream.
//
// THE ROSTER'S DETAIL ANATOMY, three sections (rails-ops
// standards/detail-page-anatomy.md): the position card, Lifetime flows, the
// timeline, drawn with the shared components.
//
// THREE THINGS THIS VIEW KEEPS (rails-ops reference/alchemix-v2-frozen-record.md).
//
// 1. CLOSED AT 2026-04-02. Every figure is the Alchemist's own read at the
//    frozen block, and the page says so once, on the card.
//
// 2. THE V3 SUCCESSOR IS A LINK AND NOTHING MORE. No V3 figure is read or
//    drawn here, so no total on this page can hold one.
//
// 3. THE SWEPT COLLATERAL IS A SENTENCE. It left for the DAO Safe that day, in
//    one transaction per line, and appears in no figure.

import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { useEffect, useMemo } from "react";
import Link from "next/link";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { useParams } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ChainTruthTower } from "@/components/shared/chain-truth-tower";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { PositionCard, type PositionCardSlots } from "@/components/shared/position-card";
import { TimelineActivityHeader, CHAIN_TRUTH_DISPLAY_ITEMS } from "@/components/shared/timeline-toolbar";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { useWalletContext } from "@/components/nav/wallet-context";
import { explorerUrl, type ChainId } from "@/lib/shared/chains";
import { formatUnitsExact } from "@/lib/utils/format";
import { isAlchemixV2Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { alchemixMarketWord, alchemixV2AccountLabel } from "@/lib/alchemix/naming";
import { alchemixExplorer } from "@/lib/alchemix/explorer";
import { v2PositionPath, v3PositionPath, type AlchemixDeployment } from "@/lib/alchemix/lines";
import { v2FrozenDebtProv, v2SharesProv, v2UnderlyingProv, type AlchemixV2Coords } from "@/lib/alchemix/v2-provenance";
import { computeAlchemixV2Economics, v2CreditTotalsWithheld } from "@/lib/alchemix/v2-economics";
import {
  V2_STATUS,
  closedOn,
  v2CollateralHead,
  v2DebtHead,
  v2Outcome,
  v3SuccessorLinks,
} from "@/components/protocol/alchemix/v2-position-card";
import { AlchemixIdentity, AlchemixTag } from "@/components/protocol/alchemix/alchemix-position-card";
import { AlchemixMenuRows } from "@/components/protocol/alchemix/alchemix-menu-rows";
import { AlchemixV2EventCard, type AlchemixV2Event } from "@/components/protocol/alchemix/v2-event-card";
import type { AlchemixV2PositionData } from "@/types/api/alchemix";
import { AmountText } from "@/components/shared/amount-text";
import { ALCHEMIX_V2_DOCS, V2_WORDS } from "@/lib/alchemix/transmuter-words";

export function AlchemixV2PositionView({
  deployment,
  position,
}: {
  deployment: AlchemixDeployment;
  position: AlchemixV2PositionData<BaseActivityEvent>;
}) {
  const registry = useReceiptRegistry();
  // The event route (rails-ops TO-DO-ui-jobs 236): the sub-nav and the event's
  // card in page mode, nothing else.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const p = position;
  const chainId = deployment.chainId as ChainId;

  const { setWallets } = useWalletContext();
  useEffect(() => {
    setWallets([p.account.toLowerCase()], {});
  }, [p.account, setWallets]);

  const coords: AlchemixV2Coords = useMemo(
    () => ({ chainId, lineKey: p.lineKey, account: p.account }),
    [chainId, p.lineKey, p.account],
  );

  const events = useMemo(() => p.events.filter(isAlchemixV2Event) as AlchemixV2Event[], [p.events]);
  const olderCount = p.eventsTruncated ? Math.max(0, p.eventCount - events.length) : 0;
  const tl = useTimelineEvents(events, {
    size: { off: "No Size ranges are offered on this timeline yet (standard 3.3).", standard: "S95" },
    storageKey: `alchemix-v2-${p.lineKey}-${p.account}`,
    protocolKey: "alchemix-v2",
    olderCount,
  });

  const economics = useMemo(
    () => (p.eventsTruncated ? null : computeAlchemixV2Economics(p, events, coords)),
    [p, events, coords],
  );
  const creditWithheld = useMemo(() => v2CreditTotalsWithheld(events), [events]);

  const debtProv = p.frozenDebt
    ? v2FrozenDebtProv(p.syntheticSymbol, p.frozenDebt.raw, p.frozenDebt.asOfBlock, coords)
    : undefined;
  const underlyingProvAt = (i: number) => {
    const c = p.collateral[i];
    const u = c?.underlying;
    if (!c || !u) return undefined;
    return v2UnderlyingProv(
      u.symbol,
      u.raw,
      u.decimals,
      c.yieldToken.symbol,
      c.yieldToken.decimals,
      u.perShareRaw,
      p.frozenAtBlock,
      coords,
    );
  };
  const held = p.collateral.filter((c) => c.underlying && !c.readStale);
  const successorHref = (lineKey: string, tokenId: string) => v3PositionPath(deployment, lineKey, tokenId);

  // The card's slots (rails-ops TO-DO-position-card 322, 323): a closed card,
  // the figures at close as heads and "Now on V3" beside the outcome. What the
  // wind-down was, and every token the account held, are the Explanation.
  const explanation = (
    <div className="space-y-2">
      {/* Every token the account held at close, where there is more than the
          one the headline leads with. Each at its decimals. */}
      {held.length > 1 ? (
        <ul className="space-y-0.5 tabular-nums">
          {held.map((c) => {
            const u = c.underlying!;
            const i = p.collateral.indexOf(c);
            return (
              <li key={c.yieldToken.address}>
                <Prov
                  info={v2SharesProv(
                    c.yieldToken.symbol,
                    c.yieldToken.address,
                    c.shares.raw,
                    c.yieldToken.decimals,
                    p.frozenAtBlock,
                    coords,
                  )}
                  value={formatUnitsExact(c.shares.raw, c.yieldToken.decimals)}
                  symbol={c.yieldToken.symbol}
                >
                  <AmountText value={c.shares.formatted} format="headline" symbol={c.yieldToken.symbol} />{" "}
                  {c.yieldToken.symbol} shares
                </Prov>
                , worth{" "}
                <Prov info={underlyingProvAt(i)!} value={formatUnitsExact(u.raw, u.decimals)} symbol={u.symbol}>
                  <AmountText value={u.formatted} format="headline" symbol={u.symbol} /> {u.symbol}
                </Prov>
              </li>
            );
          })}
        </ul>
      ) : null}
      <p>
        Alchemix V2&rsquo;s positions were migrated to V3 in April 2026. The figures above are the snapshot taken on{" "}
        {closedOn(p.closedAt)}. That day the market&rsquo;s collateral moved to the{" "}
        <a
          href={explorerUrl(chainId, "address", p.closure.sweptTo)}
          target="_blank"
          rel="noopener"
          className="link-muted"
        >
          {V2_WORDS.safe}
        </a>
        {p.closure.sweepTxHash ? (
          <>
            {" "}
            in{" "}
            <a
              href={explorerUrl(chainId, "tx", p.closure.sweepTxHash)}
              target="_blank"
              rel="noopener"
              className="link-muted"
            >
              one transaction
            </a>
          </>
        ) : null}
        {p.v3Successors.length > 0
          ? ". By Alchemix's docs, the Alchemix multisig then recreated each position in V3 from the snapshot. The V3 position this wallet holds is the same obligation at a later point, so no figure here is added to a V3 one."
          : ". By Alchemix's docs, the Alchemix multisig then recreated each position in V3 from the snapshot."}
      </p>
      {economics ? (
        <p>
          By{" "}
          <a
            href={`${ALCHEMIX_V2_DOCS}/alchemix-ecosystem/alchemist`}
            target="_blank"
            rel="noopener"
            className="link-muted"
          >
            Alchemix&rsquo;s V2 docs
          </a>
          , the collateral&rsquo;s yield was harvested from time to time and each harvest credited the account a share,
          reducing its debt. No event on this account records a harvest, so the flows below do not add up to the debt in
          the snapshot.
          {creditWithheld
            ? " A Repay or a Liquidate logged before 11 May 2022 does not state the debt it cleared, so no total of either is given."
            : ""}
        </p>
      ) : null}
      {p.v3Successors.length > 0 ? null : (
        <Link href={deployment.basePath} className={FOOT_LINK}>
          Browse V3 positions
        </Link>
      )}
    </div>
  );
  // The position's name (ui-jobs 703): the synthetic's V2 and the account.
  const name = positionName({
    market: alchemixMarketWord(p.syntheticSymbol, "v2"),
    noun: POSITION_NOUN.alchemix,
    id: p.account,
  });
  const cardSlots: PositionCardSlots = {
    readStatus: { off: "No read status line stands in this card's (i) row yet (standard 3.13).", standard: "S53" },
    surface: "detail",
    status: V2_STATUS,
    tag: <AlchemixTag market={p.syntheticSymbol} id={alchemixV2AccountLabel(p.account)} />,
    identity: <AlchemixIdentity chain={p.chainName ?? `chain ${p.chainId}`} />,
    name,
    heads: [v2DebtHead(p, debtProv), v2CollateralHead(p, underlyingProvAt)],
    outcome: v2Outcome(p, v3SuccessorLinks(p, successorHref)),
    counters: null,
    explainer: { body: explanation },
    learnMore: { off: "No learn-more modal is written for this card yet (standard 3.22).", standard: "S52" },
    menu: {
      leading: () => (
        <AlchemixMenuRows
          idTitle={`Account ${alchemixV2AccountLabel(p.account)}`}
          idValue={p.account}
          idSubtitle="Copy the account address"
          outside={
            p.accountUrl ? { title: "The account on the explorer", subtitle: "Open it", url: p.accountUrl } : null
          }
          pagePath={v2PositionPath(deployment, p.lineKey, p.account)}
        />
      ),
      exports: { off: "No exports on this card yet (standard 3.22).", standard: "S57" },
    },
  };

  return (
    <ProvReceiptsScope registry={registry}>
      <div className="space-y-6 py-8">
        <DetailTopRow
          closing={{ off: "No prices are read at the closing row's block yet (standard 3.8).", standard: "S68" }}
          session={deployment.session}
          wallet={p.account}
          owner={{ wallet: p.account }}
          closed
          // The card's ⋮ carries the menu; an event page draws no Tools.
          tools={false}
        />

        {/* ── The position card ──────────────────────────────────────────── */}
        {!onEventPage && <PositionCard slots={cardSlots} />}

        {/* ── Lifetime flows ─────────────────────────────────────────────── */}
        {onEventPage ? null : economics ? (
          <ChainTruthTower data={economics} title="Lifetime flows" />
        ) : (
          <p className="rounded-md border border-dashed border-rb-300/50 px-4 py-6 text-center text-[11px] leading-relaxed text-rb-400 dark:border-rb-700/50">
            This position has more events than the page draws, so no lifetime totals are given.
          </p>
        )}

        {/* ── The timeline ───────────────────────────────────────────────── */}
        <ChainTruthTimeline
          liveWindow={{
            off: "No live window row stands in this timeline's head slot yet (standard 3.38).",
            standard: "S106",
          }}
          loadOlder={{
            off: "No read of the events past the cut is offered here yet (standard 3.5).",
            standard: "S109",
          }}
          spineKey={{
            off: "No phone spine key words are written for this timeline yet (standard 3.4).",
            standard: "S114",
          }}
          persistKeyPrefix="alchemix-v2"
          eventPage={(slot) =>
            alchemixExplorer.eventPage({
              ...slot,
              deployment,
              kind: "v2",
              lineName: alchemixMarketWord(p.syntheticSymbol, "v2"),
              syntheticSymbol: p.syntheticSymbol,
              id: p.account,
              owner: null,
              rows: events,
            })
          }
          closed
          tl={tl}
          boundary={null}
          displayItems={CHAIN_TRUTH_DISPLAY_ITEMS}
          emptyLabel="No events recorded for this position"
          toolbarLeading={<TimelineActivityHeader events={events} closed tenurePending={olderCount > 0} />}
          renderCard={(event, meta) => {
            if (!isAlchemixV2Event(event)) return null;
            return (
              <AlchemixV2EventCard
                event={event as AlchemixV2Event}
                isLast={meta.isLast}
                eventNumber={meta.eventNumber}
              />
            );
          }}
        />
      </div>
      <ProvInspectorLayer />
    </ProvReceiptsScope>
  );
}
