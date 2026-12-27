// The search for the wallets verify-holder-strip.mjs opens: what it settles on,
// and how much it may read (scripts/verify/lib/holder-subjects.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { findHolders, MAX_BAND, MAX_SHAPES } from "../verify/lib/holder-subjects.mjs";

const trove = (owner, collateralType = "WETH", status = "open") => ({ owner, collateralType, status });

/** A site holding `wallets` (address → its Troves) and deposits for `depositors`. */
function site(wallets, depositors = []) {
  const reads = [];
  const read = async (path) => {
    reads.push(path);
    const q = new URL(path, "http://localhost").searchParams;
    if (path.includes("stability-pool")) return { pagination: { total: depositors.includes(q.get("wallet")) ? 1 : 0 } };
    const owner = q.get("ownerAddress");
    if (owner) return { data: wallets[owner], pagination: { total: wallets[owner].length } };
    return { data: Object.values(wallets).flatMap((rows) => rows.filter((t) => t.status === "open")) };
  };
  return { read, reads };
}

test("each wallet is found, and one with ended Troves is kept for the band", async () => {
  const { read } = site({
    two: [trove("two"), trove("two", "rETH")],
    ended: [trove("ended"), trove("ended", "rETH"), trove("ended", "WETH", "closed")],
    lone: [trove("lone")],
    both: [trove("both"), trove("both", "WETH", "closed")],
  });
  const { found } = await findHolders({ read });
  assert.equal(found.band.owner, "ended");
  assert.equal(found.one, "lone");
  assert.equal(found.pair, "both");
});

test("a wallet with a deposit, or a liquidated second Trove, is neither shape", async () => {
  const { read } = site(
    { deposits: [trove("deposits")], liquidated: [trove("liquidated"), trove("liquidated", "WETH", "liquidated")] },
    ["deposits"],
  );
  assert.deepEqual((await findHolders({ read })).found, { band: null, one: null, pair: null });
});

test("a wallet of few Troves is asked about before the ones too big to fit", async () => {
  const wallets = {};
  for (let i = 0; i < MAX_BAND + 2; i++)
    wallets[`big${i}`] = [
      trove(`big${i}`, "wstETH"),
      trove(`big${i}`, "rETH"),
      ...Array.from({ length: 21 }, () => trove(`big${i}`, "WETH", i % 2 ? "open" : "closed")),
      trove(`big${i}`),
    ];
  wallets.small = [trove("small"), trove("small", "rETH"), trove("small", "WETH", "closed")];
  const { read } = site(wallets);
  const { found, tried } = await findHolders({ read });
  assert.equal(found.band.owner, "small");
  assert.equal(tried.band, 1);
});

test("a run that finds nothing stops at its limits", async () => {
  const wallets = {};
  // More than 20 Troves each, on two branches.
  for (let i = 0; i < 40; i++)
    wallets[`big${i}`] = [
      trove(`big${i}`),
      trove(`big${i}`, "rETH"),
      ...Array.from({ length: 20 }, () => trove(`big${i}`, "WETH", "closed")),
    ];
  for (let i = 0; i < 60; i++)
    wallets[`far${i}`] = [trove(`far${i}`), ...Array(3).fill(trove(`far${i}`, "WETH", "closed"))];
  const { read, reads } = site(wallets);
  const { found, tried } = await findHolders({ read });
  assert.deepEqual(found, { band: null, one: null, pair: null });
  assert.deepEqual(tried, { band: MAX_BAND, shapes: MAX_SHAPES });
  assert.equal(reads.length, 1 + MAX_BAND + MAX_SHAPES);
});
