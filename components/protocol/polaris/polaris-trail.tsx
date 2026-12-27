// Polaris's inputs to the wallet heading (ui-jobs 944). The
// summary keeps Sepolia out of the wallet's counts, so the trail on a Polaris
// page counts and lists the wallet's Polaris positions from the same read
// (`uncounted`): the pETH account first (every address but a protocol
// contract has one), then its CDPs by market and number, its Earn Pool
// deposits and its Floor Loans, each named as its page's card names it
// ("GOLDp · Position #93277", "USDp · Deposit #7", "Floor Loan #28"). The
// protocol menu leads with the Polaris map of the whole wallet. A failed
// read draws no trail.

import { isPolarisProtocolAddress } from "@/lib/polaris/contracts";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { Map as MapIcon } from "lucide-react";
import type { TrailInput } from "@/components/shared/wallet-positions-menu";
import type { WalletCounts, WalletCountsPosition } from "@/lib/wallet/summary-counts";
import { POLARIS_MARKET_CONFIG, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { polarisMapHref, polarisPethAccountHref } from "@/lib/polaris/routes";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { POLARIS_MAP_MENU } from "@/components/protocol/polaris/polaris-map-menu-item";

const stable = (m: string): string | undefined =>
  Object.hasOwn(POLARIS_MARKET_CONFIG, m) ? POLARIS_MARKET_CONFIG[m as PolarisMarket].stable.symbol : undefined;

/** A Polaris row's kind, place in the list and name, from its page. */
export function polarisTrailRow(
  d: PolarisDeployment,
  href: string,
): { rank: number; market: string; id: string; label: string } | null {
  if (!href.startsWith(`${d.basePath}/`)) return null;
  const path = href.split("?")[0].slice(d.basePath.length);
  const sp = /^\/stability-pool\/([a-z]+)\/(\d+)$/.exec(path);
  if (sp)
    return {
      rank: 2,
      market: sp[1],
      id: sp[2],
      label: positionName({ market: stable(sp[1]), noun: "Deposit", id: sp[2] }).text,
    };
  const loan = /^\/reserve-loans\/(\d+)$/.exec(path);
  if (loan) return { rank: 3, market: "", id: loan[1], label: positionName({ noun: "Floor Loan", id: loan[1] }).text };
  const cdp = /^\/([a-z]+)\/(\d+)$/.exec(path);
  if (cdp && stable(cdp[1]))
    return {
      rank: 1,
      market: cdp[1],
      id: cdp[2],
      label: positionName({ market: stable(cdp[1]), noun: POSITION_NOUN.polaris, id: cdp[2] }).text,
    };
  return null;
}

/** The wallet's Polaris positions as the trail lists them. */
export function polarisTrailPositions(
  d: PolarisDeployment,
  wallet: string,
  counts: WalletCounts | null,
): WalletCountsPosition[] | null {
  if (!counts) return null;
  const w = wallet.toLowerCase();
  const account: WalletCountsPosition[] = isPolarisProtocolAddress(d.contracts, w)
    ? []
    : [
        {
          chain: "sepolia",
          family: "polaris",
          positionId: `peth:${w}`,
          status: "open",
          href: polarisPethAccountHref(d, w),
          label: "pETH account",
          noLifecycle: true,
        },
      ];
  const rows = (counts?.uncounted ?? [])
    .filter((p) => p.chain === "sepolia" && p.family === "polaris" && p.href)
    .map((p) => ({ p, row: polarisTrailRow(d, p.href!) }))
    .filter((x): x is { p: WalletCountsPosition; row: NonNullable<typeof x.row> } => x.row != null)
    .sort(
      (a, b) =>
        a.row.rank - b.row.rank || a.row.market.localeCompare(b.row.market) || Number(a.row.id) - Number(b.row.id),
    )
    .map(({ p, row }) => ({ ...p, label: row.label }));
  return [...account, ...rows];
}

const inputs = new Map<string, TrailInput>();

/** The trail's inputs for a wallet on a Polaris page, one object per testnet and wallet. */
export function polarisTrail(d: PolarisDeployment, wallet: string | null | undefined): TrailInput | undefined {
  if (!wallet) return undefined;
  const w = wallet.toLowerCase();
  const key = `${d.apiId}:${w}`;
  let input = inputs.get(key);
  if (!input) {
    input = {
      positions: (counts) => polarisTrailPositions(d, w, counts),
      map: {
        family: "polaris",
        title: POLARIS_MAP_MENU.title,
        href: polarisMapHref(d, w),
        icon: <MapIcon size={14} />,
      },
    };
    inputs.set(key, input);
  }
  return input;
}
