// The stUSDS strip on LSEV2-SKY-A's ilk page (ui-jobs 902;
// lib/makerdao/stusds-strip.ts, lib/sources/chain/makerdao-ilk.ts): the
// withdrawable bound as StUsds.maxWithdraw computes it (accrued to the block,
// floored at 0), the savings rate from `str`, and the gating (ceiling state,
// the chainlog's STUSDS entry, StUsds.clip, any failed strip call). The loader
// runs against a fake head client to show the page's read stays one block
// number and one multicall. The loader imports through `@/`, so this file
// resolves `@/` and extensionless paths as head-reads-fallback.test.mjs does.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\.[a-z]+$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { rpow, accrue, perSecondOf, stusdsStripOf, RAY } = await import(ROOT + "lib/makerdao/stusds-strip.ts");
const { compoundedYearlyRate } = await import(ROOT + "lib/sources/chain/makerdao-fee.ts");
const { STUSDS_ADDRESS } = await import(ROOT + "lib/makerdao/ceiling-state.ts");
const { overrideHeadReadsClient } = await import(ROOT + "lib/sources/api/head-reads-client.ts");
const { loadMakerIlkFromChain, CHAINLOG_ADDRESS } = await import(ROOT + "lib/sources/chain/makerdao-ilk.ts");
const { MAKER_ADDRESSES } = await import(ROOT + "lib/makerdao/asset-catalog.ts");

const WAD = 10n ** 18n;
const CLIP = MAKER_ADDRESSES.LOCKSTAKE_CLIPPER;
// ~4.5% a year, per second, as a ray.
const STR = 1000000001395766281313196627n;
const T0 = 1_764_000_000n;

/** A strip whose reads all answered: 100M shares at chi 1.05, last dripped an hour before the block. */
function reads(over = {}) {
  const totalSupply = 100_000_000n * WAD;
  const chi = (105n * RAY) / 100n;
  const rho = T0 - 3600n;
  const chiNow = accrue(chi, STR, rho, T0);
  return {
    chainlog: STUSDS_ADDRESS.toLowerCase(),
    clip: CLIP,
    totalAssets: (totalSupply * chiNow) / RAY,
    totalSupply,
    chi,
    rho,
    str: STR,
    due: 0n,
    timestamp: T0,
    ...over,
  };
}
const terms = (over = {}) => ({
  Art: 60_000_000n * WAD,
  rate: (11n * RAY) / 10n,
  duty: 1000000001000000000000000000n,
  jugRho: T0 - 7200n,
  ...over,
});

test("rpow is x^n in ray, rounding half up as the contract does", () => {
  assert.equal(rpow(RAY, 12345n), RAY);
  assert.equal(rpow(2n * RAY, 10n), 1024n * RAY);
  assert.equal(rpow(STR, 0n), RAY);
  assert.equal(rpow(STR, 1n), STR);
  assert.equal(rpow(0n, 0n), RAY);
  assert.equal(rpow(0n, 5n), 0n);
  const year = Number(rpow(STR, 31536000n)) / 1e27;
  assert.ok(Math.abs(year - Math.pow(Number(STR) / 1e27, 31536000)) < 1e-7);
});

// Figures the strip gave with its own rpow, before it took Jug's from
// lib/makerdao/drip.ts: the move changes none of them.
test("the strip's figures are unchanged on Jug's shared rpow", () => {
  assert.equal(rpow(STR, 31536000n), 1044999999999999999977849702n);
  assert.equal(rpow(STR, 12345n), 1000017230883180748687205554n);
  const out = stusdsStripOf("stusds", STUSDS_ADDRESS, CLIP, reads({ due: 2_000_000n * WAD * RAY }), terms());
  assert.ok(out.strip);
  assert.equal(out.strip.chiNowRaw, "1050005276009795008573304537");
  assert.equal(out.strip.withdrawableRaw, "37000052399269014353305631");
  assert.equal(out.strip.debtRad, "66000475201710486504024821880000000000000000000000000");
  assert.equal(out.strip.depositsRad, "105000527600979500857330453700000000000000000000000000");
});

test("accrue carries an accumulator forward only past its last drip", () => {
  const chi = (105n * RAY) / 100n;
  assert.equal(accrue(chi, STR, T0, T0), chi);
  assert.equal(accrue(chi, STR, T0 + 5n, T0), chi);
  assert.equal(accrue(chi, STR, T0 - 10n, T0), (rpow(STR, 10n) * chi) / RAY);
});

