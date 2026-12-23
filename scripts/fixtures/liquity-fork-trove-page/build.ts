// Makes the fork Trove pages' fixtures (lib/liquity-fork/trove-page-fixture.ts)
// from the one recorded Ebisu Trove the verifiers hold
// (scripts/verify/fixtures/liquity-flows-ebisu-redist.json). `closed` is that
// Trove; the others are made up from its rows, under a made-up ID and owner:
// `sample` is its history part way, still open; Asymmetry's are the same rows
// as a tBTC Trove, at a twentieth of the collateral and twenty times the
// price; `dormant` is a later part, below the minimum debt, on a branch under
// its critical ratio at a price that did not refresh. Reads nothing live.
//
//   npx tsx scripts/fixtures/liquity-fork-trove-page/build.ts

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildEbisuTimeline, type MvRow } from "@/lib/sources/api/ebisu-timeline";
import { buildAsymmetryTimeline } from "@/lib/sources/api/asymmetry-timeline";
import type { LiquityForkTroveChainResponse } from "@/lib/api/fetch-liquity-fork-position";

const DIR = import.meta.dirname;
const recorded = JSON.parse(
  readFileSync(path.join(DIR, "../../verify/fixtures/liquity-flows-ebisu-redist.json"), "utf8"),
) as { rows: MvRow[]; collateralType: string; troveId: string };

const OWNER = "0x5a7e00000000000000000000000000000000c0de";
const DAY = 86_400;
const units = (raw: string) => Number(raw) / 1e18;

interface Spec {
  file: string;
  fork: "ebisu" | "asymmetry";
  symbol: string;
  key: string;
  troveId: string;
  /** How many of the recorded rows, oldest first. */
  take: number;
  mcr: number;
  /** The collateral's divisor, and the price's multiple. */
  scale?: number;
  live?: Partial<LiquityForkTroveChainResponse>;
}

function rowsOf(s: Spec): MvRow[] {
  const by = s.scale ?? 1;
  const down = (v: string | null) => (v == null ? v : (BigInt(v) / BigInt(by)).toString());
  return recorded.rows.slice(0, s.take).map((r) => {
    const row = { ...r, collateral: s.key, trove_id: s.troveId } as unknown as Record<string, string | null>;
    if (by !== 1) {
      for (const k of Object.keys(row)) if (/(^|_)coll(_|$)|^stake$/.test(k)) row[k] = down(row[k]);
      for (const k of Object.keys(row))
        if (/price/.test(k) && /^[\d.]+$/.test(row[k] ?? "") && k !== "tx_gas_price") {
          // The logs' prices are integers, the feed's a decimal.
          const v = row[k] as string;
          row[k] = v.includes(".") ? String(Number(v) * by) : (BigInt(v) * BigInt(by)).toString();
        }
    }
    return row as unknown as MvRow;
  });
}

function make(s: Spec) {
  const rows = rowsOf(s);
  const last = rows[rows.length - 1] as unknown as Record<string, string>;
  const build = s.fork === "ebisu" ? buildEbisuTimeline : buildAsymmetryTimeline;
  const { events } = build(rows as never, s.symbol, s.troveId);
  const open = last.action !== "closeTrove";
  const coll = units(last.coll_after);
  const debt = units(last.debt_after);
  const price = Number(last.price_usd);
  const rate = Number(last.annual_interest_rate) / 1e16;
  const n = (k: string) => rows.map((r) => units((r as unknown as Record<string, string>)[k]));
  const own = rows.filter((r) => (r as unknown as Record<string, string>).action !== "redeemCollateral").length;
  const trove = {
    id: s.troveId,
    status: open ? "open" : "closed",
    isZombie: s.live?.status === "zombie",
    collateralType: s.symbol,
    collateral: coll,
    collateralRaw: last.coll_after,
    debt,
    debtRaw: last.debt_after,
    peakCollateral: Math.max(...n("coll_after")),
    peakDebt: Math.max(...n("debt_after")),
    interestRate: rate,
    isBatched: false,
    lastActivityAt: Number(last.block_timestamp),
    txCount: own,
    liquidationCount: 0,
    redemptionCount: rows.length - own,
    priceUsd: price,
    priceStale: false,
    collateralUsd: coll * price,
    collateralRatio: debt > 0 ? (coll * price) / debt : null,
    owner: open ? OWNER : null,
    lastOwner: OWNER,
    ownerEns: null,
    changedHands: false,
  };
  const interest = (debt * rate * 30) / 100 / 365;
  const entire = debt + interest;
  const chain: LiquityForkTroveChainResponse | null = open
    ? {
        protocol: s.fork,
        branch: s.key,
        symbol: s.symbol,
        troveId: s.troveId,
        blockNumber: Number(last.block_number) + (30 * DAY) / 12,
        status: "active",
        entireDebtRaw: (BigInt(last.debt_after) + BigInt(Math.round(interest * 1e6)) * BigInt(1e12)).toString(),
        entireDebt: entire,
        entireCollRaw: last.coll_after,
        entireColl: coll,
        collDecimals: 18,
        accruedInterest: interest,
        accruedBatchManagementFee: 0,
        redistDebtGain: 0,
        redistCollGain: 0,
        recordedDebt: debt,
        annualInterestRatePct: rate,
        annualInterestRateRaw: last.annual_interest_rate,
        priceUsd: price,
        priceStale: false,
        oracleDown: false,
        icr: (coll * price) / entire,
        mcr: s.mcr,
        ccr: 1.5,
        scr: 1.1,
        liqPriceUsd: (entire * s.mcr) / coll,
        branchDebt: 4_200_000,
        branchColl: (4_200_000 * 2.1) / price,
        branchTcr: 2.1,
        inSortedList: true,
        redeemedFirst: false,
        debtInFront: 310_000,
        trovesAhead: 6,
        chainStale: false,
        ...s.live,
      }
    : null;
  const out = { collateralType: s.symbol, troveId: s.troveId, trove, events, chain };
  writeFileSync(path.join(DIR, `${s.file}.json`), `${JSON.stringify(out, null, 1)}\n`);
  console.log(s.file, `/ethereum/${s.fork}/${s.symbol}/${s.troveId}?fixture=${s.file.split("-")[1]}`, coll, debt);
}

const MADE_UP = (n: number) => `5000000000000000000000000000000000000000000000000000000000000000000000000000${n}`;
const weeth = { fork: "ebisu", symbol: "weETH", key: "weeth", mcr: 1.2 } as const;
const tbtc = { fork: "asymmetry", symbol: "tBTC", key: "tbtc", mcr: 1.2, scale: 20 } as const;
make({ ...weeth, file: "ebisu-closed", troveId: recorded.troveId, take: recorded.rows.length });
make({ ...weeth, file: "ebisu-sample", troveId: MADE_UP(1), take: 13 });
make({
  ...tbtc,
  file: "asymmetry-dormant",
  troveId: MADE_UP(2),
  take: 25,
  live: {
    status: "zombie",
    inSortedList: false,
    redeemedFirst: true,
    debtInFront: 0,
    trovesAhead: 0,
    branchTcr: 1.42,
    priceStale: true,
  },
});
make({ ...tbtc, file: "asymmetry-sample", troveId: MADE_UP(3), take: 13 });
