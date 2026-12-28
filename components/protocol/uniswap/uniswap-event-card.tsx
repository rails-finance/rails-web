"use client";

// One event of a Uniswap position on the shared event-card shell
// (event-card.tsx). T1 the verb and the tokens on the spine's flanks; T2 the
// tokens moved, the fees paid out, the pool's price and the position after;
// T3 the event in words. No event is valued at the page's price: one with no
// price near it has its token amounts alone.

import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import type { SpineColumnProps, SpineTokenRow } from "@/components/shared/spine-column";
import { AssetPopover } from "@/components/shared/asset-popover";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { formatDate } from "@/lib/date";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import { uniEventLabel } from "@/lib/uniswap/event-label";
import { headAmounts } from "@/lib/uniswap/explorer";
import type { Amounts } from "@/lib/uniswap/position";
import { isNothing, worthOf, type UniEvent } from "@/lib/uniswap/position-events";
import { uniEventProv, type UniReceiptContext } from "@/lib/uniswap/provenance";
import type { UniToken } from "@/lib/uniswap/types";
import { V4_HISTORY, num } from "@/lib/uniswap/words";

// check:prov reads this.
const PROV_EXEMPT = "EventCard (components/shared/event-card.tsx) mounts the card's receipts scope";

const FEES_NOT_KNOWN =
  "Its fees are not known: one reading of the block cannot split them from the other events there.";
const NO_PRICE = `The pool's price was not read within ${NEAR_DAYS} days of this event.`;

function TokenIcon({ t }: { t: UniToken }) {
  return (
    <AssetPopover symbol={t.symbol} address={t.address}>
      <TokenChipIcon symbol={t.symbol} address={t.address} size={16} filterable={false} untitled />
    </AssetPopover>
  );
}

