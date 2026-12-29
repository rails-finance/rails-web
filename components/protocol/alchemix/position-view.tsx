"use client";

// An Alchemist position on Ethereum, on the shared position page: what
// hooks/useAlchemistPosition.tsx has read, handed to the overview, the notice
// and the page's parts (position-page.tsx). Base keeps its page as it is
// (alchemist-position-view.tsx).

import { useMemo } from "react";
import {
  alchemixEnded,
  AlchemixFirstView,
  AlchemixHeadingMenuRows,
} from "@/components/protocol/alchemix/alchemix-first-view";
import { alchemixNote } from "@/components/protocol/alchemix/alchemix-overview-note";
import { AlchemixPositionNotice } from "@/components/protocol/alchemix/alchemix-position-notice";
import { AlchemixPositionPage } from "@/components/protocol/alchemix/position-page";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { DetailMenu } from "@/components/shared/position-card";
import { useAlchemistPosition, type AlchemistPositionProps } from "@/hooks/useAlchemistPosition";
import { useLevelsAsked, usePriceLevels } from "@/hooks/usePriceLevels";
import { alchemistExportEvents, alchemistListed } from "@/lib/alchemix/export-events";
import { alchemixLifeOf } from "@/lib/alchemix/life";
import { linesForChain, v3PositionPath } from "@/lib/alchemix/lines";
import { alchemixMoved } from "@/lib/alchemix/moved";
import { alchemixMarketWord } from "@/lib/alchemix/naming";
import { positionExports } from "@/lib/shared/position-exports";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { levelsRead } from "@/lib/shared/health-read-gate";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's client half: the overview, the notice and the page's parts hold the receipts scopes its figures draw in";

export function AlchemixPositionView(props: AlchemistPositionProps) {
  const { deployment, lineKey, tokenId, position, v2History = null } = props;
  const asking = useLevelsAsked();
  const state = useAlchemistPosition({ ...props, levelsAsked: asking.asked });
  const { live, livePending, flows, sym, mytSymbol } = state;
  const ended = alchemixEnded(position, live);
  const levels = usePriceLevels(asking, levelsRead(flows));
  const lifeRead = useMemo(() => alchemixLifeOf(flows.replay, !ended), [flows.replay, ended]);
  const readAt = live ? Date.parse(live.readAt) / 1000 : NaN;
  const now = Number.isFinite(readAt) ? readAt : state.alchemistEvents.reduce((t, e) => Math.max(t, e.timestamp), 0);
  const under =
    state.flowUnder?.symbol ?? linesForChain(deployment.chainId).find((l) => l.key === lineKey)?.underlying ?? "";

  const closing = ended ? state.closingPrices : undefined;
  const noun = POSITION_NOUN.alchemix;
  const named = { noun, id: tokenId, market: alchemixMarketWord(sym) };
  const identityText = () => positionTitle("Alchemix", named);
  const name = positionName(named).text;

  return (
    <AlchemixPositionPage
      deployment={deployment}
      position={position}
      state={state}
      levels={levels}
      ended={ended}
      heading={
        <DetailTopRow
          closing={closing}
          session={deployment.session}
          wallet={position.owner}
          owner={{ wallet: position.owner, chain: deployment.chainId, position: named }}
          assets={state.priceAssets}
          priceReason={state.priceReason}
          closed={ended}
          tools={false}
          showPrices={false}
          showStamp={false}
        />
      }
      overview={
        <AlchemixFirstView
          position={position}
          live={live}
          livePending={livePending}
          card={state.cardSlots}
          life={lifeRead.life}
          mytSymbol={mytSymbol}
          underlyingSymbol={under}
          now={now}
          priceAssets={ended ? (closing?.assets ?? []) : state.priceAssets}
          pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
          priceReason={ended && !closing ? undefined : state.priceReason}
          note={alchemixNote({ state, deployment, lifeRead, ended, v2History })}
          menu={
            <DetailMenu
              pill={{ noun }}
              menu={{
                leading: () => (
                  <AlchemixHeadingMenuRows
                    position={position}
                    live={live}
                    life={lifeRead.life}
                    pagePath={v3PositionPath(deployment, lineKey, tokenId)}
                    identityText={identityText}
                    name={name}
                  />
                ),
                exports: {
                  ...positionExports({
                    title: identityText(),
                    status: ended ? "Closed" : "Open",
                    wallet: position.owner,
                    tl: state.tl,
                    csvFilename: `alchemix-${lineKey}-${tokenId}.csv`,
                    moved: alchemixMoved,
                    listed: (e) => alchemistListed(e, state),
                    told: (notes) => alchemistExportEvents(state.tl.sortedEvents, state.tl.eventNumberOf, state, notes),
                  }),
                  reading: livePending,
                },
              }}
              identityText={identityText}
              name={name}
            />
          }
        />
      }
      identityText={identityText}
      positionNotice={
        <AlchemixPositionNotice
          live={live}
          livePending={livePending}
          refusedReason={position.refusedReason}
          coords={state.coords}
        />
      }
    />
  );
}
