// What the wallet page says of a wallet with no protocol to draw
// (lib/wallet/elsewhere.ts, `walletFound`; wallet-view.tsx, `Found`): what Rails
// found once every read has answered, else the reads that failed with Try again.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { foundLine, pageReadsPendle, walletFound } from "../../lib/wallet/elsewhere.ts";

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

const noPendle = { open: 0, failed: false };
const pendle = { open: 2, failed: false };

test("each kind of holding is found once every read answered, and has its line", () => {
  const held = read(src({ held: 1 }));
  const bare = read(src());
  for (const [liquidity, cow, p, found, says] of [
    [held, none, noPendle, ["liquidity"], "liquidity positions for this wallet and no others."],
    [bare, none, pendle, ["pendle"], "Pendle positions for this wallet and no others."],
    [held, none, pendle, ["liquidity", "pendle"], "liquidity and Pendle positions for this wallet and no others."],
    [bare, traded, noPendle, ["trades"], "CoW Protocol trades for this wallet and no positions."],
    [
      held,
      traded,
      noPendle,
      ["liquidity", "trades"],
      "liquidity positions and CoW Protocol trades for this wallet, and no other positions.",
    ],
    [
      bare,
      traded,
      pendle,
      ["pendle", "trades"],
      "Pendle positions and CoW Protocol trades for this wallet, and no other positions.",
    ],
    [
      held,
      traded,
      pendle,
      ["liquidity", "pendle", "trades"],
      "liquidity and Pendle positions and CoW Protocol trades for this wallet, and no other positions.",
    ],
  ]) {
    assert.deepEqual(walletFound(liquidity, cow, p, []), { found, unread: [] });
    assert.equal(foundLine(found), `Rails found ${says}`);
  }
  assert.deepEqual(walletFound(bare, none, noPendle, []), { found: [], unread: [] });
});

test("the page reads Pendle where it found no position in the protocols it lists, and nowhere else", () => {
  assert.equal(pageReadsPendle({ positions: [] }), true);
  assert.equal(pageReadsPendle({ positions: [{}], protocol: "aave-v3" }), false, "a wallet with positions");
  assert.equal(pageReadsPendle({ positions: [], protocol: "aave-v3" }), false, "a link to a protocol it holds none in");
  assert.equal(pageReadsPendle({ positions: [], error: "no answer" }), false, "the positions were not read");
});

test("a read that failed takes the line's place, by name", () => {
  const of = (sources, cow, partial, p = noPendle) => walletFound(read(...sources), cow, p, partial);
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
  assert.deepEqual(of([src({ held: 1 })], none, [], { open: 0, failed: true }), {
    found: null,
    unread: ["Pendle on Ethereum"],
  });
  assert.equal(of([src({ state: "failed" })], none, [], pendle).found, null);
});

test("an answer cut short with nothing in it says neither", () => {
  for (const o of [{ truncated: true }, { foundThrough: 5 }, { state: "ceiling" }])
    for (const p of [noPendle, pendle])
      assert.deepEqual(walletFound(read(src(o)), none, p, []), { found: null, unread: [] });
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
  const m = html.match(/<p[^>]*data-wallet-found="([a-z ]+)"[^>]*>(.*?)<\/p>/s);
  return m && [m[1], words(m[2])];
};

test("the page's line for each sample", () => {
  assert.deepEqual(line(got.liquidity), [
    "liquidity",
    "Rails found liquidity positions for this wallet and no others.",
  ]);
  assert.deepEqual(line(got.trades), ["trades", "Rails found CoW Protocol trades for this wallet and no positions."]);
  assert.deepEqual(line(got.both), [
    "liquidity trades",
    "Rails found liquidity positions and CoW Protocol trades for this wallet, and no other positions.",
  ]);
  assert.deepEqual(line(got.nothing), [
    "nothing",
    "Rails found no positions for this wallet on the protocols and chains it covers.",
  ]);
  // Pendle's word opens the wallet's page there, which no section of this page stands for.
  assert.deepEqual(line(got.pendle), ["pendle", "Rails found Pendle positions for this wallet and no others."]);
  assert.match(got.pendle, /data-wallet-found="pendle">.*?<a [^>]*href="\/ethereum\/pendle\/0x2a2a[^>]*>Pendle<\/a>/s);
  for (const [name, html] of Object.entries(got)) assert.doesNotMatch(html, /data-wallet-not-read/, name);
});

test("Pendle's positions are named where another read failed, and its failure by name", () => {
  for (const html of [got.pendleOthersFailed, got.pendleAlone]) {
    assert.match(words(html), /Rails found Pendle positions for this wallet\./);
    assert.doesNotMatch(words(html), /no others/);
  }
  assert.match(
    line(got.pendleOthersFailed)[1],
    /^Balancer V3 on Ethereum and CoW Protocol trades on Ethereum could not/,
  );
  const [kind, says] = line(got.pendleFailed);
  assert.equal(kind, "unread");
  assert.match(says, /^Pendle on Ethereum could not be read\..*Try again/);
  assert.doesNotMatch(words(got.pendleFailed), /Rails found/);
});

test("beside the hidden testnet line, Pendle's positions are still named", () => {
  assert.match(got.pendleHidden, /data-wallet-testnets-hidden/);
  assert.match(words(got.pendleHidden), /Rails found Pendle positions for this wallet\./);
  assert.doesNotMatch(words(got.pendleHidden), /no other/);
});

test("where the page did not read Pendle, no line says or implies there is none", () => {
  for (const html of [got.unasked, got.unaskedAlone, got.unaskedHeld]) {
    assert.doesNotMatch(words(html), /Pendle|Rails found|no other/);
    assert.doesNotMatch(html, /data-wallet-found/);
  }
});

test("a slow Pendle read holds back neither the trades nor the liquidity positions", () => {
  assert.match(got.pendleSlow, /data-wallet-liquidity/);
  assert.match(words(got.pendleSlow), /239/);
  assert.doesNotMatch(words(got.pendleSlow), /Rails found/);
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
