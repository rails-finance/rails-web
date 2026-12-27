// Where the maps show. Three rules, each one line to change:
//
// - A position page's map (its first view, the Map tab beside the timeline and
//   the map-layer route that answers them) draws for the families in
//   POSITION_MAP_FAMILIES, on a Vercel preview and under `next dev` (rails-ops
//   reference/app-anatomy.md, O13.22). Server-only by its use of the
//   deployment's environment; any other environment, one that names itself
//   nothing included, draws none.
// - The full-screen maps (`/map` and `/map/<address>`) are on hold while
//   FULL_MAPS_ON is false (Miles, 23 Dec 2026): proxy.ts redirects their pages,
//   temporarily, to the wallet's page or the protocol's listing (fullMapExit),
//   so no map page code runs, and nothing links to one.
//   Polaris, frozen (decision 0074), keeps its map.
// - An event page draws its map while EVENT_MAPS_ON is true.

/** The full-screen map pages and every link to them. */
export const FULL_MAPS_ON = false;

/** The map on an event page. */
export const EVENT_MAPS_ON = false;

/** The families whose position pages draw a map. */
export const POSITION_MAP_FAMILIES: ReadonlySet<string> = new Set(["liquity-v2"]);

/** Families whose full-screen map stays whatever FULL_MAPS_ON says: Polaris is frozen (decision 0074). */
const FROZEN_FULL_MAPS: ReadonlySet<string> = new Set(["polaris", "polaris-testnet"]);

/** Whether a family's full-screen map, and a link to it, may be drawn. */
export function fullMapShown(family: string): boolean {
  return FULL_MAPS_ON || FROZEN_FULL_MAPS.has(family);
}

export function positionMapsShown(
  family: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return POSITION_MAP_FAMILIES.has(family) && (env.VERCEL_ENV === "preview" || env.NODE_ENV === "development");
}

// ── where a held full-screen map's URL lands ─────────────────────────────

interface MapExit {
  family: string;
  listing: string;
  wallet: (address: string) => string;
}

// The wallet page within one protocol, and the addresses and ENS names it takes, as
// lib/wallet/wallet-filters.ts states them (walletProtocolHref, WALLET_ADDRESS,
// isWalletEnsName); restated here so the rule imports nothing.
const byWallet = (slug: string) => (a: string) => `/wallet/${encodeURIComponent(a.toLowerCase())}?protocol=${slug}`;
const WALLET_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const isWalletEnsName = (v: string): boolean => /^[^\s]+\.eth$/i.test(v) && v.length >= 7;

/** Each full-screen map's base path, with its family and where it goes instead. */
export const FULL_MAP_EXITS: Readonly<Record<string, MapExit>> = {
  "/ethereum/liquity-v2/map": { family: "liquity-v2", listing: "/ethereum/liquity-v2", wallet: byWallet("liquity-v2") },
  "/ethereum/aave-v3/map": { family: "aave-v3", listing: "/ethereum/aave-v3", wallet: byWallet("aave-v3") },
  "/ethereum/aave-v4/map": { family: "aave-v4", listing: "/ethereum/aave-v4", wallet: byWallet("aave-v4") },
  "/base/aave-v4/map": { family: "aave-v4", listing: "/base/aave-v4", wallet: byWallet("aave-v4") },
  "/ethereum/compound-v3/map": {
    family: "compound-v3",
    listing: "/ethereum/compound-v3",
    wallet: byWallet("compound-v3"),
  },
  "/base/compound-v3/map": { family: "compound-v3", listing: "/base/compound-v3", wallet: byWallet("compound-v3") },
  "/arbitrum/compound-v3/map": {
    family: "compound-v3",
    listing: "/arbitrum/compound-v3",
    wallet: byWallet("compound-v3"),
  },
  "/ethereum/spark/map": { family: "spark", listing: "/ethereum/spark", wallet: byWallet("spark") },
  "/ethereum/morpho/map": { family: "morpho", listing: "/ethereum/morpho", wallet: byWallet("morpho") },
  "/ethereum/lido-lend/map": { family: "lido-lend", listing: "/ethereum/lido-lend", wallet: byWallet("lido-lend") },
  // The wallet page reads no CoW row with a protocol chosen; CoW's own wallet page does.
  "/ethereum/cow/map": {
    family: "cow",
    listing: "/ethereum/cow",
    wallet: (a) => `/ethereum/cow/${encodeURIComponent(a.toLowerCase())}`,
  },
};

/** The page a held full-screen map's path goes to; null where the path is no
 *  full-screen map or its map shows. */
export function fullMapExit(path: string): string | null {
  const m = /^(\/[a-z]+\/[a-z0-9-]+\/map)(?:\/([^/]+))?\/?$/.exec(path);
  const exit = m ? FULL_MAP_EXITS[m[1]] : undefined;
  if (!m || !exit || fullMapShown(exit.family)) return null;
  let address: string | null = null;
  try {
    address = m[2] ? decodeURIComponent(m[2]) : null;
  } catch {
    // A malformed segment names no wallet: the listing.
  }
  return address && (WALLET_ADDRESS.test(address) || isWalletEnsName(address)) ? exit.wallet(address) : exit.listing;
}
