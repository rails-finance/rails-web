// MakerDAO gaps found on the rune.eth check (rails-ops ui-jobs 891, 894, 895):
// a .eth search resolves to its owner before the listing asks; a vault under
// its minimum with auctions off says what a sale would need; room to borrow is
// the least of the ratio, ilk-ceiling and system-ceiling bounds.
// Run: npm test
//
// The modules import through `@/` and read a `.yaml` file (scripts/lib/app-resolver.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { parseMakerSearch, namesIdentity, resolveMakerSearch } = await import("../../lib/makerdao/search.ts");
const { auctionsOffNext, auctionsSwitchedOff } = await import("../../lib/makerdao/auctions-off.ts");
const { positionText } = await import("../../lib/makerdao/event-templates.ts");
const { makerBorrowRoom } = await import("../../lib/makerdao/usd-receipt.ts");

const RUNE = "0xf65475e74c1ed6d004d5240b06e3088724dfda5d";

/** Answer /api/ens/resolve from a table; record each URL asked. */
function stubEns(table) {
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const name = new URL(String(url), "http://x").searchParams.get("name");
    return new Response(JSON.stringify({ address: table[name] ?? null }), { status: 200 });
  };
  return { asked, restore: () => (globalThis.fetch = real) };
}

test("891: rune.eth names an owner, and resolves to its address before the listing asks", async () => {
  assert.deepEqual(parseMakerSearch("rune.eth"), { ownerEns: "rune.eth" });
  assert.equal(namesIdentity("rune.eth"), true);
  const ens = stubEns({ "rune.eth": "0xF65475e74C1Ed6d004d5240b06E3088724dFDA5d" });
  try {
    const filters = { q: "rune.eth", ilks: [] };
    assert.deepEqual(await resolveMakerSearch(filters), { q: RUNE, ilks: [] });
    assert.equal(ens.asked.length, 1);
    assert.match(ens.asked[0], /\/api\/ens\/resolve\?name=rune\.eth$/);
    // A name that resolves to nothing answers no page.
    assert.equal(await resolveMakerSearch({ q: "nobody.eth" }), null);
  } finally {
    ens.restore();
  }
});

test("891: an ilk name, an address and a vault number pass through without a lookup", async () => {
  const ens = stubEns({});
  try {
    for (const q of ["wsteth", RUNE, "31750", ""]) {
      const f = { q };
      assert.equal(await resolveMakerSearch(f), f, q);
    }
    assert.equal(ens.asked.length, 0);
  } finally {
    ens.restore();
  }
});

test("894: under the minimum with auctions off, the next step names the spell and no date", () => {
  assert.equal(auctionsSwitchedOff({ stopped: 3 }), true);
  assert.equal(auctionsSwitchedOff({ stopped: 0 }), false);
  assert.equal(auctionsSwitchedOff(null), false);

  const capped = auctionsOffNext("LSEV2-SKY-A", "SKY", true);
  assert.match(capped, /governance spell restarting LSEV2-SKY-A's auctions/);
  assert.match(capped, /still under its minimum at Maker's price\. /);
  assert.match(capped, /A higher price cap would lift the vault over its minimum instead/);
  assert.match(capped, /Rails cannot say when either happens\.$/);
  assert.match(auctionsOffNext("ETH-A", "ETH", false), /A higher ETH price would lift the vault/);
  // No placeholder left, and nothing says a sale is on its way.
  for (const s of [capped, positionText("ratio_below_off"), positionText("auctions_off")]) {
    assert.doesNotMatch(s, /will be (sold|liquidated)|soon|about to/i, s);
  }
  assert.doesNotMatch(capped, /[{}]/);
});

test("895: room to borrow is the least of the three bounds, and names the one that applies", () => {
  // Collateral $1,200,000 at a 120% minimum and 500,000 owed: 500,000 by the ratio.
  const free = makerBorrowRoom(1_200_000, 1.2, 500_000, {
    line: 10_000_000,
    ilkDebt: 2_000_000,
    systemLine: 1e10,
    systemDebt: 5e9,
  });
  assert.equal(free.bound, "ratio");
  assert.equal(free.room, 500_000);
  assert.equal(free.ilkRoom, 8_000_000);

  // The ilk ceiling full: no room, whatever the ratio allows.
  const full = makerBorrowRoom(1_200_000, 1.2, 500_000, {
    line: 2_000_000,
    ilkDebt: 2_000_000.5,
    systemLine: 1e10,
    systemDebt: 5e9,
  });
  assert.equal(full.bound, "ilk");
  assert.equal(full.room, 0);
  assert.equal(full.ratioRoom, 500_000);

  // The system ceiling tighter than both.
  const sys = makerBorrowRoom(1_200_000, 1.2, 500_000, {
    line: 10_000_000,
    ilkDebt: 2_000_000,
    systemLine: 5e9 + 1_000,
    systemDebt: 5e9,
  });
  assert.equal(sys.bound, "system");
  assert.equal(sys.room, 1_000);

  // No ceiling read: the ratio alone, as before.
  const bare = makerBorrowRoom(1_200_000, 1.2, 500_000);
  assert.equal(bare.bound, "ratio");
  assert.equal(bare.room, 500_000);
  assert.equal(bare.ilkRoom, null);
  assert.equal(bare.systemRoom, null);
});
