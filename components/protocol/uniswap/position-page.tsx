"use client";

// One Uniswap V3 or V4 position on the shared position page
// (components/shared/position-page/position-page.tsx): Uniswap's parts, from
// the position's one answer. It draws where every event in the answer has its
// time, its transaction and its place (`eventsPlaced`); any other answer keeps
// uniswap-position-page.tsx's card and table.

import { useMemo } from "react";
import { DetailMenu } from "@/components/shared/position-card";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { useFlowFocusRoot, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import { PositionPage, type PositionTimeline } from "@/components/shared/position-page/position-page";
import { PositionReadProvider } from "@/components/shared/position-read";
import { thenNowMarkdown } from "@/components/shared/then-now-table";
import { lastHeldBy } from "@/components/protocol/uniswap/last-held-by";
import { useUniReadAfter } from "@/components/protocol/uniswap/read-after";
import { UniswapEventCard } from "@/components/protocol/uniswap/uniswap-event-card";
import { UniswapFirstView } from "@/components/protocol/uniswap/uniswap-first-view";
import { uniswapExplanation } from "@/components/protocol/uniswap/uniswap-flows-explanation";
import { uniswapFlowsContent } from "@/lib/uniswap/learn-more";
import { uniswapTable } from "@/components/protocol/uniswap/uniswap-readout";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { positionExports } from "@/lib/shared/position-exports";
import { marketPair, positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { uniExplorer } from "@/lib/uniswap/deployments";
import { uniActivity, uniMoved, uniswapExplorer } from "@/lib/uniswap/explorer";
import { uniFlows } from "@/lib/uniswap/flow-timeline";
import { poolPosition } from "@/lib/uniswap/position";
import { exportCut, uniHistory, type UniEvent } from "@/lib/uniswap/position-events";
import type { UniPositionRead } from "@/lib/uniswap/types";
import { CARD_WORDS, V4_HISTORY, isClosed, positionNumber, versionLabel } from "@/lib/uniswap/words";

// check:prov reads this.
const PROV_EXEMPT =
  "composition only: the overview, the timeline's cards and the flows panel each hold the receipts scope their figures draw in";

/** What the list of a V4 position's events leaves out, for the exports. */
function v4Said(events: readonly UniEvent[]): string | null {
  const unknown = events.filter((e) => e.fees == null).length;
  const said = [
    ...(unknown > 0 ? [V4_HISTORY.feesUnknown(unknown)] : []),
    ...(events.some((e) => e.v4?.v4.hookDelta) ? [V4_HISTORY.hook] : []),
  ];
  return said.length ? said.join(" ") : null;
}

export function UniswapPosition({ r }: { r: UniPositionRead }) {
  const p = useMemo(() => poolPosition(r), [r]);
  const c = useMemo(() => ({ p, r }), [p, r]);
  const history = useMemo(() => uniHistory(r), [r]);
  const { events } = history;
  const byId = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  // Oldest first: two events of one block keep the order they come in here.
  const activity = useMemo(() => events.map((e) => uniActivity(e, p)), [events, p]);
  const session = p.version === "v3" ? "uniswap-v3" : "uniswap-v4";
  const home = uniExplorer(p.protocol, p.chainId, p.version).route;
  const holderHref = `${home}/${p.holder.toLowerCase()}`;
  const tl = useTimelineEvents(activity, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `${session}-${p.id}`,
    protocolKey: session,
  });
  const flows = useMemo(() => uniFlows(r, p, history), [r, p, history]);
  const after = useUniReadAfter(events, flows.timeline.unit?.scale ?? 0, c);
  const focus = useFlowFocusValue(useFlowFocusRoot(flows.focus), flows.timeline, "done");

  const cut = exportCut(r);
  const closed = isClosed(p);
  const noun = POSITION_NOUN[session];
  const market = marketPair(p.base.symbol, p.quote.symbol);
  const words = { market, noun, id: p.id };
  const protocol = versionLabel(p.version, p.protocol);
  const identityText = () => positionTitle(protocol, words);
  const name = positionName(words).text;
  const menu = (
    <DetailMenu
      pill={{ noun }}
      menu={{
        leading: () => (
          <FirstViewMenuRows
            noun={noun}
            status={
              closed
                ? { key: "closed", word: CARD_WORDS.closed, tone: "muted" }
                : { key: "open", word: "Open", tone: "live" }
            }
            wallet={p.holder}
            id={{ full: p.id, short: positionNumber(p.id) }}
            pagePath={`${home}/position/${p.id}`}
            identityText={identityText}
            name={name}
          />
        ),
        exports: positionExports({
          title: identityText(),
          status: closed ? CARD_WORDS.closed : "Open",
          wallet: p.holder,
          tl,
          csvFilename: `${session}-position-${p.id}.csv`,
          moved: (e) => uniMoved(byId.get(e.id)!, p),
          adds: (e) => byId.get(e.id)!.kind === "increase",
          uncounted: cut == null ? null : { said: cut },
          listNote: v4Said(events),
          tables: () => thenNowMarkdown(uniswapTable(c), "no figure"),
        }),
      }}
      identityText={identityText}
      name={name}
    />
  );

  const timeline: PositionTimeline = {
    tl,
    closed,
    liveWindow: { none: "A Uniswap position has no rate-change cooldown.", standard: "S106" },
    loadOlder: { none: "The answer holds every event of the position that was read.", standard: "S109" },
    persistKeyPrefix: `${session}:${p.id}`,
    eventPage: (slot) => uniswapExplorer.eventPage({ ...slot, e: byId.get(slot.event.id)!, p }),
    emptyLabel: "This position has no event.",
    renderCard: (event, at) => {
      const e = byId.get(event.id);
      return e ? (
        <UniswapEventCard e={e} events={events} c={c} isLast={at.isLast ?? false} eventNumber={at.eventNumber} />
      ) : null;
    },
  };
  return (
    <PositionReadProvider read={{ kind: "chain", block: r.head.block, at: r.head.time }}>
      <div
        className="contents"
        data-uniswap-position={`${p.version}:${p.id}`}
        data-pool={p.pool}
        data-liquidity-raw={p.liquidity}
        data-live-block={r.head.block}
      >
        <PositionPage
          heading={
            <DetailTopRow
              session={session}
              fallbackHref={holderHref}
              wallet={p.holder}
              owner={{
                prefix: lastHeldBy(c),
                wallet: p.holder,
                filterProtocol: null,
                href: holderHref,
                position: { market, noun },
              }}
              assets={[]}
              tools={false}
              showPrices={false}
              showStamp={false}
            />
          }
          overview={<UniswapFirstView c={c} history={history} menu={menu} />}
          notice={null}
          focus={history.undrawn ? null : focus}
          map={{ none: "Not a lending or CDP explorer, so no rail map.", standard: "S280" }}
          activity={{ off: "The pool's changes have no tab yet.", standard: "S87" }}
          flows={{
            read: "done",
            timeline: history.undrawn ? null : flows.timeline,
            undrawn: history.undrawn ?? undefined,
            over: () => undefined,
            after,
            explanation: uniswapExplanation(c, history),
            inText: "all",
            learnMore: uniswapFlowsContent(p),
            againstHolding: { off: "The overview states the position against its deposits.", standard: "S86" },
          }}
          around={null}
          timeline={timeline}
        />
      </div>
    </PositionReadProvider>
  );
}
