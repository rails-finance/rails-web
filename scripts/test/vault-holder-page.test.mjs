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
  assert.equal(said.long.rows, 1509);
  assert.equal(said.long.notice, "");
  assert.match(said.sgho.overview, /worth 1\.1M GHO/);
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

test("a history not read is said as that, never as one that differs", () => {
  assert.match(said.unread.notice, /could not be read just now/);
  assert.ok(!/does not add up/.test(said.unread.overview));
  assert.match(said.unread.overview, /could not be read just now\. not stated/);
});

test("a vault that did not answer leaves its figures unread, and none reads 0", () => {
  assert.match(said.unanswered.overview, /Worth now Worth now\. .*? not read/);
  assert.match(said.unanswered.overview, /Can withdraw now Can withdraw now\. .*? not read/);
  assert.ok(!/holds no shares/.test(said.unanswered.explanation));
});

test("where the asset's decimals disagree no amount in it is stated", () => {
  assert.match(said.withheld.overview, /Worth now Worth now\. Its decimals disagree\. decimals disagree/);
  assert.ok(!/\d USDT/.test(said.withheld.overview));
});

test("a stake token's cooldown stands under the overview", () => {
  assert.equal(said.cooldown.notice, "Cooldown Ends 1 Jan 2027");
});
