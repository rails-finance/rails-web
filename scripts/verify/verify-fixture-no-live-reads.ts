// verify-fixture-no-live-reads — a fixture page makes no live read.
// ----------------------------------------------------------------------------
// Opens every fixture page, waits for it to settle, sends the window a focus
// (the head's re-read) and waits again, and fails on any request the page
// makes to an /api/ route or another origin's API. The page list comes from
// the fixture tables, so a new fixture is opened without an edit here:
//   - the rail maps' made-up addresses (SparkLend, Aave V4 on Ethereum and
//     Base, Compound V3 on Ethereum, Base and Arbitrum, Morpho);
//   - the `?fixture=` names (Aave V3's map and protocol map, Liquity V2's map,
//     Lido's wallet page and the first event it links to);
//   - the rail map shape page (/dev/map-shapes) and each shape it opens;
//   - Lido Lend's pages, when LIDO_LEND_FIXTURES=1 here and on the server
//     (the server's switch, lib/sources/api/lido-lend.ts): its
//     /api/lido-lend/* and /api/chain/lido-lend/* routes answer from the
//     fixtures there, and pass when their answer says `fixture: true`;
//   - the Liquity V2 redeemer's page, whose routes answer from its file when
//     asked with `fixture=`, and pass on the same answer.
// A request outside that allowance is aborted before it leaves the browser,
// so a run against a server with keys spends nothing; the page's server
// render is the fixture gate's (lib/shared/rail-map/fixture.ts).
//
//   BASE=http://localhost:3993 npx tsx --import ./scripts/verify/lib/server-only-hook.mjs \
//     scripts/verify/verify-fixture-no-live-reads.ts
//
// FAMILIES=<family>,… opens only those families' pages (`map-shapes` for the
// shape page).
//
// Fixture pages open only on a Vercel preview or under `next dev`
// (`railFixturesAllowed`); against production every page reads live and this
// reports each request.

