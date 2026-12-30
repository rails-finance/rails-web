// The word a shared card uses for the position its page is about
// (lib/shared/page-noun.ts), and the shared receipts that take it. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { pageNoun } = await import("../../lib/shared/page-noun.ts");
const { gasNote, groupPriceNote, tipNote } = await import("../../lib/shared/shell-notes.ts");

test("each page's receipts name what it is about", () => {
  const said = {
    "/ethereum/liquity-v2/weth/1": "Trove",
    "/ethereum/liquity-v2/stability-pool/weth/0x1": "deposit",
    "/ethereum/liquity-v1/staking/0x1": "stake",
    "/ethereum/liquity-v1/0x1": "Trove",
    "/sepolia/polaris/usdp/1": "position",
    "/sepolia/polaris/stability-pool/usdp/40": "deposit",
    "/sepolia/polaris/reserve-loans/63": "loan",
    "/ethereum/makerdao/1": "vault",
    "/ethereum/pwn/0x1": "loan",
    "/ethereum/dolomite/0x1/0": "account",
    "/ethereum/compound-v2/0x1": "account",
    "/ethereum/moonwell/0x1": "account",
    "/ethereum/aave-v3/0x1": "position",
    "/ethereum/cow/0x1": "trade",
  };
  for (const [path, noun] of Object.entries(said)) assert.equal(pageNoun(path), noun, path);
  assert.equal(pageNoun(null), "position");
});

test("the sentences built from a noun, a tip and two totals read as sentences", () => {
  assert.match(gasNote("vault").says, /It is not part of the vault\.$/);
  assert.match(gasNote("Trove", true).says, /paid by whoever sent them\. It is not part of the Trove\.$/);
  assert.equal(
    tipNote("From the account's first event to its last. Any time it stood empty in between is included.").says,
    "The time from the account's first event to its last. Any time it stood empty in between is included.",
  );
  assert.equal(
    groupPriceNote("Debt cleared", "Collateral seized").says,
    "The debt cleared over all of these events, for each unit of collateral seized.",
  );
});
