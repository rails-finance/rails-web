// The receipts of Lido's pages (rails-ops ui-jobs 570; the figures are
// lib/lido/stake.ts, the words lib/lido/words.ts): each figure traces to the
// stETH, wstETH and withdrawal-queue reads behind it, with the blocks they were
// read at. The past read stands on Ethereum's grid, the multiple of 7,200
// blocks 30 days below the head. Where the api's LIDO_INDEX_QUEUE answered from
// the index, a request's receipt names the mainnet Sieve's capture of the
// queue's logs through the index's checkpoint, and the head's reads beside it.
// The surface names no function or block (decision 0059 point 1); this module
// is where they live.

import { numberText } from "../utils/format.ts";
import type { Provenance, ProvInput } from "@/components/shared/provenance";
import type { LidoRequestRow, LidoStake, LidoTotals } from "@/lib/lido/stake";
import type { BlockRef, LidoProtocolRead, LidoStakeRead } from "@/lib/lido/types";
import { ethIsLoggedAmount, type LidoHistoryRead, type LidoHistoryRow } from "./history";
import { GRID, STETH, WSTETH } from "./types";

const n = (v: number) => v.toLocaleString("en-US");
const date = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const at = (b: BlockRef) => `block ${n(b.block)} (${date(b.time)})`;
const fig = (x: number) => numberText(x, { maximumSignificantDigits: 10 });

export interface LidoReceiptContext {
  s: LidoStake;
  r: LidoStakeRead;
}

const stethC = (r: { steth: string }) => ({ name: "Lido stETH", address: r.steth });
const wstethC = (r: { wsteth: string }) => ({ name: "Lido wstETH", address: r.wsteth });
const queueC = (r: { queue: string }) => ({ name: "Lido WithdrawalQueueERC721", address: r.queue });
const via = (blocks: string) => `rails-server · eth_call @ ${blocks}`;
const headVia = (r: { head: BlockRef }) => via(`block ${n(r.head.block)}`);
const bothVia = (r: { head: BlockRef; then: BlockRef }) => via(`blocks ${n(r.then.block)} and ${n(r.head.block)}`);
const chain = (label: string, value: string): ProvInput => ({ label, value, kind: "chain", pclass: "state" });
const derived = (label: string, value: string): ProvInput => ({ label, value, kind: "derived" });
const logged = (label: string, value: string): ProvInput => ({ label, value, kind: "chain", pclass: "emitted" });
/** The index's read of the queue, through its checkpoint (as Uniswap's receipts name Rails's index). */
const indexVia = (through: number) => `rails-server · Rails's index of Ethereum (Sieve), through block ${n(through)}`;
const thenAt = (r: { then: BlockRef }) => `${at(r.then)}, ${GRID}`;

/** The stake card's figures. */
export function cardProv(key: "stake" | "steth" | "wsteth" | "rate", c: LidoReceiptContext): Provenance {
  const { s, r } = c;
  const source = { block: r.head.block };
  switch (key) {
    case "stake":
      return {
        kind: "chain-derived",
        pclass: "state",
        source,
        summary: `Stake now — the wallet's stETH shares and its wstETH, one share each, valued in ETH by stETH at ${at(r.head)}: ${fig(s.now.eth)} ETH.`,
        contract: stethC(r),
        via: headVia(r),
        formula: "getPooledEthByShares(stETH.sharesOf + wstETH.balanceOf)",
        inputs: [
          chain(`stETH.sharesOf(${r.wallet})`, r.now.stethShares),
          { ...chain(`wstETH.balanceOf(${r.wallet})`, r.now.wstethBalance), contract: wstethC(r) },
          chain("getPooledEthByShares(total shares)", r.now.totalEth),
        ],
      };
    case "steth":
      return {
        kind: "chain",
        pclass: "state",
        source,
        summary: `stETH — the wallet's stETH balance and shares at ${at(r.head)}. The balance is the ETH its shares are worth.`,
        contract: stethC(r),
        via: headVia(r),
        inputs: [
          chain(`balanceOf(${r.wallet})`, r.now.stethBalance),
          chain(`sharesOf(${r.wallet})`, r.now.stethShares),
        ],
      };
    case "wsteth":
      return {
        kind: "chain-derived",
        pclass: "state",
        source,
        summary: `wstETH — the wallet's wstETH at ${at(r.head)}, one stETH share each, valued in ETH by stETH at the same block.`,
        contract: wstethC(r),
        via: headVia(r),
        formula: "stETH.getPooledEthByShares(balanceOf)",
        inputs: [
          chain(`balanceOf(${r.wallet})`, r.now.wstethBalance),
          { ...chain("stETH.getPooledEthByShares(balance)", r.now.wstethEth), contract: stethC(r) },
        ],
      };
    case "rate":
      return rateProv(r, s.rateGrowth);
  }
}

