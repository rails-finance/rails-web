// SERVER-ONLY — a MakerDAO, Morpho or Maple folder, renamed into the page's
// vocabulary.
// ----------------------------------------------------------------------------
// rails-server keys these families' folder legs on the position's own sides
// (rails-server `api/src/services/makerdao-timeline-folders.ts`,
// `morpho-timeline-folders.ts`, `maple-timeline-folders.ts`):
//
//   MakerDAO — `collateral` (ink, wad) and `debtDai` (|dart| × the Vat rate at
//              the row's block, a rad: 45 decimals), named from the vault's ilk;
//   Morpho   — `collateral` and `loan`, named from the market params the rows
//              resolve through;
//   Maple    — the pool key, filed under the pool's funds asset (USDC, USDT),
//              which is the key `getEventAssetKeys` gives the same event; and
//              on a shape run's share transfer leg, `shares:<pool>`, named as
//              the pool's share token (syrupUSDC) at share decimals.
//
// `toServedFolder` keeps a key that is not a token address as it came, which
// is right for the flows (each economics reducer merges them by the summary's
// own keys) and wrong for a header leg, whose `symbol` is the name the rows
// file the asset under. So each `/timeline` and `/timeline/folder` proxy passes
// its folders through here.

import { makerActionName } from "@/lib/makerdao/action-names";
import { ilkDebtMeta, ilkToCollateralSymbol } from "@/lib/makerdao/asset-catalog";
import { MAPLE_SHARE_DECIMALS, maplePoolOf } from "@/lib/maple/asset-catalog";
import type { Erc20Meta } from "@/lib/sources/chain/erc20-meta";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { MORPHO_LIQUIDATION_REPAID_VERB } from "@/lib/morpho/position-legs";
import { toServedFolder, type FolderAssetResolver, type UpstreamFolder } from "@/lib/sources/api/timeline-folder-wire";

/** Ink is a wad; the DAI a frob moved is a rad (wad × ray). */
const INK_DECIMALS = 18;
const RAD_DECIMALS = 45;

function withLegs(folder: UpstreamFolder, resolve: FolderAssetResolver): ServedFolder {
  const served = toServedFolder(folder, resolve);
  return {
    ...served,
    legs: served.legs.map((leg) => ({
      ...leg,
      symbol: resolve.symbol(leg.asset) ?? null,
      decimals: resolve.decimals(leg.asset) ?? null,
    })),
  };
}

/** The legs drawn under their token's symbol and filed under none: a vault or a
 *  Morpho market is one fixed pair, so its page has no asset menu (`ASSET_MENU`,
 *  lib/shared/event-filter-helpers.ts). */
const filedUnderNone = (folder: ServedFolder): ServedFolder => ({
  ...folder,
  legs: folder.legs.map(({ symbol, ...leg }) => ({
    ...leg,
    symbol: null,
    ...(symbol ? { displaySymbol: symbol } : {}),
  })),
});

/** A MakerDAO folder as the page reads it: its legs named from the vault's ilk,
 *  its events' kinds as the page files each event (`getEventActionKey`). */
export function makerServedFolder(folder: UpstreamFolder, ilk: string | null): ServedFolder {
  const resolve: FolderAssetResolver = {
    symbol: (key) =>
      !ilk
        ? undefined
        : key === "collateral"
          ? ilkToCollateralSymbol(ilk)
          : key === "debtDai"
            ? ilkDebtMeta(ilk).symbol
            : undefined,
    decimals: (key) => (key === "collateral" ? INK_DECIMALS : key === "debtDai" ? RAD_DECIMALS : undefined),
  };
  const served = filedUnderNone(withLegs(folder, resolve));
  const name = (key: string) => makerActionName(key, ilk ? ilkDebtMeta(ilk).symbol : "DAI");
  return {
    ...served,
    counts: served.counts.map((c) => ({ ...c, key: name(c.key) })),
    cells: served.cells?.map((c) => ({ ...c, kind: name(c.kind) })) ?? served.cells,
    ...(served.shape ? { shape: served.shape.map(name) } : {}),
  };
}

/** A Morpho folder as the page reads it. A token whose decimals did not load
 *  leaves its pair undrawn (decimals null), as its rows say "not read". */
export function morphoServedFolder(
  folder: UpstreamFolder,
  meta: { loan: Erc20Meta; collateral: Erc20Meta | null } | null,
): ServedFolder {
  // `loan` keys a header leg and `debt` a flow bucket (the summary's key);
  // both are the loan token.
  const side = (key: string): Erc20Meta | null | undefined =>
    key === "loan" || key === "debt" ? meta?.loan : key === "collateral" ? meta?.collateral : undefined;
  const resolve: FolderAssetResolver = {
    symbol: (key) => side(key)?.symbol,
    decimals: (key) => {
      const m = side(key);
      return m && !m.unresolved ? m.decimals : undefined;
    },
  };
  const served = filedUnderNone(withLegs(folder, resolve));
  // A liquidation run's debt leg names who repaid it (MORPHO_LIQUIDATION_REPAID_VERB).
  return served.kind === "liquidation"
    ? {
        ...served,
        legs: served.legs.map((l) => (l.verb === "Repaid" ? { ...l, verb: MORPHO_LIQUIDATION_REPAID_VERB } : l)),
      }
    : served;
}

/** The key prefix of a Maple shape run's share leg. */
const SHARES_PREFIX = "shares:";

/** A Maple folder as the page reads it: a pool key is filed under its funds
 *  asset, at the asset's decimals. A share leg is filed under that asset too, as
 *  its events are, and drawn as the pool's share token. */
export function mapleServedFolder(folder: UpstreamFolder): ServedFolder {
  const shares = (key: string) => (key.startsWith(SHARES_PREFIX) ? key.slice(SHARES_PREFIX.length) : null);
  const resolve: FolderAssetResolver = {
    symbol: (key) => maplePoolOf(shares(key) ?? key).assetSymbol,
    decimals: (key) => (shares(key) != null ? MAPLE_SHARE_DECIMALS : maplePoolOf(key).decimals),
  };
  const served = withLegs(folder, resolve);
  return {
    ...served,
    legs: served.legs.map((leg) => {
      const pool = shares(leg.asset);
      return pool != null ? { ...leg, displaySymbol: maplePoolOf(pool).symbol, drawnMark: true as const } : leg;
    }),
  };
}
