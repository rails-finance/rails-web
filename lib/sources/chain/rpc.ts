import "server-only";

// Shared JSON-RPC clients for every chain read the web makes.
// ----------------------------------------------------------------------------
// History is the indexed backend's (RAILS_API_URL); these clients serve what it
// does not: the live-state overlays (`eth_call` at the head, multicalled), the
// archive reads at a past block, the block and receipt reads, and the
// wide-range `eth_getLogs` sweeps for the lanes the index does not cover.
//
//   chainClient       — the state URL (ChainMeta.rpcEnv), with an optional
//                       second URL behind it (fallbackRpcEnv).
//   chainBatchClient  — the same URL with JSON-RPC batching under a byte
//                       budget per POST, rate-limit backoff.
//   chainLogsClient   — the logs lane (logsRpcEnv) for wide-range getLogs;
//                       on Ethereum the state URL while that var is unset.
//   chainTransfersClient — Alchemy's `alchemy_*` methods (transfersRpcEnv),
//                       the state client when that var is unset.
//
// One client PER CHAIN, cached separately: Ethereum reads ALCHEMY_URL, Base
// BASE_RPC_URL, Arbitrum ARBITRUM_RPC_URL, Sepolia SEPOLIA_RPC_URL (or one
// derived from an Alchemy ALCHEMY_URL). A chain whose env var is unset throws on first
// use, so a misconfigured deploy fails loudly rather than silently pricing from
// the wrong network — which, unlike a missing price, would be invisible and
// wrong. A var set to another network's URL is caught the same way: every
// endpoint answers `eth_chainId` before its first read is used, and one that
// serves another chain answers nothing (`chain-guard.ts`).
//
// SERVER-ONLY. Every one of these env vars is server-side (no NEXT_PUBLIC_
// prefix); this module is imported only from route handlers and server-side
// loaders (Node runtime), never from a client component — the keys must not
// reach the browser bundle.

import { createPublicClient, defineChain, fallback, http, type Chain, type PublicClient, type Transport } from "viem";
import { arbitrum, base, mainnet, sepolia } from "viem/chains";
import {
  ARBITRUM_CHAIN_ID,
  BASE_CHAIN_ID,
  CHAINS,
  MAINNET_CHAIN_ID,
  ROBINHOOD_CHAIN_ID,
  SEPOLIA_CHAIN_ID,
  chainMeta,
  type ChainId,
  type ChainMeta,
} from "@/lib/shared/chains";
// Next's internal request stores (not a public API; next 16.4.5), as
// head-reads-client.ts reads them: the path of the render making a call.
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external.js";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external.js";
import { byteBatchedHttp } from "./byte-batch";
import { chainIdChecked } from "./chain-guard";
import { isRangeRefusal, rangeRefusalsFailAtOnce } from "./range-refusal";

/** Robinhood Chain, which viem does not define: the values from Robinhood's
 *  docs (docs.robinhood.com/chain). The public RPC below is not an archive
 *  node (no state at a past block) and caps `eth_getLogs` at 10,000,000 blocks
 *  per call. No Multicall3 is declared: none has been checked there yet. */
const robinhood = defineChain({
  id: ROBINHOOD_CHAIN_ID,
  name: CHAINS[ROBINHOOD_CHAIN_ID].name,
  nativeCurrency: { symbol: "ETH", name: "Ether", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } },
  blockExplorers: {
    default: { name: CHAINS[ROBINHOOD_CHAIN_ID].explorerName, url: CHAINS[ROBINHOOD_CHAIN_ID].explorerBase },
  },
});

const VIEM_CHAINS: Record<ChainId, Chain> = {
  [MAINNET_CHAIN_ID]: mainnet,
  [BASE_CHAIN_ID]: base,
  // Multicall3 sits at the canonical address on Arbitrum One too, and viem's
  // definition carries it.
  [ARBITRUM_CHAIN_ID]: arbitrum,
  [ROBINHOOD_CHAIN_ID]: robinhood,
  // viem's definition carries Multicall3 at the canonical address, so
  // `multicall()` works on Sepolia without a contracts override.
  [SEPOLIA_CHAIN_ID]: sepolia,
};

const ALCHEMY_MAINNET_HOST = "eth-mainnet.g.alchemy.com";

/** Is `url` an Alchemy eth-mainnet endpoint, read from its host. */
function isAlchemyMainnet(url: string): boolean {
  try {
    return new URL(url).hostname === ALCHEMY_MAINNET_HOST;
  } catch {
    return false;
  }
}