function rateProv(r: LidoStakeRead | LidoProtocolRead, g: number): Provenance {
  return {
    kind: "derived",
    pclass: "state",
    source: { block: r.head.block },
    summary: `Share rate — the ETH per stETH share at ${at(r.head)}, and its change since ${thenAt(r)}.`,
    contract: stethC(r),
    via: bothVia(r),
    formula: "getPooledEthByShares(1e18) · head ÷ getPooledEthByShares(1e18) · then − 1",
    inputs: [
      chain("getPooledEthByShares(1e18) · head", r.now.rate),
      chain("getPooledEthByShares(1e18) · then", r.past.rate),
      derived("change", `${fig(g * 100)}%`),
    ],
  };
}

/** A readout line. */
export function lineProv(key: "shares" | "rate" | "earned", c: LidoReceiptContext): Provenance {
  const { s, r } = c;
  const source = { block: r.head.block };
  if (key === "rate") return rateProv(r, s.rateGrowth);
  if (key === "shares")
    return {
      kind: "derived",
      pclass: "state",
      source,
      summary: `Shares — the wallet's stETH shares plus its wstETH at ${at(r.head)} and at ${thenAt(r)}.`,
      contract: stethC(r),
      via: bothVia(r),
      formula: "(sharesOf + wstETH.balanceOf) · head − (sharesOf + wstETH.balanceOf) · then",
      inputs: [
        chain("sharesOf · head", r.now.stethShares),
        { ...chain("wstETH.balanceOf · head", r.now.wstethBalance), contract: wstethC(r) },
        chain("sharesOf · then", r.past.stethShares),
        { ...chain("wstETH.balanceOf · then", r.past.wstethBalance), contract: wstethC(r) },
        derived("change", fig(s.shareChange)),
      ],
    };
  return {
    kind: "derived",
    pclass: "state",
    source,
    summary: `Earned — the shares the wallet held at ${thenAt(r)} and still holds, times the share rate at ${at(r.head)} less the rate then.`,
    contract: stethC(r),
    via: bothVia(r),
    formula: "shares then × (getPooledEthByShares(1e18) · head − getPooledEthByShares(1e18) · then) ÷ 1e18",
    inputs: [
      derived("shares then", fig(s.then.shares)),
      chain("getPooledEthByShares(1e18) · head", r.now.rate),
      chain("getPooledEthByShares(1e18) · then", r.past.rate),
      derived("earned, ETH", s.earned === null ? "not stated" : fig(s.earned)),
    ],
  };
}

/** A withdrawal request's row. */
export function requestProv(q: LidoRequestRow, r: LidoStakeRead): Provenance {
  const raw = r.requests.rows.find((x) => x.id === q.id)!;
  const claim = q.state === "claimable";
  const headReads = [
    ...(raw.hint ? [chain(`findCheckpointHints([${q.id}], 1, ${r.requests.lastCheckpointIndex})`, raw.hint)] : []),
    ...(claim ? [chain(`getClaimableEther([${q.id}], [${raw.hint}])`, raw.claimableEth ?? "no answer")] : []),
  ];
  if (raw.source === "index") {
    const through = raw.indexCheckpoint ?? r.requests.indexCheckpoint ?? r.head.block;
    return {
      kind: "chain",
      pclass: "emitted",
      source: { block: through },
      summary: `Withdrawal request ${q.id} — its stETH and shares when it was made, its time, its holder, and whether it was finalized and claimed, as the withdrawal queue's logs record them. Whether this wallet holds it is read from the queue at ${at(r.head)}.${claim ? " Its claimable ETH is read there with the checkpoint hint the queue gives for it." : ""}`,
      contract: queueC(r),
      via: indexVia(through),
      inputs: [
        logged("WithdrawalRequested · amountOfStETH", raw.amountOfStETH),
        logged("amountOfShares", raw.amountOfShares),
        logged("timestamp", String(raw.timestamp)),
        logged(
          "finalized (WithdrawalsFinalized, or an id at or below the last finalized id at the head)",
          String(raw.isFinalized),
        ),
        logged("claimed (WithdrawalClaimed)", String(raw.isClaimed)),
        ...(raw.claimedEth != null ? [logged("WithdrawalClaimed · amountOfETH", raw.claimedEth)] : []),
        logged("holder after the last Transfer", raw.owner ?? "none: claimed"),
        chain(`getWithdrawalRequests(${r.wallet}) · holds ${q.id} · ${at(r.head)}`, String(q.held)),
        ...headReads,
      ],
    };
  }
  return {
    kind: "chain",
    pclass: "state",
    source: { block: r.head.block },
    summary: `Withdrawal request ${q.id} — its stETH and shares when it was made, its time, and whether the queue has finalized it and it was claimed, at ${at(r.head)}.${claim ? " Its claimable ETH is read with the checkpoint hint the queue gives for it." : ""}`,
    contract: queueC(r),
    via: headVia(r),
    inputs: [
      chain(`getWithdrawalStatus([${q.id}]) · amountOfStETH`, raw.amountOfStETH),
      chain("amountOfShares", raw.amountOfShares),
      chain("timestamp", String(raw.timestamp)),
      chain("isFinalized", String(raw.isFinalized)),
      chain("isClaimed", String(raw.isClaimed)),
      ...headReads,
    ],
  };
}

