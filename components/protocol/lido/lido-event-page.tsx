// One stETH or wstETH transfer of a Lido wallet, at
// /ethereum/lido/<wallet>/event/<token>-<block>-<txIndex>-<logIndex>: the
// event page, on Sky Savings' shell (the card in page mode beside the shared
// column, lib/lido/explorer.ts). The row comes from rails-server's
// /api/lido/history/event, which finds it older than the list's newest too;
// the list read beside it places it among its neighbours where it is there.
// An id not in that form, a 404, and a route that is off or not configured
// draw the not-found page; a history still being indexed or an index that did
// not answer draw the list's lines. `?fixture=<name>` reads the fixture
// (lib/lido/history-fixture.ts).
//
// SERVER-ONLY: the reads use the bearer token.

import { cache } from "react";
import { notFound } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { IndexNotice } from "@/components/shared/index-notice";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { decodeEventId } from "@/lib/shared/page-metadata";
import { isWallet } from "@/components/protocol/uniswap/uniswap-wallet-positions";
import { LidoHistoryRows } from "@/components/protocol/lido/lido-history";
import { fetchLidoHistory, fetchLidoHistoryEvent } from "@/lib/api/fetch-lido";
import { fixtureEventAnswer, lidoHistoryFixturePath, readLidoHistoryFixture } from "@/lib/lido/history-fixture";
import {
  eventRowId,
  parseEventRowId,
  type LidoHistoryAnswer,
  type LidoHistoryEventAnswer,
  type LidoHistoryRead,
} from "@/lib/lido/history";
import type { LidoEventPlace } from "@/lib/lido/explorer";
import { STETH, WSTETH } from "@/lib/lido/types";
import { HISTORY } from "@/lib/lido/words";
import { explorerHref } from "@/lib/shared/protocols";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

export type LidoEventLoad =
  | { kind: "missing" }
  | { kind: "incomplete"; wallet: string; fixture: boolean }
  | { kind: "unavailable"; wallet: string; fixture: boolean }
  | { kind: "ok"; wallet: string; fixture: boolean; read: LidoHistoryRead; place: LidoEventPlace; id: string };

/** The event's reads, once per request: the metadata and the page share them. */
export const loadLidoEvent = cache(
  async (rawWallet: string, rawId: string, fixtureName: string | undefined): Promise<LidoEventLoad> => {
    if (!isWallet(rawWallet)) return { kind: "missing" };
    const wallet = rawWallet.toLowerCase();
    const key = parseEventRowId(decodeEventId(rawId));
    if (!key) return { kind: "missing" };
    const file = lidoHistoryFixturePath(fixtureName, process.env, process.cwd());
    const fixture = file ? await readLidoHistoryFixture(file) : null;
    const [list, answer]: [LidoHistoryAnswer, LidoHistoryEventAnswer] = fixture
      ? [{ kind: "ok", data: fixture.history }, fixtureEventAnswer(fixture, key)]
      : await Promise.all([fetchLidoHistory(wallet), fetchLidoHistoryEvent(wallet, key)]);
    if (answer.kind === "missing" || answer.kind === "hidden") return { kind: "missing" };
    if (answer.kind === "incomplete") return { kind: "incomplete", wallet, fixture: fixture != null };
    if (answer.kind === "unavailable") return { kind: "unavailable", wallet, fixture: fixture != null };
    const { row, chainId, owner, checkpoint } = answer.data;
    const id = eventRowId(row);
    const inList = list.kind === "ok" && list.data.rows.some((r) => eventRowId(r) === id);
    return inList && list.kind === "ok"
      ? {
          kind: "ok",
          wallet,
          fixture: fixture != null,
          read: list.data,
          place: list.data.truncated ? "unnumbered" : "numbered",
          id,
        }
      : {
          kind: "ok",
          wallet,
          fixture: fixture != null,
          read: { chainId, owner, checkpoint, rows: [row], truncated: false },
          place: "unplaced",
          id,
        };
  },
);

export async function LidoEventPage({
  wallet: raw,
  eventId,
  fixture: fixtureName,
}: {
  wallet: string;
  eventId: string;
  fixture?: string;
}) {
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(raw, 1, { explorer: "lido", sample: fixtureName });
  const load = await loadLidoEvent(raw, eventId, fixtureName);
  if (load.kind === "missing") notFound();
  const session = "lido";
  const home = explorerHref(1, session);
  return (
    <PageFixtureProvider value={load.fixture && fixtureName ? { name: fixtureName } : null}>
      <HolderFactsGate read={facts} found={load.kind === "ok"}>
        <AimGate keys={[assetKey(1, STETH), assetKey(1, WSTETH)]} chain={1} what="This Lido transfer">
          <div className="min-h-screen">
            <div className="py-8" data-lido-event-page={load.wallet}>
              <DetailTopRow
                session={session}
                fallbackHref={home}
                showStamp={false}
                priceReason={ORACLE_USD_REASON[session]}
                owner={{ wallet: load.wallet, filterProtocol: null, position: {} }}
                tools={false}
              />
              {load.fixture && (
                <p
                  className="mt-5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
                  role="note"
                  data-anatomy="U13.4"
                  data-lido-fixture=""
                >
                  {HISTORY.fixture}
                </p>
              )}
              <div className="mt-6" data-anatomy="U14" data-lido-event-state={load.kind}>
                {load.kind === "incomplete" ? (
                  <p className="text-sm text-rb-500" data-lido-history-incomplete="">
                    {HISTORY.incomplete}
                  </p>
                ) : load.kind === "unavailable" ? (
                  <IndexNotice className="text-sm text-rb-500" />
                ) : (
                  <LidoHistoryRows
                    wallet={load.wallet}
                    read={load.read}
                    fixture={load.fixture ? fixtureName : null}
                    place={load.place}
                  />
                )}
              </div>
            </div>
            <ProvInspectorLayer />
          </div>
        </AimGate>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
