// One Liquity V1 CollSurplusPool read per transaction: the card, the event page's title and the position page each
// call useLiquityV1Surplus, which builds its URL with collSurplusUrl (lib/liquity-v1/use-event-read.ts), and the
// page cache keys on that URL. The builder lower-cases both parts, so callers passing one transaction and owner in
// different cases share one request; and no other file builds the URL. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { collSurplusUrl } = await import("../../lib/liquity-v1/use-event-read.ts");

const TX = "0x" + "4B".repeat(32);
const WALLET = "0x017EFF261795b59a61590d6a419ff13d466883aa";

test("the card's arguments and the title's build one URL", () => {
  // The card passes the row's txHash and event.wallet; the title passes the pinned row's txHash and the page's
  // lower-cased wallet.
  const card = collSurplusUrl(TX, WALLET);
  const title = collSurplusUrl(TX.toLowerCase(), WALLET.toLowerCase());
  assert.equal(card, title);
  assert.equal(
    card,
    `/api/chain/liquity-family/coll-surplus?protocol=liquity-v1&branch=ETH&owner=${WALLET.toLowerCase()}&tx=${TX.toLowerCase()}`,
  );
  assert.equal(collSurplusUrl(null, WALLET), null);
  assert.equal(collSurplusUrl(TX, undefined), null);
});

test("the card and the event page read the surplus through useLiquityV1Surplus, and only the builder spells the URL", () => {
  const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  const card = src("components/protocol/liquity-v1/liquity-v1-event-card.tsx");
  const page = src("app/(app)/ethereum/liquity-v1/[wallet]/position-view.tsx");
  assert.match(card, /useLiquityV1Surplus\(fullRedemption \? event\.txHash/);
  assert.match(page, /useLiquityV1Surplus\(pinnedFull \? pinnedRow\?\.txHash/);
  for (const s of [card, page]) assert.ok(!s.includes("liquity-family/coll-surplus?"));
  const hook = src("lib/liquity-v1/use-event-read.ts");
  assert.equal(hook.split("liquity-family/coll-surplus?").length - 1, 1);
});
