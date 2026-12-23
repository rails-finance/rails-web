// Makes the Liquity V1 Trove page's fixtures (lib/liquity-v1/trove-page-fixture.ts)
// from the recorded Troves the verifiers hold
// (scripts/verify/fixtures/liquity-flows-v1-*.json), under made-up owners:
// `sample` is an open Trove redeemed four times, with a made-up live read
// carrying its last recorded balances; `closed` a wallet's last three lives,
// each ended by a redemption; `liquidated` a Recovery Mode liquidation whose
// leftover ETH is made up to be still unclaimed. The receipts' amounts are
// worked out from the rows. Reads nothing live.
//
//   npx tsx scripts/fixtures/liquity-v1-trove-page/build.ts

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { LiquityV1PositionChainResponse } from "@/lib/api/fetch-liquity-v1-position";
import type { LiquityV1FlowRead } from "@/lib/liquity-v1/flows";
import type { LiquityV1SeededReads } from "@/lib/liquity-v1/use-event-read";
import { isLiquityV1Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { LiquityV1PositionSummary } from "@/lib/sources/api/liquity-v1-positions";

const DIR = import.meta.dirname;
const DAY = 86_400;
const epochOf = (e: { context: { data: { epoch?: number } } }) => e.context.data.epoch ?? 1;
const raw = (n: number) => (BigInt(Math.round(n * 1e9)) * BigInt(1e9)).toString();

interface Recorded {
  events: BaseActivityEvent[];
  reads: Record<string, LiquityV1FlowRead>;
  surplus: Record<string, { tx: string; eth: number; claimed: boolean }>;
}

function make(o: { name: string; from: string; wallet: string; since?: number; waiting?: boolean }) {
  const recorded = JSON.parse(
    readFileSync(path.join(DIR, `../../verify/fixtures/liquity-flows-v1-${o.from}.json`), "utf8"),
  ) as Recorded;
  const rows = recorded.events
    .filter(isLiquityV1Event)
    .filter((e) => epochOf(e) >= (o.since ?? 0))
    .map((e) => ({ ...e, wallet: o.wallet }));
  const reads: LiquityV1SeededReads = { events: {}, surplus: {} };
  for (const e of rows) {
    const d = e.context.data;
    const tx = e.txHash.toLowerCase();
    const read = recorded.reads[tx];
    const credit = Object.values(recorded.surplus).find((s) => s.tx === tx);
    const [coll, debt] = [Number(d.collDelta), Number(d.debtDelta)];
    const opened = d.eventType === "openTrove";
    const liquidated = d.eventType === "liquidation";
    if (read || liquidated)
      reads.events[tx] = {
        txHash: tx,
        blockNumber: e.blockNumber,
        priceUsd: read?.priceUsd ?? d.priceAtBlock?.usd ?? null,
        sender: o.wallet,
        borrowingFee: read?.borrowingFee ?? null,
        lusdMintedToOwner: String(Math.max(0, debt - Number(read?.borrowingFee ?? 0) - (opened ? 200 : 0))),
        lusdBurnedFromOwner: String(liquidated ? 0 : Math.max(0, -debt)),
        reserveMinted: opened ? "200" : "0",
        reserveBurned: "0",
        ethToOwner: String(liquidated ? 0 : Math.max(0, -coll)),
        liquidation: liquidated
          ? {
              trovesInTx: 1,
              share: "trove",
              recoveryMode: true,
              liquidator: "0x5a7e00000000000000000000000000000000beef",
              liquidatorLusd: "200",
              liquidatorEth: String(-coll * 0.005),
              stabilityPoolDebt: String(-debt),
              stabilityPoolEth: String(-coll * 0.995 - (credit?.eth ?? 0)),
              redistributedDebt: "0",
              redistributedEth: "0",
              surplusEth: String(credit?.eth ?? 0),
            }
          : null,
      };
    if (credit)
      reads.surplus[tx] = {
        blockNumber: e.blockNumber + 7200,
        pool: "0x3d32e8b97ed5881324241cf03b2da5e2ebce5521",
        surplusRaw: raw(credit.eth),
        balanceRaw: o.waiting ? raw(credit.eth) : "0",
        claimableRaw: o.waiting ? raw(credit.eth) : "0",
        decimals: 18,
        claimed: o.waiting
          ? null
          : {
              block: e.blockNumber + 300,
              txHash: `0x${"c1".repeat(32)}`,
              timestamp: e.timestamp + 3600,
              paidRaw: raw(credit.eth),
            },
      };
  }
  const summaries: LiquityV1PositionSummary[] = [...new Set(rows.map(epochOf))].map((epoch) => {
    const life = rows.filter((e) => epochOf(e) === epoch);
    const last = life[life.length - 1];
    const count = (kind: string) => life.filter((e) => e.context.data.eventType === kind).length;
    const [collateral, debt] = [Number(last.context.data.collAfter), Number(last.context.data.debtAfter)];
    return {
      wallet: o.wallet,
      epoch,
      status: last.context.data.eventType === "liquidation" ? "liquidated" : debt > 0 ? "open" : "closed",
      collateral,
      debt,
      collateralRaw: raw(collateral),
      debtRaw: raw(debt),
      peakCollateral: Math.max(...life.map((e) => Number(e.context.data.collAfter))),
      peakDebt: Math.max(...life.map((e) => Number(e.context.data.debtAfter))),
      lastActivityAt: last.timestamp,
      lastBlockNumber: last.blockNumber,
      lastTxHash: last.txHash,
      txCount: life.length - count("redemption") - count("liquidation"),
      liquidationCount: count("liquidation"),
      redemptionCount: count("redemption"),
      closedByRedemption: last.context.data.eventType === "redemption" && debt === 0,
    };
  });
  const last = rows[rows.length - 1];
  const s = summaries[summaries.length - 1];
  const price = recorded.reads[last.txHash.toLowerCase()]?.priceUsd ?? last.context.data.priceAtBlock?.usd ?? 0;
  const open = s.status === "open";
  const chain: LiquityV1PositionChainResponse = {
    wallet: o.wallet,
    blockNumber: last.blockNumber + (10 * DAY) / 12,
    troveStatus: open ? "active" : s.status === "liquidated" ? "closedByLiquidation" : "closedByRedemption",
    coll: s.collateral,
    debt: s.debt,
    recordedColl: s.collateral,
    recordedDebt: s.debt,
    pendingEthReward: 0,
    pendingLusdReward: 0,
    price,
    priceStale: false,
    icr: open ? (s.collateral * price) / s.debt : null,
    mcr: 1.1,
    ccr: 1.5,
    tcr: 3.4,
    recoveryMode: false,
    borrowingRate: 0.005,
    redemptionRate: 0.005,
    trovesCount: 420,
    debtInFront: open ? 4_100_000 : null,
    trovesAhead: open ? 37 : null,
    queueDebtTotal: open ? 28_000_000 : null,
    chainStale: false,
  };
  const out = { wallet: o.wallet, summaries, events: rows, chain, reads };
  writeFileSync(path.join(DIR, `${o.name}.json`), `${JSON.stringify(out, null, 1)}\n`);
  console.log(o.name, `/ethereum/liquity-v1/${o.wallet}?fixture=${o.name}`, s.status, s.collateral, s.debt, price);
}

const owner = (n: number) => `0x5a7e0000000000000000000000000000000000${String(n).padStart(2, "0")}`;
make({ name: "sample", from: "redeemed", wallet: owner(1) });
make({ name: "closed", from: "lives", wallet: owner(2), since: 7 });
make({ name: "liquidated", from: "liquidated", wallet: owner(3), waiting: true });
