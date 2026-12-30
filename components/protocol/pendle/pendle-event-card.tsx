"use client";

// One Pendle router event on the shared event-card shell (event-card.tsx). On a
// wallet page the legs are the wallet's side (received positive, paid
// negative); on a market page the event's own side (positive to the receiver,
// negative from the caller). T1 the verb and the legs on the spine's flanks;
// T2 each leg, the asset value at the SY's exchange rate at the event's block,
// the trade's fixed APY where it priced PT, and the router; T3 the event in
// words. The router and a market row's wallet are LinkedValues (anatomy L14).

import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import { KIND_RING, PendleTokenIcon, type PendleTokenKind } from "@/components/protocol/pendle/pendle-token-icon";
import { pendleWalletHref } from "@/lib/pendle/routes";
import type { EventCellSpec } from "@/components/shared/event-cells";
import { chainTruthDeltaValue } from "@/components/shared/chain-truth-event";
import type { SpineColumnProps, SpineTokenRow } from "@/components/shared/spine-column";
import { AssetPopover } from "@/components/shared/asset-popover";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { LinkedValue } from "@/components/shared/linked-value";
import {
  PENDLE_CHAIN_ID,
  ROUTER_NAME,
  amountText,
  apyText,
  assetDecimals,
  assetSymbol,
  exact,
  shortAddress,
  symbolOf,
  units,
} from "@/lib/pendle/format";
import { eventId, eventLabel } from "@/lib/pendle/event-label";
import { pendleEventSentences, pendleLegs } from "@/lib/pendle/event-sentences";
import { eventAssetProv, legProv, tradeApyProv } from "@/lib/pendle/provenance";
import { fixedApyWithheld } from "@/lib/pendle/rules";
import { PENDLE_WORDS, fixedApyReason } from "@/lib/pendle/words";
import type {
  PendleMarketTokens,
  PendleRole,
  PendleTimelineRow,
  PendleToken,
  PendleTokenMeta,
} from "@/lib/pendle/types";
import { OutArrow } from "@/components/shared/out-arrow";

const ROLE_WORDS: Record<PendleRole, string> = {
  caller: "The wallet called the router; another address received.",
  receiver: "Another address called the router; this wallet received.",
  both: "The wallet called the router and received.",
  "router-hop": "A step inside a transaction this wallet sent, between two router calls.",
  maker: "This wallet's limit order was filled.",
  taker: "This wallet filled another's limit order.",
};

function TokenIcon({ tok, kind, tokens }: { tok: PendleToken; kind: string; tokens: PendleMarketTokens | null }) {
  return (
    <AssetPopover symbol={symbolOf(tok)} address={tok.address}>
      {tokens && kind !== "token" ? (
        <PendleTokenIcon kind={kind as PendleTokenKind} tokens={tokens} size={16} />
      ) : (
        <TokenChipIcon symbol={tok.symbol ?? ""} address={tok.address} size={16} filterable={false} untitled />
      )}
    </AssetPopover>
  );
}

const KIND_UNIT: Record<string, string> = { pt: "PT", yt: "YT", lp: "LP", sy: "SY" };

/** The event in words, under the opened card's cells. */
export function PendleEventExplainer({
  row,
  tokens,
  meta,
  side,
}: {
  row: PendleTimelineRow;
  tokens: PendleMarketTokens | null;
  meta: Record<string, PendleTokenMeta>;
  side: "wallet" | "market";
}) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
      {pendleEventSentences(row, tokens, meta, side).map((said, i) => (
        <li key={i}>{said}</li>
      ))}
    </ul>
  );
}

