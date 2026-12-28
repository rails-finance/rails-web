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
const { packEvents, unpackEvents } = await import(ROOT + "lib/vaults/holder-data.ts");
const { carriedSharePrices, vaultFlowTimeline, vaultFocusEvents } = await import(ROOT + "lib/vaults/vault-flows.ts");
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
  assert.match(said.long.overview, /Its events add up to the vault’s balance at block 26,724,900/);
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
  assert.match(said.unreconciled.overview, /Put in Put in\. .*? not stated/);
});

test("an open holding states its share of the vault in figures", () => {
  assert.match(said.open.overview, /0\.75% of the vault/);
  assert.ok(!/of the vault Profit/.test(said.closed.overview));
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

test("a transfer whose share price was not read adds the same to its event and to the chart, and the chart says so", () => {
  const f = load("morpho-open");
  const all = unpackEvents(f.events).map((e) => (e.kind === "transfer-out" ? { ...e, sharePriceAtBlock: null } : e));
  const held = { sharesRaw: f.facts.shares.raw, claimRaw: f.facts.claim.raw, shareDecimals: 18, assetDecimals: 6 };
  const t = vaultFlowTimeline(all, {
    ...held,
    assetSymbol: "USDC",
    shareSymbol: "mmMADE-UP",
    blockNumber: f.facts.block,
    blockTimestamp: f.timeline.blockTimestamp,
    vaultAddress: f.facts.vault.address,
    chainId: 1,
    sharePriceNow: null,
  });
  const carried = carriedSharePrices(all, held);
  assert.equal(Object.keys(carried).length, 1);
  const scale = t.unit.scale;
  const sent = vaultFocusEvents(all, { ...held, assetSymbol: "USDC", scale, carried })
    .flatMap((e) => e.legs)
    .filter((l) => l.bucket === "sent");
  assert.equal(sent.length, 1);
  assert.match(sent[0].priceNote, /was not read/);
  assert.ok(Math.abs(t.days.at(-1).cum.sent - sent[0].usd) < 1e-6);
  assert.match(
    t.words.basis.collateral,
    /That price was not read for 1 transfer, which takes the last one read before/,
  );
});
