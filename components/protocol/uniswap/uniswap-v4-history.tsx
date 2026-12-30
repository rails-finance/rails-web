"use client";

// A Uniswap V4 position's history, under the readout, where rails-server's
// answer carries token amounts per event (rails-ops
// reference/uniswap-v4-token-amounts-proposal.md §3, §5; the events are
// lib/uniswap/v4-history.ts). Each event states its kind, the tokens it moved
// and its fees, each figure traced to its receipt (lib/uniswap/provenance.ts
// `v4EventProv`). A "block" fee figure stands on the block's last event and
// the block's earlier events link to it. While the amounts are still being
// read, or could not be read, the section says so and draws no event. With no
// V4 amounts in the answer (V3, or the server's flag off) it draws nothing.

import { Prov } from "@/components/shared/provenance";
import { formatUnitsExact } from "@/lib/utils/format";
import { ProvSection, SectionHeading, SectionMenu } from "@/components/shared/section-menu";
import { SectionExplainer } from "@/components/shared/section-explainer";
import { ExplainBullet, ExplainGroup } from "@/components/shared/explain-groups";
import { UniswapReadStamp } from "@/components/protocol/uniswap/uniswap-readout";
import type { UniProtocol } from "@/lib/uniswap/deployments";
import { poolPosition, type PoolPosition } from "@/lib/uniswap/position";
import { v4EventProv } from "@/lib/uniswap/provenance";
import type { UniPositionRead } from "@/lib/uniswap/types";
import type { V4EventRow } from "@/lib/uniswap/v4-history";
import { V4_HISTORY } from "@/lib/uniswap/words";

const SCOPE = "uniswap-v4-history";
const anchor = (p: PoolPosition, n: number) => `uniswap-v4-event-${p.id}-${n}`;

/** Two raw token amounts as base and quote, in token units. */
function asPair(p: PoolPosition, r: UniPositionRead, a0: string, a1: string): string {
  const h0 = Number(formatUnitsExact(a0, r.token0.decimals));
  const h1 = Number(formatUnitsExact(a1, r.token1.decimals));
  const [base, quote] = p.quoteIs0 ? [h1, h0] : [h0, h1];
  return V4_HISTORY.amounts(base, p.base.symbol, quote, p.quote.symbol);
}

/** The fees cell as text, for the ⋮'s Markdown. */
function feesText(e: V4EventRow, p: PoolPosition, r: UniPositionRead): string {
  const v = e.v4;
  const b = e.blockFees;
  if (v.feesSplit === "unknown" || v.fees0 === null || v.fees1 === null) return V4_HISTORY.feesNotKnown;
  if (b && !b.carries) return V4_HISTORY.inBlockTotal(b.carrier);
  const none = BigInt(v.fees0) === BigInt(0) && BigInt(v.fees1) === BigInt(0);
  const fees = none && !b ? V4_HISTORY.noFees : `${V4_HISTORY.feesLabel} ${asPair(p, r, v.fees0, v.fees1)}`;
  return b ? `${fees} (${V4_HISTORY.blockTotal(b.events)})` : fees;
}

function FeesCell({ e, p, r }: { e: V4EventRow; p: PoolPosition; r: UniPositionRead }) {
  const v = e.v4;
  const b = e.blockFees;
  if (v.feesSplit === "unknown" || v.fees0 === null || v.fees1 === null)
    return <span data-v4-fees="unknown">{V4_HISTORY.feesNotKnown}</span>;
  if (b && !b.carries)
    return (
      <a href={`#${anchor(p, b.carrier)}`} className="underline underline-offset-2" data-v4-fees="in-block">
        {V4_HISTORY.inBlockTotal(b.carrier)}
      </a>
    );
  const none = BigInt(v.fees0) === BigInt(0) && BigInt(v.fees1) === BigInt(0);
  return (
    <span data-v4-fees={b ? "block" : "event"}>
      {none && !b ? V4_HISTORY.noFees : `${V4_HISTORY.feesLabel} ${asPair(p, r, v.fees0, v.fees1)}`}
      {b && <span className="block text-rb-500">{V4_HISTORY.blockTotal(b.events)}</span>}
    </span>
  );
}

