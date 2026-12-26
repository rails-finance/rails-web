"use client";

// The CoW trade page's client half (ui-jobs 988): the wallet heading, then
// the trade card in its page mode with the shared side column
// (components/shared/event-page-aside.tsx, the contract from lib/cow/explorer.ts).
// The card's opened notes read the settlement: its surplus and fee lines and
// the settlement panel with the transaction's other trades. Copy for an LLM
// copies the page's `.md` route, and falls back to the card's build.

import { useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { EventDateContext } from "@/components/shared/event-time";
import { EventShareProvider } from "@/components/shared/event-share-context";
import { EventMarkdownContext, EventPageContext } from "@/components/shared/event-page-aside";
import { EventPageTitle } from "@/components/shared/event-page-aside";
import { IndexNotice } from "@/components/shared/index-notice";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import { CowFixtureNote } from "@/components/protocol/cow/cow-fixture-note";
import { CowTradeCard } from "@/components/protocol/cow/cow-trade-card";
import { cowExplorer } from "@/lib/cow/explorer";
import { cowTradeEventPath } from "@/lib/cow/landing";
import { cowTradeMarkdown } from "@/lib/cow/event-markdown";
import { COW_TERMS } from "@/lib/cow/terms";
import type { CowTradeRead } from "@/lib/cow/event-page";
import type { CowSettlement } from "@/lib/cow/settlement";
import { CowSettlementFixtureContext } from "@/components/protocol/cow/cow-settlement-panel";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the trade card and its side column, which hold the receipts scopes";

export default function CowTradeEventView({
  wallet,
  tradeId,
  read,
  settlement = null,
}: {
  wallet: string;
  tradeId: string;
  read: Exclude<CowTradeRead, { kind: "missing" }>;
  /** A fixture page's settlement; null where the card reads it. */
  settlement?: CowSettlement | null;
}) {
  const found = read.kind === "found" ? read : null;
  const contract = useMemo(
    () =>
      found
        ? cowExplorer.eventPage({ wallet, trade: found.trade, sell: found.sell, buy: found.buy, place: found.place })
        : null,
    [found, wallet],
  );
  return (
    <>
      <div className="py-8 space-y-6" data-anatomy="P4">
        <DetailTopRow
          session="cow"
          wallet={wallet}
          owner={{ wallet, position: null }}
          assets={[]}
          pricesSubject={COW_TERMS.pricesSubject}
          tools={false}
        />
        {settlement && <CowFixtureNote />}
        {found && contract ? (
          <EventDateContext.Provider
            value={`${shortDate(found.trade.timestamp)} ${shortDateYear(found.trade.timestamp)}`}
          >
            <EventShareProvider href={cowTradeEventPath(wallet, tradeId)}>
              <EventMarkdownContext.Provider
                value={() =>
                  cowTradeMarkdown({
                    wallet,
                    trade: found.trade,
                    label: (a) => (a === found.buy.address ? found.buy : found.sell),
                    block: found.asOf.block,
                    settlement: null,
                    origin: window.location.origin,
                  })
                }
              >
                <EventPageContext.Provider
                  value={{
                    timestamp: found.trade.timestamp,
                    contract,
                    title: contract.title === "head" ? null : <EventPageTitle title={contract.title} />,
                  }}
                >
                  <div id={`event-${found.trade.id}`} data-event-id={found.trade.id} className="rounded-xl">
                    <CowSettlementFixtureContext.Provider value={settlement}>
                      <CowTradeCard trade={found.trade} sell={found.sell} buy={found.buy} isLast />
                    </CowSettlementFixtureContext.Provider>
                  </div>
                </EventPageContext.Provider>
              </EventMarkdownContext.Provider>
            </EventShareProvider>
          </EventDateContext.Provider>
        ) : (
          <div data-cow-read-failed={read.kind === "failed" ? read.status : ""}>
            <IndexNotice />
          </div>
        )}
      </div>
      <ProvInspectorLayer />
    </>
  );
}
