// The no-live-reads verifier opens each saved page at the address its file names
// (scripts/verify/lib/fixture-address.mjs).
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fixtureAddress, wholeAddresses } from "../verify/lib/fixture-address.mjs";

test("a file that is like another opens at that one's wallet", () => {
  const dir = path.resolve(import.meta.dirname, "../fixtures/compound-v2-position-page");
  const [long, sample] = ["long", "sample"].map((n) => fixtureAddress(path.join(dir, `${n}.json`), "wallet"));
  assert.match(long[0], /^0x[0-9a-fA-F]{40}$/);
  assert.deepEqual(long, sample);
});

test("a file with no address stops the run and is named", (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "fixture-address-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const put = (name, j) => {
    writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(j));
    return path.join(dir, `${name}.json`);
  };
  put("base", { owner: "0xA" });
  const long = put("long", { like: "base", accountNumber: 0 });
  assert.deepEqual(fixtureAddress(long, ["owner", "accountNumber"]), ["0xA", "0"]);
  assert.throws(() => fixtureAddress(long, "wallet"), /long\.json has no "wallet", nor has .*base\.json/);
});

test("no page is opened at an address with a part missing", () => {
  const good = [{ url: "/ethereum/x/0x1?fixture=nullable" }, { url: "/ethereum/x/0x1?fixture=owes-only&market=core" }];
  assert.equal(wholeAddresses(good), good);
  for (const url of ["/ethereum/x/undefined?fixture=long", "/x/null", "/x/0x1?fixture=a&market=undefined&view=first"])
    assert.throws(() => wholeAddresses([...good, { url }]), /part missing/);
});
