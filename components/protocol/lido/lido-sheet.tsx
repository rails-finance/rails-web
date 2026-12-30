// A Lido transfer's Figures as a balance sheet: the stake in ETH after the
// wallet's last transfer, the rewards since, this transfer, and the stake after
// it (lib/lido/stake-after.ts). A stake has no debt, so one side; Lido runs no
// dollar feed, so no dollar column. None where what the wallet held after is
// not known: the card's cells stand. The stakes are the transaction's, so its
// other transfers have a row a kind, and before, the rows and after add up.

import {
  SHEET_NO_USD,
  SHEET_WORDS,
  wholeTransaction,
  type EventSheet,
  type SheetRow,
  type SheetStat,
} from "@/components/shared/event-sheet";
import {
  transferKinds,
  weiExact,
  weiNumber,
  type LidoHistoryRead,
  type LidoHistoryRow,
  type LidoTransferKind,
} from "@/lib/lido/history";
import { groupWorthProv, othersProv, transferProv, worthUnratedProv } from "@/lib/lido/provenance";
import { NATIVE } from "@/lib/shared/asset-roster";
import { LIDO_TRANSFER_NOTES } from "@/lib/lido/receipt-notes";
import type { RowStake, StakeAt } from "@/lib/lido/stake-after";
import { rewardsProv, rowRateProv, sharesAtProv, stakeAtProv } from "@/lib/lido/stake-provenance";
import { STETH, WSTETH } from "@/lib/lido/types";
import { HISTORY, SHEET, num, rateText } from "@/lib/lido/words";
import type { Provenance } from "@/components/shared/provenance";

const ETH = { symbol: "ETH", address: NATIVE };
const amountOf = (raw: string) => num(weiNumber(raw));
const TOKEN = {
  steth: { symbol: "stETH", address: STETH },
  wsteth: { symbol: "wstETH", address: WSTETH },
};
const signOf = (r: LidoHistoryRow) => (r.direction === "self" ? "" : r.direction === "in" ? "+" : "−");
const sum = (raws: string[]) => raws.reduce((t, r) => t + BigInt(r), BigInt(0)).toString();
const signed = (r: LidoHistoryRow, raw: string) =>
  r.direction === "self" ? 0 : (r.direction === "out" ? -1 : 1) * weiNumber(raw);

/** What transfers of one kind moved: the amount, and a wstETH amount's worth
 *  in ETH, which the stakes are in. `own`: the event's transfer, else one of
 *  the transaction's others. A transfer to self has its row on its sheet, and
 *  no part in a group's sum. */
function movedRows(
  rows: LidoHistoryRow[],
  kind: LidoTransferKind,
  read: Pick<LidoHistoryRead, "owner" | "checkpoint">,
  own: boolean,
): SheetRow[] {
  const [row] = rows;
  const token = TOKEN[row.token];
  const word = SHEET.moved(HISTORY.leg[kind], token.symbol);
  const id = `${row.token}-${row.logIndex}`;
  const amount = sum(rows.map((r) => r.amount));
  const outsideSum = row.direction === "self" ? { parts: [] } : {};
  const out: SheetRow[] = [
    {
      ...outsideSum,
      key: `moved-${id}`,
      label: word,
      move: { word, amount: signed(row, amount), own },
      amount: {
        text: `${signOf(row)}${amountOf(amount)}`,
        ...token,
        info: own ? transferProv("amount", row, read) : othersProv("amount", rows, read),
        value: weiExact(amount),
      },
      tip: own ? SHEET.tips.moved : SHEET.tips.others,
    },
  ];
  // The worth of those an oracle report rates, saying how many are left out;
  // "—" with the reason where it rates none, which a group's sum leaves out and says so.
  const rated = rows.filter((r) => r.eth != null);
  if (row.token === "wsteth" && rated.length > 0) {
    const eth = sum(rated.map((r) => r.eth!));
    const unrated = rows.length - rated.length;
    out.push({
      ...outsideSum,
      key: `worth-${id}`,
      label: unrated > 0 ? SHEET.leavesOut(SHEET.worth, unrated) : SHEET.worth,
      move: { word: `${word}, in ETH`, amount: signed(row, eth), own },
      amount: {
        text: `${signOf(row)}${amountOf(eth)}`,
        ...ETH,
        info: own ? transferProv("eth", row, read) : othersProv("eth", rated, read, unrated),
        value: weiExact(eth),
      },
      tip: own ? SHEET.tips.worth : SHEET.tips.othersWorth,
    });
  } else if (row.token === "wsteth")
    out.push({
      ...outsideSum,
      leftOut: {
        label: SHEET.leavesOut,
        info: (n, all) => groupWorthProv(n, all, read),
      },
      key: `worth-${id}`,
      label: SHEET.worth,
      move: { word: `${word}, in ETH`, amount: 0, own },
      amount: { text: "—", ...ETH, info: worthUnratedProv(rows, read, own) },
      tip: (own ? LIDO_TRANSFER_NOTES.worthUnrated : LIDO_TRANSFER_NOTES.othersWorthUnrated).says,
    });
  return out;
}

