// Generic ERC-20 metadata resolver — server-only.
// ----------------------------------------------------------------------------
// A protocol-agnostic twin of lib/sources/chain/aave-v3-tokens.ts `resolveV3Tokens`:
// symbol + decimals for any set of token addresses, with a truncated-address
// fallback so a row still renders when a token reverts. Token metadata is
// immutable, so a read at any block is correct — this is reference data, NOT
// position state (which is pinned to T).
//
// The read order (rails-ops ui-jobs 444): rails-server's `token_meta` first,
// through POST /api/reference/erc20, for Ethereum, Base, Arbitrum and Sepolia; the chain multicall
// only for the addresses that answer lists as `missing`, or for all of them when
// the api does not answer (during `next build` a refused, slow or 5xx/429 answer throws
// instead: route-gate.ts `throwAtBuild`). The table holds what each token's symbol(), decimals()
// and name() answered at one block, a revert stored as null, so a row maps onto
// the same `named` / `unresolved` flags the chain path sets.
//
// Used by the Morpho loaders to name + scale the long tail of market tokens
// (~1,800 distinct), which no hand-curated catalog could cover.
//
// SERVER-ONLY — imported only from /api/* route handlers and the server-side
// builders/loaders under lib/sources/ (it reads the api with the bearer token and
// the chain via lib/sources/chain/rpc).

import { parseAbi } from "viem";
import { chainClient } from "./rpc";
import { scaleRaw } from "@/lib/shared/scale-raw";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { throwAtBuild } from "@/lib/sources/api/route-gate";
import { apiSlot } from "@/lib/wallet/api-hop";
import {
  ARBITRUM_CHAIN_ID,
  BASE_CHAIN_ID,
  MAINNET_CHAIN_ID,
  SEPOLIA_CHAIN_ID,
  type ChainId,
} from "@/lib/shared/chains";

const ERC20_ABI = parseAbi(["function symbol() view returns (string)", "function decimals() view returns (uint8)"]);
const NAME_ABI = parseAbi(["function name() view returns (string)"]);

export interface Erc20Meta {
  /** Lowercased token address. */
  address: string;
  symbol: string;
  decimals: number;
  /** True when `symbol` (or `name`) resolved on chain; absent/false when it is
   *  the truncated-address fallback, so a card can render an identifier rather
   *  than styling hex like a token symbol. */
  named?: boolean;
  /** Set when `decimals()` was not read — the RPC failed or the token has no
   *  such accessor — so `decimals` is the 18 stand-in. A transport failure is
   *  held for seconds only (`FAILURE_HELD_MS`). */
  unresolved?: true;
  /** Beside `unresolved`: the contract answered, and states no decimals, so
   *  asking again changes nothing. */
  noDecimals?: true;
}

/** `{ decimalsUnread: true }` for a token whose `decimals` did not load (no
 *  metadata at all, or `unresolved`), with `noDecimals` where its contract
 *  states none, else `{}` — spread into a row so a card
 *  states "Not loaded" rather than an amount scaled by the 18 stand-in. */
export function decimalsUnreadFlag(meta: { unresolved?: true; noDecimals?: true } | null | undefined): {
  decimalsUnread?: true;
  noDecimals?: true;
} {
  if (meta != null && !meta.unresolved) return {};
  return { decimalsUnread: true, ...(meta?.noDecimals ? { noDecimals: true } : {}) };
}

/** Throws when any of `addresses` has no loaded `decimals`. For a live chain
 *  overlay: a balance scaled by the 18 stand-in is a wrong amount, so the read
 *  fails whole, the way it does when the balance itself does not answer. */
export function assertDecimalsRead(metas: Map<string, { unresolved?: true }>, addresses: string[]): void {
  const missing = addresses.filter((a) => {
    const m = metas.get(a.toLowerCase());
    return m == null || m.unresolved;
  });
  if (missing.length > 0) throw new Error(`token decimals not read: ${missing.join(", ")}`);
}

// Process-lifetime cache: symbol/decimals never change, so resolve each at most
// once. Keyed `chainId:address` — the same address is a DIFFERENT token on a
// different chain, and a chain-blind cache would serve Base a mainnet symbol.
const cache = new Map<string, Erc20Meta>();
const cacheKey = (chainId: ChainId, addr: string) => `${chainId}:${addr}`;

// The `name()` each token answered, where one was read: the api's row, or the
// chain path's `name()` pass over a symbol-less token. Kept beside `cache`
// rather than on `Erc20Meta`, so a caller that passes a meta into its response
// is unchanged.
const nameCache = new Map<string, string>();

