// The words a Fluid, LlamaLend, Dolomite, PWN, Alchemix or CoW figure's receipt opens with
// (rails-ops ui-jobs 1242, lib/{fluid,llamalend,dolomite,pwn,alchemix,cow}/receipt-notes.ts):
// each is full sentences with no value in them, keeps to the protocol's terms,
// and is on some figure; a note picked by a case is picked by the condition its
// figure uses. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import * as FLUID from "../../lib/fluid/receipt-notes.ts";
import * as LLAMALEND from "../../lib/llamalend/receipt-notes.ts";
import * as DOLOMITE from "../../lib/dolomite/receipt-notes.ts";
import * as PWN from "../../lib/pwn/receipt-notes.ts";
import * as ALCHEMIX from "../../lib/alchemix/receipt-notes.ts";
import * as COW from "../../lib/cow/receipt-notes.ts";
import { EVENT_NOUNS, eventNotes, leavesOutUnpriced } from "../../lib/shared/event-notes.ts";

registerAppResolver();

const root = new URL("../../", import.meta.url);
const FAMILIES = { fluid: FLUID, llamalend: LLAMALEND, dolomite: DOLOMITE, pwn: PWN, alchemix: ALCHEMIX, cow: COW };
const files = (family) =>
  [`lib/${family}`, `components/protocol/${family}`, `app/(app)/ethereum/${family}`].flatMap((dir) =>
    readdirSync(new URL(dir, root), { withFileTypes: true, recursive: true })
      .filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && f.name !== "receipt-notes.ts")
      .map((f) => path.join(f.parentPath, f.name))
      .map((f) => ({ at: path.relative(fileURLToPath(root), f), text: readFileSync(f, "utf8") })),
  );
const notesOf = (m) =>
  Object.entries(m)
    .filter(([name]) => name.endsWith("_NOTES"))
    .flatMap(([set, notes]) => Object.entries(notes).map(([key, note]) => ({ set, key, note, at: `${set}.${key}` })));

