/* The Ethereum Morpho vault holder's route where its reads fail
 * (app/(app)/ethereum/morpho/vaults/[vault]/[holder]/page.tsx): each figure not
 * read says so with its reason, and what was read still stands. Also the name
 * its address was typed as, an event's markets, and the vault page's health tile
 * and fixture. */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const said = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/morpho-holder-route.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 24 },
  ),
);

test("a vault that does not answer states no figure for the address", () => {
  assert.match(said.refused, /Ethereum did not answer for this vault just now, so no figure is stated/);
  assert.ok(!/Worth now/.test(said.refused));
});

test("a history that fails leaves the vault's answers standing", () => {
  assert.match(said.history, /186\.3K 186,338\.012925 USDC Profit or loss/);
  assert.match(said.history, /Share of the vault 0\.75%/);
  for (const label of ["Profit or loss", "Put in", "Taken out", "First event"])
    assert.match(
      said.history,
      new RegExp(
        `${label}\\. This address's history in the vault did not come back from Ethereum just now\\. not read`,
      ),
    );
  assert.match(said.history, /did not answer for this address's history in the vault just now, so no event is drawn/);
});

test("a figure the vault did not answer says so, and none reads 0", () => {
  for (const label of ["Worth now", "Share price", "Can withdraw now"])
    assert.match(said.figures, new RegExp(`${label}\\. The vault did not answer this just now\\. not read`));
  assert.ok(!/\b0 USDC/.test(said.figures));
});

test("a typed Basename stands beside the address, and one with no address says so", () => {
  assert.match(said.named, /^0x9632…0001 Searched made-up\.base\.eth/);
  assert.ok(!/Searched/.test(said.history));
  assert.match(said.unnamed, /No address is recorded for nobody\.base\.eth on Base/);
});

test("an event whose markets were not read says so, and one whose were draws them", () => {
  assert.match(said.marketsUnread, /data-figure="row-markets-unread"[^>]*>Not read: the markets/);
  assert.ok(!/data-row-allocation/.test(said.marketsUnread));
  assert.match(said.marketsRead, /data-row-allocation="[1-9]/);
  assert.ok(!/row-markets-unread/.test(said.marketsRead));
});

test("a share is a ceiling where another market was not read", () => {
  const shares = (html) =>
    [...html.matchAll(/data-cell="leg-share"[^>]*>(.*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""));
  const whole = shares(said.marketsRead);
  const short = shares(said.marketShort);
  assert.ok(
    whole.some((t) => /^[\d.]+%$/.test(t)),
    whole.join(),
  );
  assert.ok(!whole.some((t) => /at most/.test(t)));
  assert.ok(
    short.slice(1).some((t) => /^at most [\d.]+%$/.test(t)),
    short.join(),
  );
  assert.ok(!short.some((t) => /^\d/.test(t)), short.join());
});

test("the vault page's health tile has the yield, withdrawals and losses lines", () => {
  for (const line of ["Yield", "Withdrawals", "Losses"]) assert.match(said.health, new RegExp(`\\b${line}\\b`));
  assert.ok(!/\b(Size|Steward)\b/.test(said.health));
  assert.match(said.healthUnread, /Withdrawals The read did not answer\./);
});

test("the made-up vault's page opens by its name and its address", () => {
  assert.equal(said.fixture.name, "Made-up USDC vault");
  assert.ok(said.fixture.days.every((n) => n > 30));
  assert.equal(said.fixture.config, true);
  assert.equal(said.fixture.otherVault, null);
  assert.equal(said.fixture.otherName, null);
});