import type { Page, Route } from "playwright";
import { chromium } from "./lib/browser.mjs";
import { SPARK_RAIL_FIXTURE_ADDRESSES } from "../../lib/spark/rail-map-fixture";
import {
  AAVE_V4_BASE_RAIL_FIXTURE_ADDRESSES,
  AAVE_V4_RAIL_FIXTURE_ADDRESSES,
} from "../../lib/aave-v4/rail-map-fixture";
import {
  COMPOUND_V3_ARBITRUM_RAIL_FIXTURE_ADDRESSES,
  COMPOUND_V3_BASE_RAIL_FIXTURE_ADDRESSES,
  COMPOUND_V3_RAIL_FIXTURE_ADDRESSES,
} from "../../lib/compound-v3/rail-map-fixture";
import { MORPHO_RAIL_FIXTURE_ADDRESSES } from "../../lib/morpho/rail-map-fixture";
import { MORPHO_PAGE_FIXTURE_NAMES } from "../../lib/morpho/position-page-fixture";
import { AAVE_V3_FIXTURE_NAMES } from "../../lib/aave-v3/rail-map-fixture";
import { LIQUITY_ONE_FIXTURE_NAMES } from "../../lib/liquity-v2/rail-one-map-fixture";
import { TROVE_FIXTURE_NAMES } from "../../lib/liquity/trove-page-fixture";
import { FORK_TROVE_FIXTURE_NAMES } from "../../lib/liquity-fork/trove-page-fixture";
import { LIQUITY_V1_POOL_FIXTURE_NAMES } from "../../lib/liquity-v1/pool-page-fixture";
import { LIQUITY_V1_FIXTURE_NAMES } from "../../lib/liquity-v1/trove-page-fixture";
import { MAPLE_FIXTURE_NAMES } from "../../lib/maple/position-page-fixture";
import { PWN_FIXTURE_NAMES } from "../../lib/pwn/position-page-fixture";
import { VAULT_HOLDER_FIXTURES } from "../../lib/vaults/holder-fixture";
import { PENDLE_FIXTURE_NAMES } from "../../lib/pendle/position-page-fixture";
import { balHistory, historyPlaced } from "../../lib/balancer/position-events";
import { BALANCER_FIXTURE_NAMES, type BalFixture } from "../../lib/balancer/position-page-fixture";
import { eventsPlaced, uniHistory } from "../../lib/uniswap/position-events";
import type { UniPositionRead } from "../../lib/uniswap/types";
import { UNISWAP_FIXTURE_NAMES } from "../../lib/uniswap/position-page-fixture";
import { SP_PAGE_FIXTURE_NAMES } from "../../lib/liquity-v2/sp-page-fixture";
import { SKY_FIXTURE_NAMES } from "../../lib/sky-savings/position-page-fixture";
import { AAVE_V3_PAGE_FIXTURE_NAMES } from "../../lib/aave-v3/position-page-fixture";
import { ASSET_PAGE_FIXTURE_NAMES } from "../../lib/api/asset-page-fixture";
import { POLARIS_PAGE_FIXTURE_NAMES } from "../../lib/polaris/position-page-fixture";
import { FLUID_PAGE_FIXTURE_NAMES } from "../../lib/fluid/position-page-fixture";
import { FX_FIXTURE_NAMES } from "../../lib/fx/position-page-fixture";
import { MAKER_FIXTURE_NAMES } from "../../lib/makerdao/position-page-fixture";
import { COMPOUND_PAGE_FIXTURE_NAMES } from "../../lib/compound/position-page-fixture";
import { FRANKENCOIN_PAGE_FIXTURE_NAMES } from "../../lib/frankencoin/position-page-fixture";
import { LLAMALEND_PAGE_FIXTURE_NAMES } from "../../lib/llamalend/position-page-fixture";
import { COMPOUND_V2_PAGE_FIXTURE_NAMES } from "../../lib/compound-v2/position-page-fixture";
import { ALCHEMIX_PAGE_FIXTURE_NAMES } from "../../lib/alchemix/position-page-fixture";
import { ALCHEMIX_V2_PAGE_FIXTURE_NAMES } from "../../lib/alchemix/v2-position-page-fixture";
import { TRANSMUTER_PAGE_FIXTURE_NAMES } from "../../lib/alchemix/transmuter-position-page-fixture";
import { WALLET_PAGE_FIXTURE_NAMES } from "../../lib/wallet/wallet-page-fixture";
import { AAVE_V4_PAGE_FIXTURE_NAMES } from "../../lib/aave-v4/position-page-fixture";
import { MOONWELL_PAGE_FIXTURE_NAMES } from "../../lib/moonwell/position-page-fixture";
import { DOLOMITE_PAGE_FIXTURE_NAMES } from "../../lib/dolomite/position-page-fixture";
import { SPARK_PAGE_FIXTURE_NAMES } from "../../lib/spark/position-page-fixture";
import { LIDO_HISTORY_FIXTURE_NAMES } from "../../lib/lido/history-fixture";
import { LIQUITY_V2_REDEEMER_FIXTURE_NAMES } from "../../lib/liquity-v2/redeemer-fixture";
import { IPOR_FUSION_PAGE_FIXTURE_NAMES } from "../../lib/ipor-fusion/page-fixture";
import { COW_PAGE_FIXTURE_NAMES } from "../../lib/cow/page-fixture";
import { eventRowId } from "../../lib/lido/history";
import { lidoEventHref } from "../../lib/lido/explorer";
import { LIDO_LEND_PAGE_FIXTURE_NAMES } from "../../lib/lido-lend/position-page-fixture";
import { FIXTURE_ACCOUNTS } from "../../lib/lido-lend/fixtures";
import {
  LIDO_LEND_BASE_PATH,
  WETH_WSTETH_MARKET,
  lidoLendMapHref,
  lidoLendPositionHref,
} from "../../lib/lido-lend/deployment";
import { RAIL_SHAPE_FIXTURES } from "../../lib/shared/rail-map/shapes/fixtures";
import { fullMapExit } from "../../lib/shared/position-maps";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fixtureAddress, readFixture, wholeAddresses } from "./lib/fixture-address.mjs";
import { pausedReason, shownRoute } from "./lib/shown-chains.mjs";

