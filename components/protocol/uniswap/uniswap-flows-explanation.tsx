"use client";

// A Uniswap position's text under the overview's summary: what went in and came
// out, what those totals lack, and what another contract can do to it. How the
// figures are worked out is in Learn more (lib/uniswap/learn-more.ts).

import type { ReactNode } from "react";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { Prov } from "@/components/shared/provenance";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import type { Amounts } from "@/lib/uniswap/position";
import { TAIL_TOTALS, drawnHistory, uniTotals, type UniEvent, type UniHistory } from "@/lib/uniswap/position-events";
import { uniTotalProv, type UniReceiptContext } from "@/lib/uniswap/provenance";
import { v4HistoryState } from "@/lib/uniswap/v4-history";
import { V4_HISTORY, num, positionControls } from "@/lib/uniswap/words";

// check:prov reads this.
const PROV_EXEMPT = "LifetimeFlowsPanel mounts the receipts scope the Explanation draws in";

/** "0.5 ETH and 1,200 USDC"; a token that did not move is left out. */
export const pairWords = (a: Amounts, B: string, Q: string): string =>
  [a.base > 0 && `${num(a.base)} ${B}`, a.quote > 0 && `${num(a.quote)} ${Q}`].filter(Boolean).join(" and ") ||
  "nothing";

export function uniswapExplanation(c: UniReceiptContext, { events, through }: UniHistory): ReactNode {
  const { p } = c;
  const [B, Q] = [p.base.symbol, p.quote.symbol];
  const t = uniTotals(events);
  const total = (label: string, x: (typeof t)["added"], of: number) => (
    <>
      <Prov info={uniTotalProv(label, x, of, c)} value={`${x.amounts.base}|${x.amounts.quote}`}>
        <span className="font-semibold tabular-nums text-foreground">{pairWords(x.amounts, B, Q)}</span>
      </Prov>
      {x.amounts.base > 0 &&
        (x.value == null
          ? `, with no worth stated: an event has no price within ${NEAR_DAYS} days`
          : `, worth ${num(x.value)} ${Q} at each event's price`)}
    </>
  );
  const count = (kind: UniEvent["kind"]) => events.filter((e) => e.kind === kind).length;
  const state = v4HistoryState({ ...c.r, history: drawnHistory(c.r) });
  const v4 = state?.kind === "read" ? state : null;
  return (
    <ul className="space-y-2" data-uniswap-explanation="" data-uniswap-flows="" data-anatomy="F14">
      {through && (
        <ExplainBullet data-uniswap-tail-unread="">
          {through}. {TAIL_TOTALS}
        </ExplainBullet>
      )}
      <ExplainBullet data-uniswap-flow="added">Put in {total("Put in", t.added, count("increase"))}.</ExplainBullet>
      {count("decrease") > 0 && (
        <ExplainBullet data-uniswap-flow="removed">
          Withdrawn from the liquidity {total("Withdrawn", t.removed, count("decrease"))}.
        </ExplainBullet>
      )}
      <ExplainBullet data-uniswap-flow="fees">
        Fees collected {total("Fees collected", t.fees, events.length)}.
      </ExplainBullet>
      {v4 && v4.feesUnknown > 0 && <ExplainBullet>{V4_HISTORY.feesUnknown(v4.feesUnknown)}</ExplainBullet>}
      {v4?.hookDelta && <ExplainBullet>{V4_HISTORY.hook}</ExplainBullet>}
      {positionControls(p).map((s) => (
        <ExplainBullet key={s}>{s}</ExplainBullet>
      ))}
    </ul>
  );
}
