"use client";

// One event of a wallet in a Balancer V3 pool on the shared event-card shell
// (event-card.tsx). T1 the verb and the BPT on the spine's flanks; T2 the BPT,
// the tokens an add or a remove moved, a transfer's other side, the BPT held
// after and how far the value per BPT had come; T3 the event in words.

import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { EventCellSpec } from "@/components/shared/event-cells";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import { LinkedValue } from "@/components/shared/linked-value";
import type { SpineColumnProps } from "@/components/shared/spine-column";
import { AssetPopover } from "@/components/shared/asset-popover";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { formatDate } from "@/lib/date";
import { BAL_KIND_LABEL } from "@/lib/balancer/event-label";
import { BPT, bringsIn } from "@/lib/balancer/explorer";
import { units, type BalPosition } from "@/lib/balancer/position";
import type { BalEvent, BalReading } from "@/lib/balancer/position-events";
import { balEventProv, growthProv, type BalReceiptContext } from "@/lib/balancer/provenance";
import { CARD_WORDS, EVENT_WORDS, listed } from "@/lib/balancer/words";
import { balChain } from "@/lib/balancer/chains";
import type { ChainId } from "@/lib/shared/chains";
import { num, pct, short } from "@/lib/uniswap/words";
import { OutArrow } from "@/components/shared/out-arrow";

// check:prov reads this.
const PROV_EXEMPT = "EventCard (components/shared/event-card.tsx) mounts the card's receipts scope";

/** "BPT minted", "BPT sent". */
const BPT_LABEL: Record<BalEvent["kind"], string> = {
  add: "BPT minted",
  minted: "BPT minted",
  remove: "BPT burned",
  burned: "BPT burned",
  received: "BPT received",
  sent: "BPT sent",
  staked: "BPT staked",
  unstaked: "BPT unstaked",
  self: "BPT moved",
};

/** The value per BPT at an event, as the card states it. */
export interface EventValue {
  /** The first of the wallet's events with a reading. */
  first: BalReading | null;
  /** This event's block's, or null with `why`. */
  at: BalReading | null;
  why: string;
}

/** The tokens an event moved, those at 0 left out. */
const movedOf = (e: BalEvent, p: BalPosition) =>
  p.tokens.map((t, i) => ({ t, i, value: e.amounts?.[i] ?? 0 })).filter((x) => x.value > 0);

