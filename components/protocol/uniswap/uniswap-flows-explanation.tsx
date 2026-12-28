"use client";

// The Explanation of a Uniswap position: its range against the price, what
// went in and came out, how the history is priced, and what the pool and its
// hook can do.

import type { ReactNode } from "react";
import { ExplainBullet, ExplainGroup } from "@/components/shared/explain-groups";
import { Prov } from "@/components/shared/provenance";
import { Segs } from "@/components/protocol/uniswap/uniswap-readout";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import type { Amounts } from "@/lib/uniswap/position";
import { TAIL_TOTALS, drawnHistory, uniTotals, type UniEvent, type UniHistory } from "@/lib/uniswap/position-events";
import { uniTotalProv, type UniReceiptContext } from "@/lib/uniswap/provenance";
import { v4HistoryState } from "@/lib/uniswap/v4-history";
import { V4_HISTORY, isClosed, num, rangeBullets, readoutExplainer } from "@/lib/uniswap/words";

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
  const [, position, pool] = readoutExplainer(p);
  return (
    <div data-uniswap-explanation="">
      {!isClosed(p) && (
        <ExplainGroup title="The range">
          {rangeBullets(p, "earns no fees").map((b, i) => (
            <ExplainBullet key={i}>
              <Segs segs={b} />
            </ExplainBullet>
          ))}
        </ExplainGroup>
      )}
      <ExplainGroup title="In and out" data-uniswap-flows="">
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
        {p.version === "v3" && (
          <ExplainBullet>
            A collection on Uniswap V3 pays out withdrawn tokens and fees together. Tokens withdrawn and not yet
            collected are counted first, and the rest is fees.
          </ExplainBullet>
        )}
        {v4 && v4.feesUnknown > 0 && <ExplainBullet>{V4_HISTORY.feesUnknown(v4.feesUnknown)}</ExplainBullet>}
        {v4?.hookDelta && <ExplainBullet>{V4_HISTORY.hook}</ExplainBullet>}
      </ExplainGroup>
      <ExplainGroup title="How the history is priced">
        <ExplainBullet>
          Each event is valued in {Q} at the pool&rsquo;s price{" "}
          {p.version === "v4"
            ? "just before it"
            : "at that event, worked out from the two tokens a deposit or a withdrawal moved"}
          . Where that gives none, the nearest price read within {NEAR_DAYS} days is used, and with none the event has
          its token amounts alone.
        </ExplainBullet>
        <ExplainBullet>
          Between events the liquidity does not change, so the two amounts on a day follow from that day&rsquo;s price.
          The pool&rsquo;s price is read once a day for the last 30 days.
        </ExplainBullet>
      </ExplainGroup>
      {[position, pool].map(
        (g) =>
          g && (
            <ExplainGroup key={g.title} title={g.title}>
              {g.bullets.map((b, i) => (
                <ExplainBullet key={i}>
                  <Segs segs={b} />
                </ExplainBullet>
              ))}
            </ExplainGroup>
          ),
      )}
    </div>
  );
}
