"use client";

// One stETH or wstETH transfer on a Lido wallet's history (lib/lido/history.ts),
// on the shared event card. The card follows Sky Savings' event card
// (components/protocol/sky-savings/sky-savings-event-card.tsx), whose rows are
// a token holder's transfers too:
//   T1 — the kind (lib/lido/history.ts `transferKind`), the other side as its
//        clause on a plain transfer, and the
//        amount in its token with its worth in ETH beside it where an oracle
//        report rates it.
//   T2 — the amount, the stETH shares it moved where logged, and its worth in
//        ETH, each with its receipt; the stake before and after it as a sheet
//        where the page knows what the wallet held (lido-sheet.tsx).
//   T3 — what the transfer did, and why a share or ETH figure is missing.
//
// Spine: the wallet on the left. A token in comes left and a token out goes
// right; a plain transfer is custody (the paper plane).

import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import { EventLedgerContext, ROW_CELLS } from "@/components/shared/event-ledger-context";
import type { SpineColumnProps, SpineTokenRow } from "@/components/shared/spine-column";
import {
  PartyChip,
  type ChainTruthDelta,
  type ChainTruthRowSpec,
  type ChainTruthStat,
} from "@/components/shared/chain-truth-event";
import { useStatCells } from "@/components/shared/chain-truth-cells";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { useContext } from "react";
import {
  weiExact,
  weiNumber,
  type LidoHistoryRead,
  type LidoHistoryRow,
  type LidoTransferKind,
} from "@/lib/lido/history";
import { transferProv } from "@/lib/lido/provenance";
import { lidoTransferBullets } from "@/lib/lido/explainer-clauses";
import type { RowStake } from "@/lib/lido/stake-after";
import { STETH, WSTETH, type LidoStakeRead } from "@/lib/lido/types";
import { lidoSheet } from "@/components/protocol/lido/lido-sheet";
import { HISTORY, num } from "@/lib/lido/words";

const ETH = { symbol: "ETH", address: "0x0000000000000000000000000000000000000000" };

/** The head's amount and ETH figures: the value signed as the row moved the wallet, out rows (sent, unwrapped,
 *  queued, a wrap's stETH leg) negative, their ETH included, a transfer to self positive; the exact figure the
 *  tip and receipt state is bare, the same string the opened card's cell registers, so the head and the cell
 *  share one receipt (receipts are keyed by label, value and symbol). */
export function transferFigures(row: LidoHistoryRow, kind: LidoTransferKind) {
  const sign = kind !== "self" && row.direction === "out" ? -1 : 1;
  const figure = (raw: string) => ({ value: sign * weiNumber(raw), exact: weiExact(raw) });
  return { amount: figure(row.amount), eth: row.eth != null ? figure(row.eth) : null };
}

