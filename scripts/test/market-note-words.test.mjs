// A rate note's explanation (lib/shared/market-note-words.ts): what moved between
// which two events, who sets it, and no more than three sentences; the method and
// the figures are said elsewhere. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";

const { words: said, receipts } = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "--no-warnings", "scripts/test/market-note-words.render.mjs"], {
    cwd: path.resolve(import.meta.dirname, "../.."),
    encoding: "utf8",
  }),
);

const LENT = "Aave sets it from how much of the USDT is lent out, across every borrower.";
const FEE = "Governance sets it for every vault of this type.";
const PSM = "The market sets it by formula at every mint and redemption at the peg stability module (PSM).";
const WANT = {
  aave: `The rate for borrowing USDT on Aave V3 Core fell between this position's borrow on 24 Jun and its next event on 27 Jun 2025. ${LENT}`,
  aaveSupply: `The rate for supplying USDT on Aave V3 Core rose between this position's supply on 24 Jun 2025 and its next event on 29 Jul 2026. ${LENT}`,
  aaveSameDay: `The rate for borrowing USDT on Aave V3 Core fell between this position's borrow and its next event, both on 24 Jun 2025. ${LENT}`,
  aaveLive: `The rate for borrowing USDT on Aave V3 Core has risen since this position's borrow on 24 Jun 2025. ${LENT}`,
  aaveLiveFlat: `The rate for borrowing USDT on Aave V3 Core has not moved since this position's borrow on 24 Jun 2025. ${LENT}`,
  aaveLiveSlight: `The rate for borrowing USDT on Aave V3 Core has changed by less than 0.01 percentage points since this position's borrow on 24 Jun 2025. ${LENT}`,
  gho: "The rate for borrowing GHO on Aave V3 Core fell between this position's borrow on 24 Jun and its next event on 27 Jun 2025.",
  spark:
    "The APY for borrowing WETH on SparkLend fell between this position's borrow on 24 Jun and its next event on 27 Jun 2025. SparkLend sets it from how much of the WETH is lent out, across every borrower.",
  sparkDai:
    "The APY for borrowing DAI on SparkLend has risen since this position's borrow on 24 Jun 2025. SparkLend sets it from how much of the DAI is lent out, across every borrower, around a rate Sky governance sets.",
  maker: `WSTETH-B's stability fee rose between this vault's opening on 24 Jun and its next event on 27 Jun 2025. ${FEE}`,
  makerRun: `WSTETH-B's stability fee rose between this vault's adjustment on 24 Jun and its liquidation on 3 Jul 2025. ${FEE} In between it ranged from 2.00% to 9.00% and averaged about 6.10%.`,
  makerOwedNothing: `WSTETH-B's stability fee rose between this vault's adjustment on 24 Jun and its next event on 27 Jun 2025. ${FEE} The vault owed nothing at the time, so the change cost it nothing.`,
  makerLive: `WSTETH-B's stability fee has risen since this vault's adjustment on 24 Jun 2025. ${FEE} Since then it has ranged from 2.00% to 9.00% and averaged about 6.10%.`,
  polaris: `The USDp market's primary rate fell between this position's opening on 24 Jun and its next event on 29 Jun 2025. ${PSM} The secondary rate is charged on top of it.`,
  polarisRun: `The USDp market's primary rate fell between this position's opening on 24 Jun and its close on 29 Jun 2025. ${PSM}`,
};

for (const [kind, words] of Object.entries(WANT))
  test(`${kind}: the explanation in plain words`, () => assert.equal(said[kind], words));

test("no explanation runs past three sentences, or names a log or a block", () => {
  for (const [kind, words] of Object.entries(said)) {
    assert.ok(words.split(/\.(?= |$)/).filter(Boolean).length <= 3, `${kind}: ${words}`);
    assert.doesNotMatch(words, /block|log\b|ReserveDataUpdated|PrimaryRateSet|Jug|[A-Z]{3,} [A-Z]{2,}/, kind);
  }
});

test("GHO's live rate receipt says nothing of what sets it (ui-jobs 1200)", () => {
  assert.match(receipts.usdt, /belongs to the reserve: how much of it every account has borrowed sets it/);
  assert.match(receipts.gho, /belongs to the reserve\. A live note/);
  assert.doesNotMatch(receipts.gho, /borrowed sets|nobody picks/);
});
