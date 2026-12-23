// scripts/verify/lib/llamalend-subjects.mjs: the search for the live loans the
// LlamaLend verifier reads. It tries the likeliest rows first, stops at its
// limits, and never takes a failed read for an answer.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { findSubjects, MAX_PAGES, MAX_READS, PER_PAGE, whyNone } from "../verify/lib/llamalend-subjects.mjs";

const row = (user, over) => ({
  controller: "0xc",
  user,
  inSoftLiq: false,
  liquidatable: false,
  healthFull: 0.5,
  ...over,
});
const chainOf = (over) => ({ chainStale: false, hasLoan: true, bands: 10, converted: 0, inSoftLiq: false, ...over });
const SOFT = { inSoftLiq: true, converted: 5, healthFull: 0.02, health: 0.9 };
const LIQ = { healthFull: -0.04, health: 0.5 };
const ABOVE = { healthFull: 0.6, health: 1.4 };

/** A site whose listing pages are `pages` and whose chain route answers `chain(user)`. */
const site = (pages, chain) => {
  const reads = [];
  const read = async (path, kind) => {
    reads.push([kind, new URLSearchParams(path.split("?")[1]).get("user")]);
    if (kind === "chain") return chain(reads.at(-1)[1]);
    const page = pages[Number(new URLSearchParams(path.split("?")[1]).get("offset")) / PER_PAGE];
    return page ? { data: page } : null;
  };
  return { read, reads, users: () => reads.filter(([k]) => k === "chain").map(([, u]) => u) };
};
const full = (rows) => [...rows, ...Array(PER_PAGE - rows.length).fill(row("x", { inSoftLiq: null }))];

test("one page and one read a kind where the first candidates agree, lowest health first", async () => {
  const s = site(
    [
      full([
        row("s-high", { inSoftLiq: true, healthFull: 0.09 }),
        row("s-edge", { inSoftLiq: true, healthFull: 0.0001 }),
        row("s-low", { inSoftLiq: true, healthFull: 0.02 }),
        row("l", { liquidatable: true, healthFull: -0.04 }),
        row("a"),
      ]),
    ],
    (u) => chainOf(u[0] === "s" ? SOFT : u === "l" ? LIQ : ABOVE),
  );
  const { found } = await findSubjects({ read: s.read });
  assert.deepEqual([found.soft.user, found.liquidatable.user, found.above.user], ["s-low", "l", "a"]);
  assert.equal(s.reads.length, 4);
});

test("it stops at two pages and twenty chain reads", async () => {
  const pages = Array.from({ length: 5 }, () =>
    Array.from({ length: PER_PAGE }, (_, i) =>
      row(`u${i}`, i % 3 === 0 ? { inSoftLiq: true } : i % 3 === 1 ? { liquidatable: true, healthFull: -1 } : {}),
    ),
  );
  const s = site(pages, () => chainOf({ hasLoan: false }));
  const { found, tried } = await findSubjects({ read: s.read });
  assert.deepEqual(found, { soft: null, liquidatable: null, above: null });
  assert.equal(s.reads.filter(([k]) => k === "listing").length, MAX_PAGES);
  assert.equal(s.users().length, 20);
  assert.equal(tried.soft.reads, MAX_READS.soft);
});

test("a pinned loan is read after the listing's, within the same limit", async () => {
  const listed = Array.from({ length: 30 }, (_, i) => row(`l${i}`, { liquidatable: true, healthFull: -1 }));
  const s = site([listed], (u) => chainOf(u === "pin" ? LIQ : { healthFull: 0.1 }));
  const { found, tried } = await findSubjects({
    read: s.read,
    pinned: { liquidatable: [{ controller: "0xc", user: "pin" }] },
  });
  assert.equal(found.liquidatable.user, "pin");
  assert.equal(tried.liquidatable.reads, MAX_READS.liquidatable);
});

test("a failed or stale chain read is counted as failed, not as a loan that does not fit", async () => {
  const s = site([[row("a", { inSoftLiq: true }), row("b", { inSoftLiq: true, healthFull: 0.6 })]], (u) =>
    u === "a" ? null : chainOf({ ...SOFT, chainStale: true }),
  );
  const answer = await findSubjects({ read: s.read });
  assert.equal(answer.found.soft, null);
  assert.equal(whyNone(answer, "soft"), "2 candidate(s) read, 2 of those reads failed");
});

test("a listing that fails, and rows with no live state, are named", async () => {
  const down = await findSubjects({ read: async () => null });
  assert.match(whyNone(down, "soft"), /1 listing read\(s\) failed/);
  const s = site([[row("a", { inSoftLiq: null, liquidatable: null })]], () => null);
  assert.match(whyNone(await findSubjects({ read: s.read }), "soft"), /1 listed loan\(s\) with no live state/);
});