export function LidoTransferCard({
  row,
  kind,
  read,
  held,
  id,
  eventNumber,
  isLast,
}: {
  row: LidoHistoryRow;
  /** The row's kind among its neighbours (lib/lido/history.ts `transferKinds`). */
  kind: LidoTransferKind;
  read: Pick<LidoHistoryRead, "owner" | "checkpoint">;
  /** What the wallet held around the transfer, and the read it is worked back from. */
  held?: { stake: RowStake; r: LidoStakeRead };
  id: string;
  eventNumber?: number;
  isLast?: boolean;
}) {
  const toCells = useStatCells(true);
  const page = useContext(EventPageContext) != null;
  const token = row.token === "steth" ? { symbol: "stETH", address: STETH } : { symbol: "wstETH", address: WSTETH };
  const amount = weiNumber(row.amount);
  const amountProv = transferProv("amount", row, read);
  const ethProv = row.eth != null ? transferProv("eth", row, read) : null;
  const isTransfer = kind === "received" || kind === "sent";
  const out = row.direction === "out";
  const figures = transferFigures(row, kind);

  // ── T1 ────────────────────────────────────────────────────────────────────
  const deltas: ChainTruthDelta[] = [
    {
      ...figures.amount,
      symbol: token.symbol,
      address: token.address,
      prov: amountProv,
      suffix: token.symbol,
    },
  ];
  if (figures.eth && ethProv)
    deltas.push({
      ...figures.eth,
      symbol: ETH.symbol,
      prov: ethProv,
      label: HISTORY.worth,
      suffix: ETH.symbol,
      noSpineCounterpart: true,
    });
  const tokens: SpineTokenRow[] =
    kind === "self"
      ? []
      : [
          {
            symbol: token.symbol,
            address: token.address,
            direction: isTransfer ? (out ? "left" : "right") : out ? "right" : "left",
            value: amount,
            verb: HISTORY.leg[kind],
            ...(isTransfer ? { badge: "send" as const } : {}),
          },
        ];
  const party: ChainTruthRowSpec["party"] =
    kind === "received" || kind === "sent"
      ? {
          prefix: kind === "sent" ? "to" : "from",
          address: row.counterparty.toLowerCase(),
          prov: transferProv("counterparty", row, read),
        }
      : undefined;
  const sameBlock = {
    off: "No same-block place is stated for Lido's transfers yet.",
    standard: "S104",
  } as const;
  const spec: ChainTruthRowSpec = page
    ? { sameBlock, label: HISTORY.kind[kind], custody: isTransfer, custodyLabel: isTransfer, deltas, party }
    : {
        sameBlock,
        label: HISTORY.kind[kind],
        deltas,
        clauses: party ? [<PartyChip key="party" party={party} />] : undefined,
      };

  // ── T2 ────────────────────────────────────────────────────────────────────
  const stats: (ChainTruthStat & { key: string })[] = [
    {
      key: "amount",
      label: HISTORY.cells.amount,
      value: weiExact(row.amount),
      symbol: token.symbol,
      address: token.address,
      prov: amountProv,
      echo: true,
    },
  ];
  if (row.shares != null)
    stats.push({
      key: "shares",
      label: HISTORY.cells.shares,
      value: weiExact(row.shares),
      symbol: "",
      prov: transferProv("shares", row, read),
    });
  if (row.eth != null && ethProv)
    stats.push({
      key: "eth",
      label: HISTORY.cells.eth,
      value: weiExact(row.eth),
      symbol: ETH.symbol,
      prov: ethProv,
      echo: true,
    });

  // ── T3 ────────────────────────────────────────────────────────────────────
  const { first, bullets } = lidoTransferBullets(row, kind, num(amount));

  const spine: SpineColumnProps =
    tokens.length === 0 ? { icon: "no-change", isLast: !!isLast } : { tokens, isLast: !!isLast };

  const sheet = held && lidoSheet({ row, kind, stake: held.stake, read, r: held.r });
  const slots: EventCardSlots = {
    event: {
      id,
      family: "lido",
      txHash: row.txHash,
      blockNumber: row.block,
      timestamp: row.time,
      number: eventNumber,
    },
    spine,
    head: spec,
    caption: HISTORY.kind[kind],
    // A transfer received: the sender acted.
    actor: kind === "received" ? { byOwner: false } : undefined,
    cells: toCells(stats),
    ...(sheet ? { sheet } : {}),
    ledgers: {
      off: "Lido's transfer cells draw no ledger: no ledger provider is built for them yet.",
      standard: "S129",
    },
    explainer: { body: <ProseExplainer items={bullets} />, first },
    learnMore: { off: "No learn-more modal is written for Lido's transfers yet.", standard: "S132" },
  };

  return (
    <EventLedgerContext.Provider value={ROW_CELLS}>
      <div className="contents" data-anatomy="U13.1" data-lido-transfer={kind}>
        <EventCard slots={slots} avatar={null} />
      </div>
    </EventLedgerContext.Provider>
  );
}
