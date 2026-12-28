// The hour in a kept list's key (lib/api/kept-hour.ts) and the limit on a
// reader's wait (lib/api/within-wait.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { hourOffset, keptHour } from "../../lib/api/kept-hour.ts";
import { secondWait, withinWait } from "../../lib/api/within-wait.ts";

const T = Date.UTC(2026, 11, 28, 9, 0, 0);
/** The minute of the clock's hour at which each shown list's hour turns. */
const LISTS = [
  "metamorpho-vault-directory:1",
  "yearn-ethereum-vault-directory",
  "aave-ethereum-vault-directory",
  "ipor-fusion-vault-directory:1",
  "vault-index",
  "asset-card-figures",
  "/api/pendle/markets",
];

test("an hour's number holds for one hour from the name's minute, then moves on by one", () => {
  for (const name of LISTS) {
    const start = T + hourOffset(name) * 1000;
    const n = (at) => Number(keptHour(name, at).slice(1));
    assert.equal(n(start + 3_599_999), n(start), name);
    assert.equal(n(start + 3_600_000), n(start) + 1, name);
    assert.equal(n(start - 1), n(start) - 1, name);
  }
});

test("no two of the shown lists turn within two minutes of each other", () => {
  const at = LISTS.map(hourOffset).sort((a, b) => a - b);
  at.forEach((x, i) => {
    const next = i + 1 < at.length ? at[i + 1] : at[0] + 3600;
    assert.ok(next - x >= 120, `${x} and ${next}`);
  });
});

test("an answer in time is given, and a failure in time is thrown", async () => {
  assert.equal(await withinWait(Promise.resolve("read"), () => "late", 50), "read");
  await assert.rejects(
    withinWait(Promise.reject(new Error("down")), () => "late", 50),
    /down/,
  );
});

test("past the limit the stand-in is given, and the read goes on with its failure caught", async () => {
  let fail;
  const read = new Promise((_, reject) => (fail = reject));
  let rest;
  assert.equal(
    await withinWait(
      read,
      () => "late",
      5,
      (r) => (rest = r),
    ),
    "late",
  );
  fail(new Error("down after the response"));
  assert.equal(await rest, undefined);
});

test("a roster's census is asked before its directory, and its other reads have what is left of the page's wait", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const [file, directory] of [
    ["components/vaults/metamorpho-roster-page.tsx", "await metaMorphoVaultDirectoryForReader("],
    ["app/(app)/ethereum/aave-v3/vaults/(views)/page.tsx", "await aaveEthereumVaultDirectoryForReader("],
    ["app/(app)/ethereum/yearn/vaults/(views)/page.tsx", "await yearnEthereumVaultDirectoryForReader("],
    ["lib/vaults/compare-read.ts", "await vaultIndexForReader("],
  ]) {
    const src = await readFile(new URL(`../../${file}`, import.meta.url), "utf8");
    const at = (words) => {
      const i = src.indexOf(words);
      assert.ok(i >= 0, `${file}: ${words}`);
      return i;
    };
    const read = at(directory);
    assert.ok(at("= secondWait()") < read && at("= readerWait(rest())") > read, file);
    if (file.endsWith(".tsx")) assert.ok(at("const censusRead = forReader(") < read, file);
  }
});

test("two reads in turn end within 20 s, and the second has 5 s at least", () => {
  let at = 0;
  const rest = secondWait(() => at);
  for (const [took, left] of [
    [0, 20_000],
    [14_000, 6_000],
    [15_000, 5_000],
    [19_000, 5_000],
  ]) {
    at = took;
    assert.equal(rest(), left);
  }
});