const BASE = (process.env.BASE ?? "http://localhost:3931").replace(/\/$/, "");
const ROOT = path.resolve(import.meta.dirname, "../..");
const LIDO_LEND = process.env.LIDO_LEND_FIXTURES === "1";
/** Settle time after the load and after the focus: the ENS batch waits a
 *  tick, and the effects that read run after hydration. */
const SETTLE_MS = Number(process.env.SETTLE_MS ?? 1500);

/** A fixture file's `address`, where it names one. */
function fileAddress(dir: string, name: string): string | null {
  try {
    const j = JSON.parse(readFileSync(path.join(ROOT, "scripts/fixtures", dir, `${name}.json`), "utf8"));
    return typeof j.address === "string" ? j.address.toLowerCase() : null;
  } catch {
    return null;
  }
}

interface FixturePage {
  family: string;
  url: string;
  /** False on a page that answers from the fixtures and draws no note
   *  (Lido Lend's assets page). */
  noted?: boolean;
}

/** A Trove fixture's page and its older first view: the Trove the file was
 *  read for. Neither draws a fixture note. */
function trovePages(name: string): FixturePage[] {
  const j = JSON.parse(readFileSync(path.join(ROOT, "scripts/fixtures/liquity-v2-trove-page", `${name}.json`), "utf8"));
  const href = `/ethereum/liquity-v2/trove/${j.collateralType}/${j.troveId}?fixture=${name}`;
  return [
    { family: "liquity-v2", url: href, noted: false },
    { family: "liquity-v2", url: `${href}&view=first`, noted: false },
  ];
}

/** A fork Trove fixture's page, at the Trove the file was made for. */
function forkTrovePage(fork: string, name: string): FixturePage {
  const file = path.join(ROOT, "scripts/fixtures/liquity-fork-trove-page", `${fork}-${name}.json`);
  const j = JSON.parse(readFileSync(file, "utf8"));
  return { family: fork, url: `/ethereum/${fork}/${j.collateralType}/${j.troveId}?fixture=${name}`, noted: false };
}

/** A position page fixture's full page and first view, at the account the
 *  file was read for (`key` names it, its parts in order; `extra` adds the file's market). */
function positionPages(
  family: string,
  dir: string,
  name: string,
  prefix: string,
  key: string | string[],
  extra?: (j: Record<string, unknown>) => string,
): FixturePage[] {
  const file = path.join(ROOT, "scripts/fixtures", dir, `${name.replace(/^sample-read$/, "sample")}.json`);
  const at = fixtureAddress(file, key).join("/").toLowerCase();
  const href = `${prefix}/${at}?fixture=${name}${extra ? extra(readFixture(file)) : ""}`;
  return [
    { family, url: href, noted: false },
    { family, url: `${href}&view=first`, noted: false },
  ];
}

/** Where each vault holder route's fixtures open. */
const VAULT_HOLDER_PATHS: Record<string, string> = {
  aave: "/ethereum/aave-v3/vaults",
  yearn: "/ethereum/yearn/vaults",
  morpho: "/ethereum/morpho/vaults",
};

/** A table's made-up addresses, whichever side of it holds them. */
const byAddress = (family: string, prefix: string, table: Record<string, string>): FixturePage[] =>
  Object.entries(table).map(([k, v]) => ({ family, url: `${prefix}/${(k.startsWith("0x") ? k : v).toLowerCase()}` }));

/** A Lido fixture's wallet page and its first row's event page; the made-up one says so. */
function lidoPages(name: string): FixturePage[] {
  const j = JSON.parse(readFileSync(path.join(ROOT, "scripts/fixtures/lido-history", `${name}.json`), "utf8"));
  const wallet = String(j.address).toLowerCase();
  const first = j.history?.rows?.[0];
  const noted = name === "sample";
  return [
    { family: "lido", url: `/ethereum/lido/${wallet}?fixture=${name}`, noted },
    ...(first ? [{ family: "lido", url: lidoEventHref(wallet, eventRowId(first), name), noted }] : []),
  ];
}