/** The `name()` read for this token, if one was: the api's row, from
 *  `resolveErc20Meta` or `storedErc20Names`, or the chain path's `name()`
 *  pass over a symbol-less token, which the asset chips' `resolveErc20Meta`
 *  calls can run. Asked after one of those calls over the address; a caller
 *  that states a name reads `name()` itself where this is undefined. */
export function erc20NameOf(address: string, chainId: ChainId = MAINNET_CHAIN_ID): string | undefined {
  return nameCache.get(cacheKey(chainId, address.toLowerCase()));
}

/** Whether `token_meta` holds rows for the chain. */
export const isStoredErc20Chain = (chainId: number): boolean => STORED_CHAINS.has(chainId as ChainId);

/** The names `token_meta` stores for `addresses` (the search's assets,
 *  ui-jobs 1053): a token it holds no name for is left out, and nothing is
 *  read from the chain. A name the cache holds may be a chain `name()` (see
 *  `erc20NameOf`). Throws where the api timed out, answered 5xx or 429, or
 *  answered a malformed body, so
 *  no list without names is kept for an hour; empty where the chain has no
 *  rows or the api is not set. */
export async function storedErc20Names(
  addresses: string[],
  chainId: ChainId = MAINNET_CHAIN_ID,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const want: string[] = [];
  for (const a of new Set(addresses.map((x) => x.toLowerCase()))) {
    const hit = nameCache.get(cacheKey(chainId, a));
    if (hit) out.set(a, hit);
    else want.push(a);
  }
  if (want.length === 0 || !process.env.RAILS_API_URL || !STORED_CHAINS.has(chainId)) return out;
  let failure: string | null = null;
  const stored = await readStored(want, chainId, (why) => (failure = why));
  if (failure) throw new Error(`token_meta names not read (chain ${chainId}): ${failure}`);
  for (const [addr, meta] of stored?.metas ?? []) {
    cache.set(cacheKey(chainId, addr), meta);
    const name = nameCache.get(cacheKey(chainId, addr));
    if (name) out.set(addr, name);
  }
  return out;
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The chains `token_meta` holds rows for. */
const STORED_CHAINS: ReadonlySet<ChainId> = new Set([
  MAINNET_CHAIN_ID,
  BASE_CHAIN_ID,
  ARBITRUM_CHAIN_ID,
  SEPOLIA_CHAIN_ID,
]);
/** The api's POST cap. */
const STORED_MAX = 1000;
/** The read must not hold a page: past this the chain answers. */
const STORED_TIMEOUT_MS = 4_000;

interface StoredRow {
  symbol: string | null;
  decimals: number | null;
  name: string | null;
}

/** One `token_meta` row as the chain path would have resolved it: the symbol,
 *  else the name (the chain path's second pass), else the truncated address;
 *  a null `decimals` is the 18 stand-in, flagged `unresolved`. */
function storedMeta(addr: string, row: StoredRow): Erc20Meta {
  const sym = row.symbol || row.name || undefined;
  const decimals = typeof row.decimals === "number" ? row.decimals : null;
  return {
    address: addr,
    symbol: sym || short(addr),
    decimals: decimals ?? 18,
    named: Boolean(sym),
    ...(decimals != null ? {} : { unresolved: true as const, noDecimals: true as const }),
  };
}

/** The api's rows for `addrs`, and the addresses it holds none for. Null where
 *  the api was not asked (another chain, no RAILS_API_URL) or did not answer:
 *  the caller then reads every address from the chain. `onTransient` hears a
 *  timeout, a network error, a 5xx, a 429 or a malformed body before the null. */
async function readStored(
  addrs: string[],
  chainId: ChainId,
  onTransient?: (why: string) => void,
): Promise<{ metas: Map<string, Erc20Meta>; missing: string[] } | null> {
  const api = process.env.RAILS_API_URL;
  if (!api || !STORED_CHAINS.has(chainId)) return null;
  const metas = new Map<string, Erc20Meta>();
  const missing: string[] = [];
  try {
    for (let i = 0; i < addrs.length; i += STORED_MAX) {
      const asked = addrs.slice(i, i + STORED_MAX);
      // Inside a wallet read, one slot of the api host's cap, released before
      // the chain is read (lib/wallet/api-hop.ts); the wait runs from the slot.
      type Stored = { tokens?: Record<string, StoredRow>; missing?: string[] };
      const got = await apiSlot(async (): Promise<{ body: Stored } | { status: number }> => {
        const res = await fetch(
          `${api}/api/reference/erc20`,
          createAuthFetchOptions({
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chain: chainId, addresses: asked }),
            signal: AbortSignal.timeout(STORED_TIMEOUT_MS),
          }),
        );
        if (!res.ok) {
          void res.body?.cancel().catch(() => undefined);
          return { status: res.status };
        }
        return { body: (await res.json()) as Stored };
      });
      if ("status" in got) {
        if (got.status >= 500 || got.status === 429) {
          throwAtBuild("reference/erc20", `status ${got.status}`);
          onTransient?.(`status ${got.status}`);
        }
        return null;
      }
      const body = got.body;
      if (!body.tokens || !Array.isArray(body.missing)) {
        onTransient?.("malformed body");
        return null;
      }
      for (const addr of asked) {
        const row = body.tokens[addr];
        if (row) {
          metas.set(addr, storedMeta(addr, row));
          if (row.name) nameCache.set(cacheKey(chainId, addr), row.name);
        } else missing.push(addr);
      }
    }
  } catch (err) {
    // During the build a failed route fails the page (route-gate.ts, ui-jobs 686).
    throwAtBuild("reference/erc20", err);
    onTransient?.(err instanceof Error ? err.message : String(err));
    return null;
  }
  return { metas, missing };
}

