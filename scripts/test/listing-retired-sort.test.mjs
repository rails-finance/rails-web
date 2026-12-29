// A link carrying a sort its listing has dropped opens in the listing's default
// order, and keeps the rest of its selection (lib/shared/list-filter.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { decodeListFilters, RETIRED_SORTS } from "../../lib/shared/list-filter.ts";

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

test("no listing offers a retired sort", () => {
  const cwd = fileURLToPath(new URL("../../", import.meta.url));
  const offered = globSync("{app,components,lib}/**/*.{ts,tsx}", { cwd })
    .map((file) => ({ file, text: readFileSync(cwd + file, "utf8") }))
    .filter(({ text }) => /\bSortOption\[\]/.test(text))
    .flatMap(({ file, text }) => [...text.matchAll(/\bvalue:\s*"([^"]+)"/g)].map((m) => ({ file, value: m[1] })));
  assert.ok(offered.some((o) => o.file.includes("liquity-v2/list-filter-dimensions") && o.value === "interestRate"));
  assert.deepEqual(
    offered.filter((o) => RETIRED_SORTS.has(o.value)),
    [],
  );
});

test("a listing's renamed sort is read under its new name, with its order, by that listing alone", () => {
  const dims = [{ param: "x", get: () => [], set: (f) => f, renamedSorts: { coll: "collUsd" } }];
  const read = (search, d = dims) => decodeListFilters(d, new URLSearchParams(search), DEFAULTS);
  assert.deepEqual(read("sortBy=coll&sortOrder=asc"), { ...DEFAULTS, sortBy: "collUsd", sortOrder: "asc" });
  assert.equal(read("sortBy=collUsd").sortBy, "collUsd");
  assert.equal(read("sortBy=toString").sortBy, "toString");
  assert.equal(read("sortBy=coll", []).sortBy, "coll");
});