export function UniswapEventCard({
  e,
  events,
  c,
  isLast,
  eventNumber,
}: {
  e: UniEvent;
  events: readonly UniEvent[];
  c: UniReceiptContext;
  isLast: boolean;
  eventNumber?: number;
}) {
  const { p } = c;
  const [B, Q] = [p.base.symbol, p.quote.symbol];
  const into = e.kind === "increase";
  const sides = (a: Amounts) =>
    [
      { t: p.base, value: a.base },
      { t: p.quote, value: a.quote },
    ].filter((x) => x.value > 0);
  const said = (a: Amounts) =>
    sides(a)
      .map((x) => `${num(x.value)} ${x.t.symbol}`)
      .join(" and ");
  const head = sides(headAmounts(e));
  const headProv = uniEventProv(e.kind === "collect" ? "paid" : "moved", e, events, c);

  const spine: SpineColumnProps = {
    tokens: head.map(
      ({ t, value }): SpineTokenRow => ({
        symbol: t.symbol,
        address: t.address,
        direction: into ? "right" : "left",
        popover: true,
        value,
      }),
    ),
    isLast,
  };

  const amounts = (key: "moved" | "paid" | "fees", label: string, a: Amounts): EventCellSpec[] =>
    sides(a).map(({ t, value }) => ({
      kind: "stat",
      key: `${key}:${t.address}`,
      label: `${label} ${t.symbol}`,
      changed: true,
      figure: `uniswap-${key}`,
      value: {
        after: {
          text: `${num(value)} ${t.symbol}`,
          info: uniEventProv(key, e, events, c),
          value: chainTruthDeltaValue(value, true),
          symbol: t.symbol,
        },
        chip: <TokenIcon t={t} />,
      },
      ...(key === "fees" && e.v4?.blockFees
        ? { sub: [{ content: V4_HISTORY.blockShort(e.v4.blockFees.events) }] }
        : {}),
    }));
  // A V3 collection of withdrawn tokens and fees: the two are told apart.
  const withdrawn =
    e.kind === "collect" && e.paid && e.fees
      ? { base: Math.max(0, e.paid.base - e.fees.base), quote: Math.max(0, e.paid.quote - e.fees.quote) }
      : null;
  const priced = e.price;
  const before = events[e.n - 2] ?? null;
  const cells: EventCellSpec[] = [
    ...(e.moved ? amounts("moved", into ? "Added" : "Removed", e.moved) : []),
    ...(withdrawn && !isNothing(withdrawn) && e.paid ? amounts("paid", "Collected", e.paid) : []),
    ...(e.fees && !isNothing(e.fees) ? amounts("fees", "Fees in", e.fees) : []),
    ...(e.fees == null
      ? [
          {
            kind: "stat" as const,
            key: "fees",
            label: "Fees",
            changed: false,
            figure: "uniswap-fees",
            value: { unread: FEES_NOT_KNOWN },
            sub: [{ content: "not known" }],
          },
        ]
      : []),
    {
      kind: "stat",
      key: "price",
      label: "Pool price",
      changed: false,
      figure: "uniswap-price",
      value: priced
        ? {
            after: {
              text: `${num(priced.value)} ${Q}`,
              info: uniEventProv("price", e, events, c),
              value: String(priced.value),
              symbol: Q,
            },
          }
        : { unread: NO_PRICE },
      sub: [
        {
          content: priced
            ? `per ${B}${priced.at === "near" ? `, read on ${formatDate(priced.time)}` : ""}`
            : `not read within ${NEAR_DAYS} days`,
        },
      ],
    },
    {
      kind: "stat",
      key: "after",
      label: "Position worth",
      changed: e.kind !== "collect",
      figure: "uniswap-worth",
      value: {
        ...(e.kind !== "collect" && before?.after.worth ? { before: { text: num(before.after.worth) } } : {}),
        ...(e.after.liquidity === "0"
          ? { closed: "Closed" }
          : e.after.worth == null
            ? { unread: NO_PRICE }
            : {
                after: {
                  text: `${num(e.after.worth)} ${Q}`,
                  info: uniEventProv("after", e, events, c),
                  value: String(e.after.worth),
                  symbol: Q,
                },
              }),
      },
      sub:
        e.after.holds && !isNothing(e.after.holds)
          ? [{ content: `${said(e.after.holds)} after this event` }]
          : undefined,
    },
  ];

  const worth = worthOf(headAmounts(e), priced);
  const shared = e.v4?.blockFees;
  const slots: EventCardSlots = {
    event: {
      id: e.id,
      family: c.r.version === "v3" ? "uniswap-v3" : "uniswap-v4",
      txHash: e.txHash,
      blockNumber: e.block,
      timestamp: e.time,
      number: eventNumber,
    },
    spine,
    head: {
      sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
      label: uniEventLabel(e),
      deltas: head.map(({ t, value }) => ({
        value: into ? value : -value,
        symbol: t.symbol,
        address: t.address,
        prov: headProv,
      })),
    },
    caption: uniEventLabel(e),
    cells,
    ledgers: {
      off: "The position's two tokens follow the pool's price, so no running sum of its events gives them.",
      standard: "S129",
    },
    explainer: {
      body: (
        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed" data-uniswap-event-words="">
          <li>
            {e.kind === "increase"
              ? `The owner put ${said(e.moved!) || "no tokens"} into the position's liquidity.`
              : e.kind === "decrease"
                ? `${said(e.moved!) || "No tokens"} came out of the position's liquidity.`
                : e.paid && !isNothing(e.paid)
                  ? `The position paid out ${said(e.paid)}.`
                  : "The position paid out nothing."}
            {worth != null && worth > 0 && !isNothing(headAmounts(e)) && headAmounts(e).base > 0
              ? ` At ${num(priced!.value)} ${Q} per ${B} that was worth ${num(worth)} ${Q}.`
              : ""}
          </li>
          {e.kind === "decrease" && !e.v4 && (
            <li>Uniswap V3 holds withdrawn tokens in the position until a collection pays them out.</li>
          )}
          {withdrawn && !isNothing(withdrawn) && (
            <li>
              {said(withdrawn)} of it had been withdrawn earlier
              {e.fees && !isNothing(e.fees) ? `, and ${said(e.fees)} was fees.` : ", and none of it was fees."}
            </li>
          )}
          {e.v4 && e.fees && !isNothing(e.fees) && e.kind !== "collect" && (
            <li>
              It also settled {said(e.fees)} of fees
              {e.kind === "increase" ? ", set against the tokens put in." : ", paid out with the tokens."}
            </li>
          )}
          {e.fees == null && <li>{FEES_NOT_KNOWN}</li>}
          {shared && (
            <li>
              {shared.carries
                ? `${V4_HISTORY.blockTotal(shared.events)}.`
                : `${V4_HISTORY.inBlockTotal(shared.carrier)}, the last of the position's events in this block.`}
            </li>
          )}
          {e.v4?.v4.hookDelta && <li>{V4_HISTORY.hook}</li>}
          {priced?.at === "near" && (
            <li>
              The pool&rsquo;s price at this event was not read. The one used was read on {formatDate(priced.time)}.
            </li>
          )}
          {!priced && <li>{NO_PRICE} The event is stated in its tokens alone.</li>}
        </ul>
      ),
    },
    learnMore: { off: "No learn-more modal is written for Uniswap's events yet.", standard: "S132" },
  };
  return <EventCard slots={slots} avatar={null} />;
}