/** Resolve symbol + decimals for every address. The uncached ones are asked of
 *  the api's `token_meta` first (`readStored`); what it lists as missing, or
 *  everything when it does not answer, goes to one multicall over `symbol()` +
 *  `decimals()`. When `symbol()` reverts (ERC-1155 has neither accessor in the
 *  standard; some ERC-721s implement only `name()`), a second multicall over
 *  just the failures tries `name()`. Only then does a token fall back to a
 *  truncated address + 18 dp, flagged `named: false`. */
export async function resolveErc20Meta(
  addresses: string[],
  chainId: ChainId = MAINNET_CHAIN_ID,
): Promise<Map<string, Erc20Meta>> {
  const out = new Map<string, Erc20Meta>();
  const want = new Set<string>();
  for (const a of addresses) {
    if (!a) continue;
    const addr = a.toLowerCase();
    const hit = cache.get(cacheKey(chainId, addr));
    const failed = hit ?? recentFailure(cacheKey(chainId, addr));
    if (failed) out.set(addr, failed);
    else want.add(addr);
  }
  if (want.size === 0) return out;

  // A token another caller is already asking the api for joins that ask, as the
  // chain read below is joined.
  const unasked = [...want].filter((addr) => !asking.has(cacheKey(chainId, addr)));
  if (unasked.length) {
    const p = readStored(unasked, chainId).then((stored) => {
      // A stored row is the chain's answer at a named block, so it is kept.
      for (const [addr, meta] of stored?.metas ?? []) cache.set(cacheKey(chainId, addr), meta);
      return stored?.metas ?? new Map<string, Erc20Meta>();
    });
    for (const addr of unasked) asking.set(cacheKey(chainId, addr), p);
    const done = () => {
      for (const addr of unasked) asking.delete(cacheKey(chainId, addr));
    };
    void p.then(done, done);
  }
  const asks = [...new Set([...want].map((addr) => asking.get(cacheKey(chainId, addr))!))];
  for (const metas of await Promise.all(asks))
    for (const addr of want) {
      const meta = metas.get(addr);
      if (meta) out.set(addr, meta);
    }
  // What the api does not hold, and everything it did not answer for.
  const todo = [...want].filter((addr) => !out.has(addr));
  if (process.env.RAILS_DEBUG_ERC20_META)
    console.info(
      `erc20-meta chain ${chainId}: ${want.size} uncached, ${unasked.length} asked of the api here, ${todo.length} to the chain`,
    );
  if (todo.length === 0) return out;

  // A token another caller is already reading joins that read: two loaders of
  // one page asking at once make one multicall between them.
  const fresh = todo.filter((addr) => !reading.has(cacheKey(chainId, addr)));
  if (fresh.length) {
    const p = readChain(fresh, chainId);
    for (const addr of fresh) reading.set(cacheKey(chainId, addr), p);
    void p
      .finally(() => {
        for (const addr of fresh)
          if (reading.get(cacheKey(chainId, addr)) === p) reading.delete(cacheKey(chainId, addr));
      })
      .catch(() => undefined);
  }
  const reads = [...new Set(todo.map((addr) => reading.get(cacheKey(chainId, addr))!))];
  for (const got of await Promise.all(reads))
    for (const addr of todo) {
      const meta = got.get(addr);
      if (meta) out.set(addr, meta);
    }
  return out;
}

/** Tokens neither the api nor the chain answered for, held briefly so a page
 *  whose requests follow one another asks once between them. A reload after
 *  the hold asks again. */
