/* A vault holder's page (components/vaults/vault-holder-position-page.tsx):
 * its fixtures (lib/vaults/holder-fixture.ts), its rows as they travel
 * (lib/vaults/holder-data.ts), and what its overview, its notice and its
 * Explanation say of each state of the reads. */
import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const { packEvents, sharesHeld, unpackEvents } = await import(ROOT + "lib/vaults/holder-data.ts");
const { nearSharePrices, vaultFlowTimeline, vaultFocusEvents } = await import(ROOT + "lib/vaults/vault-flows.ts");
const { buildFlowModel, stateAt } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { priceAt } = await import(ROOT + "lib/shared/price-series.ts");
const { heldAloneWords, sideSumRows } = await import(ROOT + "lib/shared/flows-sum.ts");
const { VAULT_HOLDER_FIXTURES, vaultHolderFixturePath } = await import(ROOT + "lib/vaults/holder-fixture.ts");
const load = (name) =>
  JSON.parse(fs.readFileSync(path.join(REPO, "scripts/fixtures/vault-holder", `${name}.json`), "utf8"));
const files = [...new Set(Object.values(VAULT_HOLDER_FIXTURES).flatMap(Object.values))];

const said = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/vault-holder-page.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 24 },
  ),
);

test("a fixture opens on a preview and in local dev, by a name its route lists", () => {
  const dev = { NODE_ENV: "development" };
  assert.match(vaultHolderFixturePath("yearn", "long", dev, "/r"), /vault-holder\/yearn-long\.json$/);
  assert.equal(vaultHolderFixturePath("yearn", "long", { NODE_ENV: "production" }, "/r"), null);
  assert.equal(vaultHolderFixturePath("aave", "long", dev, "/r"), null);
  assert.equal(vaultHolderFixturePath("yearn", "toString", dev, "/r"), null);
});

for (const name of files)
  test(`${name}: the replay gives the vault's balance, and the rows travel whole`, () => {
    const f = load(name);
    const rows = unpackEvents(f.events);
    assert.equal(rows[0].balanceAfter, f.facts.shares.raw);
    assert.equal(rows.length, f.timeline.coverage.logCount);
    assert.deepEqual(unpackEvents(packEvents(rows)), rows);
    // A list cut short keeps the balance before its oldest row.
    assert.deepEqual(unpackEvents(packEvents(rows.slice(0, 2))), rows.slice(0, 2));
    assert.ok(!/https?:|Bearer/i.test(JSON.stringify(f)), "no address of a gateway, and no header");
  });

test("a holding states its worth and what it made in the vault's asset", () => {
  assert.match(said.long.overview, /worth 1\.3M crvUSD \. It has made a profit of 108\.6K crvUSD since 10 Nov 2024/);
  // The check against the balance is in More, once.
  assert.match(said.long.explanation, /The events add up to the vault’s balance at block 26,724,900 ?, to the wei/);
  assert.ok(!/add up to the vault/.test(said.long.overview));
  // The list draws the newest 1,000; the totals are the whole life's.
  assert.equal(said.long.rows, 1000);
  assert.equal(said.long.notice, "");
  assert.match(said.sgho.overview, /worth 1\.1M GHO/);
});

test("the profit is a share of what was put in, and none is stated on a sum turned over many times", () => {
  assert.match(said.yearn.overview, /0\.0046% of the 7\.4K USDT put in/);
  assert.ok(!/% of the [\d.]+[KMB]? \w+ put in/.test(said.long.overview));
});

test("the share price line has a point only on a day that was read", () => {
  for (const k of ["yearn", "long", "sgho", "closed", "open"]) {
    const read = new Set([...said[k].read, said[k].today]);
    assert.ok(said[k].line.length > 0, k);
    assert.deepEqual(
      said[k].line.filter((day) => !read.has(day)),
      [],
      k,
    );
  }
});