/** The transaction's other transfers, a row a kind; one to self moves nothing. */
function otherRows(
  row: LidoHistoryRow,
  tx: LidoHistoryRow[],
  read: Pick<LidoHistoryRead, "owner" | "checkpoint">,
): SheetRow[] {
  const kinds = transferKinds(tx);
  const byKind = new Map<string, { kind: LidoTransferKind; rows: LidoHistoryRow[] }>();
  tx.forEach((r, i) => {
    if (r.direction === "self" || (r.token === row.token && r.logIndex === row.logIndex)) return;
    const k = `${r.token} ${kinds[i]}`;
    const at = byKind.get(k) ?? { kind: kinds[i], rows: [] };
    at.rows.push(r);
    byKind.set(k, at);
  });
  return [...byKind.values()].flatMap(({ kind, rows }) => {
    const parts = rows.map((r) => movedRows([r], kind, read, false));
    return movedRows(rows, kind, read, false).map((r, i) => ({
      ...r,
      key: `others-${r.key}`,
      label: i === 0 ? SHEET.others(r.move!.word, rows.length) : r.label,
      parts: parts.flatMap((p) => p[i] ?? []),
    }));
  });
}

export function lidoSheet({
  row,
  kind,
  stake,
  read,
}: {
  row: LidoHistoryRow;
  kind: LidoTransferKind;
  stake: RowStake;
  read: Pick<LidoHistoryRead, "owner" | "checkpoint">;
}): EventSheet | undefined {
  const { before, after, previous } = stake;
  if (after?.eth == null) return undefined;
  const inEth = (key: string, label: string, wei: bigint, info: Provenance, tip: string): SheetRow => ({
    key,
    label,
    amount: { text: amountOf(wei.toString()), ...ETH, info, value: weiExact(wei.toString()) },
    tip,
  });
  const at = (when: "before" | "after", s: StakeAt, x: LidoHistoryRow) => stakeAtProv(when, s, x);

  const carry: SheetRow[] = [];
  if (previous?.after?.eth != null && before?.eth != null && previous.after.eth > BigInt(0)) {
    const last = previous.after.eth;
    const grew = before.eth - last;
    carry.push(
      inEth("last", SHEET_WORDS.last, last, stakeAtProv("last", previous.after, previous.row), SHEET.tips.last),
    );
    carry.push({
      key: "interest",
      label: SHEET.rewards,
      amount: {
        text: `${grew < BigInt(0) ? "−" : grew > BigInt(0) ? "+" : ""}${num(Math.abs(weiNumber(grew.toString())))}`,
        ...ETH,
        info: rewardsProv(grew, before.eth, last, row, previous.row.block),
        value: weiExact(grew.toString()),
      },
      tip: SHEET.tips.rewards,
    });
  }

  const token = TOKEN[row.token];
  const sign = signOf(row);
  const rows = [...movedRows([row], kind, read, true), ...otherRows(row, stake.tx, read)];

  const stats: SheetStat[] = [
    ...(row.shares != null
      ? [
          {
            key: "shares",
            label: HISTORY.cells.shares,
            value: {
              text: `${sign}${amountOf(row.shares)}`,
              info: transferProv("shares", row, read),
              value: weiExact(row.shares),
            },
          },
        ]
      : []),
    {
      key: "held",
      label: SHEET.sharesHeld,
      value: {
        text: amountOf(after.shares.toString()),
        info: sharesAtProv(after, row),
        value: weiExact(after.shares.toString()),
      },
      tip: SHEET.tips.sharesHeld,
    },
    ...(row.postTotalPooledEther && row.postTotalShares
      ? [
          {
            key: "rate",
            label: SHEET.rate,
            value: {
              text: rateText(weiNumber(row.postTotalPooledEther) / weiNumber(row.postTotalShares)),
              info: rowRateProv(row),
            },
            tip: SHEET.tips.rate,
          },
        ]
      : []),
  ];

  return wholeTransaction(
    {
      sides: [
        {
          side: "collateral",
          name: SHEET.side,
          icons: [token.symbol],
          iconAddresses: { [token.symbol]: token.address },
          carry,
          before:
            before?.eth != null && before.shares > BigInt(0)
              ? inEth("before", SHEET_WORDS.before, before.eth, at("before", before, row), SHEET.tips.before)
              : undefined,
          rows,
          total: SHEET_NO_USD,
          totalAmount: {
            text: amountOf(after.eth.toString()),
            ...ETH,
            info: at("after", after, row),
            value: weiExact(after.eth.toString()),
          },
          totalTip: SHEET.tips.total,
        },
      ],
      panels: [{ panel: "to-date", name: SHEET.shares, rows: stats }],
      // The stake is a transaction's, which may hold a wrap's two legs.
      ...(stake.tx.length > 1 ? { tx: row.txHash } : {}),
    },
    stake.tx.length,
  );
}