/** The stETH waiting, or the ETH ready to claim, over the held requests. */
export function queueProv(key: "waiting" | "claimable", rows: LidoRequestRow[], r: LidoStakeRead): Provenance {
  const waiting = key === "waiting";
  return {
    kind: "chain-derived",
    pclass: "state",
    source: { block: r.head.block },
    summary: waiting
      ? `Waiting to withdraw. The stETH locked in this wallet's ${n(rows.length)} requests the queue has not finalized at ${at(r.head)}.`
      : `Ready to claim. The ETH the queue pays for this wallet's ${n(rows.length)} finalized requests at ${at(r.head)}.`,
    contract: queueC(r),
    via: headVia(r),
    formula: waiting
      ? "Σ amountOfStETH over the requests not finalized"
      : "Σ getClaimableEther over the finalized requests",
    inputs: rows.slice(0, 12).map((q) => chain(`request ${q.id}`, fig(waiting ? q.steth : (q.claimable ?? 0)))),
  };
}

/** The requests section's finder: the ids the queue holds for the wallet. */
export function requestsFinderProv(r: LidoStakeRead): Provenance {
  const ever = r.requests.everOwnedCount;
  if (r.requests.source === "index" && ever != null) {
    const through = r.requests.indexCheckpoint ?? r.head.block;
    return {
      kind: "chain",
      pclass: "emitted",
      source: { block: r.head.block },
      summary: `Requests found — every withdrawal request this wallet has owned, as the withdrawal queue's logs record them, and any it owns now that they do not yet show: ${n(ever)}. The ids the queue holds for this wallet at ${at(r.head)}: ${n(r.requests.count)}.`,
      contract: queueC(r),
      via: `${indexVia(through)}; eth_call @ block ${n(r.head.block)}`,
      inputs: [
        logged(`requests owned (WithdrawalRequested and Transfer) · through block ${n(through)}`, n(ever)),
        chain(`getWithdrawalRequests(${r.wallet})`, n(r.requests.count)),
        chain("getLastFinalizedRequestId", r.requests.lastFinalizedRequestId),
      ],
    };
  }
  return {
    kind: "chain",
    pclass: "state",
    source: { block: r.head.block },
    summary: `Requests found — the withdrawal request ids the queue holds for this wallet at ${at(r.head)}: ${n(r.requests.count)}.`,
    contract: queueC(r),
    via: headVia(r),
    inputs: [
      chain(`getWithdrawalRequests(${r.wallet})`, n(r.requests.count)),
      chain("getLastFinalizedRequestId", r.requests.lastFinalizedRequestId),
    ],
  };
}

/** The contracts a stake page reads, for its read stamp. */
export function readContracts(r: LidoStakeRead) {
  return [
    {
      name: "Lido stETH",
      address: r.steth,
      reads: "sharesOf(wallet), balanceOf(wallet), getPooledEthByShares(shares)",
    },
    { name: "Lido wstETH", address: r.wsteth, reads: "balanceOf(wallet)" },
    {
      name: "Lido WithdrawalQueueERC721",
      address: r.queue,
      reads:
        "getWithdrawalRequests(wallet), getWithdrawalStatus(ids), getLastFinalizedRequestId, getLastCheckpointIndex, findCheckpointHints, getClaimableEther",
    },
  ];
}