export function PendleEventCard({
  row,
  tokens,
  meta,
  side,
  isLast,
  eventNumber,
  parties,
}: {
  row: PendleTimelineRow;
  tokens: PendleMarketTokens | null;
  meta: Record<string, PendleTokenMeta>;
  side: "wallet" | "market";
  isLast: boolean;
  eventNumber?: number;
  /** A market page's caller and receiver. */
  parties?: { caller: string | null; receiver: string | null };
}) {
  const id = eventId(row);
  // The wallet a market row names: the receiver, which on a limit fill is the maker.
  const wallet = side === "market" ? (parties?.receiver ?? null) : null;
  const legs = pendleLegs(row, tokens, meta);

  const spineRows: SpineTokenRow[] = legs.slice(0, 3).map(({ l, tok }) => {
    const n = units(l.amount.replace(/^-/, ""), tok.decimals);
    // A market token wears the yield token's mark, its kind as the unit; a PT
    // or YT also wears its ring.
    const own = l.leg !== "token" && tokens;
    return {
      symbol: tok.symbol ?? "",
      iconSymbol: own ? (tokens.yieldToken.symbol ?? undefined) : undefined,
      address: own ? tokens.yieldToken.address : tok.address,
      direction: l.amount.startsWith("-") ? "right" : "left",
      popover: true,
      value: n ?? undefined,
      unit: own ? KIND_UNIT[l.leg] : (tok.symbol ?? undefined),
      ring: own ? KIND_RING[l.leg as PendleTokenKind] : undefined,
    };
  });
  const spine: SpineColumnProps = { tokens: spineRows, isLast };

  const into = side === "wallet" ? ["Received", "Paid"] : ["To the receiver", "From the caller"];
  const cells: EventCellSpec[] = legs.map(({ l, tok }) => {
    const out = l.amount.startsWith("-");
    const raw = out ? l.amount.slice(1) : l.amount;
    // The head's figure for the leg, all its digits from the decimal string (chainTruthDeltaValue), so the head and
    // the cell are one receipt.
    const decimal = exact(raw, tok.decimals);
    return {
      kind: "stat",
      key: `${l.leg}:${tok.address}`,
      label: `${out ? into[1] : into[0]} ${l.leg === "token" ? "" : l.leg.toUpperCase()}`.trim(),
      changed: true,
      figure: `pendle-${l.leg}`,
      value: {
        after: {
          text: `${amountText(raw, tok.decimals)} ${symbolOf(tok)}`,
          info: legProv(row, tok, raw),
          value: decimal != null ? chainTruthDeltaValue(Number(decimal), true, decimal) : raw,
          symbol: tok.symbol ?? "",
        },
        chip: <TokenIcon tok={tok} kind={l.leg} tokens={tokens} />,
      },
    };
  });
  const asset = tokens ? assetSymbol(tokens) : null;
  if (tokens && row.asset != null) {
    const raw = row.asset.replace(/^-/, "");
    cells.push({
      kind: "stat",
      key: "asset",
      label: `Value in ${asset}`,
      changed: false,
      figure: "pendle-asset",
      value: {
        after: {
          text: `${amountText(raw, assetDecimals(tokens))} ${asset}`,
          info: eventAssetProv(row, tokens),
          value: exact(raw, assetDecimals(tokens)) ?? raw,
        },
      },
    });
  }
  if (row.impliedApy != null)
    cells.push({
      kind: "stat",
      key: "apy",
      label: PENDLE_WORDS.effectiveFixedApy,
      changed: false,
      value: fixedApyWithheld(row.impliedApy)
        ? { none: `— ${fixedApyReason(row.impliedApy)}` }
        : {
            after: {
              text: apyText(row.impliedApy),
              info: tradeApyProv(row, tokens!),
              value: row.impliedApy.toFixed(6),
            },
          },
    });
  const router = ROUTER_NAME[row.router];
  cells.push({
    kind: "stat",
    key: "router",
    label: "Router",
    changed: false,
    value: {
      lines: [
        <LinkedValue
          key="r"
          explorer={{ chainId: PENDLE_CHAIN_ID, kind: "address", value: router.address }}
          context={`Router ${shortAddress(router.address)}`}
          label={router.name}
          className="link-muted text-xs"
        >
          {router.name} <OutArrow />
        </LinkedValue>,
        <span key="e" className="text-xs text-rb-500">
          {row.event}
        </span>,
      ],
    },
    sub: [{ content: side === "wallet" ? ROLE_WORDS[row.role] : partyWords(parties) }],
  });

  const slots: EventCardSlots = {
    event: {
      id,
      family: "pendle",
      txHash: row.txHash,
      blockNumber: row.block,
      timestamp: row.timestamp,
      number: eventNumber,
    },
    spine,
    head: {
      sameBlock: {
        off: "No same-block place is stated for this family's events yet.",
        standard: "S104",
      },
      label: eventLabel(row),
      ...(side === "market" && wallet && tokens
        ? {
            clauses: [
              <LinkedValue
                key="w"
                href={`${pendleWalletHref(wallet)}/${tokens.market.address}`}
                tip={`Pendle position of ${shortAddress(wallet)} →`}
                label={shortAddress(wallet)}
                className="font-mono text-xs text-rb-500 hover:text-foreground hover:underline"
                dataAttrs={{ "data-pendle-row-wallet": wallet }}
              >
                {shortAddress(wallet)}
              </LinkedValue>,
            ],
          }
        : {}),
      deltas: legs.slice(0, 2).flatMap(({ l, tok }) => {
        const n = units(l.amount, tok.decimals);
        return n == null
          ? []
          : [
              {
                value: n,
                raw: exact(l.amount, tok.decimals) ?? undefined,
                symbol: tok.symbol ?? "",
                address: tok.address,
                prov: legProv(row, tok, l.amount.replace(/^-/, "")),
              },
            ];
      }),
    },
    caption: "Router event",
    cells,
    ledgers: { off: "A router event moves tokens; the position's balances are on the card above.", standard: "S129" },
    explainer: {
      body: <PendleEventExplainer row={row} tokens={tokens} meta={meta} side={side} />,
    },
    learnMore: { off: "No learn-more modal is written for Pendle's events yet.", standard: "S132" },
  };
  return <EventCard slots={slots} avatar={null} />;
}

function partyWords(p?: { caller: string | null; receiver: string | null }): string {
  if (!p) return "";
  const c = p.caller ? shortAddress(p.caller) : "unknown";
  const r = p.receiver ? shortAddress(p.receiver) : "unknown";
  return c === r ? `Caller and receiver ${c}` : `Caller ${c}, receiver ${r}`;
}