export function UniswapV4History({
  r,
  title,
  protocol = "uniswap",
}: {
  r: UniPositionRead;
  /** The page's title, for the ⋮'s Markdown heading (as `UniswapReadout` takes it). */
  title: string;
  protocol?: UniProtocol;
}) {
  const p = poolPosition(r, protocol);
  const h = p.v4History;
  if (!h) return null;
  const c = { p, r };
  return (
    <ProvSection scope={SCOPE} data-anatomy="U12" data-uniswap-v4-history={h.kind}>
      <SectionHeading
        title={V4_HISTORY.title}
        stamp={<UniswapReadStamp c={c} what="Every figure in this section" />}
        menu={
          h.kind === "read" ? (
            <SectionMenu
              scope={SCOPE}
              title={V4_HISTORY.title}
              exports={{
                markdown: {
                  build: () =>
                    [
                      `## ${V4_HISTORY.title}: ${title}`,
                      "",
                      ...(h.hookDelta ? [V4_HISTORY.hook, ""] : []),
                      ...(h.feesUnknown > 0 ? [V4_HISTORY.feesUnknown(h.feesUnknown), ""] : []),
                      ...h.events.map(
                        (e) =>
                          `- ${V4_HISTORY.event(e.n)} · ${V4_HISTORY.kind[e.kind]} · ${
                            e.kind === "collect" ? V4_HISTORY.noPrincipal : asPair(p, r, e.amount0, e.amount1)
                          } · ${feesText(e, p, r)}`,
                      ),
                    ].join("\n"),
                },
              }}
            />
          ) : undefined
        }
      />
      {h.kind === "pending" && (
        <p className="mt-2 text-sm text-rb-500" data-v4-history-note="pending">
          {V4_HISTORY.pending(h.events)}
        </p>
      )}
      {h.kind === "unread" && (
        <p className="mt-2 text-sm text-rb-500" data-v4-history-note="unread">
          {V4_HISTORY.unread}
        </p>
      )}
      {h.kind === "failed" && (
        <p className="mt-2 text-sm text-rb-500" data-v4-history-note="failed">
          {V4_HISTORY.failed(h.attempts)}
        </p>
      )}
      {h.kind === "read" && (
        <>
          {(h.hookDelta || h.feesUnknown > 0) && (
            <div className="mt-2 flex flex-col gap-1 text-xs text-rb-500">
              {h.hookDelta && <p data-v4-history-note="hook">{V4_HISTORY.hook}</p>}
              {h.feesUnknown > 0 && <p data-v4-history-note="fees-unknown">{V4_HISTORY.feesUnknown(h.feesUnknown)}</p>}
            </div>
          )}
          <ol className="mt-3 flex flex-col divide-y divide-rb-200 text-sm dark:divide-rb-700">
            {h.events.map((e) => {
              const info = v4EventProv(e, h.events, c);
              return (
                <li
                  key={e.key}
                  id={anchor(p, e.n)}
                  className="grid scroll-mt-24 grid-cols-[5.5rem_1fr] gap-x-3 gap-y-0.5 py-2 sm:grid-cols-[5.5rem_8rem_1fr_1fr]"
                  data-v4-event={e.n}
                  data-v4-event-kind={e.kind}
                >
                  <span className="text-xs tabular-nums text-rb-500">{V4_HISTORY.event(e.n)}</span>
                  <span className="font-medium text-foreground">{V4_HISTORY.kind[e.kind]}</span>
                  <span className="col-start-2 tabular-nums sm:col-start-auto">
                    {e.kind === "collect" ? (
                      <span className="text-rb-500">{V4_HISTORY.noPrincipal}</span>
                    ) : (
                      <Prov info={info}>{asPair(p, r, e.amount0, e.amount1)}</Prov>
                    )}
                  </span>
                  <span className="col-start-2 text-xs tabular-nums sm:col-start-auto sm:text-sm">
                    {e.blockFees && !e.blockFees.carries ? (
                      <FeesCell e={e} p={p} r={r} />
                    ) : (
                      <Prov info={v4EventProv(e, h.events, c, "fees")}>
                        <FeesCell e={e} p={p} r={r} />
                      </Prov>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          <SectionExplainer
            label={V4_HISTORY.explainerLabel}
            className="mt-2"
            slot={{
              body: (
                <ExplainGroup title={V4_HISTORY.title}>
                  {V4_HISTORY.explainer.map((b) => (
                    <ExplainBullet key={b}>{b}</ExplainBullet>
                  ))}
                </ExplainGroup>
              ),
            }}
          />
        </>
      )}
    </ProvSection>
  );
}