const FAILURE_HELD_MS = 30_000;
const failures = new Map<string, { at: number; meta: Erc20Meta }>();
function recentFailure(key: string): Erc20Meta | undefined {
  const f = failures.get(key);
  if (!f) return undefined;
  if (Date.now() - f.at < FAILURE_HELD_MS) return f.meta;
  failures.delete(key);
  return undefined;
}

/** Api asks in flight, per token: the promise of the ask that holds it. */
const asking = new Map<string, Promise<Map<string, Erc20Meta>>>();

/** Chain reads in flight, per token: the promise of the read that holds it. */
const reading = new Map<string, Promise<Map<string, Erc20Meta>>>();

type CallResult = { status: string; result?: unknown; error?: unknown } | undefined;

/** Whether the token's call was answered. A multicall whose request fails (the
 *  RPC down) marks each of its calls failed, with the error of `aggregate3`,
 *  the call that went out; a token that reverts has its call's error. */
const answered = (r: CallResult): boolean =>
  r != null &&
  (r.status === "success" || (r.error as { functionName?: string } | undefined)?.functionName !== "aggregate3");

/** The chain path: `symbol()` + `decimals()` in one multicall, `name()` over the
 *  symbol-less ones. Caches what the RPC answered; a transport failure only
 *  for `FAILURE_HELD_MS`. */
async function readChain(todo: string[], chainId: ChainId): Promise<Map<string, Erc20Meta>> {
  const out = new Map<string, Erc20Meta>();
  let results: CallResult[] = [];
  try {
    const client = chainClient(chainId);
    results = (await client.multicall({
      allowFailure: true,
      contracts: todo.flatMap((addr) => [
        { address: addr as `0x${string}`, abi: ERC20_ABI, functionName: "symbol" } as const,
        { address: addr as `0x${string}`, abi: ERC20_ABI, functionName: "decimals" } as const,
      ]),
    })) as CallResult[];
  } catch {
    results = []; // RPC down — every uncached token falls back below.
  }

  const symbols = new Map<string, string>();
  const decimalsOf = new Map<string, number>();
  // Only a contract that answered is asked for its name.
  const noSymbol: string[] = [];
  todo.forEach((addr, i) => {
    const symRes = results[i * 2];
    const decRes = results[i * 2 + 1];
    const onChainSym =
      symRes?.status === "success" && typeof symRes.result === "string" ? (symRes.result as string) : undefined;
    if (onChainSym) symbols.set(addr, onChainSym);
    else if (answered(symRes)) noSymbol.push(addr);
    if (decRes?.status === "success" && decRes.result != null)
      decimalsOf.set(addr, Number(decRes.result as number | bigint));
  });

  // Second, smaller multicall: name() over only the symbol-less contracts.
  if (noSymbol.length > 0) {
    try {
      const client = chainClient(chainId);
      const nameResults = (await client.multicall({
        allowFailure: true,
        contracts: noSymbol.map(
          (addr) => ({ address: addr as `0x${string}`, abi: NAME_ABI, functionName: "name" }) as const,
        ),
      })) as unknown[];
      noSymbol.forEach((addr, i) => {
        const res = nameResults[i] as { status: string; result?: unknown } | undefined;
        if (res?.status === "success" && typeof res.result === "string" && res.result) {
          symbols.set(addr, res.result);
          nameCache.set(cacheKey(chainId, addr), res.result);
        }
      });
    } catch {
      // name() sweep failed — the affected tokens fall back below.
    }
  }

  for (const [i, addr] of todo.entries()) {
    const sym = symbols.get(addr);
    const meta: Erc20Meta = {
      address: addr,
      symbol: sym || short(addr),
      decimals: decimalsOf.get(addr) ?? 18,
      named: Boolean(sym),
      ...(decimalsOf.has(addr)
        ? {}
        : { unresolved: true as const, ...(answered(results[i * 2 + 1]) ? { noDecimals: true as const } : {}) }),
    };
    // An RPC that did not answer says nothing about the token: only an answer
    // is kept for good.
    if (answered(results[i * 2]) && answered(results[i * 2 + 1])) cache.set(cacheKey(chainId, addr), meta);
    else if (meta.unresolved) failures.set(cacheKey(chainId, addr), { at: Date.now(), meta });
    out.set(addr, meta);
  }

  return out;
}

const VAULT_ABI = parseAbi([
  "function asset() view returns (address)",
  "function convertToAssets(uint256) view returns (uint256)",
]);