/** The page of the first trade of the first saved CoW settlement. */
function cowPages(name: string): FixturePage[] {
  const dir = path.join(ROOT, "scripts/fixtures/cow-settlement");
  const s = JSON.parse(readFileSync(path.join(dir, readdirSync(dir)[0]), "utf8"));
  const t = s.trades[0];
  return [{ family: "cow", url: `/ethereum/cow/${t.owner}/event/${s.blockNumber}-0-${t.logIndex}?fixture=${name}` }];
}

/** The IPOR Fusion roster and each vault of the saved sample. */
function iporPages(name: string): FixturePage[] {
  const file = path.join(ROOT, `scripts/fixtures/ipor-fusion-vaults/${name}.json`);
  const roster = "/ethereum/ipor-fusion/vaults";
  return ["", ...Object.keys(JSON.parse(readFileSync(file, "utf8")).vaults).map((a) => `/${a}`)].map((p) => ({
    family: "ipor-fusion",
    url: `${roster}${p}?fixture=${name}`,
  }));
}

/** The Liquity V2 redeemer of the saved sample. */
function redeemerPages(name: string): FixturePage[] {
  const at = fileAddress("liquity-v2-redeemer", name);
  return [{ family: "liquity-v2-redeemer", url: `/ethereum/liquity-v2/redeemer/${at}?fixture=${name}` }];
}

const MADE_UP = "0x9630000000000000000000000000000000000001";

