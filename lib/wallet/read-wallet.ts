// The wallet view's one read (decision 0050, step 3; SERVER-ONLY): what
// /api/chain/wallet/<address> answers and the page renders. rails-server's
// GET /api/wallet/:address/positions gives every summary row of the address;
// each family's module (lib/wallet/families/) builds the cards with the
// family's listing builder and reads the head state of its open positions,
// one batched read per family. Every family runs at once under one 8 s budget
// (allSettled): a family whose head read does not answer keeps its store
// figures and says `headRead: "failed"`. The families with no store are read
// at visit inside the same budget (lib/wallet/families/visit.ts). Answers are
// kept 60 s per address.

import { MARKET_NAME } from "@/lib/aave-v3/asset-catalog";
import { COMPOUND_DEPLOYMENT } from "@/lib/compound/asset-catalog";
import { COMPOUND_BASE_DEPLOYMENT } from "@/lib/compound-base/asset-catalog";
import { marketPair } from "@/lib/shared/position-name";
import { holdsTestnetsAlone } from "@/lib/wallet/wallet-testnets";
import { WALLET_FORMER_FAMILIES } from "@/lib/wallet/moved-row";
import { walletRowStatus } from "@/lib/wallet/moved-row";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { drawn, takesRow, walletApiWait, type HeadResult, type FamilyModule } from "@/lib/wallet/families/module";
import {
  liquityV1,
  liquityV1Deposits,
  liquityV1Stakes,
  liquityV2Deposits,
} from "@/lib/wallet/families/liquity-listing";
import {
  liquityV1DepositSummaryRow,
  liquityV1StakeSummaryRow,
  liquityV1TroveSummaryRow,
  liquityV2DepositSummaryRow,
  forkDepositSummaryRow,
} from "@/lib/wallet/listing-summary-rows";
import { readLiquityV1Positions } from "@/lib/liquity-v1/proxy-reads";
import { answerBody, routeBoxHop } from "@/lib/shared/proxy-answer";
import type { LiquityV1PositionSummary } from "@/lib/sources/api/liquity-v1-positions";
import { readLiquityV1Sp, type LiquityV1DepositListResponse } from "@/lib/sources/api/liquity-v1-sp";
import { readLiquityV2Sp, type LiquityV2DepositListResponse } from "@/lib/sources/api/liquity-v2-sp";
import { readLiquityV1Staking, type LiquityV1StakeListResponse } from "@/lib/sources/api/liquity-v1-staking";
import { aaveV3Base, aaveV3Ethereum, seamless, spark } from "@/lib/wallet/families/aave";
import { aaveV4Base, aaveV4Ethereum } from "@/lib/wallet/families/aave-v4";
import { compoundV3Base, compoundV3Ethereum } from "@/lib/wallet/families/compound";
import { compoundV2 } from "@/lib/wallet/families/compound-v2";
import { moonwellBase, moonwellEthereum } from "@/lib/wallet/families/moonwell";
import { eulerV2Arbitrum, eulerV2Base } from "@/lib/wallet/families/euler";
import { fluidBase } from "@/lib/wallet/families/fluid-base";
import { lido } from "@/lib/wallet/families/lido";
import { lidoLendEthereum } from "@/lib/wallet/families/lido-lend";
import { readVisitFamilies, visitFamiliesLine, type VisitModule, type VisitRead } from "@/lib/wallet/families/visit";
import { skySavings } from "@/lib/wallet/families/sky-savings";
import { llamalend } from "@/lib/wallet/families/llamalend";
import { dolomite } from "@/lib/wallet/families/dolomite";
import { alchemixBase, alchemixEthereum } from "@/lib/wallet/families/alchemix";
import { maple } from "@/lib/wallet/families/maple";
import { fx } from "@/lib/wallet/families/fx";
import { frankencoin } from "@/lib/wallet/families/frankencoin";
import { pwn } from "@/lib/wallet/families/pwn";
import { polaris } from "@/lib/wallet/families/polaris";
import { morphoBase } from "@/lib/wallet/families/morpho-base";
import { vaultsBase, vaultsEthereum } from "@/lib/wallet/families/vaults";
import { fluid, liquityV2, makerdao, morphoEthereum } from "@/lib/wallet/families/ethereum-single";
import { aaveV3Arbitrum, compoundV3Arbitrum, morphoArbitrum } from "@/lib/wallet/families/arbitrum";
import {
  asymmetry,
  asymmetryDeposits,
  basedollar,
  basedollarDeposits,
  ebisu,
  ebisuDeposits,
} from "@/lib/wallet/families/liquity-forks";
import { SP_DEPLOYMENTS } from "@/lib/liquity-v2/sp-deployment";
import { countedRow, withBudget, type WalletSummaryAnswer, type WalletSummaryRow } from "@/lib/wallet/summary-row";
import type { HeadRead, WalletFamilyRead, WalletPosition, WalletRead } from "@/lib/wallet/types";
import {
  isVaultRoot,
  VAULT_SHARES_FAMILY,
  vaultRootOfCensus,
  type WalletCounts,
  type WalletCountsChain,
  type WalletCountsPosition,
} from "@/lib/wallet/summary-counts";
import { CHAINS, isShownChain, type ChainId } from "@/lib/shared/chains";
import { firstProtocol } from "@/lib/wallet/position-protocol";
import { countsOf, summaryPositions, trailWithVisited } from "@/lib/wallet/trail-counts";
import { publicErrorMessage } from "@/lib/api/public-error";
import { POLARIS_DEPLOYMENTS, POLARIS_LISTED } from "@/lib/polaris/deployments";
import { explorerName, PROTOCOLS } from "@/lib/shared/protocols";
import { LIQUIDITY_SOURCES } from "@/lib/wallet/liquidity/sources";
import { LIQUIDITY_PRESENCE } from "@/lib/wallet/presence-checks";
import {
  PRESENCE_BUDGET_MS,
  presenceReads,
  readPresence,
  type PresenceAnswer,
  type PresenceEntry,
  type PresenceMulticall,
} from "@/lib/wallet/presence";
import { chainClient } from "@/lib/sources/chain/rpc";
import { apiHop, inChain, inWalletRead } from "@/lib/wallet/api-hop";
import { kindOfRow, WALLET_PROTOCOLS, walletProtocol } from "@/lib/wallet/wallet-filters";

