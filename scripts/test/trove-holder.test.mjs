// A Trove's "last holder" (ui-jobs 702): only a closed Trove whose history
// holds a wallet-to-wallet TroveNFT transfer.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { liquityForkHolder, troveChangedHands, troveHolder } from "../../lib/liquity/trove-holder.ts";

const A = "0x5ed4f245fbacd9dccb233241cd97fcca54bfd88b";
const B = "0x69be0000000000000000000000000000000020b3";
const ZERO = "0x0000000000000000000000000000000000000000";

const row = (transfer) => ({ context: { protocol: "liquity-v2-troves", data: { transfer } } });
const mint = row({ transferType: "mint", fromAddress: ZERO, toAddress: A });
const burn = row({ transferType: "burn", fromAddress: A, toAddress: ZERO });
const move = row({ transferType: "transfer", fromAddress: A, toAddress: B });

test("mint and burn alone are not a change of hands", () => {
  assert.equal(troveChangedHands([mint, row(undefined), burn]), false);
});

test("one wallet-to-wallet transfer is a change of hands", () => {
  assert.equal(troveChangedHands([mint, move, burn]), true);
});

test("a transfer to the same wallet is not", () => {
  assert.equal(troveChangedHands([row({ transferType: "transfer", fromAddress: A, toAddress: A })]), false);
});

test("addresses compare without case", () => {
  const upper = row({ transferType: "transfer", fromAddress: A.toUpperCase().replace("0X", "0x"), toAddress: A });
  assert.equal(troveChangedHands([upper]), false);
  const mixed = row({ transferType: "transfer", fromAddress: A.toUpperCase().replace("0X", "0x"), toAddress: B });
  assert.equal(troveChangedHands([mixed]), true);
});

test("another protocol's transfer rows are not read", () => {
  const other = {
    context: { protocol: "polaris", data: { transfer: { transferType: "transfer", fromAddress: A, toAddress: B } } },
  };
  assert.equal(troveChangedHands([other]), false);
});

test("an open Trove's holder is never last", () => {
  assert.deepEqual(troveHolder({ owner: B, lastOwner: B }, true), { address: B, last: false });
});

test("a closed Trove is last only when it changed hands", () => {
  assert.deepEqual(troveHolder({ owner: null, lastOwner: B }, true), { address: B, last: true });
  assert.deepEqual(troveHolder({ owner: null, lastOwner: B }, false), { address: B, last: false });
  assert.deepEqual(troveHolder({ owner: ZERO, lastOwner: B }), { address: B, last: false });
});

test("the fork holder is last only on a closed Trove whose read says it changed hands", () => {
  assert.deepEqual(liquityForkHolder({ owner: null, lastOwner: B }), { address: B, last: false });
  assert.deepEqual(liquityForkHolder({ owner: ZERO, lastOwner: B, changedHands: false }), { address: B, last: false });
  assert.deepEqual(liquityForkHolder({ owner: null, lastOwner: B, changedHands: true }), { address: B, last: true });
  assert.deepEqual(liquityForkHolder({ owner: A, lastOwner: A, changedHands: true }), { address: A, last: false });
});

test("troveHolderAt: the receiver of the last mint or transfer at or before the event's block (ui-jobs 947)", async () => {
  const { troveHolderAt } = await import("../../lib/liquity/trove-holder.ts");
  const t = (blockNumber, transferType, fromAddress, toAddress) => ({
    blockNumber,
    context: { protocol: "liquity-v2-troves", data: { transfer: { transferType, fromAddress, toAddress } } },
  });
  const A = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const B = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  const Z = "0x0000000000000000000000000000000000000000";
  const rows = [t(10, "mint", Z, A), t(20, "transfer", A, B), t(30, "burn", B, Z)];
  assert.equal(troveHolderAt(rows, { blockNumber: 15 }, "x"), A);
  assert.equal(troveHolderAt(rows, { blockNumber: 20 }, "x"), B, "a transfer in the event's block counts");
  assert.equal(troveHolderAt(rows, { blockNumber: 30 }, "x"), B, "the burn is no holder");
  assert.equal(troveHolderAt([], { blockNumber: 15 }, "x"), "x", "no transfer read: the fallback");
  assert.equal(troveHolderAt(rows, { blockNumber: 5 }, "x"), "x", "before the mint: the fallback");
});

test("troveHolderAt: in the event's block, only a transfer at or before the event counts", async () => {
  const { troveHolderAt } = await import("../../lib/liquity/trove-holder.ts");
  const A = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const B = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  const C = "0xcccccccccccccccccccccccccccccccccccccccc";
  const Z = "0x0000000000000000000000000000000000000000";
  const t = (blockNumber, sameBlockIndex, transferType, fromAddress, toAddress) => ({
    blockNumber,
    context: {
      protocol: "liquity-v2-troves",
      data: { transfer: { transferType, fromAddress, toAddress }, blockGrouping: { sameBlockIndex } },
    },
  });
  const at = (blockNumber, sameBlockIndex) => ({
    blockNumber,
    context: { data: { blockGrouping: { sameBlockIndex } } },
  });
  const rows = [t(10, 1, "mint", Z, A), t(20, 3, "transfer", A, B), t(20, 1, "transfer", C, A)];
  assert.equal(troveHolderAt(rows, at(20, 2), "x"), A, "a transfer later in the block does not count");
  assert.equal(troveHolderAt(rows, at(20, 3), "x"), B, "the transfer itself counts");
  assert.equal(troveHolderAt(rows, at(20, 4), "x"), B, "one earlier in the block counts");
  assert.equal(troveHolderAt(rows, { blockNumber: 20 }, "x"), B, "no order on the event: the block's last");
});
