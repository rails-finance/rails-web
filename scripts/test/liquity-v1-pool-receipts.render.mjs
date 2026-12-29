// Run by scripts/test/liquity-v1-pool-receipts.test.mjs through tsx: each saved
// event's receipts, and the live ones of each saved page with a chain read, with
// the operands each formula names and no row lists. Prints them as JSON.
import { readdirSync, readFileSync } from "node:fs";
import * as React from "react";
import { liquityV1DepositSlots } from "@/components/protocol/liquity/v1-sp-deposit-card";
import { LiquityV1DepositSinceTouchRow } from "@/components/protocol/liquity/v1-sp-since-touch";
import { spDepositSheet } from "@/components/protocol/liquity/v1-sp-sheet";
import { stStakeSheet } from "@/components/protocol/liquity/v1-staking-sheet";
import { depositLifetime, depositNow } from "@/lib/liquity-v1/sp-math";
import { receiptsIn } from "./receipts-in.mjs";

globalThis.React = React;

const DIR = new URL("../fixtures/liquity-v1-pool-pages/", import.meta.url);
const figuresOf = (sheet) =>
  sheet.sides.flatMap((s) => [
    ...[...s.carry, ...(s.before ? [s.before] : []), ...s.rows].map((r) => r.amount),
    ...(s.totalAmount ? [s.totalAmount] : []),
  ]);

const PAGES = readdirSync(DIR).map((file) => ({ file, ...JSON.parse(readFileSync(new URL(file, DIR), "utf8")) }));

const events = PAGES.flatMap(({ file, timeline }) =>
  timeline.rows.map((row) => ({
    event: `${file} ${row.event_key}`,
    receipts: receiptsIn(figuresOf((file.startsWith("deposit") ? spDepositSheet : stStakeSheet)(row))),
  })),
);

/** A deposit page's card and its row since the last event, where the chain and the index agree. */
const live = PAGES.flatMap(({ file, timeline, chain }) => {
  if (!file.startsWith("deposit") || !chain) return [];
  const row = timeline.position;
  const lifetime = depositLifetime(row);
  const now = depositNow(lifetime, chain);
  if (!now) return [];
  return [
    {
      page: file,
      card: receiptsIn(
        liquityV1DepositSlots({
          row,
          surface: "detail",
          lifetime,
          now,
          pool: { totalRaw: BigInt(chain.totalDepositsRaw), block: chain.blockNumber },
        }),
      ),
      since: receiptsIn(
        LiquityV1DepositSinceTouchRow({
          recorded: lifetime.recorded,
          burned: now.pendingLoss,
          now: now.now,
          eth: now.pendingEth,
          lqty: now.pendingLqty,
          price: Number(chain.priceRaw) / 1e18,
          priceStale: chain.priceStale,
          fromBlock: Number(row.last_block),
          fromAt: Number(row.last_timestamp),
          toAt: chain.blockTimestamp,
          headBlock: chain.blockNumber,
          sinceOpen: false,
        }),
      ),
    },
  ];
});
console.log(JSON.stringify({ events, live }));