test("a Yearn holding says whether Yearn endorses the vault", () => {
  assert.match(said.yearn.overview, /Yearn's registry .*?Endorsed/);
  assert.match(said.long.overview, /Yearn's registry .*?Not endorsed/);
});

test("a history whose read threw leaves the holding's worth standing", () => {
  assert.match(said.threw.overview, /Worth now .*?3\.8\d* ?(USDT)?/);
  assert.match(said.threw.notice, /Ethereum did not answer for this address’s history in the vault just now/);
  assert.equal(said.threw.charted, false);
  assert.ok(!/never held/.test(said.threw.overview));
});

test("a page with no holding says which read is missing", () => {
  assert.match(said.unreadVault, /Ethereum did not answer for this vault/);
  assert.match(said.unreadRoster, /could not read its list of vaults/);
  assert.match(said.unreadDecimals, /decimals of this vault's shares were not read/);
});

test("the claim after the newest event is its shares at that block's share price", () => {
  const e = unpackEvents(load("yearn").events)[0];
  const claim = ((Number(e.balanceAfter) / 1e6) * Number(e.sharePriceAtBlock)) / 1e6;
  assert.ok(Math.abs(said.yearn.after.sides.collateral.usd - claim) < 1e-9);
});

test("a closed holding says so with its last day, and states nothing held", () => {
  assert.match(said.closed.overview, /Closed 9 Dec 2025 This address no longer holds shares of BOLD Reactor/);
  assert.ok(!/Worth now Worth/.test(said.closed.overview));
});

test("a closed holding counts its events where the vault was not asked what 0 shares are worth", () => {
  const { overview } = said.closedUnasked;
  assert.match(overview, /Taken out Taken out\..*? 1\.1M(?: [\d,.]+)? GHO short by 1 transfer with no share price/);
  assert.match(overview, /Put in Put in\..*? 1\.1M(?: [\d,.]+)? GHO/);
  assert.ok(!/did not answer/.test(overview), overview);
  // With a transfer's worth missing the profit has no figure, and its reason names the read.
  assert.match(overview, /Profit or loss\. No share price was read within 7 days of 1 transfer.*? not read/);
  assert.ok(!/It has made/.test(overview));
});

test("two transfers left out are counted in words, and a side of nothing else has no figure", () => {
  const two = said.closedTwoUnpriced.overview;
  assert.match(two, /It leaves out 2 transfers: no share price was read within 7 days of them\./);
  assert.match(two, /GHO short by 2 transfers with no share price/);
  assert.match(two, /within 7 days of 2 transfers, so what they were worth is not known/);
  const none = said.closedNoneOutPriced.overview;
  assert.match(none, /Taken out Taken out\..*? It leaves out 1 transfer: .*? of it\. not read/);
  assert.match(none, /Put in Put in\..*? 1\.1M(?: [\d,.]+)? GHO/);
  assert.ok(!/Taken out\.[^.]*0 GHO/.test(none));
});

test("with every price read, a closed holding whose worth was not asked states its profit", () => {
  const { overview } = said.closedPriced;
  assert.match(overview, /Profit or loss\. What was taken out, minus what was put in, in GHO\..*? \+4\.2K 4,161\.73/);
  assert.match(overview, /It has made a profit of/);
  assert.ok(!/not read|did not answer|short by/.test(overview), overview);
});

test("where the vault read's balance failed, the one the history read stands", () => {
  const { overview } = said.balanceFromHistory;
  assert.match(overview, /This address holds shares of sGho/);
  assert.match(overview, /Shares held Shares held\..*? 1\.1M(?: [\d,.]+)? sGho/);
  assert.match(overview, /Worth now Worth now\..*? not read/);
  assert.ok(!/Closed|no longer holds/.test(overview));
});

test("a balance no read answered states no outcome and no figure", () => {
  assert.equal(sharesHeld(null, { reconcile: null }, 18), null);
  assert.equal(sharesHeld(null, null, 18), null);
  assert.match(said.unreadBalance, /did not answer how many shares this address holds/);
  assert.ok(!/Closed|Never held|\b0\b/.test(said.unreadBalance));
});

test("an open holding whose worth was not read still says what went in and out", () => {
  const { overview } = said.openUnasked;
  assert.match(overview, /Worth now Worth now\..*? not read/);
  assert.match(overview, /Profit or loss\. The vault did not answer how much this balance converts to.*? not read/);
  assert.match(overview, /Put in Put in\. Every amount.*? 2\.2M(?: [\d,.]+)? GHO/);
  assert.match(overview, /Taken out Taken out\. Every amount.*? 1\.1M(?: [\d,.]+)? GHO/);
});

test("an address that never held says so and charts nothing", () => {
  assert.match(said.never.overview, /This address has never held this vault's shares/);
  assert.equal(said.never.charted, false);
  assert.equal(said.never.notice, "");
});

test("a replay that differs states both figures and draws no event", () => {
  assert.match(
    said.unreconciled.notice,
    /add up to 1 yvUSDT-1, and the vault’s balance at block 26,724,932 is 3\.517648/,
  );
  assert.equal(said.unreconciled.charted, false);
  assert.match(said.unreconciled.overview, /Put in Put in\. .*? not read/);
});

test("an open holding states its share of the vault in figures", () => {
  assert.match(said.open.overview, /Share of the vault 0\.75%/);
  assert.ok(!/Share of the vault/.test(said.closed.overview));
});

test("a history not read is said as that, never as one that differs", () => {
  assert.match(said.unread.notice, /Ethereum did not answer for this address’s history in the vault just now/);
  assert.ok(!/does not add up/.test(said.unread.overview));
  assert.match(said.unread.overview, /did not come back from Ethereum just now\. not read/);
});

test("a vault that did not answer leaves its figures unread, and none reads 0", () => {
  assert.match(said.unanswered.overview, /Worth now Worth now\. .*? not read/);
  assert.match(said.unanswered.overview, /Can withdraw now Can withdraw now\. .*? not read/);
  for (const label of ["Worth now", "Share price", "Can withdraw now"])
    assert.match(
      said.unanswered.overview,
      new RegExp(`${label}\\. The vault did not answer this just now\\. not read`),
    );
  assert.ok(!/holds no shares/.test(said.unanswered.explanation));
});

test("a registry and a first event not read say which read is missing", () => {
  assert.match(said.unanswered.overview, /Yearn's registry did not answer for this vault just now\. not read/);
  assert.match(said.unread.overview, /First event\. This address's history .*? did not come back .*? not read/);
});

test("where the asset's decimals disagree no amount in it is stated", () => {
  assert.match(said.withheld.overview, /Worth now Worth now\. Its decimals disagree\. decimals disagree/);
  assert.ok(!/\d USDT/.test(said.withheld.overview));
});

test("a stake token's cooldown stands under the overview", () => {
  assert.equal(said.cooldown.notice, "Cooldown Ends 1 Jan 2027");
});

test("the events the page shares are each act's amount in the vault's asset, oldest first", () => {
  const f = load("morpho-open");
  const shared = vaultFocusEvents(unpackEvents(f.events), {
    assetSymbol: "USDC",
    shareDecimals: 18,
    assetDecimals: 6,
    scale: 0,
  });
  assert.deepEqual(
    shared.map((e) => [e.legs[0].bucket, Math.round(e.legs[0].amount)]),
    [
      ["deposited", 120000],
      ["deposited", 60000],
      ["withdrawn", 25000],
      ["sent", 10542],
      ["deposited", 40000],
    ],
  );
});

/** One deposit and one transfer out `gap` UTC days later whose share price was
 *  not read; the page's block is `after` days after the transfer. */
function unreadTransfer(gap, after = 60) {
  const D = 86_400;
  const row = (i, day, over) => ({
    id: `0x${i}:0`,
    txHash: `0x${i}`,
    blockNumber: 1000 + i,
    // The transfer is late in its day and the deposit early: the days count.
    timestamp: day * D + (i === 1 ? 60 : D - 60),
    logIndex: 0,
    counterparty: null,
    shareDecimals: 0,
    assetDecimals: 6,
    ...over,
  });
  const all = [
    row(2, 100 + gap, {
      kind: "transfer-out",
      sharesDelta: "-40",
      balanceAfter: "60",
      assets: null,
      sharePriceAtBlock: null,
    }),
    row(1, 100, {
      kind: "deposit",
      sharesDelta: "100",
      balanceAfter: "100",
      assets: "110000000",
      sharePriceAtBlock: "1100000",
    }),
  ];
  const o = {
    assetSymbol: "USDC",
    shareSymbol: "vUSDC",
    shareDecimals: 0,
    assetDecimals: 6,
    blockNumber: 9000,
    blockTimestamp: (100 + gap + after) * D,
    sharesRaw: "60",
    claimRaw: "72000000",
    vaultAddress: "0xv",
    chainId: 1,
    sharePriceNow: 1.2,
  };
  const read = (more = {}) => {
    const t = vaultFlowTimeline(all, { ...o, ...more });
    const near = nearSharePrices(all, { ...o, ...more });
    const sent = vaultFocusEvents(all, { ...o, scale: t.unit.scale, near }).at(-1).legs;
    const m = buildFlowModel(t);
    const last = m.rows.at(-1);
    const sums = sideSumRows(stateAt(m, last.day).collateral, t.unit);
    return { t, near: near["0x2:0"], sent, line: sums.lines.find((l) => l.key === "sent"), sums };
  };
  return { read };
}

test("a transfer with no share price read takes the nearest within 7 days, in its event and in the chart", () => {
  const { t, near, sent, line } = unreadTransfer(7).read();
  assert.deepEqual(near, { price: 1.1, day: 100, block: 1001 });
  assert.equal(sent.length, 1);
  assert.ok(Math.abs(sent[0].amount - 44) < 1e-9);
  assert.ok(Math.abs(t.days.at(-1).cum.sent - sent[0].usd) < 1e-6);
  assert.match(line.amount, /^44/);
  assert.match(
    t.words.basis.collateral,
    /was not read for 1 transfer, which takes the nearest one read within 7 days\.$/,
  );
});

test("at 8 days it has no figure in either, and the chart counts it as left out", () => {
  const { t, near, sent, line, sums } = unreadTransfer(8).read();
  assert.equal(near, null);
  assert.deepEqual(sent, []);
  assert.equal(t.days.at(-1).cum.sent, 0);
  assert.deepEqual(t.days.at(-1).leftOut, [{ bucket: "sent", symbol: "vUSDC", events: 1 }]);
  assert.equal(line.amount, "—");
  // What the share price did cannot be worked out with a transfer missing.
  assert.equal(sums.lines.find((l) => l.kind === "rest").amount, "—");
  assert.match(t.words.basis.collateral, /1 transfer has no share price read within 7 days and is left out\.$/);
});

test("the nearest price can be after the transfer, or the store's", () => {
  const after = unreadTransfer(8, 5).read();
  assert.equal(after.near.day, 113);
  assert.ok(Math.abs(after.near.price - 1.2) < 1e-9);
  // The store has one two days before the transfer.
  const stored = unreadTransfer(8, 5).read({ daily: [{ day: 106, block: 1001, raw: "1150000" }] });
  assert.deepEqual(stored.near, { price: 1.15, day: 106, block: 1001 });
});

test("an event says the date its share price was read, or that none was read near it", () => {
  assert.match(
    said.nearPrice,
    /The chart counts these shares as 44\.00 USDC ?, at the share price read on 4 Oct 2024 ?\./,
  );
  assert.match(
    said.nearReceipt,
    /at the share price read on 4 Oct 2024, block 1,001\. .* the nearest one read within 7 days/,
  );
  assert.match(said.nearDust, /these shares as (<|&lt;)0\.000001 USDC/);
  assert.match(said.nearSmall, /these shares as 0\.0000001 USDC/);
  assert.match(said.noNearPrice, /In USDC ?: —\. No share price was read within 7 days .* leaves its 40 shares out/);
});

test("of two share prices as near, the transfer takes the earlier", () => {
  const D = 86_400;
  const row = (i, ts, price) => ({
    id: `0x${i}:0`,
    timestamp: ts,
    blockNumber: 1000 + i,
    logIndex: 0,
    kind: "transfer-in",
    sharesDelta: "10",
    balanceAfter: String(10 * i),
    assets: null,
    sharePriceAtBlock: price,
  });
  const at = 200 * D + 500;
  const near = nearSharePrices([row(3, at + 3 * D, "1300000"), row(2, at, null), row(1, at - 3 * D, "1100000")], {
    sharesRaw: "30",
    claimRaw: null,
    shareDecimals: 0,
    assetDecimals: 6,
    blockNumber: 9000,
    blockTimestamp: 300 * D,
  });
  assert.deepEqual(near, { "0x2:0": { price: 1.1, day: 197, block: 1001 } });
});

test("the page's Explanation counts the transfers whose share price was not read", () => {
  assert.match(
    said.unreadPrice.explanation,
    /The share price was not read for 1 transfer, which takes the nearest one read within 7 days\. 1 transfer has no share price read within 7 days and is left out\./,
  );
  assert.ok(!/was not read for/.test(said.open.explanation));
});

const DAY = 86_400;
/** Two deposits, on days 100 and 116, at 1 then 2 USDC a share; the page's block is on `today`. */
const twoDeposits = (today, more) => {
  const row = (i, day, delta, after) => ({
    id: `0x${i}:0`,
    txHash: `0x${i}`,
    blockNumber: 1000 + i,
    timestamp: day * DAY + 60,
    logIndex: 0,
    kind: "deposit",
    counterparty: null,
    sharesDelta: delta,
    balanceAfter: after,
    assets: String(Number(delta) * 1_000_000 * i),
    sharePriceAtBlock: String(1_000_000 * i),
  });
  const t = vaultFlowTimeline([row(2, 116, "50", "150"), row(1, 100, "100", "100")], {
    assetSymbol: "USDC",
    shareSymbol: "vUSDC",
    shareDecimals: 0,
    assetDecimals: 6,
    blockNumber: 9000,
    blockTimestamp: today * DAY + 120,
    sharesRaw: "150",
    claimRaw: "300000000",
    vaultAddress: "0xv",
    chainId: 1,
    sharePriceNow: 2,
    ...more,
  });
  const m = buildFlowModel(t);
  const held = (day) => {
    const at = sideSumRows(stateAt(m, day - 100).collateral, t.unit).total;
    return at.none ?? Math.round(at.dollars / 10 ** t.unit.scale);
  };
  return { t, m, held };
};

test("a day takes the nearest share price read within 7 days, and at 8 the holding has a gap", () => {
  const { t, m, held } = twoDeposits(120);
  // 107 is 7 days after the first price, 109 is 7 before the second, 108 is 8 from both.
  assert.deepEqual([held(100), held(107), held(109), held(116)], [100, 100, 200, 300]);
  assert.equal(held(108), "No USDC figure: vUSDC has no price within 7 days.");
  assert.deepEqual(
    m.heldAt[8].map((h) => [h.symbol, h.amount, h.unpriced]),
    [["vUSDC", 100, true]],
  );
  assert.deepEqual(heldAloneWords(stateAt(m, 8).collateral.bar[0]), {
    short: "100.00 vUSDC held, no price",
    rest: " within 7 days",
  });
  assert.equal(heldAloneWords(stateAt(m, 7).collateral.bar[0]), null);
  // The share price's line has the same gap.
  const share = t.shareLine.series;
  assert.equal(priceAt(share, 108), null);
  assert.deepEqual([priceAt(share, 107).point[1], priceAt(share, 109).point[1]], [1, 2]);
});

test("today's share price unread: the nearest within 7 days, else no figure with the shares held", () => {
  const unread = { claimRaw: null, sharePriceNow: null };
  const today = (m) => stateAt(m, m.liveStop).collateral;
  // Four days after the last price: valued at it, and said so.
  const near = twoDeposits(120, unread);
  assert.equal(sideSumRows(today(near.m), near.t.unit).total.none, undefined);
  assert.equal(near.held(120), 300);
  assert.match(near.t.live.unsure[0].why, /^vUSDC is valued at its share price of .*: the current one was not read\.$/);
  // Fourteen days after it: "—", the reason, and the shares.
  const far = twoDeposits(130, unread);
  const total = sideSumRows(today(far.m), far.t.unit).total;
  assert.deepEqual([total.amount, total.none], ["—", "No USDC figure: vUSDC's current price was not read."]);
  assert.deepEqual(heldAloneWords(today(far.m).bar[0]), { short: "150.00 vUSDC held, price not read", rest: "" });
  assert.equal(far.t.live.unsure, undefined);
});

test("with the claim unread, the page's share price reaches the days within 7 of today", () => {
  const { held } = twoDeposits(130, { claimRaw: null, sharePriceNow: 2.5 });
  // The close of day 123 is nearer to the page than to the deposit on day 116.
  assert.deepEqual([held(122), held(123), held(124), held(127), held(130)], [300, 375, 375, 375, 375]);
});