/** The whole read's budget, the summary route's time included. */
export const WALLET_BUDGET_MS = 8000;
/** How long one address's answer is kept. */
export const WALLET_CACHE_MS = 60_000;
/** The summary route's page size, and how many rows one wallet may bring. */
const PAGE = 500;
const MAX_ROWS = 2000;

/** In the decision's order of priority. */
export const WALLET_FAMILIES: FamilyModule[] = [
  aaveV3Ethereum,
  aaveV3Base,
  aaveV3Arbitrum,
  aaveV4Ethereum,
  aaveV4Base,
  compoundV3Ethereum,
  compoundV3Base,
  compoundV3Arbitrum,
  morphoEthereum,
  morphoBase,
  morphoArbitrum,
  liquityV2,
  liquityV2Deposits,
  liquityV1,
  liquityV1Deposits,
  liquityV1Stakes,
  makerdao,
  spark,
  fluid,
  ebisu,
  ebisuDeposits,
  asymmetry,
  asymmetryDeposits,
  basedollar,
  basedollarDeposits,
  compoundV2,
  moonwellBase,
  seamless,
  moonwellEthereum,
  eulerV2Base,
  eulerV2Arbitrum,
  skySavings,
  llamalend,
  dolomite,
  alchemixEthereum,
  alchemixBase,
  maple,
  fx,
  frankencoin,
  pwn,
  polaris,
  lidoLendEthereum,
  vaultsEthereum,
  vaultsBase,
];

/** The roster entry of each stored-row module whose id is not its entry's: Compound V3 and
 *  Liquity are `compound` and `liquity` on the roster, and a Stability Pool or staking module
 *  belongs to its explorer. The vault-share modules read several explorers and have none. */
const EXPLORER_OF_MODULE: Record<string, string | null> = {
  "compound-v3": "compound",
  "compound-v3-base": "compound-base",
  "liquity-v2": "liquity",
  "liquity-v2-sp": "liquity",
  "liquity-v1-sp": "liquity-v1",
  "liquity-v1-staking": "liquity-v1",
  vaults: null,
  "vaults-base": null,
};
const ROSTER_BY_ID = new Map(PROTOCOLS.map((p) => [p.id, p]));

/** The roster entry a stored-row module reads: its id, less the `-sp` a fork's Stability Pool
 *  module adds, or the one `EXPLORER_OF_MODULE` names. */
export const explorerOf = (f: FamilyModule) => {
  const id = f.id in EXPLORER_OF_MODULE ? EXPLORER_OF_MODULE[f.id] : f.id.replace(/-sp$/, "");
  return id ? ROSTER_BY_ID.get(id) : undefined;
};

/** Whether a module's explorer is launched. The roster's `unlaunched` is the one switch, read at
 *  each call, so the wallet page shows and counts the stored rows of launched explorers only
 *  (decision 0076). A module on a chain in PAUSED_CHAINS (chains.ts) is off too. */
export const moduleOnWallet = (f: FamilyModule): boolean => isShownChain(f.chain) && !explorerOf(f)?.unlaunched;

/** The modules whose explorer is unlaunched, worked out once for a read. */
export const hiddenModules = (): FamilyModule[] => WALLET_FAMILIES.filter((f) => !moduleOnWallet(f));

/** Whether a chain slug names a chain not in PAUSED_CHAINS (chains.ts). */
const shownSlug = (slug: string): boolean => Object.values(CHAINS).some((c) => c.slug === slug && isShownChain(c.id));

/** The chains the wallet page reads. Arc and Optimism are left out (decision 0078): rails-server
 *  still stores Arc rows, and the page shows none of them. */
const WALLET_CHAINS: readonly string[] = ["ethereum", "base", "arbitrum", "sepolia"].filter(shownSlug);

/** Whether the page shows a stored row: one on a chain it reads, and not one a module of an
 *  unlaunched explorer takes (its chain and family). No module takes the rows of a Polaris
 *  testnet the site does not list, so they are named by their family. */
export const rowOnWallet = (r: WalletSummaryRow, hidden: FamilyModule[] = hiddenModules()): boolean =>
  WALLET_CHAINS.includes(r.chain) &&
  !POLARIS_DEPLOYMENTS.some((d) => d !== POLARIS_LISTED && d.session === r.family) &&
  !hidden.some((f) => takesRow(f, r));

/** The families read at visit, with no store (lib/wallet/families/visit.ts),
 *  in the decision's order. Each makes no call while its explorer is
 *  unlaunched. */
export const WALLET_VISIT_FAMILIES: VisitModule[] = [fluidBase, lido];

/** The families the page reads, by chain, in one sentence for the empty
 *  state: "Aave V3, … and Lido Lend on Ethereum; … on Base; …". A module whose
 *  rows are written when Rails reads the wallet there (`storedOnVisit`) is
 *  named apart, which the sentence says. */
