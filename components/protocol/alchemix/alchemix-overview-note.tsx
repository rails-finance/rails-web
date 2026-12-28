"use client";

// The lines under an Alchemist overview's summary: what redemptions came to
// for the owner, how the latest close with the collateral was paid where it had
// more than one life, the liquidations the figures do not tell, an earlier life and the owner's V2 account.

import type { ReactNode } from "react";
import Link from "next/link";
import { receipted, said } from "@/components/protocol/alchemix/alchemix-first-view";
import { Prov } from "@/components/shared/provenance";
import type { AlchemistPositionState, AlchemixV2History } from "@/hooks/useAlchemistPosition";
import { formatDate } from "@/lib/date";
import type { AlchemistEvent } from "@/lib/alchemix/explainer-clauses";
import { redemptionNetTotalProv } from "@/lib/alchemix/event-provenance";
import { ALCHEMIX_FIRST_VIEW as W } from "@/lib/alchemix/first-view-words";
import { ALCHEMIX_LIFE_PROV as P, type AlchemixLifeRead } from "@/lib/alchemix/life";
import { lineProtocolFeeStep, v2PositionPath, type AlchemixDeployment } from "@/lib/alchemix/lines";
import { alchemixV2PositionName } from "@/lib/alchemix/naming";
import { redemptionNet } from "@/lib/alchemix/redemption-net";
import { countedTimes, sumRedemptionNets } from "@/lib/alchemix/redemption-net-sum";
import { selfLiquidationSplit } from "@/lib/alchemix/self-liquidation";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { earlierTimes } from "@/lib/shared/latest-life";

// check:prov reads this.
const PROV_EXEMPT =
  "the overview's note: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

const NAME = "the Alchemix overview's note";
const WAD = 1e18;

type State = Pick<
  AlchemistPositionState,
  "alchemistEvents" | "beforeByBlock" | "siblingsByTx" | "underlyingUnit" | "coords" | "mytSymbol" | "sym"
>;

/** The life's redemptions summed for the owner, in the underlying; null where
 *  one of them has no share price to value it by. */
function netOf(events: AlchemistEvent[], s: State, deployment: AlchemixDeployment) {
  if (!s.underlyingUnit) return null;
  const { chainId, lineKey } = s.coords;
  const total = sumRedemptionNets(
    events
      .filter((e) => e.context.data.eventType === "redemption")
      .map((e) => {
        const fee = lineProtocolFeeStep(deployment.chainId, lineKey, e.blockNumber);
        return redemptionNet(
          e,
          s.beforeByBlock.get(e.blockNumber) ?? null,
          s.underlyingUnit?.decimals ?? null,
          fee?.bps ?? null,
          fee?.read ?? null,
        );
      }),
  );
  if (total.netRaw == null) return null;
  const n = Number(total.netRaw) / WAD;
  const u = s.underlyingUnit.symbol;
  return (
    <Prov
      info={redemptionNetTotalProv(countedTimes(total, events), u, { ...s.coords, chainId }, total.fee)}
      value={String(n)}
      symbol={u}
    >
      {n < 0 ? "−" : "+"}
      {said(Math.abs(n), u)}
    </Prov>
  );
}

/** The note, or null where no line applies. */
export function alchemixNote({
  state,
  deployment,
  lifeRead: { life, earlier },
  ended,
  v2History,
}: {
  state: State;
  deployment: AlchemixDeployment;
  lifeRead: AlchemixLifeRead;
  ended: boolean;
  v2History: AlchemixV2History | null;
}): ReactNode {
  const { sym, mytSymbol } = state;
  const lines: { id: string; node: ReactNode }[] = [];
  if (life) {
    const again = life.reopenedAfter != null;
    const events = state.alchemistEvents.filter(
      (e) => e.timestamp >= life.from && (life.to == null || e.timestamp <= life.to),
    );
    const close = ended && again ? events.find((e) => e.context.data.eventType === "self_liquidated") : undefined;
    const split = close
      ? selfLiquidationSplit(
          close,
          state.siblingsByTx.get(close.txHash) ?? [close],
          state.beforeByBlock.get(close.blockNumber) ?? null,
        )
      : null;
    if (split) {
      const returned = split.returnedRaw != null ? Number(split.returnedRaw) / WAD : 0;
      lines.push({
        id: "close",
        node: fillNodes(
          returned > 0 ? W.latest.closedReturned : W.latest.closedWith,
          {
            paid: receipted(Number(split.totalRaw + split.feeRaw) / WAD, mytSymbol, P.closePaid(split, mytSymbol)),
            returned: receipted(returned, mytSymbol, P.closeReturned(split, mytSymbol)),
          },
          NAME,
        ),
      });
    }
    if (life.redeemed && life.redeemedShares != null) {
      const net = netOf(events, state, deployment);
      const L = W.latest;
      if (again || net)
        lines.push({
          id: "redemptions",
          node: fillNodes(
            !again ? W.net : ended ? (net ? L.netEnded : L.tookEnded) : net ? L.net : L.took,
            {
              amount: receipted(life.redeemed, sym, P.redeemed(life.times.redeemed)),
              taken: receipted(life.redeemedShares, mytSymbol, P.redeemedShares(life.times.redeemedShares)),
              net,
            },
            NAME,
          ),
        });
    }
    const last = life.liquidations.at(-1);
    if (!ended && last != null)
      lines.push({
        id: "liquidations",
        node:
          life.liquidations.length === 1
            ? W.liquidatedOnce(formatDate(last))
            : W.liquidatedOften(life.liquidations.length, formatDate(last)),
      });
    if (life.reopenedAfter != null) {
      const when = earlier ? earlierTimes(earlier) : null;
      lines.push({
        id: "earlier",
        node: `${W.earlier(formatDate(life.reopenedAfter), formatDate(life.from))}${
          when ? ` ${W.earlierLiquidated(`${when.count ?? ""}${when.when}`)}` : ""
        }`,
      });
    }
  }
  for (const l of v2History?.links ?? [])
    lines.push({
      id: `v2:${l.lineKey}:${l.account}`,
      node: fillNodes(
        W.v2,
        {
          account: (
            <Link href={v2PositionPath(deployment, l.lineKey, l.account)} className="link">
              {alchemixV2PositionName(l.syntheticSymbol ?? sym, l.account)}
            </Link>
          ),
        },
        NAME,
      ),
    });
  if (lines.length === 0) return null;
  return (
    <div className="space-y-1 text-sm text-ink-body" data-alchemix-note="">
      {lines.map((l) => (
        <p key={l.id} data-alchemix-note-line={l.id.split(":")[0]}>
          {l.node}
        </p>
      ))}
    </div>
  );
}
