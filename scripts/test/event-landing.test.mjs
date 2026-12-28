// The addresses that open a position page on one event
// (lib/shared/event-landing.ts).
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { LANDING_ROUTES, eventIdIn, eventLands } from "../../lib/shared/event-landing.ts";

const POSITION = "/ethereum/aave-v3/0x1111111111111111111111111111111111111111";

test("an event's address lands on the position page where its family has joined", () => {
  assert.equal(eventLands(`${POSITION}/event/0xab-1`), true);
  // The page keeps its answer once the address is the position's.
  assert.equal(eventLands(POSITION), true);
  assert.equal(eventLands("/ethereum/aave-v3"), false);
  assert.equal(eventLands("/base/aave-v3/0x11/event/0xab-1"), false);
  assert.equal(eventLands(null), false);
});

test("every route on the list lands, by the event's address and the position's", () => {
  for (const route of LANDING_ROUTES) {
    const at = `/${route.replace(/\[\w+\]/g, "x1")}`;
    assert.equal(eventLands(`${at}/event/0xab-1`), true, at);
    assert.equal(eventLands(at), true, at);
    assert.equal(eventLands(`${at}/event/0xab-1/opengraph-image`), false, at);
  }
});

test("a route beside or below one on the list keeps its event page", () => {
  for (const at of [
    "/ethereum/alchemix/transmuter/eth-alusd/7",
    "/ethereum/alchemix/v2/eth-alusd/0x11",
    "/ethereum/ebisu/stability-pool/weETH/0x11",
    "/ethereum/liquity-v1/stability-pool/0x11",
    "/ethereum/liquity-v1/staking/0x11",
    "/ethereum/liquity-v2/stability-pool/WETH/0x11",
    "/ethereum/cow/0x11",
    "/ethereum/pendle/markets/0x11",
    "/ethereum/pendle/assets/0x11",
    "/sepolia/polaris/peth/0x11",
    "/sepolia/polaris/reserve-loans/7",
    "/sepolia/polaris/stability-pool/usdp/7",
  ])
    assert.equal(eventLands(`${at}/event/0xab-1`), false, at);
  // A page with no event has no position's title to name.
  assert.equal(eventLands("/sepolia/polaris/map/0x11"), false);
  assert.equal(eventLands("/ethereum/pendle/markets/0x11"), false);
  assert.equal(eventLands("/ethereum/pendle/assets/0x11"), false);
});

test("the new Polaris testnet's pages follow the August one's rule", () => {
  const at = "/sepolia/polaris-testnet";
  assert.equal(eventLands(`${at}/usdp/7/event/0xab-1`), true);
  assert.equal(eventLands(`${at}/usdp/7`), true);
  for (const kept of ["peth/0x11", "reserve-loans/7", "stability-pool/usdp/7"])
    assert.equal(eventLands(`${at}/${kept}/event/0xab-1`), false, kept);
  assert.equal(eventLands(`${at}/map/0x11`), false);
});

test("the event is read from its address, decoded", () => {
  assert.equal(eventIdIn(`${POSITION}/event/supply%3A0xab%3A7?market=prime#x`), "supply:0xab:7");
  assert.equal(eventIdIn(`https://rails.example${POSITION}/event/0xab-1`), "0xab-1");
  assert.equal(eventIdIn(`${POSITION}?at=0xab-1`), null);
  // A malformed escape is taken as it stands.
  assert.equal(eventIdIn(`${POSITION}/event/%E0%A4%A`), "%E0%A4%A");
});

// The timeline then draws the notice itself and says of no event that it is
// missing. A notice passed as the empty words would leave it unaware.
test("a page says its history was not read by retryHistory alone", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const files = globSync(["app/**/*.tsx", "components/**/*.tsx"], { cwd: root });
  const wrong = files.filter((f) => {
    const src = readFileSync(root + f, "utf8");
    // The line it starts on, and the lines indented under it.
    const block = (at) => {
      const [first, ...rest] = src.slice(at).split("\n");
      const indent = first.search(/\S/);
      const end = rest.findIndex((l) => l.trim() !== "" && l.search(/\S/) <= indent);
      return [first, ...rest.slice(0, end < 0 ? rest.length : end)].join("\n");
    };
    const names = (text) => new Set(text.match(/\b[A-Za-z_]\w*\b/g));
    // The names a notice is held in, in this file.
    const held = [...src.matchAll(/^ *(?:const|let) (\w+)\b.*$/gm)]
      .filter((m) => !/=>|\bfunction\b/.test(m[0]))
      .filter((m) => block(m.index).includes("<IndexNotice"))
      .map((m) => m[1]);
    return [...src.matchAll(/^ *emptyLabel[=:]/gm)].some((m) => {
      const text = block(m.index);
      return text.includes("<IndexNotice") || held.some((n) => names(text).has(n));
    });
  });
  assert.ok(files.length > 100);
  assert.deepEqual(wrong, []);
});