test("every note is one or two sentences with no value in it, and some figure uses it", () => {
  for (const [family, m] of Object.entries(FAMILIES)) {
    const source = files(family)
      .map((f) => f.text)
      .join("\n");
    const shared = new Set(family in EVENT_NOUNS ? Object.keys(eventNotes(family)) : []);
    for (const { set, key, note, at } of notesOf(m)) {
      assert.match(note.says, /^[A-Z][^.]*\.( [A-Z][^.]*\.)*$/, `${at}: ${note.says}`);
      assert.doesNotMatch(`${note.says} ${note.working ?? ""}`, /undefined|\s\s|[$Σ]|(?<!\bV)\d|\w\(/, at);
      assert.ok(note.says.split(/\. /).length <= 2, `${at} runs past two sentences`);
      if (set.endsWith("_EVENT_NOTES") && shared.has(key)) continue;
      assert.ok(source.includes(at), `${at} is on no figure`);
    }
  }
});

test("the notes keep each protocol's terms", () => {
  const not = {
    // A vault, a liquidation threshold and a collateral factor, in the debt's token.
    fluid: /\bPool\b|\baccount supplie|health|\bbands?\b|loan-to-value|dollar|liquidation (point|line)|\bTrove\b/,
    // A market, bands and a health that liquidates below zero.
    llamalend: /\bPool\b|\bvault\b|\baccount supplie|liquidation (threshold|point|line)|LLAMMA|Controller|\bTrove\b/i,
    // Vault shares against a debt with no interest on it, and an LTV.
    alchemix:
      /\bPool\b|\baccount supplie|health|liquidation (point|line)|\binterest (rate|charged|accrued)|\bstak|\bloan\b|\bCDP\b|\bMYT\b|\bTrove\b/i,
    // Trades, orders and settlements: no position and no liquidation.
    cow: /health|liquidat|\bcollateral\b|\bdebt\b|\bpool\b|\bvault\b|\bslippage\b|\bswapped\b/i,
    // Two people's loan, which no price enters.
    pwn: /health|liquidat|\bpool\b|\bvault\b|\bposition\b|\bprices?\b|\bLTV\b/i,
    // An account, a margin and a liquidation line.
    dolomite: /\bPool\b|\bvault\b|\bposition\b|liquidation (threshold|point)|health|\bpar\b|\bwei\b|\bbands?\b/i,
  };
  for (const [family, m] of Object.entries(FAMILIES))
    for (const { note, at } of notesOf(m)) assert.doesNotMatch(note.says, not[family], at);
});

/** Lines that open a receipt's summary with no `words` beside them. */
function wordless(text) {
  const lines = text.split("\n");
  const indent = (l) => l.length - l.trimStart().length;
  return lines.flatMap((l, i) => {
    if (!/^\s*summary[:,]/.test(l)) return [];
    for (let j = i - 1; j >= 0 && (!lines[j].trim() || indent(lines[j]) >= indent(l)); j--)
      if (indent(lines[j]) === indent(l) && /^\s*words[:,]/.test(lines[j])) return [];
    return [i + 1];
  });
}

test("every receipt of these families opens in words", () => {
  // The chart's lines and bands open on the chart's notes (lib/shared/flow-notes.ts);
  // a page's lead and a group's row are drawn text, and a CoW wallet's
  // `summary` its counts: no receipt.
  const elsewhere =
    /flows-health\.ts$|first-view\.tsx$|llamalend\/product\.tsx$|cow\/(types|export)\.ts$|cow-(account-card|wallet-view)\.tsx$/;
  for (const family of Object.keys(FAMILIES))
    for (const f of files(family))
      if (!elsewhere.test(f.at)) assert.deepEqual(wordless(f.text), [], `${f.at} has a receipt with no words`);
});

test("LlamaLend's reads say before or after by the block they were read at", async () => {
  const P = await import("../../lib/llamalend/event-provenance.ts");
  const E = LLAMALEND.LLAMALEND_EVENT_NOTES;
  const c = { blockNumber: 100 };
  for (const [getter, before, after] of [
    ["Controller.user_state(user)[0]", E.collateralBefore, E.collateralAfter],
    ["Controller.user_state(user)[1]", E.convertedBefore, E.convertedAfter],
    ["Controller.user_state(user)[2]", E.debtBefore, E.debtAfter],
    ["Controller.health(user, true)", E.healthBefore, E.healthAfter],
    ["AMM.read_user_tick_numbers(user)", E.bandsBefore, E.bands],
    ["Controller.liquidation_discounts(user)", E.discountBefore, E.discount],
  ]) {
    assert.equal(P.stateAtBlockProv("x", getter, 99, c).words, before, getter);
    assert.equal(P.stateAtBlockProv("x", getter, 100, c).words, after, getter);
  }
  // Every getter the cards read has words.
  const drawn = files("llamalend")
    .filter((f) => f.at.startsWith("components"))
    .flatMap((f) => [...f.text.matchAll(/"((?:Controller|AMM)\.\w+\(user[^"]*)"/g)].map((m) => m[1]));
  assert.ok(drawn.length > 5);
  for (const getter of new Set(drawn)) assert.ok(P.stateAtBlockProv("x", getter, 100, c).words, getter);
});

test("LlamaLend's liquidation says whose it was", async () => {
  const P = await import("../../lib/llamalend/event-provenance.ts");
  const E = LLAMALEND.LLAMALEND_EVENT_NOTES;
  const said = (what, role) => P.liquidationProv(what, "WETH", role, {}).words;
  assert.equal(said("debt", "borrower"), E.cleared);
  assert.equal(said("collateral", "borrower"), E.seized);
  assert.equal(said("debt", "self"), E.selfCleared);
  assert.equal(said("collateral", "self"), E.selfTaken);
  assert.equal(said("debt", "liquidator"), E.liquidatorCleared);
  assert.equal(said("collateral", "liquidator"), E.liquidatorTook);
});

test("LlamaLend's market receipts state the reads they are made of", async () => {
  const P = await import("../../lib/llamalend/markets-provenance.ts");
  const M = LLAMALEND.LLAMALEND_MARKET_NOTES;
  const amounts = {
    debt: "30 crvUSD",
    available: "70 crvUSD",
    ceiling: "—",
    utilisation: "0.3",
    minRate: "1",
    maxRate: "2",
  };
  const c = { borrowedSymbol: "crvUSD", collateralSymbol: "WETH", borrowedIsCrvusd: true, amounts };
  const rows = (p) => p.inputs.map((i) => [i.label, i.value]);
  assert.deepEqual(rows(P.llamaSuppliedProv(c)), [
    ["debt", "30 crvUSD"],
    ["available", "70 crvUSD"],
  ]);
  assert.deepEqual(rows(P.llamaCurveProv(c)), [
    ["minimum rate", "1"],
    ["maximum rate", "2"],
    ["utilisation", "0.3"],
  ]);
  assert.equal(P.llamaUtilisationProv({ ...c, utilisationBasis: "crvUSD debt ceiling" }).words, M.utilisationOfCeiling);
  assert.equal(P.llamaUtilisationProv({ ...c, utilisationBasis: "lender deposits" }).words, M.utilisation);
  assert.equal(P.llamaDiscountProv("loan", c).words, M.loanDiscount);
  assert.equal(P.llamaDiscountProv("liquidation", c).words, M.liquidationDiscount);
});

test("Dolomite's figures pick their words by the side and the case they draw", async () => {
  const P = await import("../../lib/dolomite/event-provenance.ts");
  const K = await import("../../lib/dolomite/markets-provenance.ts");
  const L = await import("../../lib/dolomite/live-provenance.ts");
  const E = DOLOMITE.DOLOMITE_EVENT_NOTES;
  const N = DOLOMITE.DOLOMITE_POSITION_NOTES;
  const M = DOLOMITE.DOLOMITE_MARKET_NOTES;
  assert.equal(P.transferLegProv("WETH", "in", {}).words, E.transferIn);
  assert.equal(P.transferLegProv("WETH", "out", {}).words, E.transferOut);
  assert.equal(P.liquidationLegProv("WETH", "seize_out", {}).words, E.seized);
  assert.equal(P.liquidationLegProv("WETH", "seize_in", {}).words, E.liquidatorTook);
  assert.equal(P.liquidationLegProv("WETH", "liquidation_payout", {}).words, E.liquidatorPaid);
  assert.equal(P.positionCurrentProv("WETH", "supply").words, N.supplied);
  assert.equal(P.positionCurrentProv("WETH", "debt").words, N.owed);
  assert.equal(P.dolomitePeakTokenProv("WETH", "debt").words, N.peakOwed);
  assert.equal(P.dolomitePeakParProv("WETH", "supply").words, N.peakSuppliedStored);
  const leg = [{ symbol: "WETH", amount: 1, price: 2 }];
  assert.equal(P.dolomiteUsdProv("Collateral", false, leg).words, N.suppliedWorth);
  assert.equal(P.dolomiteUsdProv("Borrowed", true, leg).words, N.owedWorth);
  // A balance whose index was not read states the part it holds, and a dash.
  assert.deepEqual(
    P.positionIndexUnreadProv("WETH", "supply", "1.5").inputs.map((i) => [i.label, i.value]),
    [
      ["par", "1.5 WETH"],
      ["current index", "—"],
    ],
  );
  assert.equal(L.dolomiteSpreadProv(true).words, N.spreadOfAccount);
  assert.equal(L.dolomiteSpreadProv(false).words, N.spread);
  assert.equal(K.dolMarketValueProv("borrowed", {}).words, M.borrowed);
  assert.equal(K.dolSummaryValueProv("supplied", [], {}).words, M.suppliedInAll);
  assert.deepEqual(
    K.dolSummaryValueProv("borrowed", [{ symbol: "ODD", amount: 1 }], {}).words,
    leavesOutUnpriced(M.borrowedInAll),
  );
});

test("a PWN loan's cost states the terms it is made of, and its accruing rate is the rate's receipt", async () => {
  const P = await import("../../lib/pwn/event-provenance.ts");
  const N = PWN.PWN_LOAN_NOTES;
  const rows = (p) => p.inputs.map((i) => [i.label, i.value]);
  const of = { repay: "1080", principal: 1000 };
  assert.deepEqual(rows(P.positionInterestProv("USDC", "v11", of)), [
    ["repay", "1,080 USDC"],
    ["principal", "1,000 USDC"],
  ]);
  assert.deepEqual(rows(P.positionInterestProv("USDC", "v11", { repay: null, principal: 1000 }))[0], ["repay", "—"]);
  assert.deepEqual(rows(P.positionFixedRateProv("USDC", "v11", { ...of, interest: 80, termSeconds: 30 * 86400 })), [
    ["fixed interest", "80 USDC"],
    ["principal", "1,000 USDC"],
    ["term in days", "30"],
  ]);
  const accrual = { apr: 6000, minutes: 1, principal: 1, interest: 0, total: 1, from: 0, to: 60 };
  assert.equal(P.accruedProv("USDC", {}, accrual, "paid").words, N.repaid);
  assert.equal(P.accruedProv("USDC", {}, accrual, "at-deadline").words, N.owedAtDeadline);
  assert.equal(P.bookStatusCountProv("unclaimed").words, PWN.PWN_BOOK_NOTES.unclaimed);
  assert.equal(P.bookCollateralLineProv("WETH").words, PWN.PWN_BOOK_NOTES.backedBy);
  assert.equal(P.bookCollateralLineProv("WETH", "defaulted").words, PWN.PWN_BOOK_NOTES.backedByDefaulted);
  // An accruing loan's rate was drawn on the fixed interest's receipt.
  for (const f of files("pwn"))
    assert.doesNotMatch(
      f.text,
      /aprText\([^\n]*positionInterestProv/,
      `${f.at} draws a rate on the interest's receipt`,
    );
});

test("an Alchemix figure's words go by its event, its field and the block it was read at", async () => {
  const P = await import("../../lib/alchemix/event-provenance.ts");
  const V2 = await import("../../lib/alchemix/v2-provenance.ts");
  const E = ALCHEMIX.ALCHEMIX_EVENT_NOTES;
  const F = ALCHEMIX.ALCHEMIX_FIELD_NOTES;
  const N = ALCHEMIX.ALCHEMIX_POSITION_NOTES;
  const V = ALCHEMIX.ALCHEMIX_V2_NOTES;
  const c = { chainId: 1, lineKey: "alETH", tokenId: "7", blockNumber: 100 };
  const said = (event, field) => P.emittedAmountProv(field, "alETH", "1", { ...c, event }).words;
  assert.equal(said("mint", "amount"), F.mintAmount);
  assert.equal(said("liquidated", "amount"), F.seized);
  assert.equal(said("redemption", "amount"), F.redeemedAcrossMarket);
  assert.equal(said("transfer", "to_addr"), F.nftTo);
  assert.equal(said("transfer", "amount"), F.other);
  // Every field the cards draw has words in the events that draw it.
  const detail = files("alchemix").find((f) => f.at.endsWith("alchemix-event-detail.tsx")).text;
  const cases = detail.slice(detail.indexOf("switch (ctx.eventType)")).split(/(?=\n {4}case ")/);
  let drawn = 0;
  let kinds = [];
  for (const part of cases) {
    kinds.push(...[...part.matchAll(/\n {4}case "(\w+)"/g)].map((m) => m[1]));
    const fields = [...part.matchAll(/stat\([^\n]*?"(\w+)", (?:sym|mytSymbol)\)/g)].map((m) => m[1]);
    for (const kind of kinds) for (const f of fields) assert.notEqual(said(kind, f), F.other, `${kind}.${f}`);
    drawn += fields.length;
    if (part.includes("break;")) kinds = [];
  }
  assert.ok(drawn > 9);
  const read = (label, block) => P.stateAtBlockFromReadingProv(label, "alETH", "1", block, 1, c).words;
  assert.equal(read("Collateral", 100), E.heldAfter);
  assert.equal(read("Collateral", 90), E.heldLast);
  assert.equal(read("Debt", 90), E.owedLast);
  assert.equal(read("Earmarked", 100), E.earmarked);
  assert.equal(read("Earmarked debt", 90), E.earmarkedLast);
  assert.equal(P.liveFigureProv("Deposit", "x", "1", 9, c).words, N.held);
  assert.equal(P.liveFigureProv("Earmarked debt", "x", "1", 9, c).words, N.earmarked);
  assert.equal(P.carriedReadingProv("Debt", "x", "1", 9, 10, c).words, E.owedUnchanged);
  // A label with no words of its own is still a receipt.
  assert.equal(P.liveFigureProv("Shares", "x", "1", 9, c).words, E.read);
  assert.equal(read("Shares", 100), E.read);
  const v2 = (event, field) => V2.v2EmittedProv(field, "alETH", "1", 18, { account: "0x0", event }).words;
  assert.equal(v2("liquidate", "shares"), V.sold);
  assert.equal(v2("liquidate", "credit"), V.cleared);
  assert.equal(V2.v2SummedProv("repay", "Repaid", "alETH", 2, { account: "0x0" }).words, V.repaidInAll);
});

test("a CoW figure's words go by the order's side, its shape and whether the gap is a fee", async () => {
  const T = await import("../../lib/cow/trade.ts");
  const A = await import("../../lib/cow/aave-totals-provenance.ts");
  const N = COW.COW_TRADE_NOTES;
  const S = COW.COW_SURPLUS_NOTES;
  const tok = { address: "0x1", symbol: "USDC", decimals: 6 };
  const trade = { sellAmount: "5", buyAmount: "4", feeAmount: "0", blockNumber: 1, txHash: "0x2" };
  assert.equal(T.tradeAmountProv(trade, "sell", tok).words, N.sold);
  assert.equal(T.tradeAmountProv(trade, "buy", tok).words, N.bought);
  assert.equal(T.walletCountProv({ block: 1 }, "Trades", 2).words, N.trades);
  assert.equal(T.walletCountProv({ block: 1 }, "Tokens traded", 2).words, N.tokens);
  assert.equal(T.walletTradeAtProv("Last", 1).words, N.last);
  const swap = (shape, feeGap) => ({
    block: 1,
    txHash: "0x2",
    kind: "collateral_swap",
    trade: { shape, feeGap, surplus: "7", token: tok, price: { usd: "1", block: 1 }, atClearing: "100" },
  });
  assert.equal(A.cowSwapTokenProv(swap("received", "3"), "surplus").words, S.received);
  assert.equal(A.cowSwapTokenProv(swap("returned", "3"), "surplus").words, S.returned);
  assert.equal(A.cowSwapTokenProv(swap("paidLess", "3"), "fees").words, S.fee);
  assert.equal(A.cowSwapTokenProv(swap("paidLess", "-3"), "fees").words, S.feeAboveClearing);
  assert.equal(A.cowSwapBpProv(swap("paidLess", "3")).words, S.feeShare);
  assert.equal(A.cowSwapBpProv(swap("paidLess", "-3")).words, S.feeAboveClearing);
  assert.equal(A.cowSwapUsdProv("aave-v4", swap("paidLess", "3"), "surplus").words, S.unspentUsd);
  assert.deepEqual(
    A.cowSwapUsdProv("aave-v4", swap("paidLess", "3"), "fees")
      .inputs.slice(0, 1)
      .map((i) => [i.label, i.value]),
    [["fee gap, in USDC", "0.000003"]],
  );
});
