// A wallet's Lido stake (rails-ops ui-jobs 570), at `/ethereum/lido/<wallet>`:
// the stake card, the 30-day readout under it, the wallet's withdrawal
// requests, then its history. A wallet holds one Lido stake, so the wallet page
// is the position page. One read of rails-server's at-block route
// (lib/api/fetch-lido.ts) serves the first three, the history route the last,
// the two read side by side. The layout is Balancer's pool-share page.
// `?fixture=<name>` reads both from a fixture where the gate allows it
// (lib/lido/history-fixture.ts).
//
// SERVER-ONLY: the read uses the bearer token.

import { cache } from "react";
import { notFound } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { HistoryTitleRow } from "@/components/shared/history-tag";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { AimGate } from "@/components/shared/aim-gate";
import { UnansweredLine } from "@/components/shared/unanswered-line";
import { assetKey } from "@/lib/shared/asset-family";
import { isWallet } from "@/components/protocol/uniswap/uniswap-wallet-positions";
import { LidoStakeCard } from "@/components/protocol/lido/lido-stake-card";
import { LidoReadout } from "@/components/protocol/lido/lido-readout";
import { LidoRequests } from "@/components/protocol/lido/lido-requests";
import { LidoHistory } from "@/components/protocol/lido/lido-history";
import { fetchLidoHistory, fetchLidoStake } from "@/lib/api/fetch-lido";
import { lidoHistoryFixturePath, readLidoHistoryFixture } from "@/lib/lido/history-fixture";
import type { LidoHistoryAnswer } from "@/lib/lido/history";
import { STETH, WSTETH } from "@/lib/lido/types";
import { HISTORY, STAKE_PAGE } from "@/lib/lido/words";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { explorerHref } from "@/lib/shared/protocols";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

/** One read per request: the metadata and the page share it. */
export const loadLidoStake = cache((wallet: string) => fetchLidoStake(wallet));

export async function LidoStakePage({ wallet: raw, fixture: fixtureName }: { wallet: string; fixture?: string }) {
  if (!isWallet(raw)) notFound();
  const wallet = raw.toLowerCase();
  const session = "lido";
  const home = explorerHref(1, session);
  const fixtureFile = lidoHistoryFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readLidoHistoryFixture(fixtureFile) : null;
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(wallet, 1, { explorer: "lido", sample: fixture });
  const [answer, history]: [Awaited<ReturnType<typeof loadLidoStake>>, LidoHistoryAnswer] = fixture
    ? [
        { kind: "ok", data: fixture.stake },
        { kind: "ok", data: fixture.history },
      ]
    : await Promise.all([loadLidoStake(wallet), fetchLidoHistory(wallet)]);
  if (answer.kind !== "ok")
    return (
      <div className="py-8">
        <DetailTopRow session={session} fallbackHref={home} showStamp={false} />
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
          <div className="min-h-screen">
            <div className="py-8" data-lido-stake-page={wallet}>
              <header className="mb-5" data-skel-section="page-header">
                <DetailTopRow
                  session={session}
                  fallbackHref={home}
                  showStamp={false}
                  priceReason={ORACLE_USD_REASON[session]}
                  owner={{ wallet, filterProtocol: null }}
                  tools={false}
                />
                <HistoryTitleRow id={session}>
                  <h2 className="text-lg font-semibold text-foreground" data-lido-stake={r.wallet.toLowerCase()}>
                    {STAKE_PAGE.heading}
                  </h2>
                </HistoryTitleRow>
                <p className="text-xs text-rb-500">{STAKE_PAGE.sub}</p>
              </header>
              {fixture && (
                <p
                  className="mb-5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
                  role="note"
                  data-anatomy="U13.4"
                  data-lido-fixture=""
                >
                  {HISTORY.fixture}
                </p>
              )}
              <div className="flex flex-col gap-6">
                <LidoStakeCard r={r} />
                <LidoReadout r={r} />
                <LidoRequests r={r} />
                <LidoHistory wallet={wallet} answer={history} fixture={fixture ? fixtureName : null} />
              </div>
            </div>
            <ProvInspectorLayer />
          </div>
        </AimGate>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
