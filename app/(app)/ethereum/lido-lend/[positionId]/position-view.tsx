"use client";

// A Lido Lend position: the index's balances, merged over the sides the
// account holds in the market, and the head read (/api/chain/lido-lend/position,
// lib/lido-lend/head.ts) for the LTV, the liquidation price, the controller's
// collateral split, the settlement queue and the oracle's price. The page's
// parts are drawn by components/protocol/lido-lend/position-page.tsx.

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { lidoLendClosingPrices } from "@/lib/lido-lend/closing-prices";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { lidoLendTrail } from "@/components/protocol/lido-lend/lido-lend-trail";
import { LidoLendFirstView, LidoLendHeadingMenuRows } from "@/components/protocol/lido-lend/lido-lend-first-view";
import { LidoLendPositionNotice } from "@/components/protocol/lido-lend/lido-lend-position-notice";
import { LidoLendPositionPage } from "@/components/protocol/lido-lend/position-page";
import { DetailMenu } from "@/components/shared/position-card";
import { LidoLendPricesContext, type LidoLendFixturePrices } from "@/lib/lido-lend/use-at-block";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { heldSentence } from "@/lib/shared/csv-cover";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { LidoLendEvent } from "@/components/protocol/lido-lend/lido-lend-event-card";
import { LidoLendFixtureNote } from "@/components/protocol/lido-lend/lido-lend-fixture-note";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { isLidoLendEvent } from "@/lib/shared/types/event-shape";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { lidoLendPositionHref } from "@/lib/lido-lend/deployment";
import { fetchLidoLendHead } from "@/lib/api/fetch-lido-lend-head";
import type { LidoLendHeadResponse } from "@/lib/lido-lend/head";
import { lidoLendLiveSummary } from "@/lib/lido-lend/live-view";
import { headOraclePriceProv } from "@/lib/lido-lend/provenance";
import { lidoLendExports } from "@/components/protocol/lido-lend/lido-lend-export-menu";
import { tellLidoLendEvent } from "@/lib/lido-lend/export-events";
import { readExportPage } from "@/lib/shared/export-page";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import type { LidoLendPositionPage as LidoLendPageData } from "@/lib/lido-lend/page-data";
import { useLidoLendFlows } from "@/hooks/useLidoLendFlows";
import { lidoLendVaultSupply, type LidoLendFlowRow } from "@/lib/lido-lend/flows";
import { lidoLendAgainstHolding } from "@/lib/lido-lend/against-holding";
import { decodeEventId } from "@/lib/shared/page-metadata";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its figures render inside the overview, the notice, the pane and the timeline's cards, which hold the receipts scopes";