/** The state-read URL for a chain — its own env var, with ONE derived
 *  fallback: Sepolia's endpoint is the same Alchemy key as mainnet's on a
 *  different host, so an unset `SEPOLIA_RPC_URL` is derived from an Alchemy
 *  eth-mainnet `ALCHEMY_URL` by swapping the host. Any other `ALCHEMY_URL`
 *  derives nothing and Sepolia's reads throw naming `SEPOLIA_RPC_URL`.
 *  Confined to Sepolia on purpose — a Base URL derived from a mainnet
 *  one would read the wrong network's state at the same addresses and look
 *  right. The URL is never logged: it carries the key. */
function stateRpcUrl(meta: ChainMeta): string | undefined {
  const own = process.env[meta.rpcEnv];
  if (own) return own;
  if (meta.id !== SEPOLIA_CHAIN_ID) return undefined;
  const mainnetUrl = process.env.ALCHEMY_URL;
  if (!mainnetUrl || !isAlchemyMainnet(mainnetUrl)) return undefined;
  const url = new URL(mainnetUrl);
  url.hostname = "eth-sepolia.g.alchemy.com";
  return url.toString();
}

/** The error for a chain with no state URL. On Sepolia it says why none was
 *  derived. */
function noStateUrl(meta: ChainMeta): Error {
  const why =
    meta.id === SEPOLIA_CHAIN_ID && process.env.ALCHEMY_URL
      ? "; ALCHEMY_URL is not an Alchemy eth-mainnet URL, so none is derived from it"
      : "";
  return new Error(`${meta.rpcEnv} not set — ${meta.name} live-state reads need it for eth_call${why}`);
}

/** The state-read transport for a chain. One URL: `http` with viem's retries,
 *  a range refusal excepted (`range-refusal.ts`). A chain that
 *  declares `fallbackRpcEnv` with the var set: `fallback([primary, second])`,
 *  primary first, ranking off. Each URL is tried once (`retryCount: 0`) so a
 *  429, 5xx, timeout or network error on the primary passes to the second for
 *  that call; viem's `fallback` moves on for any transport error. When the var
 *  is unset the chain keeps its single transport. */
export function stateTransport(meta: ChainMeta, url: string): Transport {
  const second = meta.fallbackRpcEnv ? process.env[meta.fallbackRpcEnv] : undefined;
  if (!second) return chainIdChecked(rangeRefusalsFailAtOnce(http(url, { retryCount: 0 })));
  return fallback([chainIdChecked(http(url, { retryCount: 0 })), chainIdChecked(http(second, { retryCount: 0 }))], {
    rank: false,
  });
}

const cache = new Map<ChainId, PublicClient>();

/** Lazily-built public client for `chainId`. Throws if that chain's RPC env
 *  var is unset so a misconfigured deploy fails loudly rather than silently. */
export function chainClient(chainId: ChainId = MAINNET_CHAIN_ID): PublicClient {
  const meta = chainMeta(chainId);
  const url = stateRpcUrl(meta);
  if (!url) throw noStateUrl(meta);
  let client = cache.get(meta.id);
  if (!client) {
    client = createPublicClient({ chain: VIEM_CHAINS[meta.id], transport: stateTransport(meta, url) });
    cache.set(meta.id, client);
  }
  return client;
}

const transfersCache = new Map<ChainId, PublicClient>();

/** The client for Alchemy's methods (`alchemy_getAssetTransfers`), which
 *  only an Alchemy endpoint answers. With `ChainMeta.transfersRpcEnv` set, a
 *  plain `http` to that URL, unbatched; unset, `chainClient(chainId)`, so the
 *  read goes where it went before the var existed. */
export function chainTransfersClient(chainId: ChainId = MAINNET_CHAIN_ID): PublicClient {
  const meta = chainMeta(chainId);
  const url = meta.transfersRpcEnv ? process.env[meta.transfersRpcEnv] : undefined;
  if (!url) return chainClient(chainId);
  let client = transfersCache.get(meta.id);
  if (!client) {
    client = createPublicClient({ chain: VIEM_CHAINS[meta.id], transport: chainIdChecked(http(url)) });
    transfersCache.set(meta.id, client);
  }
  return client;
}

/** Ethereum mainnet client over ALCHEMY_URL. Unchanged signature: this is what
 *  the ~50 existing L1 call sites use, and they keep working untouched. */
export function alchemyClient(): PublicClient {
  return chainClient(MAINNET_CHAIN_ID);
}