const listed: FixturePage[] = [
  ...[...AAVE_V3_FIXTURE_NAMES].flatMap((n) => [
    { family: "aave-v3", url: `/ethereum/aave-v3/map?fixture=${n}` },
    {
      family: "aave-v3",
      url: `/ethereum/aave-v3/map/${fileAddress("aave-v3-rail-map", n) ?? MADE_UP}?fixture=${n}`,
    },
  ]),
  ...byAddress("spark", "/ethereum/spark/map", SPARK_RAIL_FIXTURE_ADDRESSES),
  ...byAddress("aave-v4", "/ethereum/aave-v4/map", AAVE_V4_RAIL_FIXTURE_ADDRESSES),
  ...byAddress("aave-v4-base", "/base/aave-v4/map", AAVE_V4_BASE_RAIL_FIXTURE_ADDRESSES),
  ...byAddress("compound-v3", "/ethereum/compound-v3/map", COMPOUND_V3_RAIL_FIXTURE_ADDRESSES),
  ...byAddress("compound-v3-base", "/base/compound-v3/map", COMPOUND_V3_BASE_RAIL_FIXTURE_ADDRESSES),
  ...byAddress("compound-v3-arbitrum", "/arbitrum/compound-v3/map", COMPOUND_V3_ARBITRUM_RAIL_FIXTURE_ADDRESSES),
  ...byAddress("morpho", "/ethereum/morpho/map", MORPHO_RAIL_FIXTURE_ADDRESSES),
  ...[...LIQUITY_ONE_FIXTURE_NAMES].map((n) => ({
    family: "liquity-v2",
    url: `/ethereum/liquity-v2/map/${fileAddress("liquity-v2-rail-map", n) ?? MADE_UP}?fixture=${n}`,
  })),
  ...[...TROVE_FIXTURE_NAMES].flatMap(trovePages),
  ...[...WALLET_PAGE_FIXTURE_NAMES].map((n) => ({
    family: "wallet",
    url: `/wallet/${fileAddress("wallet-page", n) ?? MADE_UP}?fixture=${n}`,
    noted: false,
  })),
  ...Object.entries(FORK_TROVE_FIXTURE_NAMES).flatMap(([fork, names]) => names.map((n) => forkTrovePage(fork, n))),
  ...[...LIQUITY_V1_FIXTURE_NAMES].flatMap((n) =>
    positionPages("liquity-v1", "liquity-v1-trove-page", n, "/ethereum/liquity-v1", "wallet"),
  ),
  // The made-up vaults' pages.
  {
    family: "vault-page",
    url: "/ethereum/aave-v3/vaults/0x9630000000000000000000000000000000000021?fixture=sample",
    noted: false,
  },
  {
    family: "vault-page",
    url: "/ethereum/yearn/vaults/0x9630000000000000000000000000000000000002?fixture=sample",
    noted: false,
  },
  {
    family: "vault-page",
    url: "/ethereum/morpho/vaults/0x9631000000000000000000000000000000000002?fixture=sample",
    noted: false,
  },
  // A vault holding's page and its newest event's: the file names its vault and its holder.
  ...Object.entries(VAULT_HOLDER_FIXTURES).flatMap(([route, names]) =>
    Object.entries(names).flatMap(([n, name]) => {
      if (!VAULT_HOLDER_PATHS[route]) return [];
      const file = path.join(ROOT, "scripts/fixtures/vault-holder", `${name}.json`);
      const { facts, events } = JSON.parse(readFileSync(file, "utf8"));
      const at = `${VAULT_HOLDER_PATHS[route]}/${facts.vault.address}/${facts.holder}`;
      // A packed row opens with its kind, its transaction and its place in it.
      const [, tx, log] = events.rows[0];
      return ["", `/event/${encodeURIComponent(`${tx}:${log}`)}`].map((p) => ({
        family: "vault-holder",
        url: `${at}${p}?fixture=${n}`,
        noted: false,
      }));
    }),
  ),
  ...[...MAPLE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("maple", "maple-position-page", n, "/ethereum/maple", "wallet"),
  ),
  ...[...PWN_FIXTURE_NAMES].flatMap((n) => positionPages("pwn", "pwn-position-page", n, "/ethereum/pwn", "wallet")),
  // A Pendle position and its newest event: the file names its market and its wallet.
  ...[...PENDLE_FIXTURE_NAMES].flatMap((n) => {
    const file = path.join(ROOT, "scripts/fixtures/pendle-position-page", `${n}.json`);
    const { market, data } = JSON.parse(readFileSync(file, "utf8"));
    const row = data.timeline.filter((r: { market: string | null }) => r.market === market).at(-1);
    return ["", `/event/${row.txHash}-${row.logIndex}`].map((p) => ({
      family: "pendle",
      url: `/ethereum/pendle/${data.wallet}/${market}${p}?fixture=${n}`,
      noted: false,
    }));
  }),
  ...[...MAPLE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("maple", "maple-position-page", n, "/ethereum/maple", "wallet"),
  ),
  ...[...PWN_FIXTURE_NAMES].flatMap((n) => positionPages("pwn", "pwn-position-page", n, "/ethereum/pwn", "wallet")),
  // A Balancer V3 pool share and its newest event, where its history is whole.
  ...[...BALANCER_FIXTURE_NAMES].flatMap((n) => {
    const { position: r } = JSON.parse(
      readFileSync(path.join(ROOT, "scripts/fixtures/balancer-position-page", `${n}.json`), "utf8"),
    ) as BalFixture;
    const last = historyPlaced(r) ? balHistory(r).events.at(-1) : undefined;
    return ["", ...(last ? [`/event/${last.id}`] : [])].map((p) => ({
      family: "balancer",
      url: `/ethereum/balancer-v3/position/${r.pool}/${r.wallet}${p}?fixture=${n}`,
      noted: false,
    }));
  }),
  // A Uniswap position and its newest event, where its events have a place.
  ...[...UNISWAP_FIXTURE_NAMES].flatMap((n) => {
    const r = JSON.parse(
      readFileSync(path.join(ROOT, "scripts/fixtures/uniswap-position-page", `${n}.json`), "utf8"),
    ) as UniPositionRead;
    const last = eventsPlaced(r) ? uniHistory(r).events.at(-1) : undefined;
    return ["", ...(last ? [`/event/${last.id}`] : [])].map((p) => ({
      family: "uniswap",
      url: `/ethereum/uniswap-${r.version}/position/${r.id}${p}?fixture=${n}`,
      noted: false,
    }));
  }),
  ...LIQUITY_V1_POOL_FIXTURE_NAMES.deposit.flatMap((n) =>
    positionPages("liquity-v1", "liquity-v1-pool-pages", n, "/ethereum/liquity-v1/stability-pool", "wallet"),
  ),
  ...LIQUITY_V1_POOL_FIXTURE_NAMES.stake.flatMap((n) =>
    positionPages("liquity-v1", "liquity-v1-pool-pages", n, "/ethereum/liquity-v1/staking", "wallet"),
  ),
  ...Object.entries(SP_PAGE_FIXTURE_NAMES).flatMap(([dep, names]) =>
    names.flatMap((n) =>
      positionPages(dep, "liquity-v2-sp-page", n, `/ethereum/${dep}/stability-pool`, ["collateralType", "wallet"]),
    ),
  ),
  ...[...SKY_FIXTURE_NAMES].flatMap((n) =>
    positionPages("sky-savings", "sky-savings-position-page", n, "/ethereum/sky-savings", "holder"),
  ),
  ...[...AAVE_V3_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("aave-v3", "aave-v3-position-page", n, "/ethereum/aave-v3", "wallet", (j) => `&market=${j.market}`),
  ),
  ...[...ASSET_PAGE_FIXTURE_NAMES].map((n) => {
    const file = path.join(ROOT, "scripts/fixtures/asset-page", `${n}.json`);
    const { protocol, token } = JSON.parse(readFileSync(file, "utf8"));
    return { family: "assets", url: `/ethereum/${protocol}/assets/${token}?fixture=${n}` };
  }),
  ...[...MORPHO_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("morpho", "morpho-position-page", n, "/ethereum/morpho", "positionId"),
  ),
  ...[...LIDO_LEND_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("lido-lend", "lido-lend-position-page", n, LIDO_LEND_BASE_PATH, "positionId"),
  ),
  ...[...MAKER_FIXTURE_NAMES].flatMap((n) =>
    positionPages("makerdao", "makerdao-position-page", n, "/ethereum/makerdao", "vault"),
  ),
  ...[...FLUID_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("fluid", "fluid-position-page", n, "/ethereum/fluid", "nft"),
  ),
  ...[...FX_FIXTURE_NAMES].flatMap((n) => positionPages("fx", "fx-position-page", n, "/ethereum/fx", "slug")),
  ...[...SPARK_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("spark", "spark-position-page", n, "/ethereum/spark", "wallet"),
  ),
  ...[...COMPOUND_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("compound-v3", "compound-v3-position-page", n, "/ethereum/compound-v3/usdc", "wallet"),
  ),
  ...[...COMPOUND_V2_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("compound-v2", "compound-v2-position-page", n, "/ethereum/compound-v2", "wallet"),
  ),
  ...[...ALCHEMIX_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("alchemix", "alchemix-position-page", n, "/ethereum/alchemix", ["lineKey", "tokenId"]),
  ),
  ...[...TRANSMUTER_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("alchemix", "transmuter-position-page", n, "/ethereum/alchemix/transmuter", ["lineKey", "nftId"]),
  ),
  ...[...ALCHEMIX_V2_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("alchemix", "alchemix-v2-position-page", n, "/ethereum/alchemix/v2", ["lineKey", "account"]),
  ),
  ...[...AAVE_V4_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("aave-v4", "aave-v4-position-page", n, "/ethereum/aave-v4/spoke/main", "wallet"),
  ),
  ...[...MOONWELL_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("moonwell", "moonwell-position-page", n, "/ethereum/moonwell", "wallet"),
  ),
  ...[...FRANKENCOIN_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("frankencoin", "frankencoin-position-page", n, "/ethereum/frankencoin", "contract"),
  ),
  ...[...DOLOMITE_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("dolomite", "dolomite-position-page", n, "/ethereum/dolomite", ["owner", "accountNumber"]),
  ),
  ...[...LLAMALEND_PAGE_FIXTURE_NAMES].flatMap((n) => {
    const file = path.join(ROOT, "scripts/fixtures/llamalend-position-page", `${n}.json`);
    const { controller } = JSON.parse(readFileSync(file, "utf8"));
    return positionPages("llamalend", "llamalend-position-page", n, `/ethereum/llamalend/${controller}`, "user");
  }),
  ...[...POLARIS_PAGE_FIXTURE_NAMES].flatMap((n) =>
    positionPages("polaris", "polaris-position-page", n, "/sepolia/polaris", ["market", "id"]),
  ),
  ...[...LIDO_HISTORY_FIXTURE_NAMES].flatMap(lidoPages),
  // The Aave swap listings are not here: they read their sample through /api/.
  ...[...LIQUITY_V2_REDEEMER_FIXTURE_NAMES].flatMap(redeemerPages),
  ...[...COW_PAGE_FIXTURE_NAMES].flatMap(cowPages),
  ...[...IPOR_FUSION_PAGE_FIXTURE_NAMES].flatMap(iporPages),
  // The rail map shape page: every shape, then each opened.
  { family: "map-shapes", url: "/dev/map-shapes" },
  ...RAIL_SHAPE_FIXTURES.map((f) => ({ family: "map-shapes", url: `/dev/map-shapes?shape=${f.key}` })),
  ...(LIDO_LEND
    ? [
        { family: "lido-lend", url: LIDO_LEND_BASE_PATH },
        { family: "lido-lend", url: `${LIDO_LEND_BASE_PATH}/markets` },
        { family: "lido-lend", url: `${LIDO_LEND_BASE_PATH}/assets`, noted: false },
        { family: "lido-lend", url: lidoLendPositionHref(WETH_WSTETH_MARKET.id, FIXTURE_ACCOUNTS.borrower) },
        { family: "lido-lend", url: lidoLendPositionHref(WETH_WSTETH_MARKET.id, FIXTURE_ACCOUNTS.lender) },
        { family: "lido-lend", url: lidoLendMapHref(FIXTURE_ACCOUNTS.borrower) },
      ]
    : []),
];

