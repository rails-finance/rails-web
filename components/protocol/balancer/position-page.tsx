"use client";

// One wallet's share of a Balancer V3 pool on the shared position page
// (components/shared/position-page/position-page.tsx): Balancer's parts, from
// the position's one answer and the values per BPT the browser asks for once
// the page is open. It draws where the answer holds the wallet's whole history
// (`historyPlaced`); any other keeps balancer-position-page.tsx's card and
// table.

import { useMemo } from "react";
import { BookOpen } from "lucide-react";
import { DetailMenu } from "@/components/shared/position-card";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { useFlowFocusRoot, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import { PositionPage, type PositionTimeline } from "@/components/shared/position-page/position-page";
import { PositionReadProvider } from "@/components/shared/position-read";
import { thenNowMarkdown } from "@/components/shared/then-now-table";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { BalancerEventCard, type EventValue } from "@/components/protocol/balancer/balancer-event-card";
import { BalancerFirstView } from "@/components/protocol/balancer/balancer-first-view";
import { balancerExplanation } from "@/components/protocol/balancer/balancer-flows-explanation";
import { balancerTable } from "@/components/protocol/balancer/balancer-readout";
import { useBalReadAfter } from "@/components/protocol/balancer/read-after";
import { useShareValues, type ShareValuesRead } from "@/components/protocol/balancer/use-share-values";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { formatDate } from "@/lib/date";
import { balChain } from "@/lib/balancer/chains";
import { BAL_KIND_LABEL } from "@/lib/balancer/event-label";
import { BPT, balActivity, balancerExplorer } from "@/lib/balancer/explorer";
import { balFlows } from "@/lib/balancer/flow-timeline";
import { balPosition, units } from "@/lib/balancer/position";
import {
  balGrowth,
  balHistory,
  readingsOf,
  type BalEvent,
  type BalPlacedRead,
  type BalReading,
} from "@/lib/balancer/position-events";
import { holdingUnread } from "@/lib/balancer/provenance";
import type { BalShareValues } from "@/lib/balancer/types";
import { CARD_WORDS, EVENT_WORDS, LABEL, OVERVIEW, listed } from "@/lib/balancer/words";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { num } from "@/lib/uniswap/words";

// check:prov reads this.
const PROV_EXEMPT =
  "composition only: the overview, the timeline's cards and the flows panel each hold the receipts scope their figures draw in";

/** The value per BPT at an event, or why there is none. */
function valueAt(e: BalEvent, readings: readonly BalReading[], { values, read }: ShareValuesRead): EventValue {
  const first = readings[0] ?? null;
  const at = readings.find((x) => x.block === e.block) ?? null;
  if (at) return { first, at, why: "" };
  const none = values?.values.find((v) => v.block === e.block)?.why;
  const why =
    read === "reading"
      ? EVENT_WORDS.valueReading
      : none
        ? EVENT_WORDS.valueWhy[none]
        : values && e.block > values.throughBlock
          ? EVENT_WORDS.valueAbove
          : values && values.left.events > 0
            ? EVENT_WORDS.valuePast
            : EVENT_WORDS.valueFailed;
  return { first, at, why };
}

export function BalancerPosition({
  r,
  sample,
}: {
  r: BalPlacedRead;
  /** A fixture's values per BPT; undefined on a page that reads them. */
  sample?: BalShareValues | null;
}) {
  const p = useMemo(() => balPosition(r), [r]);
  const history = useMemo(() => balHistory(r), [r]);
  const c = useMemo(() => ({ p, r, unplaced: history.unplaced, unsettled: history.unsettled }), [p, r, history]);
  const { events } = history;
  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  // Oldest first: two events of one block keep the order they come in here.
  const activity = useMemo(() => events.map((e) => balActivity(e, p)), [events, p]);
  const chain = balChain(p.chainId);
  const { session, home } = chain;
  const wallet = p.wallet.toLowerCase();
  const pool = p.pool.toLowerCase();
  const tl = useTimelineEvents(activity, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `${session}-${pool}-${wallet}`,
    protocolKey: session,
  });
  const unread = holdingUnread(c);
  const closed = p.now.shares === 0 && !unread;
  const values = useShareValues(pool, wallet, { any: events.length > 0, sample });
  const readings = useMemo(() => readingsOf(events, values.values), [events, values.values]);
  const growth = useMemo(
    () => (values.read === "reading" ? null : balGrowth(r, readings, closed)),
    [r, readings, closed, values.read],
  );
  const flows = useMemo(() => balFlows(r, history, readings), [r, history, readings]);
  const after = useBalReadAfter(events, flows.scale, c);
  const focus = useFlowFocusValue(useFlowFocusRoot(flows.focus), flows.timeline, "done");

  const noun = POSITION_NOUN[session];
  const words = { market: p.symbol, noun, id: wallet };
  const identityText = () => positionTitle(LABEL, words);
  const name = positionName(words).text;
  const holderHref = `${home}/${wallet}`;
  const markdown = () =>
    [
      `## ${identityText()}`,
      ...thenNowMarkdown(balancerTable(c)),
      "",
      "### Events",
      "",
      ...events.map((e) => {
        const tokens = listed(p.tokens.flatMap((t, i) => (e.amounts?.[i] ? [`${num(e.amounts[i])} ${t.symbol}`] : [])));
        const bpt = e.sharesRaw == null ? "BPT not known" : `${num(units(e.sharesRaw, 18))} ${BPT}`;
        return `- ${formatDate(e.time)} · ${BAL_KIND_LABEL[e.kind]} · ${[bpt, tokens].filter(Boolean).join(" · ")}`;
      }),
    ].join("\n");
  const menu = (
    <DetailMenu
      pill={{ noun }}
      menu={{
        leading: () => (
          <FirstViewMenuRows
            noun={noun}
            status={
              closed
                ? { key: "closed", word: events.length ? CARD_WORDS.closed : OVERVIEW.neverWord, tone: "muted" }
                : unread
                  ? { key: "unread", word: OVERVIEW.unreadWord, tone: "muted" }
                  : { key: "open", word: "Open", tone: "live" }
            }
            wallet={wallet}
            id={null}
            pagePath={`${home}/position/${pool}/${wallet}`}
            identityText={identityText}
            name={name}
          >
            <ToolsMenuItem
              icon={<BookOpen size={16} />}
              title={CARD_WORDS.infoLink}
              subtitle={`Pools and BPT on ${chain.name}`}
              href={`${home}/info`}
              item="balancer-info"
            />
          </FirstViewMenuRows>
        ),
        exports: { buildMarkdown: markdown, events: activity, csvFilename: `${session}-${pool}-${wallet}.csv` },
      }}
      identityText={identityText}
      name={name}
    />
  );

  const timeline: PositionTimeline = {
    tl,
    closed,
    liveWindow: { none: "A pool share has no rate-change cooldown.", standard: "S106" },
    loadOlder: r.transfers.complete
      ? { none: "The answer holds every event of the wallet in this pool.", standard: "S109" }
      : { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    persistKeyPrefix: `${session}:${pool}:${wallet}`,
    eventPage: (slot) => balancerExplorer.eventPage({ ...slot, e: byId.get(slot.event.id)!, p }),
    emptyLabel: "This wallet has never held BPT of this pool.",
    renderCard: (event, at) => {
      const e = byId.get(event.id);
      return e ? (
        <BalancerEventCard
          e={e}
          before={events[e.n - 2] ?? null}
          value={valueAt(e, readings, values)}
          c={c}
          isLast={at.isLast ?? false}
          eventNumber={at.eventNumber}
        />
      ) : null;
    },
  };
  return (
    <PositionReadProvider read={{ kind: "chain", block: r.head.block, at: r.head.time }}>
      <div
        className="contents"
        data-balancer-position={`${r.pool}:${r.wallet}`}
        data-pool={r.pool}
        data-balance-raw={r.balance}
        data-live-block={r.head.block}
      >
        <PositionPage
          heading={
            <DetailTopRow
              session={session}
              fallbackHref={holderHref}
              wallet={wallet}
              owner={{ wallet, filterProtocol: null, href: holderHref, position: { market: p.symbol, noun } }}
              assets={[]}
              tools={false}
              showPrices={false}
              showStamp={false}
            />
          }
          overview={<BalancerFirstView c={c} events={events} growth={growth} valuesRead={values.read} menu={menu} />}
          notice={null}
          focus={flows.timeline ? focus : null}
          map={{ none: "Not a lending or CDP explorer, so no rail map.", standard: "S280" }}
          activity={{ off: "The pool's changes have no tab yet.", standard: "S87" }}
          flows={{
            read: "done",
            timeline: flows.timeline,
            undrawn: history.undrawn ?? undefined,
            over: () => undefined,
            after,
            explanation: balancerExplanation(c, history, growth, values),
            learnMore: null,
            againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
          }}
          around={null}
          timeline={timeline}
        />
      </div>
    </PositionReadProvider>
  );
}
