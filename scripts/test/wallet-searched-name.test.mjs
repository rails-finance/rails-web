// lib/wallet/searched-name.ts: the ENS name the reader searched, carried as
// `?ens=` past the redirect to the address (rails-ops ui-jobs 892). A page
// keeps the name only where it resolves to the page's address today, so a
// crafted `?ens=` cannot label an address with a name that points elsewhere.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";

const { sameEnsName, searchedNameOf, searchedNameFor, withSearchedName } = await import(
  "../../lib/wallet/searched-name.ts"
);
const { normalizedEnsName, resolveSearchedName, searchedBesideReverse, validSearchedName, withinMs } = await import(
  "../../lib/wallet/searched-name-server.ts"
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
  assert.equal(normalizedEnsName("Rune.ETH"), "rune.eth");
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

test("a name is shown and compared in its ENS-normalised form", async () => {
  // Fullwidth letters, a soft hyphen and the long s normalise to the plain
  // name, so each is looked up, shown and matched as that name.
  assert.equal(normalizedEnsName("\uFF32\uFF35\uFF2E\uFF25.eth"), "rune.eth");
  assert.equal(normalizedEnsName("ru\u00ADne.eth"), "rune.eth");
  assert.equal(normalizedEnsName("\u017Fafe.eth"), "safe.eth");
  assert.equal(await validSearchedName("ru\u00ADne.eth", RUNE, resolve), "rune.eth");
  // The redirect carries the normalised name.
  assert.equal(withSearchedName(`/wallet/${RUNE}`, normalizedEnsName("\uFF32une.eth")), `/wallet/${RUNE}?ens=rune.eth`);
  // A name ENS refuses to normalise names nothing.
  assert.equal(normalizedEnsName("ru_ne.eth"), null);
  assert.equal(await validSearchedName("ru_ne.eth", RUNE, resolve), null);
  // A reverse record spelt in capitals matches the searched name: no tag.
  assert.equal(normalizedEnsName("Rune.eth"), "rune.eth");
});

test("a lookup that never settles keeps no name, and a fast one clears its timer", async () => {
  const never = () => new Promise(() => {});
  const started = Date.now();
  assert.equal(await validSearchedName("rune.eth", RUNE, never, 30), null);
  assert.equal(await resolveSearchedName("rune.eth", never, 30), null);
  assert.ok(Date.now() - started < 1000);
  // The race's answer is the work's where it wins; the cleared timer leaves
  // nothing pending (node:test would wait on a 60 s timer).
  assert.equal(await withinMs(Promise.resolve("x"), 60_000), "x");
  assert.equal(await validSearchedName("rune.eth", RUNE, resolve, 60_000), "rune.eth");
});

test("a reverse record that names the searched name draws no tag", () => {
  // Emoji presentation: U+FE0F is dropped by the normaliser.
  const searched = normalizedEnsName("rune\u2764\uFE0F.eth");
  assert.equal(searched, "rune\u2764.eth");
  assert.equal(searchedBesideReverse(searched, "rune\u2764\uFE0F.eth"), null);
  assert.equal(searchedBesideReverse("rune.eth", "Rune.eth"), null);
  assert.equal(searchedBesideReverse("rune.eth", "other.eth"), "rune.eth");
  assert.equal(searchedBesideReverse("rune.eth", null), "rune.eth");
  assert.equal(searchedBesideReverse(null, "rune.eth"), null);
  // The client's check on a reverse record read in the browser.
  assert.equal(sameEnsName(searched, "rune\u2764\uFE0F.eth"), true);
  assert.equal(sameEnsName("rune.eth", "RUNE.eth"), true);
  assert.equal(sameEnsName("rune.eth", "other.eth"), false);
  assert.equal(sameEnsName("rune.eth", null), false);
});