// ── A refusal on compute units is a wait, not an answer ──────────────────────
//
// Alchemy meters each app on compute units per second and refuses the calls
// over it with code 429 "exceeded its compute units per second capacity". On a
// single request that arrives as HTTP 429, which viem retries on its own —
// three times inside about a second. INSIDE A JSON-RPC BATCH it arrives as a
// per-item error body on an HTTP 200, and viem's retry does not look at code
// 429, so every call in the batch fails at once. Measured on production
// (rails-ops TO-DO-infra §5.8): one heavy vault wave through `ALCHEMY_URL`
// left the key refusing for about seven seconds, and every Ethereum vault read
// in that window — the next page's `balanceOf`, a heavy life's first chunk —
// came back unread.
//
// So the two clients below retry a rate-limit refusal after 1, 2 and 4 s
// (±25 %, so a wave of refused calls does not come back as one wave), about
// seven seconds in all, which is the recovery measured. ONLY A REFUSED CALL IS
// ASKED AGAIN: a call that answered is never repeated, so this spends nothing
// while the lane is under its limit. Any other error passes through untouched.

const RATE_LIMIT_BACKOFF_MS = [1000, 2000, 4000] as const;

/** Is this error the lane refusing on its rate limit, in either of the two
 *  shapes it arrives in: a JSON-RPC error body with code 429 (a batch item), or
 *  an HTTP 429 (a single request, once viem's own short retries are spent). */
export function isRateLimited(error: unknown): boolean {
  if (isRangeRefusal(error)) return false;
  let e: unknown = error;
  // viem wraps: a contract read's error carries the RPC error as its `cause`.
  for (let depth = 0; e && typeof e === "object" && depth < 6; depth++) {
    const o = e as { code?: unknown; status?: unknown; message?: unknown; cause?: unknown };
    if (o.code === 429 || o.status === 429) return true;
    // Alchemy's batch-item wording, and the generic wording other providers use.
    if (typeof o.message === "string" && /compute units per second|too many requests|rate limit/i.test(o.message))
      return true;
    e = o.cause;
  }
  return false;
}

function retryingRateLimits(inner: Transport): Transport {
  return (params) => {
    const transport = inner(params);
    const request = (async (args: Parameters<typeof transport.request>[0], options?: unknown) => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await transport.request(args, options as never);
        } catch (error) {
          if (attempt >= RATE_LIMIT_BACKOFF_MS.length || !isRateLimited(error)) throw error;
          const wait = RATE_LIMIT_BACKOFF_MS[attempt] * (0.75 + Math.random() / 2);
          await new Promise((r) => setTimeout(r, wait));
        }
      }
    }) as typeof transport.request;
    return { ...transport, request };
  };
}

// ── Two more clients, for the two things a plain `eth_call` client is wrong for ──

const batchCache = new Map<ChainId, PublicClient>();

/** Most bytes in one batch POST (`byte-batch.ts`). Dwellir refuses a body over
 *  5 MiB with HTTP 413 (5,241,856 bytes answered, 5,243,392 refused; Ethereum
 *  mainnet, measured 1 Dec 2026), and a 4 MiB body took about 2 s to answer
 *  from the Mac where 16 KiB took 50 ms. 1 MiB keeps each POST well inside the
 *  cap and sends a large batch as several POSTs in parallel. */
const BATCH_BODY_BUDGET = 1024 * 1024;

/** The path a batch POST's log line names (byte-batch.ts): the request's
 *  pathname in a request render or route handler, else the route being
 *  rendered (a build, an ISR render, a cached function), else none. */
function renderPath(): string | undefined {
  const unit = workUnitAsyncStorage.getStore();
  if (unit?.type === "request") return unit.url.pathname;
  return workAsyncStorage.getStore()?.route;
}

/** Same endpoint as `chainClient`, with JSON-RPC request batching switched on,
 *  each POST under BATCH_BODY_BUDGET and a 413 halved and sent again.
 *
 *  For the one shape that needs it: resolving a block TIMESTAMP for each event
 *  a history sweep returned. That is one `eth_getBlockByNumber` per distinct
 *  block, and a busy wallet has hundreds — unbatched they are hundreds of HTTP
 *  round-trips (and, on a metered tier, hundreds of rate-limit slots). Batched
 *  they are a handful: 212 blocks resolve in ~460ms on Base, measured.
 *
 *  Kept as a SEPARATE client rather than switching batching on in
 *  `chainClient`, because ~50 existing L1 call sites read through that one and
 *  none of them asked for their requests to be coalesced. */
