// What the wallet page says of a wallet with no protocol to draw
// (lib/wallet/elsewhere.ts, `walletFound`; wallet-view.tsx, `Found`): what Rails
// found once every read has answered, else the reads that failed with Try again.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { walletFound } from "../../lib/wallet/elsewhere.ts";

const src = (o) => ({
  key: "uniswap:1",
  what: "Uniswap V3 and V4 on Ethereum",
  chainId: 1,
  name: "Uniswap V3 and V4",
  chainName: "Ethereum",
  href: "/ethereum/uniswap-v3/0x",
  state: "ok",
  truncated: false,
  held: 0,
  drawn: 0,
  failed: 0,
  headRows: 25,
  ms: 1,
  ...o,
});
const read = (...sources) => ({ ms: 1, positions: [], sources });
const none = { entry: null, failed: false };
const traded = { entry: { summary: { trades: 3 }, asOf: null }, failed: false };

test("each kind of holding has its line once every read answered", () => {
  assert.deepEqual(walletFound(read(src({ held: 1 })), none, []), { found: "liquidity", unread: [] });
  assert.deepEqual(walletFound(read(src()), traded, []), { found: "trades", unread: [] });
  assert.deepEqual(walletFound(read(src({ held: 1 })), traded, []), { found: "both", unread: [] });
  assert.deepEqual(walletFound(read(src()), none, []), { found: "nothing", unread: [] });
});

test("a read that failed takes the line's place, by name", () => {
  const of = (sources, cow, partial) => walletFound(read(...sources), cow, partial);
  assert.deepEqual(of([src({ state: "failed" })], traded, []), {
    found: null,
    unread: ["Uniswap V3 and V4 on Ethereum"],
  });
  assert.deepEqual(of([src({ held: 1 })], { entry: null, failed: true }, []), {
    found: null,
    unread: ["CoW Protocol trades on Ethereum"],
  });
  assert.deepEqual(of([src({ held: 1 })], none, ["Liquity V1 stakes"]), { found: null, unread: ["Liquity V1 stakes"] });
  assert.deepEqual(of([src({ held: 1, v4Unread: true })], none, []).unread, ["Uniswap V4 on Ethereum"]);
});

test("an answer cut short with nothing in it says neither", () => {
  for (const o of [{ truncated: true }, { foundThrough: 5 }, { state: "ceiling" }])
    assert.deepEqual(walletFound(read(src(o)), none, []), { found: null, unread: [] });
});

const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      fileURLToPath(new URL("../../node_modules/tsx/dist/cli.mjs", import.meta.url)),
      "--tsconfig",
      fileURLToPath(new URL("../../tsconfig.json", import.meta.url)),
      fileURLToPath(new URL("./wallet-found.render.mjs", import.meta.url)),
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);
const words = (html) =>
  html
    .replace(/<!--.*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'");
const line = (html) => {
  const m = html.match(/<p[^>]*data-wallet-found="([a-z]+)"[^>]*>(.*?)<\/p>/s);
  return m && [m[1], words(m[2])];
};

test("the page's line for each sample, with Pendle named as not read", () => {
  assert.deepEqual(line(got.liquidity), [
    "liquidity",
    "Rails found liquidity positions for this wallet and no others.",
  ]);
  assert.deepEqual(line(got.trades), ["trades", "Rails found CoW Protocol trades for this wallet and no positions."]);
  assert.deepEqual(line(got.both), [
    "both",
    "Rails found liquidity positions and CoW Protocol trades for this wallet, and no other positions.",
  ]);
  assert.deepEqual(line(got.nothing), [
    "nothing",
    "Rails found no positions for this wallet on the protocols and chains it covers.",
  ]);
  for (const [name, html] of Object.entries(got)) assert.match(html, /data-wallet-not-read="pendle"/, name);
});

test("a failed read is named once, with Try again, and no line says what was found", () => {
  const [kind, says] = line(got.failed);
  assert.equal(kind, "unread");
  assert.match(says, /Balancer V3 on Ethereum and CoW Protocol trades on Ethereum could not be read\..*Try again/);
  assert.doesNotMatch(words(got.failed), /Rails found/);
  assert.equal(words(got.failed).match(/could not be read/g).length, 1);
});

test("a listing that failed is named before the other reads land, and where they are not made", () => {
  for (const html of [got.listingWaits, got.listingAlone]) {
    const [kind, says] = line(html);
    assert.equal(kind, "unread");
    assert.match(says, /^Fluid on Ethereum could not be read\..*Try again/);
    assert.doesNotMatch(words(html), /Rails found/);
  }
});

test("a failed trades read is named where the liquidity positions are not read", () => {
  const [kind, says] = line(got.tradesAlone);
  assert.equal(kind, "unread");
  assert.match(says, /^CoW Protocol trades on Ethereum could not be read\..*Try again/);
});
