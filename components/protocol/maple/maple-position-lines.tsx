"use client";

// A Maple lender's lines after its flows (maple-flows-note.tsx): how much the
// pool's rate rose while it held shares, and who else acted on it. What it holds,
// its queue and its requests are figures of the overview, and the pools' cash
// and queues are in their band.

import type { ReactNode } from "react";
import type { MaplePositionView } from "@/components/protocol/maple/maple-position-card";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { shortAddress } from "@/lib/maple/asset-catalog";
import { LOAD_GROUP_WAY, waitedGroups, type MapleHoldingWait, type MaplePoolHolding } from "@/lib/maple/row-times";
import { MAPLE_POSITION_NOTES } from "@/lib/maple/receipt-notes";
import type { ExternalActorSummary } from "@/lib/shared/external-actor";
import type { MaplePoolState } from "@/lib/sources/chain/maple-pool-state";

// check:prov reads this.
const PROV_EXEMPT = "LifetimeFlowsPanel mounts the receipts scope the text draws in";

/** The days held a yield figure needs. */
const YIELD_LEAST_DAYS = 7;

/** The yield a pool's holding shows: the rate's rise over the stretches the
 *  wallet held shares, the open one up to the exit rate at head, compounded
 *  to a year over the days held. Null under a week held, or with no rise. */
function yieldWindow(h: MaplePoolHolding | undefined, st: MaplePoolState) {
  if (!h || h.stretches.length === 0 || !(st.exitRate > 0)) return null;
  const now = Date.now() / 1000;
  const legs: { from: number; to: number; today: boolean }[] = [];
  let heldSec = 0;
  // Whole days per stretch.
  let heldWhole = 0;
  let growth = 1;
  for (const s of h.stretches) {
    const today = s.toAt == null;
    const to = today ? st.exitRate : s.toRate;
    if (to == null || !(s.fromRate > 0)) return null;
    legs.push({ from: s.fromRate, to, today });
    heldSec += (s.toAt ?? now) - s.fromAt;
    heldWhole += Math.floor(((s.toAt ?? now) - s.fromAt) / 86400);
    growth *= to / s.fromRate;
  }
  // A pool the wallet holds now ends in an open stretch.
  if (!legs[legs.length - 1].today) return null;
  const days = heldSec / 86400;
  if (days < YIELD_LEAST_DAYS || growth <= 1) return null;
  return {
    heldDays: heldWhole,
    rise: growth - 1,
    yearly: Math.pow(growth, 365 / days) - 1,
    legs,
  };
}

/** The rate at each end of the holding, which the rise is worked out from. */
const riseProv = (legs: { from: number; to: number; today: boolean }[], asset: string, block: number): Provenance => ({
  kind: "derived",
  words: legs.length > 1 ? MAPLE_POSITION_NOTES.rateRiseSeveral : MAPLE_POSITION_NOTES.rateRise,
  via: "from the pool's rate at each end of the holding",
  summary: `Rise in the pool's rate. How much the pool's rate, the ${asset} one share is worth, rose while the wallet held shares.${
    legs.length > 1 ? " Each time it held them is one rise, and the rises are multiplied." : ""
  }`,
  formula:
    legs.length > 1
      ? "(rate at the end ÷ rate at the start) of each holding, multiplied, − 1"
      : "rate now ÷ rate at the start − 1",
  inputs: legs.flatMap((l, i) => {
    const of = legs.length > 1 ? ` of holding ${i + 1}` : "";
    return [
      { label: `rate at the start${of}`, value: `${l.from.toFixed(6)} ${asset}`, kind: "chain" as const },
      {
        label: l.today ? "rate now" : `rate at the end${of}`,
        value: `${l.to.toFixed(6)} ${asset}`,
        kind: "chain" as const,
        ...(l.today ? { note: `read at block ${block.toLocaleString("en-US")}` } : {}),
      },
    ];
  }),
});

export function MaplePositionLines({
  v,
  externalActivity: ext,
  holdings,
  holdingWaits,
}: {
  v: MaplePositionView;
  /** Who ran the account's events, over its whole history. */
  externalActivity?: ExternalActorSummary;
  /** Per pool, the stretches the wallet held shares and the rate at each
   *  end: the window a yield figure covers. Omit to state none. */
  holdings?: Map<string, MaplePoolHolding>;
  /** Per pool, the folders that window waits for the reader to open. */
  holdingWaits?: Map<string, MapleHoldingWait>;
}): ReactNode {
  const first = ext?.actors[0];
  const name = useEnsName(first?.address ?? null);
  const live = v.status === "open" ? v.pools.filter((p) => p.shares + p.escrowedShares > 0) : [];
  return (
    <>
      {live.map((p) => {
        const st: MaplePoolState | undefined = v.poolState?.[p.pool];
        if (st == null) return null;
        const pool = live.length > 1 ? `the ${p.assetSymbol} pool` : "the pool";
        const y = yieldWindow(holdings?.get(p.pool), st);
        if (y)
          return (
            <ExplainBullet key={p.pool} data-maple-yield="">
              While it held shares, over {y.heldDays.toLocaleString("en-US")} days, {pool}&rsquo;s rate rose{" "}
              <Prov info={riseProv(y.legs, p.assetSymbol, st.blockNumber)} value={(y.rise * 100).toFixed(4)}>
                {(y.rise * 100).toFixed(2)}%
              </Prov>
              : about {(y.yearly * 100).toFixed(1)}% a year, compounded.
            </ExplainBullet>
          );
        // A window under a week states no yield, so one that short waits for none.
        const wait = holdingWaits?.get(p.pool);
        return wait && Date.now() / 1000 - wait.firstAt >= YIELD_LEAST_DAYS * 86400 ? (
          <ExplainBullet key={p.pool} data-maple-waits="yield">
            How much {pool}&rsquo;s rate rose while it held shares is worked out once {waitedGroups(wait.folders)} in
            the timeline {wait.folders.length === 1 ? "is" : "are"} loaded. {LOAD_GROUP_WAY}
          </ExplainBullet>
        ) : null;
      })}
      {ext && first && ext.external > 0 && (
        <ExplainBullet>
          {ext.external.toLocaleString("en-US")} of its {ext.total.toLocaleString("en-US")}{" "}
          {ext.total === 1 ? "event" : "events"} {ext.external === 1 ? "was" : "were"} run by{" "}
          {ext.actors.length === 1
            ? `another address, ${name ?? shortAddress(first.address)}`
            : `${ext.actors.length.toLocaleString("en-US")} other addresses, ${first.count.toLocaleString("en-US")} of them by ${name ?? shortAddress(first.address)}`}
          .
        </ExplainBullet>
      )}
    </>
  );
}
