// A Lido transfer's Figures as a balance sheet: the stake in ETH after the
// wallet's last transfer, the rewards since, this transfer, and the stake after
// it (lib/lido/stake-after.ts). A stake has no debt, so one side; Lido runs no
// dollar feed, so no dollar column. None where what the wallet held after is
// not known: the card's cells stand.

import {
  SHEET_NO_USD,
  SHEET_WORDS,
  wholeTransaction,
  type EventSheet,
  type SheetRow,
  type SheetStat,
} from "@/components/shared/event-sheet";
import {
  weiExact,
  weiNumber,
  type LidoHistoryRead,
  type LidoHistoryRow,
  type LidoTransferKind,
} from "@/lib/lido/history";
import { transferProv } from "@/lib/lido/provenance";
import { NATIVE } from "@/lib/shared/asset-roster";
import type { RowStake, StakeAt } from "@/lib/lido/stake-after";
import { rewardsProv, rowRateProv, sharesAtProv, stakeAtProv } from "@/lib/lido/stake-provenance";
import { STETH, WSTETH } from "@/lib/lido/types";
import { HISTORY, SHEET, num, rateText } from "@/lib/lido/words";
import type { Provenance } from "@/components/shared/provenance";

const ETH = { symbol: "ETH", address: NATIVE };
const amountOf = (raw: string) => num(weiNumber(raw));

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

  const token = row.token === "steth" ? { symbol: "stETH", address: STETH } : { symbol: "wstETH", address: WSTETH };
  const sign = row.direction === "self" ? "" : row.direction === "in" ? "+" : "−";
  const rows: SheetRow[] = [
    {
      key: "moved",
      label: SHEET.moved(HISTORY.leg[kind], token.symbol),
      amount: {
        text: `${sign}${amountOf(row.amount)}`,
        ...token,
        info: transferProv("amount", row, read),
        value: weiExact(row.amount),
      },
      tip: SHEET.tips.moved,
    },
  ];
  if (row.eth != null && row.token === "wsteth")
    rows.push({
      key: "worth",
      label: SHEET.worth,
      amount: {
        text: `${sign}${amountOf(row.eth)}`,
        ...ETH,
        info: transferProv("eth", row, read),
        value: weiExact(row.eth),
      },
      tip: SHEET.tips.worth,
    });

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
      ...(stake.inTx > 1 ? { tx: row.txHash } : {}),
    },
    stake.inTx,
  );
}
