// A wallet's Lido stake (rails-ops ui-jobs 570), at `/ethereum/lido/<wallet>`
// and at each of its transfers' addresses: the shared position page
// (components/protocol/lido/position-page.tsx). A wallet holds one Lido stake,
// so the wallet page is the position page. rails-server's at-block route serves
// the stake and its withdrawal requests, its history route the transfers, the
// two read side by side (lib/api/fetch-lido.ts). An event past a capped list
// comes from the event route. `?fixture=<name>` reads all of them from a
// fixture where the gate allows it (lib/lido/history-fixture.ts).
//
// SERVER-ONLY: the reads use the bearer token.

import { cache } from "react";
import { notFound } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { PositionReadProvider } from "@/components/shared/position-read";
import { AimGate } from "@/components/shared/aim-gate";
import { UnansweredLine } from "@/components/shared/unanswered-line";
import { chainRead } from "@/lib/shared/position-read";
import { assetKey } from "@/lib/shared/asset-family";
import { isWallet } from "@/components/protocol/uniswap/uniswap-wallet-positions";
import LidoPositionView from "@/app/(app)/ethereum/lido/[wallet]/position-view";
import { fetchLidoHistory, fetchLidoHistoryEvent, fetchLidoStake } from "@/lib/api/fetch-lido";
import { fixtureEventAnswer, lidoHistoryFixturePath, readLidoHistoryFixture } from "@/lib/lido/history-fixture";
import {
  eventRowId,
  parseEventRowId,
  type LidoHistoryAnswer,
  type LidoHistoryEventAnswer,
  type LidoHistoryRow,
} from "@/lib/lido/history";
import { STETH, WSTETH } from "@/lib/lido/types";
import { STAKE_PAGE } from "@/lib/lido/words";
import { decodeEventId } from "@/lib/shared/page-metadata";
import { explorerHref } from "@/lib/shared/protocols";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

/** One read per request: the metadata and the page share it. */
const loadLidoStake = cache((wallet: string) => fetchLidoStake(wallet));

export type LidoEventLoad =
  | { kind: "missing" }
  | { kind: "unread" }
  | {
      kind: "ok";
      /** The list's rows, and the event's place among them; the event alone where the list does not hold it. */
      rows: LidoHistoryRow[];
      at: number;
      row: LidoHistoryRow;
      listed: boolean;
    };

/** The transfer an address names, once per request. An id not in that form, a
 *  404 and a route that is off are `missing`. */
export const loadLidoEvent = cache(
  async (rawWallet: string, rawId: string, fixtureName: string | undefined): Promise<LidoEventLoad> => {
    if (!isWallet(rawWallet)) return { kind: "missing" };
    const wallet = rawWallet.toLowerCase();
    const key = parseEventRowId(decodeEventId(rawId));
    if (!key) return { kind: "missing" };
    const file = lidoHistoryFixturePath(fixtureName, process.env, process.cwd());
    const fixture = file ? await readLidoHistoryFixture(file) : null;
    const list: LidoHistoryAnswer = fixture ? { kind: "ok", data: fixture.history } : await fetchLidoHistory(wallet);
    const rows = list.kind === "ok" ? list.data.rows : [];
    const id = eventRowId(key);
    const at = rows.findIndex((r) => eventRowId(r) === id);
    if (at >= 0) return { kind: "ok", rows, at, row: rows[at], listed: true };
    const answer: LidoHistoryEventAnswer = fixture
      ? fixtureEventAnswer(fixture, key)
      : await fetchLidoHistoryEvent(wallet, key);
    if (answer.kind === "missing" || answer.kind === "hidden") return { kind: "missing" };
    if (answer.kind !== "ok") return { kind: "unread" };
    return { kind: "ok", rows: [answer.data.row], at: 0, row: answer.data.row, listed: false };
  },
);

export async function LidoStakePage({
  wallet: raw,
  eventId,
  fixture: fixtureName,
}: {
  wallet: string;
  eventId?: string;
  fixture?: string;
}) {
  if (!isWallet(raw)) notFound();
  const wallet = raw.toLowerCase();
  const session = "lido";
  const fixtureFile = lidoHistoryFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readLidoHistoryFixture(fixtureFile) : null;
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(wallet, 1, { explorer: "lido", sample: fixture });
  const event = eventId ? loadLidoEvent(raw, eventId, fixtureName) : null;
  const [answer, history]: [Awaited<ReturnType<typeof loadLidoStake>>, LidoHistoryAnswer] = fixture
    ? [
        { kind: "ok", data: fixture.stake },
        { kind: "ok", data: fixture.history },
      ]
    : await Promise.all([loadLidoStake(wallet), fetchLidoHistory(wallet)]);
  const named = await event;
  if (named?.kind === "missing") notFound();
  if (answer.kind !== "ok")
    return (
      <div className="py-8">
        <DetailTopRow
          session={session}
          fallbackHref={explorerHref(1, session)}
          owner={{ wallet, position: {} }}
          showStamp={false}
        />
        <UnansweredLine
          ceiling={answer.kind === "ceiling"}
          className="mt-6 text-sm text-rb-500"
          data-position-unanswered=""
        >
          {STAKE_PAGE.unanswered}
        </UnansweredLine>
      </div>
    );
  const r = answer.data;
  // Focus (ui-jobs 557): the stake is in focus when stETH or wstETH is.
  return (
    <PageFixtureProvider value={fixture && fixtureName ? { name: fixtureName } : null}>
      <HolderFactsGate
        read={facts}
        found={!/^0*\.?0*$/.test(r.now.totalEth) || (history.kind === "ok" && history.data.rows.length > 0)}
      >
        <AimGate keys={[assetKey(1, STETH), assetKey(1, WSTETH)]} chain={1} what="This Lido stake">
          <PositionReadProvider key={wallet} read={chainRead(r.head.block, r.head.time)}>
            <div data-lido-stake-page={wallet}>
              <LidoPositionView
                key={wallet}
                r={r}
                history={history}
                fixture={fixture && fixtureName ? fixtureName : null}
                older={named?.kind === "ok" && !named.listed ? named.row : null}
              />
            </div>
          </PositionReadProvider>
        </AimGate>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