test("withdrawable is totalSupply × chi − (Art × rate + Due), both accrued to the block", () => {
  const r = reads({ due: 2_000_000n * WAD * RAY });
  const t = terms();
  const out = stusdsStripOf("stusds", STUSDS_ADDRESS, CLIP, r, t);
  assert.ok(out.strip);
  const chiNow = accrue(r.chi, r.str, r.rho, r.timestamp);
  const rateNow = accrue(t.rate, t.duty, t.jugRho, r.timestamp);
  const want = (r.totalSupply * chiNow - (t.Art * rateNow + r.due)) / RAY;
  assert.equal(out.strip.withdrawableRaw, want.toString());
  assert.equal(out.strip.chiNowRaw, chiNow.toString());
  assert.ok(chiNow > r.chi && rateNow > t.rate);
  assert.ok(Math.abs(out.strip.withdrawable - Number(want) / 1e18) < 1e-6);
  assert.equal(out.strip.totalAssetsRaw, r.totalAssets.toString());
  // The receipt's raw inputs, so the figure can be recomputed.
  assert.equal(out.strip.artRaw, t.Art.toString());
  assert.equal(out.strip.rateRaw, t.rate.toString());
  assert.equal(out.strip.dutyRaw, t.duty.toString());
  assert.equal(out.strip.jugRho, Number(t.jugRho));
  assert.equal(out.strip.timestamp, Number(r.timestamp));
});

test("withdrawable floors at 0 where the debt and auctions pass the deposits", () => {
  const out = stusdsStripOf("stusds", STUSDS_ADDRESS, CLIP, reads(), terms({ Art: 200_000_000n * WAD }));
  assert.equal(out.strip.withdrawableRaw, "0");
  assert.equal(out.strip.withdrawable, 0);
});

test("the savings rate is str compounded over a year, as the stability fee", () => {
  const rate = compoundedYearlyRate(perSecondOf(STR));
  assert.ok(Math.abs(rate - 0.045) < 1e-4, String(rate));
  assert.equal(compoundedYearlyRate(perSecondOf(RAY)), 0);
});

test("no strip outside the stusds ceiling state", () => {
  for (const s of ["auto", "fixed", "closed", "dormant"])
    assert.deepEqual(stusdsStripOf(s, STUSDS_ADDRESS, CLIP, reads(), terms()), { strip: null });
});

test("no strip, with an error, where the chainlog names another address", () => {
  const out = stusdsStripOf(
    "stusds",
    STUSDS_ADDRESS,
    CLIP,
    reads({ chainlog: "0x0000000000000000000000000000000000000001" }),
    terms(),
  );
  assert.equal(out.strip, null);
  assert.match(out.error, /chainlog STUSDS/);
});

test("no strip, with an error, where StUsds.clip is not the clipper read, or totalAssets disagrees", () => {
  const a = stusdsStripOf(
    "stusds",
    STUSDS_ADDRESS,
    CLIP,
    reads({ clip: "0x0000000000000000000000000000000000000002" }),
    terms(),
  );
  assert.equal(a.strip, null);
  assert.match(a.error, /clip/);
  const b = stusdsStripOf("stusds", STUSDS_ADDRESS, CLIP, reads({ totalAssets: 1n }), terms());
  assert.equal(b.strip, null);
  assert.match(b.error, /totalAssets/);
});

test("no strip, not a zero, where any strip call failed", () => {
  for (const k of ["chainlog", "clip", "totalAssets", "totalSupply", "chi", "rho", "str", "due", "timestamp"])
    assert.deepEqual(stusdsStripOf("stusds", STUSDS_ADDRESS, CLIP, reads({ [k]: null }), terms()), { strip: null }, k);
  assert.deepEqual(stusdsStripOf("stusds", STUSDS_ADDRESS, CLIP, reads(), terms({ duty: null, jugRho: null })), {
    strip: null,
  });
});

// ── The loader against a fake head client ──────────────────────────────────

const ilkB32 = (s) => "0x" + Buffer.from(s).toString("hex").padEnd(64, "0");

