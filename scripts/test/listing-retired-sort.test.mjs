// A link carrying a sort its listing has dropped opens in the listing's default
// order, and keeps the rest of its selection (lib/shared/list-filter.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { decodeListFilters } from "../../lib/shared/list-filter.ts";

const DEFAULTS = { q: "", sortBy: "lastActivity", sortOrder: "desc" };
const decode = (search) => decodeListFilters([], new URLSearchParams(search), DEFAULTS);

test("a retired sort reads as the default sort and order, whichever order it carried", () => {
  for (const search of ["sortBy=ltv", "sortBy=ltv&sortOrder=asc", "sortBy=ltv&sortOrder=desc"])
    assert.deepEqual(decode(search), DEFAULTS);
  assert.equal(decode("q=vitalik.eth&sortBy=ltv&sortOrder=asc").q, "vitalik.eth");
});

test("an offered sort keeps its value and order, and an unreadable order takes the default", () => {
  assert.deepEqual(decode("sortBy=debt&sortOrder=asc"), { ...DEFAULTS, sortBy: "debt", sortOrder: "asc" });
  assert.deepEqual(decode("sortBy=debt&sortOrder=up"), { ...DEFAULTS, sortBy: "debt" });
  assert.deepEqual(decode("sortOrder=asc"), { ...DEFAULTS, sortOrder: "asc" });
});