export function BalancerEventCard({
  e,
  before,
  value,
  c,
  isLast,
  eventNumber,
}: {
  e: BalEvent;
  /** The event before it. */
  before: BalEvent | null;
  value: EventValue;
  c: BalReceiptContext;
  isLast: boolean;
  eventNumber?: number;
}) {
  const { p } = c;
  const into = bringsIn(e);
  const tokens = movedOf(e, p);
  const bpt = e.sharesRaw == null ? null : units(e.sharesRaw, 18);
  const why = e.sharesWhy ? EVENT_WORDS.noShares[e.sharesWhy] : "";
  const said = listed(tokens.map((x) => `${num(x.value)} ${x.t.symbol}`));
  // The BPT leads; an event whose BPT is not known is known by its tokens.
  const lead =
    bpt != null
      ? [{ symbol: BPT, address: p.pool, value: bpt, into, prov: balEventProv("bpt", e, c) }]
      : tokens.slice(0, 2).map((x) => ({
          symbol: x.t.symbol,
          address: x.t.address,
          value: x.value,
          into: e.kind === "remove",
          prov: balEventProv({ token: x.i }, e, c),
        }));

  const spine: SpineColumnProps = {
    tokens: lead.map((x) => ({
      symbol: x.symbol,
      address: x.address,
      direction: x.into ? "left" : "right",
      popover: true,
      value: x.value,
    })),
    isLast,
  };

  const held = e.after.heldRaw == null ? null : units(e.after.heldRaw, 18);
  const heldBefore = before ? (before.after.heldRaw == null ? null : units(before.after.heldRaw, 18)) : 0;
  const moves = e.kind !== "staked" && e.kind !== "unstaked" && e.kind !== "self";
  const cells: EventCellSpec[] = [
    {
      kind: "stat",
      key: "bpt",
      label: BPT_LABEL[e.kind],
      changed: true,
      figure: "balancer-bpt",
      value:
        bpt == null
          ? { unread: why }
          : {
              after: {
                text: `${num(bpt)} ${BPT}`,
                info: balEventProv("bpt", e, c),
                value: chainTruthDeltaValue(bpt, true),
                symbol: BPT,
              },
            },
      ...(bpt == null ? { sub: [{ content: EVENT_WORDS.noSharesShort[e.sharesWhy!] }] } : {}),
    },
    ...tokens.map(
      (x): EventCellSpec => ({
        kind: "stat",
        key: `token:${x.i}`,
        label: `${x.t.symbol} ${e.kind === "add" ? "put in" : "taken out"}`,
        changed: true,
        figure: "balancer-token",
        value: {
          after: {
            text: `${num(x.value)} ${x.t.symbol}`,
            info: balEventProv({ token: x.i }, e, c),
            value: chainTruthDeltaValue(x.value, true),
            symbol: x.t.symbol,
          },
          chip: (
            <AssetPopover symbol={x.t.symbol} address={x.t.address}>
              <TokenChipIcon symbol={x.t.symbol} address={x.t.address} size={16} filterable={false} untitled />
            </AssetPopover>
          ),
        },
      }),
    ),
    ...(e.other && e.kind !== "minted" && e.kind !== "burned" && e.kind !== "self"
      ? [
          {
            kind: "stat" as const,
            key: "other",
            label: e.kind === "staked" || e.kind === "unstaked" ? "Gauge" : into ? "From" : "To",
            changed: false,
            value: {
              lines: [
                <LinkedValue
                  key="a"
                  explorer={{ chainId: p.chainId as ChainId, kind: "address", value: e.other }}
                  label={short(e.other)}
                  className="link-muted font-mono text-xs"
                >
                  {short(e.other)} <OutArrow />
                </LinkedValue>,
              ],
            },
          },
        ]
      : []),
    {
      kind: "stat",
      key: "after",
      label: "BPT held",
      changed: moves,
      figure: "balancer-held",
      value: {
        ...(moves && heldBefore != null && held != null ? { before: { text: num(heldBefore) } } : {}),
        ...(held == null
          ? { unread: EVENT_WORDS.heldUnknown }
          : held === 0
            ? { closed: "None" }
            : {
                after: {
                  text: `${num(held)} ${BPT}`,
                  info: balEventProv("after", e, c),
                  value: String(held),
                  symbol: BPT,
                },
              }),
      },
      sub: held == null ? [{ content: "not known" }] : undefined,
    },
    {
      kind: "stat",
      key: "value",
      label: CARD_WORDS.rate,
      changed: false,
      figure: "balancer-value",
      value: !value.at
        ? { unread: value.why }
        : !value.first || value.first.block >= value.at.block
          ? { none: "First reading" }
          : {
              after: {
                text: pct(value.at.rate / value.first.rate - 1),
                info: growthProv(value.at.rate / value.first.rate - 1, value.first, value.at, c),
                value: String(value.at.rate / value.first.rate),
                symbol: "",
              },
            },
      ...(value.at && value.first && value.first.block < value.at.block
        ? { sub: [{ content: `since ${formatDate(value.first.time)}` }] }
        : {}),
    },
  ];

  const other = e.other ? short(e.other) : "";
  const amount = bpt == null ? "BPT" : `${num(bpt)} ${BPT}`;
  const sentence: Record<BalEvent["kind"], string> = {
    add: `This wallet put ${said || "no tokens"} into the pool${bpt ? ` and was minted ${amount}` : ""}.`,
    remove: `This wallet took ${said || "no tokens"} out of the pool${bpt ? ` and ${amount} was burned` : ""}.`,
    received: `${other} sent this wallet ${amount}.`,
    sent: `This wallet sent ${amount} to ${other}.`,
    staked: `This wallet staked ${amount} in the pool's gauge, which holds it for the wallet.`,
    unstaked: `The pool's gauge returned ${amount} to this wallet.`,
    minted: `The pool minted ${amount} to this wallet.`,
    burned: `${amount} of this wallet's was burned.`,
    self: `This wallet sent ${amount} to itself.`,
  };
  const slots: EventCardSlots = {
    event: {
      id: e.id,
      family: balChain(p.chainId).session,
      txHash: e.txHash,
      blockNumber: e.block,
      timestamp: e.time,
      number: eventNumber,
    },
    spine,
    head: {
      sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
      label: BAL_KIND_LABEL[e.kind],
      deltas: lead.map((x) => ({
        value: x.into ? x.value : -x.value,
        symbol: x.symbol,
        address: x.address,
        prov: x.prov,
      })),
    },
    caption: BAL_KIND_LABEL[e.kind],
    cells,
    ledgers: { off: "The BPT held after the event is a cell of its card.", standard: "S129" },
    explainer: {
      body: (
        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed" data-balancer-event-words="">
          <li>{sentence[e.kind]}</li>
          {e.sharesWhy && <li>{why}</li>}
          {(e.kind === "minted" || e.kind === "burned") && <li>{EVENT_WORDS.unmatched(e.kind)}</li>}
          {(e.kind === "staked" || e.kind === "unstaked") && <li>{EVENT_WORDS.stake}</li>}
          {(e.kind === "add" || e.kind === "remove") && e.liquidityKind != null && e.liquidityKind > 0 && (
            <li>{EVENT_WORDS.uneven(e.kind, e.liquidityKind)}</li>
          )}
          {!value.at && <li>{value.why}</li>}
        </ul>
      ),
    },
    learnMore: { off: "No learn-more modal is written for Balancer's events yet.", standard: "S132" },
  };
  return <EventCard slots={slots} avatar={null} />;
}