export function chainBatchClient(chainId: ChainId = MAINNET_CHAIN_ID): PublicClient {
  const meta = chainMeta(chainId);
  const url = stateRpcUrl(meta);
  if (!url) throw noStateUrl(meta);
  let client = batchCache.get(meta.id);
  if (!client) {
    client = createPublicClient({
      chain: VIEM_CHAINS[meta.id],
      transport: chainIdChecked(
        retryingRateLimits(
          rangeRefusalsFailAtOnce(
            byteBatchedHttp(url, { batchSize: 60, wait: 8, maxBodyBytes: BATCH_BODY_BUDGET, pathOf: renderPath }),
          ),
        ),
      ),
    });
    batchCache.set(meta.id, client);
  }
  return client;
}

const batchOnceCache = new Map<ChainId, PublicClient>();

/** `chainBatchClient` with no call made twice: a refusal is the answer. For a
 *  read a page can do without. */
export function chainBatchOnceClient(chainId: ChainId = MAINNET_CHAIN_ID): PublicClient {
  const meta = chainMeta(chainId);
  const url = stateRpcUrl(meta);
  if (!url) throw noStateUrl(meta);
  let client = batchOnceCache.get(meta.id);
  if (!client) {
    client = createPublicClient({
      chain: VIEM_CHAINS[meta.id],
      transport: chainIdChecked(
        byteBatchedHttp(url, { batchSize: 60, wait: 8, maxBodyBytes: BATCH_BODY_BUDGET, pathOf: renderPath }),
      ),
    });
    batchOnceCache.set(meta.id, client);
  }
  return client;
}

const logsCache = new Map<string, PublicClient>();

/** The endpoint that answers WIDE-RANGE `eth_getLogs` for a chain (see
 *  `ChainMeta.logsRpcEnv`).
 *
 *  On Base this is its own Alchemy app (`BASE_BACKFILL_RPC_URL`), so a sweep
 *  spends a separate rate budget from the page's `eth_call` reads. Its limit is
 *  on response size, not range: a wallet-filtered whole-life query answers.
 *
 *  On Ethereum it is `ETHEREUM_BACKFILL_RPC_URL`, the Alchemy eth-mainnet
 *  endpoint, and ALCHEMY_URL while that is unset. A log-range refusal fails
 *  at once (`range-refusal.ts`).
 *
 *  Throws when the var is unset. The callers turn that into a stated reason on
 *  the page rather than an empty timeline, because "no endpoint configured" and
 *  "this wallet has no history" must never render the same. */
export function chainLogsClient(chainId: ChainId = MAINNET_CHAIN_ID): PublicClient {
  return logsClientFor(chainId);
}

// A batching twin of the above was tried, for the block-timestamp and
// transaction reads that hang off a sweep — a history read belongs on the
// history endpoint. It was removed: the free gateway throttles an address hard
// once a sweep has just run through it (150 of 150 blocks refused, over two and
// a half minutes of backoff), where the metered state provider takes pacing.
// Those reads now go to the state client, paced. Written down so the next
// reader does not re-derive it.

/** The env var a chain's getLogs sweeps read on this deployment, by name: the
 *  logs var, or the state var where the logs var is unset and the chain
 *  declares `logsFallBackToState`. A receipt names the var, never the URL. */
export function servingLogsRpcEnv(chainId: ChainId = MAINNET_CHAIN_ID): string {
  const meta = chainMeta(chainId);
  if (meta.logsRpcEnv !== meta.rpcEnv && meta.logsFallBackToState && !process.env[meta.logsRpcEnv]) return meta.rpcEnv;
  return meta.logsRpcEnv;
}

function logsClientFor(chainId: ChainId): PublicClient {
  const meta = chainMeta(chainId);
  const env = servingLogsRpcEnv(chainId);
  // A var shared with the state reads goes through `stateRpcUrl`, so Sepolia's
  // derived URL covers its logs too.
  const url = env === meta.rpcEnv ? stateRpcUrl(meta) : process.env[env];
  if (!url) throw new Error(`${env} not set — ${meta.name} history sweeps need a wide-range eth_getLogs endpoint`);
  // Keyed by the var it reads, so a client built on the fallback is not
  // reused once the logs var is set.
  const key = `${meta.id} ${env}`;
  let client = logsCache.get(key);
  if (!client) {
    client = createPublicClient({
      chain: VIEM_CHAINS[meta.id],
      transport: chainIdChecked(
        retryingRateLimits(rangeRefusalsFailAtOnce(http(url, { timeout: 45_000, retryCount: 0 }))),
      ),
    });
    logsCache.set(key, client);
  }
  return client;
}