export function walletFamiliesLine(): string {
  const byChain = new Map<string, { chain: WalletSummaryRow["chain"]; onVisit: boolean; names: string[] }>();
  for (const f of WALLET_FAMILIES) {
    if (!moduleOnWallet(f)) continue;
    const key = `${f.summaryChain}:${f.storedOnVisit === true}`;
    const g = byChain.get(key) ?? { chain: f.summaryChain, onVisit: f.storedOnVisit === true, names: [] };
    for (const n of f.lineNames ?? [f.name]) if (!g.names.includes(n)) g.names.push(n);
    byChain.set(key, g);
  }
  const list = (n: string[]) => (n.length < 2 ? n.join("") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`);
  const where: Record<WalletSummaryRow["chain"], string> = {
    ethereum: "on Ethereum",
    base: "on Base",
    arbitrum: "on Arbitrum",
    sepolia: "on Sepolia (testnet)",
  };
  return [...byChain.values()]
    .map((g) => `${list(g.names)} ${where[g.chain]}${g.onVisit ? " once the wallet has been opened there" : ""}`)
    .join("; ");
}

/** The families read at each visit, by chain, for the empty state: "Fluid on
 *  Base"; empty while none is on. */
export const walletVisitLine = (): string => visitFamiliesLine(WALLET_VISIT_FAMILIES);

/** Every entry the presence check asks about (decision 0073 point 2): each visit module that is
 *  on, by its id, and each liquidity source, by its key. */
export function walletPresenceEntries(): PresenceEntry[] {
  return [
    ...WALLET_VISIT_FAMILIES.filter((m) => m.on).map((m) => ({ id: m.id, presence: m.presence })),
    ...LIQUIDITY_SOURCES.map((s) => ({ id: s.key, presence: LIQUIDITY_PRESENCE[s.key] })),
  ];
}

/** One multicall at the head on the chain's state RPC, in one request (no chunking). The
 *  presence read gives it up at its budget. */
const chainMulticall: PresenceMulticall = async (chainId, contracts) =>
  (await chainClient(chainId).multicall({ contracts, allowFailure: true, batchSize: 0 })) as Awaited<
    ReturnType<PresenceMulticall>
  >;

/** The multicall the presence read makes; a test swaps it. */
export const presenceDeps: { multicall: PresenceMulticall } = { multicall: chainMulticall };

// Kept as the wallet read is, so the page's read and its liquidity read share one check.
// `failed`: the entries whose check failed, set once the read settles.
const presenceCache = new Map<
  string,
  { at: number; read: Promise<Map<string, PresenceAnswer>>; failed?: Set<string> }
>();

/** The wallet's presence answers, one read per address for WALLET_CACHE_MS. An entry whose check
 *  failed is asked again at the next call, alone, and its answer merged into the kept ones. */
export function walletPresence(address: string): Promise<Map<string, PresenceAnswer>> {
  const key = address.toLowerCase();
  const hit = presenceCache.get(key);
  const fresh = hit != null && Date.now() - hit.at < WALLET_CACHE_MS;
  if (fresh && !hit.failed?.size) return hit.read;
  const entries = walletPresenceEntries();
  const ask = fresh ? entries.filter((e) => hit.failed!.has(e.id)) : entries;
  const asked = readPresence(ask, key, presenceDeps.multicall, PRESENCE_BUDGET_MS);
  const read = fresh ? Promise.all([hit.read, asked]).then(([kept, again]) => new Map([...kept, ...again])) : asked;
  const entry: { at: number; read: typeof read; failed?: Set<string> } = { at: fresh ? hit.at : Date.now(), read };
  presenceCache.set(key, entry);
  void read.then((m) => {
    entry.failed = new Set([...m].filter(([, a]) => a === "failed").map(([id]) => id));
  });
  if (presenceCache.size > 500) {
    for (const [k, v] of presenceCache) if (Date.now() - v.at >= WALLET_CACHE_MS) presenceCache.delete(k);
  }
  return read;
}

/** A launched explorer the page does not read, linked at the wallet. */
export interface UnreadExplorer {
  id: string;
  /** "Fluid on Base", "Lido" (`explorerName`). */
  name: string;
  href: string;
}

/** The launched explorers no wallet read covers (decision 0073 point 4): a roster
 *  entry that no switched-on family or visit module and no liquidity source reads,
 *  and no listing of the wallet page covers, in roster order, each linked to its
 *  wallet route at `address`. Read at each call, so an entry joins at its launch
 *  and leaves with the change that reads it. */
export function walletUnreadExplorers(address: string): UnreadExplorer[] {
  const read = new Set<string>([
    ...WALLET_FAMILIES.filter(moduleOnWallet).map((f) => f.id),
    // A switched-off module reads nothing, so its explorer is named.
    ...WALLET_VISIT_FAMILIES.filter((m) => m.on).map((m) => m.id),
    ...LIQUIDITY_SOURCES.flatMap((s) => s.explorers),
  ]);
  const wallet = address.toLowerCase();
  // An indexed explorer is covered where the wallet page lists it, or CoW's or
  // Pendle's row does (lib/wallet/elsewhere.ts).
  const listed = (p: (typeof PROTOCOLS)[number]) =>
    p.history !== "none" &&
    (walletProtocol(p.slug) != null || isVaultRoot(p.slug) || p.slug === "cow" || p.slug === "pendle");
  return PROTOCOLS.filter((p) => isShownChain(p.chainId) && !p.unlaunched && !listed(p) && !read.has(p.id)).map(
    (p) => ({
      id: p.id,
      name: explorerName(p),
      href: `${p.href}/${wallet}`,
    }),
  );
}

/** A listing read that did not answer, or answered part of the wallet: its
 *  module's part of the answer says so, and its section states no total. */
export interface ListingFailure {
  module: FamilyModule;
  /** What could not be read, for the page's line ("Liquity V1 Troves"). */
  what: string;
  error: string;
}

type Summary = WalletSummaryAnswer & { listingFailed: ListingFailure[] };

/** How many of a wallet's rows one listing read takes: a wallet holds one
 *  Liquity V1 deposit and at most one Liquity V2 deposit per branch. A read
 *  whose total is past it counts as failed. */
const LISTING_LIMIT = 100;
/** Each listing read's own wait, inside the page's budget, so a slow route
 *  leaves the head reads their time and a hung one fails alone. */
export const LISTING_BUDGET_MS = 4000;

type ListingPage = { rows: WalletSummaryRow[]; total: number };
interface ListingRead {
  module: FamilyModule;
  what: string;
  read: (signal: AbortSignal) => Promise<ListingPage>;
}
type Listing = { rows: WalletSummaryRow[]; failed: ListingFailure[] };

/** The listing reads for one wallet; building them makes no call. */
function listingReads(address: string, readerIp?: string): ListingRead[] {
  const base = process.env.RAILS_API_URL?.replace(/\/$/, "") ?? "";
  const hop = routeBoxHop(base, readerIp);
  const list = { wallet: address, sortBy: "recent", sortOrder: "desc", limit: String(LISTING_LIMIT), offset: "0" };
  const reads: ListingRead[] = [
    {
      module: liquityV1,
      what: "Liquity V1 Troves",
      read: async (signal) => {
        const body = answerBody(
          await readLiquityV1Positions(new URLSearchParams(list), hop, signal),
          "Liquity V1 Troves",
        ) as { data: LiquityV1PositionSummary[]; pagination: { total: number } };
        return { rows: body.data.map((t) => liquityV1TroveSummaryRow(t, address)), total: body.pagination.total };
      },
    },
    {
      module: liquityV1Deposits,
      what: "Liquity V1 Stability Pool deposits",
      read: async (signal) => {
        const r = await readLiquityV1Sp<LiquityV1DepositListResponse>("stability-pool", list, { ...hop, signal });
        return { rows: r.rows.map((d) => liquityV1DepositSummaryRow(d, address)), total: r.pagination.total };
      },
    },
    {
      module: liquityV1Stakes,
      what: "Liquity V1 LQTY stakes",
      read: async (signal) => {
        const r = await readLiquityV1Staking<LiquityV1StakeListResponse>("staking", list, { ...hop, signal });
        return { rows: r.rows.map((st) => liquityV1StakeSummaryRow(st, address)), total: r.pagination.total };
      },
    },
    {
      module: liquityV2Deposits,
      what: "Liquity V2 Stability Pool deposits",
      read: async (signal) => {
        const r = await readLiquityV2Sp<LiquityV2DepositListResponse>("stability-pool", list, { ...hop, signal });
        return { rows: r.rows.map((d) => liquityV2DepositSummaryRow(d, address)), total: r.pagination.total };
      },
    },
    ...[ebisuDeposits, asymmetryDeposits, basedollarDeposits].map((module) => {
      const dep = SP_DEPLOYMENTS[module.summaryFamily as "ebisu" | "asymmetry" | "basedollar"];
      const fork = { id: dep.id, chain: module.summaryChain, stable: dep.stable.symbol, spPath: dep.spPath };
      return {
        module,
        what: `${dep.name} Stability Pool deposits`,
        read: async (signal: AbortSignal) => {
          const r = await readLiquityV2Sp<LiquityV2DepositListResponse<string>>("stability-pool", list, {
            ...hop,
            signal,
            api: dep.api,
          });
          return { rows: r.rows.map((d) => forkDepositSummaryRow(d, address, fork)), total: r.pagination.total };
        },
      };
    }),
  ];
  // An unlaunched explorer's deposits are not read (decision 0076).
  return reads.filter((r) => moduleOnWallet(r.module));
}

/** `p`, or a rejection with `signal`'s reason the moment it aborts: a read
 *  that ignores the abort cannot hold the listing's answer. (Its api slot is
 *  freed by its own budget, LISTING_BUDGET_MS, at the latest.) */
function settledOnAbort<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
    p.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

/**
 * The rows wallet_positions does not hold yet, read from the protocol
 * listings' routes for the wallet: Liquity V1's Troves, its Stability Pool
 * deposit, and the deposits on Liquity V2 (ui-jobs 794) and its forks
 * (ui-jobs 738). Every status, newest first. A read that fails leaves its rows
 * out and names its module.
 */
export async function readListingRows(
  address: string,
  signal: AbortSignal,
  readerIp?: string,
  budgetMs = LISTING_BUDGET_MS,
): Promise<Listing> {
  const reads = listingReads(address, readerIp);
  const settled = await Promise.allSettled(
    reads.map(async (r) => {
      // The listing's budget runs from the slot, not from the queue.
      const page = await settledOnAbort(
        apiHop(() => withBudget(budgetMs, (own) => r.read(AbortSignal.any([signal, own]))), signal),
        signal,
      );
      if (page.total > page.rows.length) throw new Error(`answered ${page.rows.length} of ${page.total} rows`);
      return page.rows;
    }),
  );
  const rows: WalletSummaryRow[] = [];
  const failed: ListingFailure[] = [];
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") rows.push(...s.value);
    else
      failed.push({
        module: reads[i].module,
        what: reads[i].what,
        error: publicErrorMessage(s.reason),
      });
  });
  return { rows, failed };
}

/**
 * The opt-in rails-server's wallet positions route needs to answer every
 * family and chain; without it the route answers only the pairs production
 * web draws. Later wallet branches reuse this constant.
 */
export const WALLET_API_SCOPE = `families=all&chains=${WALLET_CHAINS.join(",")}`;

/** The summary route's URL for one page of an address's rows. */
export const walletSummaryUrl = (base: string, address: string, limit: number, offset: number): string =>
  `${base}/api/wallet/${address}/positions?limit=${limit}&offset=${offset}&former=${WALLET_FORMER_FAMILIES}&${WALLET_API_SCOPE}`;

/** The listing's deadline sits this far inside the read's budget, so the
 *  summary rows return before the outer timer drops them (ui-jobs 903). */
const LISTING_MARGIN_MS = 1500;

/** Which read asked for the summary: the wallet page's or the counts route's. */
type SummaryVia = "page" | "counts";

/** Where one readSummary call spent its time (ui-jobs 903), in ms from its
 *  start; null where that part had not finished. */
interface SummaryTiming {
  firstPageQueueMs: number | null;
  summaryMs: number | null;
  pages: number;
  listingMs: number | null;
  /** The listing's timer fired, whenever that was before the line is written:
   *  set by the timer, not read off the listing's settle. */
  deadlineFired: boolean;
  unfinished: number;
}

/** The one server log line a readSummary call leaves. It names no wallet. */
export const summaryTimingLine = (t: SummaryTiming, via: SummaryVia, outcome: "ok" | "failed"): string =>
  `[wallet-timing] via=${via} firstPageQueueMs=${t.firstPageQueueMs ?? "-"} summaryMs=${t.summaryMs ?? "-"} pages=${t.pages} ` +
  `listingMs=${t.listingMs ?? "-"} deadline=${t.deadlineFired ? "fired" : "no"} unfinished=${t.unfinished} ` +
  `outcome=${outcome}`;

/**
 * The wallet's rows: rails-server's summary route, and beside it the listing
 * reads for the kinds the summary table does not hold (readListingRows).
 * Decision 0050 departure; ui-jobs 795 moves it into wallet_positions. Both
 * the page's read and the counts read come through here, so the menu, the
 * pills and the sections take the same rows. Until readListingRows goes,
 * rows 795 adds to the summary route must be deduplicated against these on
 * (family, positionId).
 */
export async function readSummary(
  address: string,
  signal: AbortSignal,
  readerIp?: string,
  listingWaitMs = WALLET_BUDGET_MS - LISTING_MARGIN_MS,
  via: SummaryVia = "page",
): Promise<Summary> {
  const base = process.env.RAILS_API_URL?.replace(/\/$/, "");
  if (!base) throw new Error("RAILS_API_URL is not set");
  // At the deadline the listing stops: the reads that answered keep their
  // rows, the rest fail with this error. A deadline already past stops it at
  // once, with no timer to lose to the outer one.
  const stop = new AbortController();
  const late = new Error(`no answer within ${Number((listingWaitMs / 1000).toFixed(1))} s of the wallet read`);
  const timing: SummaryTiming = {
    firstPageQueueMs: null,
    summaryMs: null,
    pages: 0,
    listingMs: null,
    deadlineFired: false,
    unfinished: 0,
  };
  const fire = () => {
    timing.deadlineFired = true;
    stop.abort(late);
  };
  const timer = listingWaitMs > 0 ? setTimeout(fire, listingWaitMs) : undefined;
  if (listingWaitMs <= 0) fire();
  let outcome: "ok" | "failed" = "failed";
  try {
    const summary = await summaryWithListing(address, signal, readerIp, base, stop.signal, late, timing);
    outcome = "ok";
    return summary;
  } finally {
    // A failed summary stops the listing too, so it holds no api slot.
    clearTimeout(timer);
    stop.abort();
    console.info(summaryTimingLine(timing, via, outcome));
  }
}

async function summaryWithListing(
  address: string,
  signal: AbortSignal,
  readerIp: string | undefined,
  base: string,
  stop: AbortSignal,
  late: Error,
  timing: SummaryTiming,
): Promise<Summary> {
  const t0 = Date.now();
  // The summary's first page queues in the priority lane, ahead of the normal
  // lane, which holds the listing reads (ui-jobs 813, 903); each page is
  // retried once on a reset connection. The timing marks await nothing.
  const pageAt = (offset: number) =>
    apiHop(
      async () => {
        if (offset === 0) timing.firstPageQueueMs ??= Date.now() - t0;
        const res = await fetch(walletSummaryUrl(base, address, PAGE, offset), {
          ...createAuthFetchOptions({ signal }, readerIp),
          cache: "no-store",
        });
        if (!res.ok) {
          void res.body?.cancel().catch(() => undefined);
          throw new Error(`/api/wallet/${address}/positions answered ${res.status}`);
        }
        return (await res.json()) as WalletSummaryAnswer;
      },
      signal,
      offset === 0,
    );
  const firstPage = pageAt(0);
  const listing = readListingRows(address, AbortSignal.any([signal, stop]), readerIp);
  // Settled beside the summary, so a failed summary leaves no rejection unheard.
  listing.then(
    (l) => {
      timing.listingMs = Date.now() - t0;
      timing.unfinished = l.failed.filter((f) => f.error === late.message).length;
    },
    () => {},
  );
  let first: WalletSummaryAnswer | null = null;
  const rows: WalletSummaryRow[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    const page = offset === 0 ? await firstPage : await pageAt(offset);
    timing.pages++;
    first ??= page;
    rows.push(...page.rows);
    if (rows.length >= page.total || page.rows.length < PAGE) break;
  }
  timing.summaryMs = Date.now() - t0;
  const extra = await listing;
  const open = extra.rows.filter((r) => r.status === "open").length;
  // Testnet rows stay in `rows` and leave the totals. The rows of an
  // unlaunched explorer (the eight of decision 0076) leave the rows and the
  // totals.
  const testnet = rows.filter((r) => !countedRow(r));
  const off = hiddenModules();
  const hidden = rows.filter((r) => !rowOnWallet(r, off));
  const left = [...testnet, ...hidden];
  const leftOpen = left.filter((r) => r.status === "open").length;
  return {
    ...first!,
    rows: [...rows.filter((r) => !hidden.includes(r)), ...extra.rows],
    total: first!.total - left.length + extra.rows.length,
    open: first!.open - leftOpen + open,
    closed: first!.closed - (left.length - leftOpen) + extra.rows.length - open,
    listingFailed: extra.failed,
  };
}

function headOf(open: WalletPosition[]): HeadRead {
  const read = open.filter((p) => !p.notRead);
  if (read.length === 0) return "none";
  if (read.some((p) => p.headRead === "failed")) return "failed";
  if (read.every((p) => p.headRead === "stored")) return "stored";
  return read.some((p) => p.headRead === "read") ? "read" : "none";
}

async function readFamily(
  f: FamilyModule,
  rows: WalletSummaryRow[],
  address: string,
  deadline: number,
  readerIp?: string,
): Promise<{ read: WalletFamilyRead; positions: WalletPosition[] }> {
  const t0 = Date.now();
  const byId = new Map(rows.map((r) => [r.positionId, r]));
  const positions = (await f.shape(rows)).map((p) => {
    // A position the shaping split from a row (a Comet of an Arbitrum read)
    // takes the family's first row's kind, then its own debt's.
    const row = byId.get(p.positionId) ?? rows[0];
    const kind = (p.debtUsd ?? 0) > 0 && kindOfRow(row) === "deposits" ? "loans" : kindOfRow(row);
    return { ...p, kind };
  });
  const open = positions.filter((p) => p.status === "open");
  const rest = positions.filter((p) => p.status !== "open");
  let head: HeadResult = { positions: open, reads: 0 };
  let error: string | undefined;
  const readable = f.readsNotRead ? open : open.filter((p) => !p.notRead);
  if (f.head && readable.length > 0) {
    try {
      const remaining = deadline - Date.now();
      // The 500 ms floor gives the chain reads time; an api request past the
      // read's deadline is refused (api-hop.ts), and its row reads the chain.
      // The family's requests after its first take the cap's priority lane.
      head = await inChain(() =>
        withBudget(Math.max(500, remaining), (signal) =>
          f.head!(open, address, signal, walletApiWait(remaining), { rows, readerIp }),
        ),
      );
    } catch (err) {
      error = publicErrorMessage(err);
      head = { positions: open.map((p) => (p.notRead ? p : { ...p, headRead: "failed" as const })), reads: 0 };
    }
  }
  // A head read that finds debt on a stored deposit makes it a loan.
  const headKinded = head.positions.map((p) =>
    p.headRead === "read" && p.kind === "deposits" && (p.debtUsd ?? 0) > 0 ? { ...p, kind: "loans" as const } : p,
  );
  const { drawn: all, undrawn } = drawn(f, [...headKinded, ...rest]);
  return {
    positions: all,
    read: {
      id: f.id,
      name: f.name,
      chain: f.chain,
      positions: all.length,
      open: headKinded.length,
      headRead: headOf(headKinded),
      ms: Date.now() - t0,
      reads: head.reads,
      error,
      ...(undrawn ? { undrawn } : {}),
    },
  };
}

/** The protocols the rows and the positions read at visit name, in the
 *  read's order, with their counts. */
function heldOf(rows: WalletSummaryRow[], visited: WalletPosition[] = []): WalletRead["held"] {
  return WALLET_PROTOCOLS.map((p) => {
    const mine = rows.filter((r) => r.family === p.slug);
    const seen = visited.filter((v) => v.family === p.slug);
    return {
      slug: p.slug,
      name: p.name,
      positions: mine.length + seen.length,
      testnet: holdsTestnetsAlone(
        mine.map((r) => r.chain === "sepolia"),
        seen.map((v) => CHAINS[v.chain]?.testnet === true),
      ),
    };
  }).filter((p) => p.positions > 0);
}

/** A wallet whose positions are all on a testnet, which the counts leave out:
 *  the protocol of the first. */
const firstTestnet = (rows: WalletSummaryRow[]): { protocol: string; vault?: string } | null => {
  const slug = heldOf(rows)[0]?.slug;
  return slug ? { protocol: slug } : null;
};

/** The chosen protocol's part of the reads at visit: its positions, its
 *  modules' entries and its failures. */
function narrowVisit(v: VisitRead, protocol: string): VisitRead {
  const ours = new Set(WALLET_VISIT_FAMILIES.filter((m) => m.family === protocol).map((m) => m.id));
  const families = v.families.filter((f) => ours.has(f.id));
  return {
    positions: v.positions.filter((p) => p.family === protocol),
    families,
    failed: families.flatMap((f) => (f.unanswered ? [f.unanswered.what] : [])),
  };
}

/** What a wallet read covers: every protocol; `protocol`'s alone; or, with
 *  `first`, the protocol that leads the heading's panel (`firstProtocol`), a
 *  testnet's where the wallet holds no other. */
export interface WalletReadScope {
  protocol?: string;
  first?: true;
}

/** `protocol`: read that protocol's families alone (ui-jobs 738); the summary
 *  route still answers every row and still reads every launched module at
 *  visit, so the pill names the others. Every request it makes to the api host shares the page's cap (lib/wallet/api-hop.ts),
 *  and none is made past the read's budget. */
export function readWalletUncached(
  address: string,
  readerIp?: string,
  opts: WalletReadScope = {},
): Promise<WalletRead> {
  return inWalletRead(() => readWalletInScope(address, readerIp, opts), Date.now() + WALLET_BUDGET_MS);
}

async function readWalletInScope(address: string, readerIp: string | undefined, asked: WalletReadScope) {
  const t0 = Date.now();
  const deadline = t0 + WALLET_BUDGET_MS;
  // The presence check runs beside the summary read; the visit modules wait for it.
  const presence = walletPresence(address);
  let summary: Summary;
  try {
    summary = await withBudget(WALLET_BUDGET_MS, (signal) => readSummary(address, signal, readerIp, undefined, "page"));
  } catch (err) {
    return {
      address,
      positions: [],
      families: [],
      total: 0,
      readAt: Math.floor(Date.now() / 1000),
      serverMs: Date.now() - t0,
      ms: Date.now() - t0,
      error: publicErrorMessage(err),
      protocol: asked.protocol,
      held: [],
    };
  }
  const serverMs = Date.now() - t0;
  // The families read at visit start here, once the summary and the listing
  // reads have settled, beside the stored families' head reads. A narrowed
  // read still reads every launched module, since no stored row names their
  // holdings for the pills, and draws only the chosen protocol's.
  // The floor does not reach the api host: a visit family whose request is
  // past the read's deadline fails, and the read is partial and uncached.
  // A module whose check finds nothing makes no read (decision 0073 point 2).
  const answers = await presence;
  const visits = readVisitFamilies(
    WALLET_VISIT_FAMILIES.filter((m) => presenceReads(answers.get(m.id))),
    address,
    Math.max(500, deadline - Date.now()),
    readerIp,
  );
  const stored = (await trailCounts(address, summary, t0)).positions;
  // The protocol a link with none opens: the panel's first. Its order takes the
  // positions read at visit, waited for only where a module reads any.
  // The stored positions' first is read meanwhile, and stands unless one read at
  // visit comes before it.
  const choosing = asked.first && !asked.protocol;
  const firstOf = (positions: WalletCountsPosition[]) =>
    choosing ? (firstProtocol(positions, address) ?? firstTestnet(summary.rows)) : null;
  const readFamilies = (protocol: string | undefined) => {
    const groups = (protocol ? WALLET_FAMILIES.filter((f) => f.summaryFamily === protocol) : WALLET_FAMILIES)
      .map((f) => ({
        f,
        rows: summary.rows.filter((r) => takesRow(f, r)),
      }))
      .filter((g) => g.rows.length > 0);
    return {
      protocol,
      groups,
      settled: Promise.allSettled(groups.map((g) => readFamily(g.f, g.rows, address, deadline, readerIp))),
    };
  };
  const early = readFamilies(asked.protocol ?? firstOf(stored)?.protocol);
  const visitedAll = await visits;
  const first = firstOf(trailWithVisited(stored, visitedAll.positions, slugOf));
  const opts = { protocol: asked.protocol ?? first?.protocol };
  const reading = early.protocol === opts.protocol ? early : readFamilies(opts.protocol);
  const { groups } = reading;
  const settled = await reading.settled;
  const held = heldOf(summary.rows, visitedAll.positions);
  const visited = opts.protocol ? narrowVisit(visitedAll, opts.protocol) : visitedAll;
  const families: WalletFamilyRead[] = [];
  const positions: WalletPosition[] = [];
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") {
      families.push(s.value.read);
      positions.push(...s.value.positions);
    } else {
      const g = groups[i];
      families.push({
        id: g.f.id,
        name: g.f.name,
        chain: g.f.chain,
        positions: 0,
        open: 0,
        headRead: "failed",
        ms: Date.now() - t0,
        reads: 0,
        error: publicErrorMessage(s.reason),
      });
    }
  });
  positions.push(...visited.positions);
  families.push(...visited.families);
  // A listing read that did not answer: its module's part says so.
  const failed = summary.listingFailed.filter((x) => !opts.protocol || x.module.summaryFamily === opts.protocol);
  for (const { module: f, what, error } of failed) {
    families.push({
      id: f.id,
      name: f.name,
      chain: f.chain,
      positions: 0,
      open: 0,
      headRead: "failed",
      ms: serverMs,
      reads: 0,
      error,
      unanswered: { family: f.summaryFamily, what },
    });
  }
  const missing = [...summary.listingFailed.map((x) => x.what), ...visitedAll.failed];
  return {
    address,
    positions,
    families,
    // A testnet's rows are not counted (WALLET_COUNTS_SCOPE): readSummary's
    // total already leaves them out. The positions read at visit count beside them.
    total:
      (opts.protocol ? groups.reduce((s, g) => s + g.rows.filter(countedRow).length, 0) : summary.total) +
      visited.positions.length,
    readAt: Math.floor(Date.now() / 1000),
    serverMs,
    ms: Date.now() - t0,
    protocol: opts.protocol,
    held,
    // The stored positions, then the ones read at visit (H13.2): the
    // dashboard counts the cards it draws; the position pages stay stored-only.
    trail: trailWithVisited(stored, visitedAll.positions, slugOf),
    ...(missing.length ? { trailPartial: missing } : {}),
    ...(first ? { chosen: first.vault ? { vault: first.vault } : {} } : {}),
    ...(failed.length || visited.failed.length ? { partial: [...failed.map((x) => x.what), ...visited.failed] } : {}),
  };
}

/** A chain id as the counts name it ("base"); none for a chain they do not count, Sepolia among them. */
const COUNTED_CHAINS = new Set<string>(
  (["ethereum", "base", "arbitrum"] satisfies WalletCountsChain[]).filter(shownSlug),
);
const slugOf = (id: ChainId): WalletCountsChain | undefined => {
  const slug = CHAINS[id]?.slug;
  return slug && COUNTED_CHAINS.has(slug) ? (slug as WalletCountsChain) : undefined;
};

// 60 s per address, and one read at a time per address: a page and its route
// asking together share the read.
const cache = new Map<string, { at: number; read: Promise<WalletRead> }>();

export function readWallet(address: string, readerIp?: string, opts: WalletReadScope = {}): Promise<WalletRead> {
  const key = `${address.toLowerCase()}:${opts.protocol ?? (opts.first ? "first" : "")}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < WALLET_CACHE_MS) return hit.read;
  const read = readWalletUncached(address.toLowerCase(), readerIp, opts);
  cache.set(key, { at: Date.now(), read });
  const at = Date.now();
  // A failed summary read, or one missing a listing read, is not kept.
  void read.then((r) => {
    if (r.error || r.partial || r.trailPartial) cache.delete(key);
    // The page then puts the protocol in its address: that link has its answer.
    else if (r.chosen && r.protocol) {
      const { chosen, ...named } = r;
      void chosen;
      cache.set(`${address.toLowerCase()}:${r.protocol}`, { at, read: Promise.resolve(named) });
    }
  });
  if (cache.size > 500) {
    for (const [k, v] of cache) if (Date.now() - v.at >= WALLET_CACHE_MS) cache.delete(k);
  }
  return read;
}