/** A fake client: one getBlockNumber, one multicall answered by function name; `fail` names calls that fail. */
function fakeClient({ ilk = "LSEV2-SKY-A", chainlog = STUSDS_ADDRESS, fail = [] } = {}) {
  const calls = { blockNumber: 0, multicall: 0, other: 0, contracts: [] };
  const r = reads();
  const t = terms();
  const answer = (c) => {
    switch (c.functionName) {
      case "ilks":
        if (c.abi[0].outputs.length === 5 && c.abi[0].outputs[0].name === "Art")
          return [t.Art, t.rate, 0n, 100_000_000n * WAD * RAY, 0n];
        if (c.abi.some((f) => f.name === "base")) return [t.duty, t.jugRho];
        return [0n, 0n, 0, 0, 0];
      case "base":
        return 0n;
      case "Line":
        return 10n ** 60n;
      case "debt":
        return 0n;
      case "wards":
        return 1n;
      case "ilk":
        return ilkB32(ilk);
      case "getAddress":
        return chainlog;
      case "Due":
        return r.due;
      case "getCurrentBlockTimestamp":
        return r.timestamp;
      default:
        return r[c.functionName];
    }
  };
  const client = new Proxy(
    {
      getBlockNumber: async () => {
        calls.blockNumber++;
        return 24_000_000n;
      },
      multicall: async ({ contracts }) => {
        calls.multicall++;
        calls.contracts.push(...contracts);
        return contracts.map((c) =>
          fail.includes(c.functionName)
            ? { status: "failure", error: new Error("reverted") }
            : { status: "success", result: answer(c) },
        );
      },
    },
    {
      get(target, k) {
        if (k in target) return target[k];
        if (k === "then") return undefined;
        return () => {
          calls.other++;
          throw new Error(`unexpected client method ${String(k)}`);
        };
      },
    },
  );
  return { client, calls };
}

async function load(opts, ilk = "LSEV2-SKY-A") {
  const f = fakeClient(opts);
  overrideHeadReadsClient(() => f.client);
  const errors = [];
  test.mock.method(console, "error", (...a) => errors.push(a.join(" ")));
  try {
    return { read: await loadMakerIlkFromChain(ilk), calls: f.calls, errors };
  } finally {
    overrideHeadReadsClient(null);
    console.error.mock.restore();
  }
}

test("the page reads one block number and one multicall, the strip's calls inside it", async () => {
  const { read, calls } = await load({});
  assert.equal(read.state, "ok");
  assert.equal(calls.blockNumber, 1);
  assert.equal(calls.multicall, 1);
  assert.equal(calls.other, 0);
  const names = calls.contracts.map((c) => c.functionName);
  for (const n of ["getAddress", "totalAssets", "totalSupply", "chi", "rho", "str", "clip", "Due"])
    assert.ok(names.includes(n), n);
  const cl = calls.contracts.find((c) => c.functionName === "getAddress");
  assert.equal(cl.address.toLowerCase(), CHAINLOG_ADDRESS.toLowerCase());
  assert.equal(read.ilk.ceilingState, "stusds");
  assert.ok(read.ilk.stusds);
  assert.ok(read.ilk.stusds.savingsRate > 0.04);
});

test("a chainlog that names another address: the state stays stusds, no strip, a console.error", async () => {
  const { read, errors } = await load({ chainlog: "0x0000000000000000000000000000000000000001" });
  assert.equal(read.state, "ok");
  assert.equal(read.ilk.ceilingState, "stusds");
  assert.equal(read.ilk.stusds, null);
  assert.ok(errors.some((e) => /chainlog STUSDS/.test(e)));
});

test("a failed chainlog read: the state stays stusds, no strip", async () => {
  const { read } = await load({ fail: ["getAddress"] });
  assert.equal(read.state, "ok");
  assert.equal(read.ilk.ceilingState, "stusds");
  assert.equal(read.ilk.stusds, null);
});

test("a failed strip call leaves the page and drops the strip", async () => {
  for (const fn of ["totalAssets", "Due", "getCurrentBlockTimestamp", "str"]) {
    const { read } = await load({ fail: [fn] });
    assert.equal(read.state, "ok", fn);
    assert.equal(read.ilk.stusds, null, fn);
    assert.equal(read.ilk.ceilingState, "stusds", fn);
  }
});

test("another ilk draws no strip", async () => {
  const { read } = await load({ ilk: "LSEV2-SKY-A" }, "ETH-A");
  assert.equal(read.state, "ok");
  assert.notEqual(read.ilk.ceilingState, "stusds");
  assert.equal(read.ilk.stusds, null);
});
