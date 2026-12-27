// The Polaris rows of a position page's address menu (H13.6; ui-jobs 865):
// the holder's pETH account and Polaris map (ui-jobs 944: both stay
// reachable where the trail draws none, a failed summary read), and on the
// deposit and loan pages the listing searched by the holder, which the
// address pill linked to before the menu took its place. The pETH account
// page and the map page leave out the row that is the page.

import { isPolarisProtocolAddress } from "@/lib/polaris/contracts";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { Coins, ListFilter, Map as MapIcon } from "lucide-react";
import type { WalletMenuItem } from "@/components/shared/wallet-menu";
import { polarisMapHref, polarisPethAccountHref } from "@/lib/polaris/routes";
import { POLARIS_MAP_MENU } from "@/components/protocol/polaris/polaris-map-menu-item";

export function polarisOwnerMenuItems(
  d: PolarisDeployment,
  wallet: string | null | undefined,
  listing?: { href: string; title: string; subtitle: string },
  /** False on the pETH account page, which is that row. */
  withAccount = true,
  /** False on the Polaris map page, which is that row. */
  withMap = true,
): WalletMenuItem[] | undefined {
  if (!wallet) return undefined;
  // A protocol contract (a savings vault holding a deposit) has no account
  // page and no map.
  const account = !isPolarisProtocolAddress(d.contracts, wallet);
  return [
    ...(account && withAccount
      ? [
          {
            key: "peth-account",
            icon: <Coins size={16} />,
            title: "pETH account",
            subtitle: "This wallet's pETH on Polaris",
            href: polarisPethAccountHref(d, wallet),
          },
        ]
      : []),
    ...(account && withMap
      ? [
          {
            key: POLARIS_MAP_MENU.item,
            icon: <MapIcon size={16} />,
            title: POLARIS_MAP_MENU.title,
            subtitle: POLARIS_MAP_MENU.subtitle,
            href: polarisMapHref(d, wallet),
          },
        ]
      : []),
    ...(listing ? [{ key: "listing", icon: <ListFilter size={16} />, ...listing }] : []),
  ];
}