// The counts alone, for the line under every explorer's wallet row (decision
// 0050 point 10): the summary route's rows and no head read. A family whose
// figures are stored (no `head`, the Arbitrum lane) is shaped as the wallet
// view shapes it, which makes no read and splits a Compound V3 row into one
// position per Comet; every other row is one position. Kept 60 s per address.
const countsCache = new Map<string, { at: number; read: Promise<WalletCounts> }>();

/** The stored vault card's census family and symbols (mig 531's census
 *  fields), and the asset address the wallet route reads into it. */
const vaultCard = (r: WalletSummaryRow) =>
  (r.card ?? {}) as {
    family?: string | null;
    symbol?: string | null;
    assetSymbol?: string | null;
    assetAddress?: string | null;
  };

/** A summary row's market as the wallet's cards name it, for the positions
 *  menu (ui-jobs 856): Aave V3's market name ("Core"), a Compound V3 Comet's
 *  label ("cUSDCv3", by key or address), a Morpho Blue market's pair from the
 *  row's loan and collateral symbols ("USDC / wstETH"), a token key in
 *  capitals ("USDC"); none for another address or hex id, which the row's id
 *  names instead. */
function summaryMarketLabel(r: WalletSummaryRow): string | undefined {
  // A vault share by its share symbol, as its card names it (ui-jobs 862).
  if (r.family === VAULT_SHARES_FAMILY) return vaultCard(r).symbol?.trim() || undefined;
  const m = r.market?.trim();
  if (!m) return undefined;
  if (r.family === "compound-v3" && (r.chain === "ethereum" || r.chain === "base")) {
    const markets = (r.chain === "ethereum" ? COMPOUND_DEPLOYMENT : COMPOUND_BASE_DEPLOYMENT).markets;
    const comet = markets.find((x) => x.key === m.toLowerCase() || x.comet === m.toLowerCase());
    if (comet) return comet.label;
  }
  if (r.family === "morpho" && r.debt?.symbol && r.collateral?.symbol)
    return marketPair(r.debt.symbol, r.collateral.symbol);
  // Lido Lend's one market, WETH lent against wstETH.
  if (r.family === "lido-lend") return marketPair("WETH", "wstETH");
  if (/^0x[0-9a-f]+$/i.test(m) || /^[0-9a-f]{64}$/i.test(m)) return undefined;
  if (r.family === "aave-v3") return MARKET_NAME[m] ?? m;
  return /^[a-z0-9]{2,8}$/.test(m) ? m.toUpperCase() : m;
}

