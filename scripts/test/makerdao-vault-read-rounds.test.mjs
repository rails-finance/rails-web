// The MakerDAO vault read's rounds (lib/sources/chain/makerdao-position.ts):
// each round to rails-server costs about a second, so the read keeps them few.
// A stub client stands in for headReadsClient; the reads it receives in one
// turn count as one round, as head-reads-client.ts sends them.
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
process.env.RAILS_API_URL = "http://127.0.0.1:9";

const { loadMakerVaultStateFromChain } = await import(ROOT + "lib/sources/chain/makerdao-position.ts");
const { overrideHeadReadsClient } = await import(ROOT + "lib/sources/api/head-reads-client.ts");
const { stringToHex } = await import("viem");

const RAY = 10n ** 27n;
const WAD = 10n ** 18n;
const A = (n) => `0x${String(n).repeat(40)}`;

/** A client answering each read by its function name, counting rounds. */
function stubClient({ ilk, owner = "proxy", clip = A(7) }) {
  let rounds = 0;
  let queued = false;
  const calls = [];
  const turn = (value) =>
    new Promise((resolve, reject) => {
      if (!queued) {
        queued = true;
        rounds++;
        setTimeout(() => (queued = false), 0);
      }
      setTimeout(() => (value instanceof Error ? reject(value) : resolve(value)), 0);
    });
  const answer = (c) => {
    calls.push(c.functionName);
    switch (c.functionName) {
      case "urns":
        return c.args.length === 1 ? A(1) : [5n * WAD, 1000n * WAD];
      case "owns":
        return A(2);
      case "ilks":
        if (c.args[0] && typeof c.args[0] === "bigint") return stringToHex(ilk, { size: 32 });
        // Vat, Spotter, Jug, AutoLine and Dog all name `ilks`; tell them apart by the ABI's outputs.
        switch (c.abi.find((f) => f.name === "ilks").outputs.length) {
          case 5:
            return c.abi.find((f) => f.name === "ilks").outputs[0].name === "Art"
              ? [10n ** 24n, RAY, 2n * RAY, 10n ** 50n, 10n ** 46n]
              : [10n ** 50n, 10n ** 49n, 3600n, 0n, 0n];
          case 2:
            return c.abi.find((f) => f.name === "ilks").outputs[0].name === "pip" ? [A(8), (3n * RAY) / 2n] : [RAY, 0n];
          case 4:
            return [clip, (113n * WAD) / 100n, 0n, 0n];
        }
        throw new Error("unknown ilks");
      case "par":
        return RAY;
      case "base":
        return 0n;
      case "debt":
      case "Line":
        return 10n ** 50n;
      case "owner":
        if (owner === "proxy") return A(3);
        return new Error("execution reverted");
      case "stopped":
        return 0n;
      case "urnOwners":
        return A(4);
      case "ilk":
        return stringToHex(ilk, { size: 32 });
      case "cap":
        return WAD / 40n;
      case "osm":
        return A(9);
      case "peek":
        return [`0x${(WAD / 20n).toString(16).padStart(64, "0")}`, true];
      case "fee":
        return WAD / 20n;
      case "urnFarms":
      case "urnVoteDelegates":
        return A(0);
    }
    throw new Error(`no answer for ${c.functionName}`);
  };
  const client = {
    getBlock: () => turn({ number: 24_000_000n, timestamp: 1_766_000_000n }),
    readContract: (c) => turn(answer(c)),
    multicall: ({ contracts, allowFailure = true }) => {
      const out = contracts.map((c) => {
        const v = answer(c);
        if (v instanceof Error) {
          if (!allowFailure) return v;
          return { status: "failure", error: v };
        }
        return allowFailure ? { status: "success", result: v } : v;
      });
      const failed = allowFailure ? undefined : out.find((v) => v instanceof Error);
      return turn(failed ?? out);
    },
  };
  return { client, rounds: () => rounds, calls };
}

test("a cdp vault reads in four rounds: head, CdpManager, state, Clipper", async () => {
  const s = stubClient({ ilk: "WSTETH-B" });
  overrideHeadReadsClient(() => s.client);
  try {
    const state = await loadMakerVaultStateFromChain("28699");
    assert.equal(s.rounds(), 4);
    assert.equal(state.owner, A(3));
    assert.equal(state.ilk, "WSTETH-B");
    assert.deepEqual(state.auction, { stopped: 0, chop: 1.13 });
  } finally {
    overrideHeadReadsClient(null);
  }
});

test("a cdp whose owns is not a DSProxy keeps owns as the owner, in the same four rounds", async () => {
  const s = stubClient({ ilk: "ETH-A", owner: "reverts" });
  overrideHeadReadsClient(() => s.client);
  try {
    const state = await loadMakerVaultStateFromChain("11404");
    assert.equal(s.rounds(), 4);
    assert.equal(state.owner, A(2));
  } finally {
    overrideHeadReadsClient(null);
  }
});

test("an ilk with no Clipper reads in three rounds", async () => {
  const s = stubClient({ ilk: "ETH-A", clip: A(0) });
  overrideHeadReadsClient(() => s.client);
  try {
    const state = await loadMakerVaultStateFromChain("11404");
    assert.equal(s.rounds(), 3);
    assert.equal(state.auction, null);
  } finally {
    overrideHeadReadsClient(null);
  }
});

test("a LockStake urn reads in five rounds and sends no owner() probe", async () => {
  const s = stubClient({ ilk: "LSEV2-SKY-A" });
  overrideHeadReadsClient(() => s.client);
  try {
    const state = await loadMakerVaultStateFromChain(A(5));
    assert.equal(s.rounds(), 5);
    assert.equal(state.lse, true);
    assert.equal(state.owner, A(4));
    assert.deepEqual(state.priceCap, { capUsd: 0.025, capExact: "0.025", oracleUsd: 0.05 });
    assert.ok(!s.calls.includes("owner"));
  } finally {
    overrideHeadReadsClient(null);
  }
});
