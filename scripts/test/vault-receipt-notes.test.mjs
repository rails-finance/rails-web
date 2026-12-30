// The words a vault figure's receipt opens with (rails-ops ui-jobs 1242,
// lib/vaults/receipt-notes.ts): each is full sentences with no value in them,
// keeps to the vault words of the lexicon, and is on some figure; a note picked
// by a case is picked by the condition its figure uses. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const NOTES = await import("../../lib/vaults/receipt-notes.ts");

const root = new URL("../../", import.meta.url);
const sources = ["lib/vaults", "lib/morpho-base", "lib/yearn", "lib/ipor-fusion", "components/vaults"]
  .flatMap((dir) =>
    readdirSync(new URL(dir, root), { withFileTypes: true })
      .filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && f.name !== "receipt-notes.ts")
      .map((f) => readFileSync(new URL(`${dir}/${f.name}`, root), "utf8")),
  )
  .join("\n");

const holds = ({ says, working }, at) => {
  assert.match(says, /^[A-Z][^.]*\.( [A-Z][^.]*\.)*$/, `${at}: ${says}`);
  assert.doesNotMatch(`${says} ${working ?? ""}`, /undefined|\s\s|[\d$Σ]|\w\(/, at);
  assert.ok(says.split(/\. /).length <= 2, `${at} runs past two sentences`);
  // rails-ops standards/lexicon.md, "Vault words".
  assert.doesNotMatch(
    says,
    /\bTVL\b|\bNAV\b|\bAPY\b|exchange rate|price per share|LP token|depositors|investors|withdrawable|substrate|\bposition\b|\bprofitab/i,
    at,
  );
};

/** Sets a figure reads by its case, so no source names each key. */
const BY_CASE = new Set(["VAULT_GAP_NOTES", "CONFIG_CALL_NOTES", "PROTECTS_NOTES"]);
const HELD_BY_CASE = {
  HOLDING_NOTES: ["carried", "unreplayed", "unread"],
  WITHDRAWAL_NOTES: ["queue", "idle", "cooldown"],
};

test("every note is one or two sentences in the vault words, and some figure uses it", () => {
  for (const [set, notes] of Object.entries(NOTES).filter(([n]) => n.endsWith("_NOTES")))
    for (const [key, note] of Object.entries(notes)) {
      holds(note, `${set}.${key}`);
      if (HELD_BY_CASE[set]?.includes(key)) continue;
      assert.ok(sources.includes(BY_CASE.has(set) ? `${set}[` : `${set}.${key}`), `${set}.${key} is on no figure`);
    }
  for (const n of [NOTES.SCALE_NOTE, NOTES.YOUNG_NOTE, NOTES.UNDERNEATH_NOTE, NOTES.UNDERNEATH_UNDATED_NOTE])
    holds(n, n.says);
  for (const dir of ["in", "out"])
    for (const left of [true, false]) {
      const n = NOTES.holdingSideNote(dir, left);
      assert.equal(/left out/.test(n.says), left);
      holds(n, n.says);
    }
  for (const zero of [true, false]) holds(NOTES.changeNote("the share price", zero), "change");
});

test("every address a configuration draws has its words", () => {
  const drawn = readFileSync(new URL("components/vaults/vault-config-columns.tsx", root), "utf8");
  const labels = [
    ...drawn.matchAll(/(?:role\(\s*\w+(?: \?\? \w+)?,|call\(|configCallProv\(\w+, \{\s*label:)\s*"([^"]+)"/g),
  ].map((m) => m[1]);
  assert.ok(labels.length >= 12, labels.join());
  for (const l of labels) assert.ok(NOTES.CONFIG_CALL_NOTES[l], `${l} has no words`);
});

test("a Yearn or IPOR figure picks its words by the case it draws", async () => {
  const Y = await import("../../lib/yearn/vault-provenance.ts");
  const I = await import("../../lib/ipor-fusion/vault-provenance.ts");
  const y = NOTES.YEARN_VAULT_NOTES;
  const p = NOTES.IPOR_VAULT_NOTES;
  assert.equal(Y.yearnVaultEndorsedProv({}, true).words, y.endorsed);
  assert.equal(Y.yearnVaultEndorsedProv({}, false).words, y.notEndorsed);
  assert.equal(Y.yearnVaultUnlockProv({}, 0).words, y.unlockNone);
  assert.equal(Y.yearnVaultUnlockProv({}, 60).words, y.unlock);
  const c = { chainId: 1, assetSymbol: "USDC" };
  const empty = (unread) => I.iporEmptyCountProv(c, 1, { listed: 5, funded: 3, unread }).words;
  assert.equal(empty(0), p.empty);
  assert.equal(empty(1), p.emptyUnread);
  const gap = (over) =>
    I.iporMarketsGapProv(c, { total: "9", summed: "8", added: "a", fee: null, feeUnread: false, over: true, ...over })
      .words;
  assert.equal(gap({}), p.gap);
  assert.equal(gap({ fee: "1" }), p.gapFee);
  assert.equal(gap({ feeUnread: true }), p.gapFeeUnread);
  const fee = (capped) => I.iporFeeNotTakenProv(c, { fee: "1", answered: "2", short: "1", capped }).words;
  assert.equal(fee(false), p.feeNotTaken);
  assert.equal(fee(true), p.feeNotTakenCapped);
  const share = (book) => I.iporShareProv(c, { venue: "v", amount: "0", book, added: "a", total: "equal" }).words;
  assert.equal(share("0"), p.shareOfNothing);
  assert.equal(share("4"), p.share);
});

test("a vault's supply in a market, its sum and what is not settled carry their amounts", async () => {
  const P = await import("../../lib/morpho-base/vault-provenance.ts");
  const c = { chainId: 1, blockNumber: 9, vault: "0x1", assetSymbol: "USDC" };
  const values = (p) => Object.fromEntries(p.inputs.map((i) => [i.label, i.value]));
  const leg = { supplyShares: "5", marketTotalSupplyAssets: "20", marketTotalSupplyShares: "10" };
  const v = values(P.vaultLegAssetsProv(c, leg));
  assert.equal((v.supplyShares * v.totalSupplyAssets) / v.totalSupplyShares, 10);
  const all = P.vaultAllocatedProv(c, [
    { id: "0xaaaaaaaaaaaa", collateralSymbol: "WETH", isIdle: false, assets: { raw: "10" } },
    { id: "0xbbbbbbbbbbbb", collateralSymbol: null, isIdle: true, assets: { raw: "4" } },
  ]);
  assert.deepEqual(
    all.inputs.map((i) => i.value),
    ["10", "4"],
  );
  for (const lost of ["subtracted", "zero", "unread", "no-ledger"]) {
    const p = P.vaultGapProv(c, lost, {
      totalAssets: "20",
      allocated: "14",
      lostAssets: lost === "subtracted" ? "1" : null,
    });
    assert.equal(p.words, NOTES.VAULT_GAP_NOTES[lost]);
    assert.equal(p.inputs.length, lost === "subtracted" ? 3 : 2);
    assert.equal(/− lost assets/.test(p.words.working), lost === "subtracted");
  }
});

test("a holder's part of a market says what was not read", async () => {
  const P = await import("../../lib/morpho-base/vault-timeline-provenance.ts");
  const c = { chainId: 1, blockNumber: 9, vault: "0x1" };
  const leg = {
    marketId: "0xaa",
    isIdle: false,
    supplyShares: "5",
    marketTotalSupplyAssets: null,
    marketTotalSupplyShares: "10",
    vaultSupplied: null,
    attributed: null,
  };
  const p = P.morphoVaultAllocationLegProv(c, leg, { holderShares: "3", totalSupply: null });
  assert.deepEqual(
    p.inputs.map((i) => i.value),
    ["3", "5", "not read", "10", "not read"],
  );
  assert.equal(P.morphoVaultAllocationCollectedProv(c, 1, [leg]).inputs[0].value, "not read");
  const part = (unread) => P.morphoVaultAllocationLegShareProv(c, { attributed: "1", total: "4", unread });
  assert.equal(part(0).words, NOTES.ALLOCATION_NOTES.partShare);
  assert.equal(part(1).words, NOTES.ALLOCATION_NOTES.partShareUnread);
  assert.match(part(2).inputs[1].note, /2 markets were not read and are left out/);
});

test("an amount withheld for its decimals says why, and a health line keeps its words", async () => {
  const { withScaleNote } = await import("../../lib/vaults/asset-scale-words.ts");
  const p = { summary: "A.", words: NOTES.VAULT_BOOK_NOTES.held };
  assert.equal(withScaleNote(p, "why").words, NOTES.SCALE_NOTE);
  assert.equal(withScaleNote(p, null), p);
  const { healthLineProv } = await import("../../lib/vaults/health-provenance.ts");
  const read = (raw, day) => ({ raw, day, block: day });
  const vault = {
    address: "0x1",
    name: "V",
    assetSymbol: "USDC",
    decimals: 6,
    priceKey: "p",
    assetsKey: "a",
    scaleNote: "why",
  };
  const size = (change) =>
    healthLineProv(
      "size",
      { size: { kind: "size", span: { from: read("0", 1), to: read("5", 31) }, change } },
      vault,
      40,
    );
  assert.match(size(null).words.says, /started at zero/);
  assert.equal(size(0.5).words.working, "latest ÷ earlier − one");
  const out = (b) =>
    healthLineProv(
      "withdrawals",
      {
        withdrawals: {
          kind: "withdrawals",
          paused: false,
          shutdown: false,
          holder: null,
          exit: null,
          share: null,
          caught: null,
          ...b,
        },
      },
      vault,
      40,
    ).words;
  const W = NOTES.WITHDRAWAL_NOTES;
  assert.equal(out({}), W.read);
  assert.equal(out({ paused: true }), W.shut);
  assert.equal(out({ exit: { kind: "idle", block: 1, idle: "1", total: "2" } }), W.idle);
  assert.equal(out({ holder: { block: 1, claim: "1", maxWithdraw: "1" } }), W.holder);
  // A shut down vault still pays out, and its line leads with what it pays.
  assert.equal(out({ shutdown: true }), W.shut);
  assert.equal(out({ shutdown: true, holder: { block: 1, claim: "1", maxWithdraw: "1" } }), W.holder);
});

test("a holding's share, profit and its part of what was put in carry their amounts", async () => {
  const P = await import("../../lib/vaults/holding-provenance.ts");
  const c = {
    chainId: 1,
    blockNumber: 9,
    vault: "0x1",
    shareSymbol: "V",
    shareDecimals: 18,
    assetSymbol: "USDC",
    assetDecimals: 0,
    holder: "0x2",
  };
  const e = {
    status: "ok",
    claimRaw: "120",
    outRaw: "30",
    inRaw: "100",
    earnedRaw: "50",
    legs: [],
    legsOmitted: 0,
    nearSides: [],
    unpriced: [],
  };
  const values = (p) => p.inputs.map((i) => `${i.label}: ${i.value}`);
  assert.deepEqual(values(P.holdingFractionProv(c, { shares: "1", totalSupply: "4" })), [
    "balanceOf(holder): 1",
    "totalSupply(): 4",
  ]);
  assert.deepEqual(values(P.holdingEarnedProv(c, e)), [
    "claim now: 120 USDC",
    "taken out: 30 USDC",
    "put in: 100 USDC",
  ]);
  assert.deepEqual(values(P.holdingProfitPctProv(c, e)), ["profit or loss: 50 USDC", "put in: 100 USDC"]);
  const short = { ...e, unpriced: [{ kind: "transfer-in", dir: "in", block: 3 }] };
  assert.match(P.holdingFlowSideProv(c, short, "in").words.says, /left out/);
  assert.doesNotMatch(P.holdingFlowSideProv(c, short, "out").words.says, /left out/);
  const near = { ...e, nearSides: ["in"] };
  assert.match(P.holdingFlowSideProv(c, near, "in").words.says, /at or near the time/);
  assert.match(P.holdingFlowSideProv(c, near, "out").words.says, /priced at the time/);
  for (const status of ["carried", "unreplayed", "unread"])
    assert.equal(P.holdingNoSumProv(c, { status, block: 3 }).words, NOTES.HOLDING_NOTES[status]);
});

test("a cap that was only proposed is not called a change", async () => {
  const { configChangeProv } = await import("../../lib/vaults/config-changes-provenance.ts");
  const C = NOTES.VAULT_CHANGE_NOTES;
  const tx = `0x${"a".repeat(64)}`;
  const log = (event) => ({ event, args: {}, blockNumber: 1, blockTime: 1, txHash: tx, logIndex: 0 });
  const coverage = { fromBlock: 0, toBlock: 9, checkpoint: 9, truncated: false };
  const says = (event, w) =>
    configChangeProv(1, { name: "V", address: "0x1" }, log(event), { text: "", previous: null, ...w }, coverage).words;
  assert.equal(says("SubmitCap", {}), C.waits);
  assert.equal(says("SubmitCap", { waiting: { validAt: 2, timelock: 1, acceptedBy: null } }), C.waits);
  assert.equal(says("SubmitCap", { accepted: log("SetCap") }), C.accepted);
  assert.equal(says("SetCap", {}), C.change);
  assert.equal(says("SetCap", { previous: log("SetCap") }), C.from);
});