// A held full-screen map redirects (lib/shared/position-maps.ts): its page reads nothing to check.
const pages = wholeAddresses(listed).filter((p) => fullMapExit(p.url.split("?")[0]) == null);

/** Each family's line saying the page's data is a fixture's. */
const FIXTURE_MARK = [
  "[data-one-fixture]",
  "[data-aave-v4-map-fixture]",
  "[data-compound-v3-map-fixture]",
  "[data-morpho-map-fixture]",
  "[data-lido-fixture]",
  "[data-cow-fixture]",
  "[data-ipor-fusion-fixture]",
  "[data-liquity-v2-redeemer-fixture]",
  "[data-lido-lend-fixtures]",
  "[data-map-shapes-fixture]",
].join(", ");

/** Lido Lend's routes, which answer from the fixtures under the switch. */
const LIDO_LEND_ROUTE = /^\/api\/(chain\/)?lido-lend\//;

/** The Liquity V2 redeemer's routes, which answer from its file when asked with `fixture=`. */
const REDEEMER_ROUTE = /^\/api\/liquity-v2\/(redeemer\/0x[0-9a-f]{40}(\/days)?|bold-prices\/daily)$/;

interface Hit {
  url: string;
  why: string;
}

/** Route every request the page makes: an /api/ call, or a fetch to another
 *  origin, is a live read unless Lido Lend's switch or the redeemer's
 *  `fixture=` answers it, and says so with `fixture: true`. */
