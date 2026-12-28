"use client";

// A Liquity V1 LQTY stake on the shared position page
// (components/protocol/liquity/v1-pool-position-page.tsx): its reads, its figures
// and its flows (lib/liquity-v1/staking-flow-timelines.ts).

import { useCallback, useMemo } from "react";
import { stakeOverviewSlots, PoolOverview } from "@/components/protocol/liquity/v1-pool-first-view";
import { ethPriceAssets, LiquityV1PoolPositionPage } from "@/components/protocol/liquity/v1-pool-position-page";
import { LiquityV1StakeEventCard } from "@/components/protocol/liquity/v1-staking-event-card";
import { liquityV1StakeFlowsContent } from "@/components/protocol/liquity/v1-staking-flows-note";
import { stStakeSheet } from "@/components/protocol/liquity/v1-staking-sheet";
import { LiquityV1StakeSinceTouchRow } from "@/components/protocol/liquity/v1-staking-since-touch";
import { usePoolReads, type PoolReader } from "@/hooks/usePoolReads";
import { fetchLiquityV1StakeChain, type LiquityV1StakeChain } from "@/lib/api/fetch-liquity-v1-staking-chain";
import { depositLife } from "@/lib/liquity-v2/sp-life";
import { STAKE_WORDS } from "@/lib/liquity-v1/pool-first-view-words";
import type { PoolPageFixture } from "@/lib/liquity-v1/pool-page-fixture";
import { liquityV1StakeEventPage } from "@/lib/liquity-v1/staking-explorer";
import { stStakeFlows, stStakeFlowsFromDays } from "@/lib/liquity-v1/staking-flow-timelines";
import { stakeLifetime, stakeNow, stakeNowFromChain } from "@/lib/liquity-v1/staking-math";
import { liquityV1StakeHref, LIQUITY_V1_STAKING_PATH } from "@/lib/liquity-v1/staking-routes";
import { ST_FIRST_READ, ST_WHOLE_LIFE_READ, stMoved, stTimelineEvent } from "@/lib/liquity-v1/staking-timeline-events";
import { liquityV1StakeSizeDims } from "@/lib/liquity-v1/staking-timeline-size";
import {
  readLiquityV1Staking,
  type LiquityV1StakeDay,
  type LiquityV1StakeDaysResponse,
  type LiquityV1StakeEventRow,
  type LiquityV1StakeRow,
  type LiquityV1StakeTimelineResponse,
} from "@/lib/sources/api/liquity-v1-staking";

// check:prov reads this.
const PROV_EXEMPT =
  "composition only: the overview, the timeline's cards and the flows panel each hold the receipts scope their figures draw in";

export default function StakeView({
  staker,
  initial,
  nowSec,
  fixture = null,
}: {
  staker: string;
  initial: LiquityV1StakeTimelineResponse | null;
  /** The page's clock, unix seconds: the server's, or the fixture's. */
  nowSec: number;
  fixture?: PoolPageFixture<"stake"> | null;
}) {
  const reader = useMemo<PoolReader<LiquityV1StakeEventRow, LiquityV1StakeRow, LiquityV1StakeDay, LiquityV1StakeChain>>(
    () => ({
      timeline: (order, limit) =>
        readLiquityV1Staking<LiquityV1StakeTimelineResponse>("staking/timeline", {
          wallet: staker,
          order,
          limit: String(limit),
        }),
      days: () => readLiquityV1Staking<LiquityV1StakeDaysResponse>("staking/flows/daily", { wallet: staker }),
      head: () => fetchLiquityV1StakeChain(staker),
    }),
    [staker],
  );
  const reads = usePoolReads({ initial, fixture, firstRead: ST_FIRST_READ, wholeRead: ST_WHOLE_LIFE_READ, reader });
  const { row, open, chain, listed, whole, days, flowsReady } = reads;

  const lifetime = useMemo(() => (row ? stakeLifetime(row) : null), [row]);
  // Laid over the index only where the two agree on the last event.
  const now = useMemo(() => (lifetime && chain && open ? stakeNow(lifetime, chain) : null), [lifetime, chain, open]);
  const live = useMemo(() => (chain && open ? stakeNowFromChain(chain) : null), [chain, open]);
  const rowById = useMemo(() => new Map(listed.map((r) => [r.event_key, r])), [listed]);
  const events = useMemo(() => listed.map(stTimelineEvent), [listed]);
  const size = useMemo(() => liquityV1StakeSizeDims((e) => rowById.get(e.id)?.stake_change), [rowById]);
  const flows = useMemo(() => {
    if (!flowsReady) return null;
    const o = { open, now, behind: live != null && now == null, nowSec };
    return whole ? stStakeFlows(whole, o) : days ? stStakeFlowsFromDays(days, o) : null;
  }, [flowsReady, whole, days, open, now, live, nowSec]);
  const flowsOver = useCallback(
    (rows: LiquityV1StakeEventRow[]) => stStakeFlows(rows, { open, now: null, nowSec }),
    [open, nowSec],
  );
  const after = useCallback(
    (id: string) => {
      const r = rowById.get(id);
      return r ? { raw: r.stake_after, side: stStakeSheet(r).sides[0] } : null;
    },
    [rowById],
  );

  return (
    <LiquityV1PoolPositionPage
      wallet={staker}
      noun="LQTY stake"
      path={liquityV1StakeHref(staker)}
      listing={LIQUITY_V1_STAKING_PATH}
      storeKey="liquity-v1-st"
      words={STAKE_WORDS}
      reads={reads}
      events={events}
      eventOf={stTimelineEvent}
      moved={stMoved}
      size={size}
      flows={flows}
      flowsOver={flowsOver}
      after={after}
      learnMore={liquityV1StakeFlowsContent()}
      overview={(menu) =>
        row &&
        lifetime && (
          <PoolOverview
            slots={stakeOverviewSlots({
              row,
              lifetime,
              live,
              now,
              pending: reads.chainPending,
              pool:
                chain?.totalStakedRaw != null
                  ? { totalRaw: BigInt(chain.totalStakedRaw), block: chain.blockNumber }
                  : null,
              life: depositLife(
                listed.map((r) => ({
                  deposit_before: r.stake_before,
                  deposit_after: r.stake_after,
                  block_timestamp: r.block_timestamp,
                })),
              ),
              readBlock: open && chain ? chain.blockNumber : reads.servedThru != null ? Number(reads.servedThru) : null,
              readAt: open && chain ? chain.blockTimestamp : undefined,
              priceAssets: open ? ethPriceAssets(chain) : [],
              menu,
            })}
          />
        )
      }
      liveWindow={
        now && chain && row
          ? () => (
              <LiquityV1StakeSinceTouchRow
                stake={now.stake}
                lusd={now.pendingLusd}
                eth={now.pendingEth}
                fromBlock={Number(row.last_block)}
                fromAt={Number(row.last_timestamp)}
                toAt={chain.blockTimestamp}
                sinceOpen={reads.total === 1}
              />
            )
          : undefined
      }
      eventPage={(slot) => liquityV1StakeEventPage({ ...slot, staker, row: rowById.get(slot.event.id) })}
      renderCard={(event, meta) => {
        const r = rowById.get(event.id);
        return r ? <LiquityV1StakeEventCard row={r} isLast={meta.isLast} eventNumber={meta.eventNumber} /> : null;
      }}
    />
  );
}
