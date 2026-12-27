// The addresses that open a position page on one event
// (lib/shared/event-landing.ts).
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { eventIdIn, eventLands } from "../../lib/shared/event-landing.ts";

const POSITION = "/ethereum/aave-v3/0x1111111111111111111111111111111111111111";

test("an event's address lands on the position page where its family has joined", () => {
  assert.equal(eventLands(`${POSITION}/event/0xab-1`), true);
  // The page keeps its answer once the address is the position's.
  assert.equal(eventLands(POSITION), true);
  assert.equal(eventLands("/ethereum/aave-v3"), false);
  assert.equal(eventLands("/base/aave-v3/0x11/event/0xab-1"), false);
  assert.equal(eventLands(null), false);
});

test("the event is read from its address, decoded", () => {
  assert.equal(eventIdIn(`${POSITION}/event/supply%3A0xab%3A7?market=prime#x`), "supply:0xab:7");
  assert.equal(eventIdIn(`https://rails.example${POSITION}/event/0xab-1`), "0xab-1");
  assert.equal(eventIdIn(`${POSITION}?at=0xab-1`), null);
  // A malformed escape is taken as it stands.
  assert.equal(eventIdIn(`${POSITION}/event/%E0%A4%A`), "%E0%A4%A");
});