async function guard(page: Page, hits: Hit[]) {
  const origin = new URL(BASE).origin;
  await page.route("**/*", async (route: Route) => {
    const req = route.request();
    const u = new URL(req.url());
    const sameOrigin = u.origin === origin;
    const api = sameOrigin && u.pathname.startsWith("/api/");
    const foreignRead = !sameOrigin && /^https?:$/.test(u.protocol) && ["fetch", "xhr"].includes(req.resourceType());
    if (!api && !foreignRead) return route.continue();
    const short = sameOrigin ? `${u.pathname}${u.search}` : req.url();
    const fromFile =
      (LIDO_LEND && LIDO_LEND_ROUTE.test(u.pathname)) ||
      (u.searchParams.has("fixture") && REDEEMER_ROUTE.test(u.pathname));
    if (api && fromFile) {
      const res = await route.fetch();
      const body = await res.json().catch(() => null);
      const marked = body != null && typeof body === "object" && (body as { fixture?: unknown }).fixture === true;
      if (!marked) hits.push({ url: short, why: "a fixture route answered without `fixture: true`" });
      return route.fulfill({ response: res });
    }
    hits.push({ url: short, why: api ? "an /api/ read" : "another origin's read" });
    return route.abort();
  });
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
  await page.waitForTimeout(SETTLE_MS);
}

