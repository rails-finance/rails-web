// Copy for LLM on an event in Safari's engine, which lets go of the clipboard
// a moment after a press: the event's reads answer later than that, and the
// text still reaches the clipboard (ui-jobs 1244; lib/shared/clipboard.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { copies, section } from "./export-page.mjs";

registerAppResolver();
const { readAaveV3PageFixture } = await import("../../lib/aave-v3/position-page-fixture.ts");
const { fixtureStates } = await import("../../lib/aave-v3/fixture-states.ts");
const { aaveFamilySeed, NO_PLACE } = await import("../../lib/aave-v3/family-place.ts");

const FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures/aave-v3-position-page/sample.json",
);
const { opts, close, pasted } = await copies("aave-v3-export.dom.tsx", "webkit", "webkit");
test.after(close);

/** The sample's seventh event pasted, its position reads answered, or failed some seconds later. */
async function copied(answered) {
  const { wallet, market } = JSON.parse(readFileSync(FILE, "utf8"));
  const read = await readAaveV3PageFixture(FILE, wallet, market);
  return pasted(
    {
      wallet: wallet.toLowerCase(),
      market,
      initialPosition: read.position,
      seed: aaveFamilySeed({ ...read, opening: null, ...NO_PLACE, positionsFailed: false }),
      fixtureChain: read.chain,
      fixtureFlows: read.flows,
      positionStates: answered ? fixtureStates(read.events, read.chain, read.flows, []) : {},
    },
    read.events[6].id,
  );
}

test("the copy reaches the clipboard after the event's reads answer", opts, async () => {
  const md = await copied(true);
  assert.match(md, /^# Repaid, Aave V3/);
  assert.match(section(md, "Figures"), /\*\*Health factor:\*\* 2\.15/);
});

test("the copy reaches the clipboard after reads that fail seconds later", opts, async () => {
  assert.match(await copied(false), /The read of the account's position at this event failed/);
});