// Process-lifetime cache, keyed like `cache` above: whether a token's decimals() survives the
// check below. Immutable in the same way decimals() is, so resolve each at most once.
/** Keyed `chainId:address`, for the same reason the meta cache is: the same address is a
 *  different token on a different chain, and a verdict about one must never answer for the
 *  other. */
const trustCache = new Map<string, boolean>();

/** Which of these tokens report `decimals()` that can be TRUSTED to scale their own balances.
 *
 *  Not a magnitude heuristic — those flag honest tokens. It models the one specific lie a token
 *  can tell: only an ERC-4626-ish token can under-report its own decimals, because it can
 *  return its UNDERLYING's. wUSDL is the live example — it says 6 while minting 18-decimal
 *  shares, so scaling its balances by 6 overstates them by 1e12, enough to make it the largest
 *  book on the protocol by orders of magnitude. (The vault register hit the same token from the
 *  other side; scripts/census-vault-register.mjs carries the same test for its own roster.)
 *
 *  The test: ask the token what it wraps. If it wraps nothing it cannot tell this lie, and is
 *  trusted. If it does, ask what ONE claimed whole unit converts to — a truthful decimals()
 *  means 10^decimals is one whole token and converts to roughly one underlying. wUSDL's 10^6 is
 *  a dust fraction of a real 18-decimal share and converts to zero.
 *
 *  A token that cannot be checked (asset() reverts, convertToAssets() reverts) is trusted: the
 *  lie needs a wrapper to tell it, and absence of evidence here IS evidence of absence.
 *
 *  Opt-in rather than merged into `resolveErc20Meta` on purpose: it costs up to three extra
 *  multicalls, and every existing caller scales balances of plain tokens that cannot lie.
 *
 *  Chain-parameterised as of the Morpho Base explorer, which is its first non-mainnet
 *  caller — Base's Blue roster carries ~100 loan tokens and the wrapper trap is not a
 *  mainnet peculiarity. Defaults to Ethereum so every existing call site is unchanged. */
export async function resolveDecimalsTrust(
  addresses: string[],
  chainId: ChainId = MAINNET_CHAIN_ID,
): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  const want = new Set<string>();
  for (const a of addresses) {
    if (!a) continue;
    const addr = a.toLowerCase();
    const hit = trustCache.get(cacheKey(chainId, addr));
    if (hit !== undefined) out.set(addr, hit);
    else want.add(addr);
  }
  const todo = [...want];
  if (todo.length === 0) return out;

  const meta = await resolveErc20Meta(todo, chainId);
  try {
    const client = chainClient(chainId);

    // Which of them are wrappers at all — the only ones that CAN tell this lie.
    const assets = (await client.multicall({
      allowFailure: true,
      contracts: todo.map((a) => ({ address: a as `0x${string}`, abi: VAULT_ABI, functionName: "asset" }) as const),
    })) as { status: string; result?: unknown }[];

    const wrappers: { token: string; underlying: string; claimed: number }[] = [];
    todo.forEach((addr, i) => {
      const r = assets[i];
      if (r?.status === "success" && typeof r.result === "string")
        wrappers.push({
          token: addr,
          underlying: (r.result as string).toLowerCase(),
          claimed: meta.get(addr)?.decimals ?? 18,
        });
    });

    if (wrappers.length > 0) {
      const underlyingMeta = await resolveErc20Meta(
        wrappers.map((w) => w.underlying),
        chainId,
      );
      const converted = (await client.multicall({
        allowFailure: true,
        contracts: wrappers.map(
          (w) =>
            ({
              address: w.token as `0x${string}`,
              abi: VAULT_ABI,
              functionName: "convertToAssets",
              args: [BigInt("1" + "0".repeat(w.claimed))],
            }) as const,
        ),
      })) as { status: string; result?: unknown }[];

      wrappers.forEach((w, i) => {
        const r = converted[i];
        if (r?.status !== "success" || r.result == null) return; // unreadable → cannot convict
        const one = r.result as bigint;
        const whole = scaleRaw(one, underlyingMeta.get(w.underlying)?.decimals ?? 18);
        // One claimed unit should be worth about one underlying — a share price near 1, not 1e±2.
        if (one === BigInt(0) || whole > 100 || whole < 0.01) trustCache.set(cacheKey(chainId, w.token), false);
      });
    }
  } catch {
    // RPC down — nothing is convicted, and every token below defaults to trusted.
  }

  for (const addr of todo) {
    const verdict = trustCache.get(cacheKey(chainId, addr)) ?? true;
    trustCache.set(cacheKey(chainId, addr), verdict);
    out.set(addr, verdict);
  }
  return out;
}

export { scaleRaw };
