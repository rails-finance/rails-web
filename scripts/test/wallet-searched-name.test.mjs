// lib/wallet/searched-name.ts: the ENS name the reader searched, carried as
// `?ens=` past the redirect to the address (rails-ops ui-jobs 892). A page
// keeps the name only where it resolves to the page's address today, so a
// crafted `?ens=` cannot label an address with a name that points elsewhere.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";

const { searchedNameOf, resolveSearchedName, searchedNameFor, validSearchedName, withSearchedName } = await import(
  "../../lib/wallet/searched-name.ts"
);

const RUNE = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";
// A resolver over a fixed table, as `resolveEnsAddress` answers: a checksummed
// address or null.
const names = { "rune.eth": "0x1111111111111111111111111111111111111111", "vitalik.eth": OTHER };
const resolve = async (name) => names[name] ?? null;

test("a searched name that resolves to the address is kept, lower-cased", async () => {
  assert.equal(await validSearchedName("rune.eth", RUNE, resolve), "rune.eth");
  assert.equal(await validSearchedName(" RUNE.eth ", RUNE.toUpperCase().replace("0X", "0x"), resolve), "rune.eth");
});

test("a name that resolves to another address is dropped", async () => {
  assert.equal(await validSearchedName("vitalik.eth", RUNE, resolve), null);
});

test("a name that resolves to nothing, or a lookup that throws, is dropped", async () => {
  assert.equal(await validSearchedName("nobody.eth", RUNE, resolve), null);
  assert.equal(
    await validSearchedName("rune.eth", RUNE, async () => {
      throw new Error("rpc down");
    }),
    null,
  );
});

test("a value that is no .eth name is never looked up", async () => {
  let asked = 0;
  const counting = async (n) => (asked++, resolve(n));
  for (const raw of [null, undefined, "", "rune", "a.eth", "rune.eth?x=1", "ru ne.eth", `${"a".repeat(260)}.eth`]) {
    assert.equal(await validSearchedName(raw, RUNE, counting), null, String(raw));
  }
  assert.equal(asked, 0);
  assert.equal(searchedNameOf("Rune.ETH"), "rune.eth");
});

test("the resolved pair matches only its own wallet", async () => {
  const searched = await resolveSearchedName("rune.eth", resolve);
  assert.deepEqual(searched, { name: "rune.eth", address: RUNE });
  assert.equal(searchedNameFor(searched, RUNE), "rune.eth");
  assert.equal(searchedNameFor(searched, OTHER), null);
  assert.equal(searchedNameFor(searched, null), null);
  assert.equal(searchedNameFor(null, RUNE), null);
});

test("the name rides on the href beside its query and hash", () => {
  assert.equal(withSearchedName(`/wallet/${RUNE}`, "rune.eth"), `/wallet/${RUNE}?ens=rune.eth`);
  assert.equal(
    withSearchedName(`/wallet/${RUNE}?protocol=vaults&kind=loan,deposit`, "rune.eth"),
    `/wallet/${RUNE}?protocol=vaults&kind=loan,deposit&ens=rune.eth`,
  );
  assert.equal(withSearchedName("/ethereum/makerdao/123#e4", "rune.eth"), "/ethereum/makerdao/123?ens=rune.eth#e4");
  // A crafted name already in the query is replaced.
  assert.equal(withSearchedName(`/wallet/${RUNE}?ens=vitalik.eth`, "rune.eth"), `/wallet/${RUNE}?ens=rune.eth`);
  assert.equal(withSearchedName(`/wallet/${RUNE}`, null), `/wallet/${RUNE}`);
  assert.equal(withSearchedName(`/wallet/${RUNE}`, "not-a-name"), `/wallet/${RUNE}`);
});