export default function LidoLendPositionView({
  data,
  fixtureLive,
  fixturePrices,
}: {
  data: LidoLendPageData;
  /** A page fixture's head read (`?fixture=`), in place of the client's; null
   *  where the fixture has none. */
  fixtureLive?: LidoLendHeadResponse | null;
  /** The same fixture's oracle prices by block. */
  fixturePrices?: LidoLendFixturePrices;
}) {
  const { market, account, position: served, timeline } = data;
  const events = useMemo(() => (timeline?.events ?? []).filter(isLidoLendEvent) as LidoLendEvent[], [timeline]);
  const total = timeline?.totalEvents ?? events.length;
  const cut = timeline?.cut ?? null;
  const cutNote = (rows: BaseActivityEvent[]) =>
    `${heldSentence(rows, total)} ${cut === "newer" ? "Later" : "Earlier"} events are left out.`;
  const tl = useTimelineEvents(events, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `lido-lend-${market.id}-${account}`,
    protocolKey: "lido-lend",
    olderCount: cut === "older" ? Math.max(0, total - events.length) : 0,
  });
  // The head read, off the critical render path.
  const [live, setLive] = useState<LidoLendHeadResponse | null>(fixtureLive ?? null);
  const fixtured = fixtureLive !== undefined;
  const [liveFailed, setLiveFailed] = useState(fixtureLive === null);
  // A holding the head read finds before the index lists its events.
  const position = useMemo(() => served && lidoLendLiveSummary(served, live), [served, live]);
  const open = position?.status === "open";
  // A `?at=` link to an activation step attached to its core action
  // (lib/lido-lend/same-tx.ts) lands on that action: the address is rewritten
  // before the timeline reads it, which it does in a passive effect.
  const attached = timeline?.attached;
  useLayoutEffect(() => {
    if (!attached) return;
    const url = new URL(window.location.href);
    const at = url.searchParams.get("at");
    const core = at ? attached[decodeEventId(at)] : undefined;
    if (!core) return;
    url.searchParams.set("at", core);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [attached]);

  useEffect(() => {
    if (!served || fixtured) return;
    let cancelled = false;
    fetchLidoLendHead({ market: market.id, user: account })
      .then((r) => !cancelled && setLive(r))
      .catch(() => !cancelled && setLiveFailed(true));
    return () => {
      cancelled = true;
    };
  }, [served, market.id, account, fixtured]);

  // The heading's stamp names the head read's block once it lands.
  useReportPositionRead(
    live && !live.fixture
      ? readOfHeadAnswer({ blockNumber: live.market.blockNumber, timestamp: live.market.timestamp })
      : null,
  );

  // Lifetime flows over the whole history; a window draws none.
  const flowRows = useMemo<LidoLendFlowRow[] | null>(
    () =>
      events.length < total
        ? null
        : events.map((e) => ({
            id: e.id,
            ts: e.timestamp,
            block: e.blockNumber,
            tx: e.txHash,
            owner: account,
            row: e.context.data,
          })),
    [events, total, account],
  );
  const vaultSupply = useMemo(() => (position ? lidoLendVaultSupply(position) : undefined), [position]);
  const flows = useLidoLendFlows({
    wholeRows: flowRows,
    market,
    open,
    live: live?.user === account ? live : null,
    vaultSupply,
    liveFailed,
    fixture: fixturePrices,
  });

  // Against holding, in WETH at today's oracle price (lib/lido-lend/against-holding.ts).
  const holding = useMemo(() => {
    const h = live?.user === account ? live : null;
    return lidoLendAgainstHolding({
      rows: flowRows ? flowRows.map((f) => f.row) : null,
      market,
      head: h
        ? { block: h.market.blockNumber, timestamp: h.market.timestamp, price: h.market.oraclePrice, pos: h.position }
        : null,
      index: {
        collateralRaw: position?.borrow?.collateral.raw ?? null,
        borrowShares: position?.borrow?.borrowShares ?? null,
        supplyShares: position?.lend?.supplyShares ?? null,
      },
      indexed: position ?? null,
    });
  }, [flowRows, market, live, account, position]);

  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    const C = market.collateral;
    const L = market.loan;
    const price = live && live.market.oraclePrice > 0 ? live.market.oraclePrice : null;
    if (!live || price == null) return [];
    return [
      {
        symbol: C.symbol,
        address: C.address,
        price,
        unit: L.symbol,
        label: `${C.symbol} in ${L.symbol} (the market's oracle)`,
        info: headOraclePriceProv(market, live.market.blockNumber, live.market.priceRaw),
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
        cut,
        page: () => readExportPage(tl, tellLidoLendEvent),
        csvFilename: `lido-lend-${account.slice(0, 10)}-activity.csv`,
        ...(cut
          ? {
              history: { totalEvents: total, firstTimestamp: null, folderMembers: 0 },
              csvNote: cutNote,
              scopeNote: cutNote(events),
            }
          : {}),
      })
    : null;

  const noun = POSITION_NOUN["lido-lend"];
  const named = { noun, id: account, market: market.label };
  const identityText = () => positionTitle("Lido Lend", named);
  const name = positionName(named).text;
  const read = liveFailed ? undefined : live;
  const closed = position != null && !open;
  const closing = closed ? lidoLendClosingPrices(flowRows, market) : undefined;
  return (
    <LidoLendPricesContext value={fixturePrices ?? null}>
      <LidoLendPositionPage
        copies={{ off: "No Copy for LLM is built for this family's events yet.", standard: "S140" }}
        liveOut={live == null && !liveFailed}
        marketId={market.id}
        account={account}
        open={open}
        tl={tl}
        flows={flows}
        rows={flowRows}
        againstHolding={holding ?? undefined}
        heading={
          <>
            {data.fixtures && <LidoLendFixtureNote />}
            <DetailTopRow
              session="lido-lend"
              wallet={account}
              owner={{ wallet: account, trail: lidoLendTrail(account), position: named }}
              assets={stripAssets}
              priceReason={ORACLE_USD_REASON["lido-lend"]}
              closed={closed}
              closing={closing}
              tools={false}
              showPrices={false}
              showStamp={false}
            />
          </>
        }
        overview={
          served && (
            <LidoLendFirstView
              p={served}
              live={read}
              rows={flowRows}
              priceAssets={closed ? (closing?.assets ?? []) : stripAssets}
              pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
              menu={
                <DetailMenu
                  pill={{ noun }}
                  menu={{
                    leading: () => (
                      <LidoLendHeadingMenuRows
                        p={served}
                        live={read}
                        rows={flowRows}
                        noun={noun}
                        wallet={account}
                        pagePath={lidoLendPositionHref(market.id, account)}
                        identityText={identityText}
                        name={name}
                      />
                    ),
                    exports: exports ?? undefined,
                  }}
                  identityText={identityText}
                  name={name}
                />
              }
            />
          )
        }
        positionNotice={position && <LidoLendPositionNotice p={position} live={read} />}
      />
    </LidoLendPricesContext>
  );
}