let failed = 0;
let opened = 0;

// FIXTURES=<text>,<text> runs only the pages whose path holds one of them.
const FIXTURES = (process.env.FIXTURES ?? "")
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean);
const picked = (p: FixturePage) => FIXTURES.length === 0 || FIXTURES.some((x) => p.url.includes(x));

async function main() {
  // DRY=1 lists the pages a run opens, one per line, and opens none.
  if (process.env.DRY === "1") {
    const shown = pages.filter((p) => shownRoute(p.url) && picked(p));
    for (const p of shown) console.log(`${p.family} ${p.url}`);
    console.log(`${shown.length} page(s) a run opens`);
    return;
  }
  const browser = await chromium.launch();
  const context = await browser.newContext();

  async function check({ family, url, noted = true }: FixturePage) {
    const page = await context.newPage();
    const hits: Hit[] = [];
    await guard(page, hits);
    const res = await page.goto(`${BASE}${url}`, { waitUntil: "load", timeout: 120_000 });
    const status = res?.status() ?? 0;
    await settle(page);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await settle(page);
    // The page says its rows are made up: a page that fell back to the routes is no fixture page.
    const marked = (await page.locator(FIXTURE_MARK).count()) > 0;
    await page.close();
    opened += 1;
    if (status >= 400) {
      failed += 1;
      console.log(`✗ ${family} ${url}: the page answered ${status}`);
    } else if (noted && !marked) {
      failed += 1;
      console.log(`✗ ${family} ${url}: no fixture note on the page (${FIXTURE_MARK})`);
    } else if (hits.length) {
      failed += 1;
      console.log(`✗ ${family} ${url}: ${hits.length} live read(s)`);
      for (const h of hits) console.log(`    ${h.url}  (${h.why})`);
    } else console.log(`✓ ${family} ${url}`);
  }

  let skipped = 0;
  // FAMILIES=map-shapes,lido opens only those families' pages.
  const only = process.env.FAMILIES?.split(",").filter(Boolean);
  for (const p of pages.filter((x) => picked(x) && (!only || only.includes(x.family)))) {
    if (!shownRoute(p.url)) {
      skipped += 1;
      console.log(`- ${p.family} ${p.url}: ${pausedReason("skipped")}`);
    } else await check(p);
  }
  if (skipped) console.log(`${skipped} page(s) on paused chains skipped`);

  await browser.close();
  if (!LIDO_LEND) console.log("(Lido Lend's pages left out: LIDO_LEND_FIXTURES is not 1 here.)");
  console.log(`${opened} fixture page(s) opened`);
  // A run that opened nothing (every page on a paused chain) says nothing about a page.
  if (opened === 0) failed += 1;
  if (failed) {
    console.log(`${failed} CHECK(S) FAILED${opened === 0 ? ": no fixture page opened" : ""}`);
    process.exit(1);
  }
  console.log(`ALL CHECKS PASS (${opened} pages, no live read)`);
}

void main();