/** The wallet's counted positions from its summary rows, the one rule for
 *  both the /summary route and the wallet view's trail (ui-jobs 856): a
 *  family whose figures are stored (no `head`) shaped as the wallet view
 *  shapes it, which makes no read (an Arbitrum Compound V3 row is one
 *  position per Comet), every other counted row one position. The
 *  positions read at visit are left out: reading them is a head read. */
async function countsFromSummary(key: string, summary: Summary, t0: number): Promise<WalletCounts> {
  const positions = await summaryPositions(WALLET_FAMILIES, summary.rows, takesRow, (r) => {
    if (!countedRow(r)) return null;
    const market = summaryMarketLabel(r);
    const asset = r.family === VAULT_SHARES_FAMILY ? vaultCard(r).assetSymbol?.trim() : undefined;
    const assetAddress = asset ? vaultCard(r).assetAddress?.trim().toLowerCase() : undefined;
    // A vault share's protocol, from its census family (ui-jobs 863).
    const vault = r.family === VAULT_SHARES_FAMILY ? vaultRootOfCensus(vaultCard(r).family) : undefined;
    return {
      chain: r.chain,
      family: r.family,
      positionId: r.positionId,
      status: walletRowStatus(r),
      href: r.href,
      ...(market ? { market } : {}),
      ...(asset ? { asset } : {}),
      ...(assetAddress ? { assetAddress } : {}),
      ...(vault ? { vault } : {}),
    };
  });
  // The rows kept out of the counts (Sepolia), each one position with a
  // page, for a family whose trail lists them (`TrailScope`; ui-jobs 944).
  const uncounted: WalletCountsPosition[] = summary.rows
    .filter((r) => !countedRow(r) && r.href)
    .map((r) => ({
      chain: r.chain,
      family: r.family,
      positionId: r.positionId,
      status: walletRowStatus(r),
      href: r.href,
      ...(r.market ? { market: r.market } : {}),
    }));
  return {
    address: key,
    ...countsOf(positions),
    ...(uncounted.length ? { uncounted } : {}),
    readAt: Math.floor(Date.now() / 1000),
    ms: Date.now() - t0,
    ...(summary.listingFailed.length ? { partial: summary.listingFailed.map((x) => x.what) } : {}),
  };
}

