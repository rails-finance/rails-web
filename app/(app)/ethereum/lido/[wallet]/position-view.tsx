"use client";

// A Lido stake's page: its heading, its overview, its chart and its transfers,
// from the two reads the server made (lido-stake-page.tsx).

import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { DetailMenu } from "@/components/shared/position-card";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { LidoFirstView } from "@/components/protocol/lido/lido-first-view";
import { useLidoTimeline } from "@/components/protocol/lido/lido-history";
import type { LidoEarned } from "@/components/protocol/lido/lido-stake-card";
import { LidoPositionPage } from "@/components/protocol/lido/position-page";
import { useLidoReadAfter } from "@/components/protocol/lido/read-after";
import { lidoWalletHref } from "@/lib/lido/explorer";
import { lidoFlowTimeline, movesStake } from "@/lib/lido/flows";
import {
  eventRowId,
  lidoMoved,
  transferKinds,
  weiNumber,
  type LidoHistoryAnswer,
  type LidoHistoryRow,
} from "@/lib/lido/history";
import { lineProv } from "@/lib/lido/provenance";
import { lidoStake } from "@/lib/lido/stake";
import { lidoLifetime, lidoStakes } from "@/lib/lido/stake-after";
import { lifetimeEarnedProv } from "@/lib/lido/stake-provenance";
import type { LidoStakeRead } from "@/lib/lido/types";
import { CARD_WORDS, FLOWS, HISTORY } from "@/lib/lido/words";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { positionExports } from "@/lib/shared/position-exports";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT =
  "composition only: the overview, the timeline's cards and the flows panel each hold the receipts scope their figures draw in";

const NO_ROWS: LidoHistoryRow[] = [];

export default function LidoPositionView({
  r,
  history,
  fixture,
  older,
}: {
  r: LidoStakeRead;
  history: LidoHistoryAnswer;
  fixture: string | null;
  /** The event the address names, where a capped list does not hold it. */
  older: LidoHistoryRow | null;
}) {
  const router = useRouter();
  const read = history.kind === "ok" ? history.data : null;
  const rows = read?.rows ?? NO_ROWS;
  const stakes = useMemo(() => (read ? lidoStakes(read, r) : null), [read, r]);
  const kinds = useMemo(() => transferKinds(rows), [rows]);

  const earned = useMemo<LidoEarned | null>(() => {
    const life = read && stakes && lidoLifetime(read, stakes, r, (i) => movesStake(kinds[i]));
    if (life)
      return {
        eth: weiNumber(life.earned.toString()),
        since: life.since,
        asOf: life.asOf,
        behind: stakes.apart === "behind",
        info: lifetimeEarnedProv(life, r, read.rows[0]),
      };
    const s = lidoStake(r);
    return s.earned != null && s.then.shares > 0
      ? { eth: s.earned, since: null, asOf: null, info: lineProv("earned", { s, r }) }
      : null;
  }, [read, stakes, r, kinds]);

  const input = useMemo(
    () => (read && stakes ? { read, stakes, kinds, ids: rows.map(eventRowId), r } : null),
    [read, stakes, kinds, rows, r],
  );
  const flowTimeline = useMemo(() => input && lidoFlowTimeline(input), [input]);
  const over = useCallback((only: ReadonlySet<string>) => input && lidoFlowTimeline(input, only), [input]);
  const after = useLidoReadAfter(rows, stakes, flowTimeline?.unit);

  const timeline = useLidoTimeline({ wallet: r.wallet.toLowerCase(), read, fixture, stakes, older });

  const wallet = r.wallet.toLowerCase();
  const noun = POSITION_NOUN.lido;
  const identityText = () => positionTitle("Lido", { noun, id: wallet });
  const name = positionName({ noun, id: wallet }).text;
  const open = BigInt(r.now.totalEth) > BigInt(0);
  // The older event an address names stands under a capped list, unnumbered
  // and past the gap, so the exports leave it out.
  const listed = useMemo(() => new Map(rows.map((row) => [eventRowId(row), row])), [rows]);
  const { tl } = timeline;
  const exports = positionExports({
    title: identityText(),
    status: open ? CARD_WORDS.open : CARD_WORDS.closed,
    wallet,
    tl: older ? { ...tl, sortedEvents: tl.sortedEvents.filter((e) => listed.has(e.id)) } : tl,
    csvFilename: `lido-${wallet}.csv`,
    moved: (e) => lidoMoved(listed.get(e.id)!),
    uncounted: read?.truncated ? "older" : null,
    historyNotRead:
      history.kind === "ok"
        ? null
        : history.kind === "unavailable"
          ? HISTORY.notRead
          : history.kind === "incomplete"
            ? HISTORY.incomplete
            : HISTORY.hidden,
  });
  return (
    <LidoPositionPage
      r={r}
      sample={fixture === "sample"}
      heading={
        <DetailTopRow
          session="lido"
          wallet={wallet}
          owner={{ wallet, position: {} }}
          priceReason={ORACLE_USD_REASON.lido}
          tools={false}
          showPrices={false}
          showStamp={false}
        />
      }
      overview={
        <LidoFirstView
          r={r}
          earned={earned}
          transfers={
            read && rows.length > 0 ? { count: rows.length, capped: read.truncated, last: rows[0].time } : null
          }
          menu={
            <DetailMenu
              pill={{ noun }}
              menu={{
                leading: () => (
                  <FirstViewMenuRows
                    noun={noun}
                    status={
                      open
                        ? { key: "open", word: CARD_WORDS.open, tone: "live" }
                        : { key: "closed", word: CARD_WORDS.closed, tone: "muted" }
                    }
                    wallet={wallet}
                    id={null}
                    pagePath={lidoWalletHref(wallet)}
                    identityText={identityText}
                    name={name}
                  />
                ),
                exports,
              }}
              identityText={identityText}
              name={name}
            />
          }
        />
      }
      flows={
        read && rows.length > 0
          ? {
              read: flowTimeline ? "done" : "failed",
              timeline: flowTimeline,
              over,
              after,
              ...(flowTimeline
                ? {}
                : { unread: read.truncated ? FLOWS.unmetCapped : FLOWS.unmet, noReload: read.truncated }),
            }
          : null
      }
      timeline={{
        ...timeline,
        closed: !open,
        ...(history.kind === "unavailable" ? { retryHistory: () => router.refresh() } : {}),
        emptyLabel:
          history.kind === "incomplete"
            ? HISTORY.incomplete
            : history.kind === "hidden"
              ? HISTORY.hidden
              : HISTORY.empty,
      }}
    />
  );
}