/** The front door's totals. */
export function totalsProv(
  key: "pooled" | "shares" | "rate" | "queue",
  r: LidoProtocolRead,
  t: LidoTotals,
): Provenance {
  const source = { block: r.head.block };
  switch (key) {
    case "pooled":
      return {
        kind: "chain",
        pclass: "state",
        source,
        summary: `Ether staked — all the ether stETH accounts for at ${at(r.head)}: ${fig(t.pooledEth)} ETH.`,
        contract: stethC(r),
        via: headVia(r),
        inputs: [chain("getTotalPooledEther()", r.now.totalPooledEther)],
      };
    case "shares":
      return {
        kind: "chain",
        pclass: "state",
        source,
        summary: `Shares — all stETH shares outstanding at ${at(r.head)}: ${fig(t.shares)}.`,
        contract: stethC(r),
        via: headVia(r),
        inputs: [chain("getTotalShares()", r.now.totalShares)],
      };
    case "rate":
      return rateProv(r, t.rateGrowth);
    case "queue":
      return {
        kind: "chain",
        pclass: "state",
        source,
        summary: `Waiting to withdraw — the stETH in requests the withdrawal queue has not finalized at ${at(r.head)}, and their count.`,
        contract: queueC(r),
        via: headVia(r),
        formula: "requests waiting = getLastRequestId − getLastFinalizedRequestId",
        inputs: [
          chain("unfinalizedStETH()", r.now.unfinalizedStETH),
          chain("getLastRequestId()", r.now.lastRequestId),
          chain("getLastFinalizedRequestId()", r.now.lastFinalizedRequestId),
        ],
      };
  }
}

/** A history row's figures: the token's Transfer log (and stETH's TransferShares beside it), read from Rails's
 *  index, and the row's worth at the last oracle report at or before its block. */
export function transferProv(
  key: "amount" | "shares" | "eth" | "counterparty",
  row: LidoHistoryRow,
  read: Pick<LidoHistoryRead, "owner" | "checkpoint">,
): Provenance {
  const token =
    row.token === "steth" ? { name: "Lido stETH", address: STETH } : { name: "Lido wstETH", address: WSTETH };
  const symbol = row.token === "steth" ? "stETH" : "wstETH";
  const base = {
    source: { block: row.block, txHash: row.txHash },
    contract: token,
    via: indexVia(read.checkpoint.block),
  };
  const transfer = logged(`Transfer · ${row.direction} · block ${n(row.block)}`, row.amount);
  switch (key) {
    case "amount":
      return {
        ...base,
        kind: "chain",
        pclass: "emitted",
        summary: `Amount — the ${symbol} this transfer moved, as its Transfer log states it, at block ${n(row.block)}.`,
        inputs: [transfer],
      };
    case "counterparty":
      return {
        ...base,
        kind: "chain",
        pclass: "emitted",
        summary: `Other side — the address on the other side of this ${symbol} transfer, from its Transfer log at block ${n(row.block)}.`,
        inputs: [logged("Transfer · from or to", row.counterparty)],
      };
    case "shares":
      return {
        ...base,
        kind: "chain",
        pclass: "emitted",
        summary:
          row.token === "steth"
            ? `Shares — the stETH shares this transfer moved, as its TransferShares log states them, at block ${n(row.block)}.`
            : `Shares — the stETH shares this transfer moved: one wstETH is one share, so the figure is the Transfer log's amount.`,
        inputs: [row.token === "steth" ? logged("TransferShares · sharesValue", row.shares ?? "") : transfer],
      };
    case "eth":
      // A stETH row from before the share logs: its ETH figure is the logged amount, no rate applied.
      if (ethIsLoggedAmount(row))
        return {
          ...base,
          kind: "chain",
          pclass: "emitted",
          summary: `Worth in ETH — the stETH this transfer moved, as its Transfer log states it at block ${n(row.block)}, valued one-for-one in ETH: stETH logged no shares then.`,
          inputs: [transfer],
        };
      return {
        ...base,
        kind: "chain-derived",
        pclass: "emitted",
        summary: `Worth in ETH — this transfer's shares at the last oracle report at or before block ${n(row.block)}.`,
        formula: "shares × postTotalPooledEther ÷ postTotalShares, rounded down",
        inputs: [
          row.shares != null ? logged("shares", row.shares) : transfer,
          ...(row.postTotalPooledEther && row.postTotalShares
            ? [logged("postTotalPooledEther", row.postTotalPooledEther), logged("postTotalShares", row.postTotalShares)]
            : [derived("worth in ETH (wei)", row.eth ?? "")]),
        ],
      };
  }
}