/** The wallet view's counts from its own summary read, kept as the /summary
 *  route's answer where none is kept, so the position pages read the same.
 *  The entry is dated from `t0`, when the summary read began, as the route
 *  dates its own. */
async function trailCounts(key: string, summary: Summary, t0: number): Promise<WalletCounts> {
  const counts = await countsFromSummary(key, summary, t0);
  const hit = countsCache.get(key);
  if (!counts.partial && !(hit && Date.now() - hit.at < WALLET_CACHE_MS))
    countsCache.set(key, { at: t0, read: Promise.resolve(counts) });
  return counts;
}

export function readWalletCounts(address: string, readerIp?: string): Promise<WalletCounts> {
  const key = address.toLowerCase();
  const hit = countsCache.get(key);
  if (hit && Date.now() - hit.at < WALLET_CACHE_MS) return hit.read;
  const read = (async (): Promise<WalletCounts> => {
    const t0 = Date.now();
    const empty = { address: key, positions: [], families: [], total: 0, open: 0, closed: 0, moved: 0, chains: [] };
    let summary: Summary;
    try {
      summary = await withBudget(WALLET_BUDGET_MS, (signal) => readSummary(key, signal, readerIp, undefined, "counts"));
    } catch (err) {
      const error = publicErrorMessage(err);
      return { ...empty, readAt: Math.floor(Date.now() / 1000), ms: Date.now() - t0, error };
    }
    return countsFromSummary(key, summary, t0);
  })();
  countsCache.set(key, { at: Date.now(), read });
  void read.then((r) => {
    if (r.error || r.partial) countsCache.delete(key);
  });
  if (countsCache.size > 500) {
    for (const [k, v] of countsCache) if (Date.now() - v.at >= WALLET_CACHE_MS) countsCache.delete(k);
  }
  return read;
}
