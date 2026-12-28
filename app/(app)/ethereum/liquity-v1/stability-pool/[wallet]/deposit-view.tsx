"use client";

// A Liquity V1 Stability Pool deposit on the shared position page
// (components/protocol/liquity/v1-pool-position-page.tsx): its reads, its figures
// and its flows (lib/liquity-v1/sp-flow-timelines.ts).

import { useCallback, useMemo } from "react";
import { depositOverviewSlots, PoolOverview } from "@/components/protocol/liquity/v1-pool-first-view";
import { ethPriceAssets, LiquityV1PoolPositionPage } from "@/components/protocol/liquity/v1-pool-position-page";
import { LiquityV1DepositEventCard } from "@/components/protocol/liquity/v1-sp-event-card";
import { liquityV1DepositFlowsContent } from "@/components/protocol/liquity/v1-sp-flows-note";
import { spDepositSheet } from "@/components/protocol/liquity/v1-sp-sheet";
import { LiquityV1DepositSinceTouchRow } from "@/components/protocol/liquity/v1-sp-since-touch";
import { usePoolReads, type PoolReader } from "@/hooks/usePoolReads";
import { fetchLiquityV1DepositChain, type LiquityV1DepositChain } from "@/lib/api/fetch-liquity-v1-sp-chain";
import { depositLife } from "@/lib/liquity-v2/sp-life";
import { DEPOSIT_WORDS } from "@/lib/liquity-v1/pool-first-view-words";
import type { PoolPageFixture } from "@/lib/liquity-v1/pool-page-fixture";
import { liquityV1DepositEventPage } from "@/lib/liquity-v1/sp-explorer";
import { spDepositFlows, spDepositFlowsFromDays } from "@/lib/liquity-v1/sp-flow-timelines";
import { depositLifetime, depositNow, depositNowFromChain, priceUnits } from "@/lib/liquity-v1/sp-math";
import { liquityV1DepositHref, LIQUITY_V1_SP_PATH } from "@/lib/liquity-v1/sp-routes";
import { SP_FIRST_READ, SP_WHOLE_LIFE_READ, spMoved, spTimelineEvent } from "@/lib/liquity-v1/sp-timeline-events";
import { liquityV1SpSizeDims } from "@/lib/liquity-v1/sp-timeline-size";
import {
  readLiquityV1Sp,
  type LiquityV1DepositDay,
  type LiquityV1DepositDaysResponse,
  type LiquityV1DepositEventRow,
  type LiquityV1DepositRow,
  type LiquityV1DepositTimelineResponse,
} from "@/lib/sources/api/liquity-v1-sp";

// check:prov reads this.
const PROV_EXEMPT =
  "composition only: the overview, the timeline's cards and the flows panel each hold the receipts scope their figures draw in";

export default function DepositView({
  depositor,
  initial,
  nowSec,
  fixture = null,
}: {
  depositor: string;
  initial: LiquityV1DepositTimelineResponse | null;
  /** The page's clock, unix seconds: the server's, or the fixture's. */
  nowSec: number;
  fixture?: PoolPageFixture<"deposit"> | null;
}) {
  const reader = useMemo<
    PoolReader<LiquityV1DepositEventRow, LiquityV1DepositRow, LiquityV1DepositDay, LiquityV1DepositChain>
  >(
    () => ({
      timeline: (order, limit) =>
        readLiquityV1Sp<LiquityV1DepositTimelineResponse>("stability-pool/timeline", {
          wallet: depositor,
          order,
          limit: String(limit),
        }),
      days: () => readLiquityV1Sp<LiquityV1DepositDaysResponse>("stability-pool/flows/daily", { wallet: depositor }),
      head: () => fetchLiquityV1DepositChain(depositor),
    }),
    [depositor],
  );
  const reads = usePoolReads({ initial, fixture, firstRead: SP_FIRST_READ, wholeRead: SP_WHOLE_LIFE_READ, reader });
  const { row, open, chain, listed, whole, days, flowsReady } = reads;

  const lifetime = useMemo(() => (row ? depositLifetime(row) : null), [row]);
  // Laid over the index only where the two agree on the last event.
  const now = useMemo(() => (lifetime && chain && open ? depositNow(lifetime, chain) : null), [lifetime, chain, open]);
  const live = useMemo(() => (chain && open ? depositNowFromChain(chain) : null), [chain, open]);
  const rowById = useMemo(() => new Map(listed.map((r) => [r.event_key, r])), [listed]);
  const events = useMemo(() => listed.map(spTimelineEvent), [listed]);
  const size = useMemo(() => liquityV1SpSizeDims((e) => rowById.get(e.id)?.top_up_or_withdrawal), [rowById]);
  const flows = useMemo(() => {
    if (!flowsReady) return null;
    const o = { open, now, behind: live != null && now == null, nowSec };
    return whole ? spDepositFlows(whole, o) : days ? spDepositFlowsFromDays(days, o) : null;
  }, [flowsReady, whole, days, open, now, live, nowSec]);
  const flowsOver = useCallback(
    (rows: LiquityV1DepositEventRow[]) => spDepositFlows(rows, { open, now: null, nowSec }),
    [open, nowSec],
  );
  const after = useCallback(
    (id: string) => {
      const r = rowById.get(id);
      return r ? { raw: r.deposit_after, side: spDepositSheet(r).sides[0] } : null;
    },
    [rowById],
  );

  return (
    <LiquityV1PoolPositionPage
      wallet={depositor}
      noun="Deposit"
      path={liquityV1DepositHref(depositor)}
      listing={LIQUITY_V1_SP_PATH}
      storeKey="liquity-v1-sp"
      words={DEPOSIT_WORDS}
      reads={reads}
      events={events}
      eventOf={spTimelineEvent}
      moved={spMoved}
      size={size}
      flows={flows}
      flowsOver={flowsOver}
      after={after}
      learnMore={liquityV1DepositFlowsContent()}
      overview={(menu) =>
        row &&
        lifetime && (
          <PoolOverview
            slots={depositOverviewSlots({
              row,
              lifetime,
              live,
              now,
              pending: reads.chainPending,
              pool:
                chain?.totalDepositsRaw != null
                  ? { totalRaw: BigInt(chain.totalDepositsRaw), block: chain.blockNumber }
                  : null,
              life: depositLife(listed),
              readBlock: open && chain ? chain.blockNumber : reads.servedThru != null ? Number(reads.servedThru) : null,
              readAt: open && chain ? chain.blockTimestamp : undefined,
              priceAssets: open ? ethPriceAssets(chain) : [],
              menu,
            })}
          />
        )
      }
      liveWindow={
        now && lifetime && chain && row
          ? () => (
              <LiquityV1DepositSinceTouchRow
                recorded={lifetime.recorded}
                burned={now.pendingLoss}
                now={now.now}
                eth={now.pendingEth}
                lqty={now.pendingLqty}
                price={priceUnits(chain.priceRaw)}
                priceStale={chain.priceStale}
                fromBlock={Number(row.last_block)}
                fromAt={Number(row.last_timestamp)}
                toAt={chain.blockTimestamp}
                headBlock={chain.blockNumber}
                sinceOpen={reads.total === 1}
              />
            )
          : undefined
      }
      eventPage={(slot) => liquityV1DepositEventPage({ ...slot, depositor, row: rowById.get(slot.event.id) })}
      renderCard={(event, meta) => {
        const r = rowById.get(event.id);
        return r ? <LiquityV1DepositEventCard row={r} isLast={meta.isLast} eventNumber={meta.eventNumber} /> : null;
      }}
    />
  );
}
