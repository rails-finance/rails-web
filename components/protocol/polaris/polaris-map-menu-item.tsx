// The Polaris card ⋮'s "Polaris map" row (ui-jobs 942): the rail map page of
// the wallet in the page's header (the position's holder; on the pETH
// account page, that address). Each Polaris card's per-family rows
// (`menu.leading`) draw it after the position's NFT row, above the copy
// rows; with no wallet it is left out.

import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { Map as MapIcon } from "lucide-react";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { polarisMapHref } from "@/lib/polaris/routes";

export const POLARIS_MAP_MENU = {
  item: "polaris-map",
  title: "Polaris map",
  subtitle: "See how this wallet used Polaris",
};

export function PolarisMapMenuItem({ wallet, close }: { wallet: string | null | undefined; close?: () => void }) {
  const deployment = usePolarisDeployment();
  if (!wallet) return null;
  return (
    <ToolsMenuItem
      item={POLARIS_MAP_MENU.item}
      icon={<MapIcon size={16} />}
      title={POLARIS_MAP_MENU.title}
      subtitle={POLARIS_MAP_MENU.subtitle}
      href={polarisMapHref(deployment, wallet)}
      internal
      onClick={close}
    />
  );
}
