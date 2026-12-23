// The CoW account card ⋮'s "CoW Protocol map" row (ui-jobs 988): the rail map
// page of the wallet, first among the card's rows, as Polaris's cards carry
// theirs (polaris-map-menu-item.tsx). The wallet counts hold no CoW row, so
// the trail draws no CoW protocol menu to lead with it.

import { Map as MapIcon } from "lucide-react";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { cowMapHref } from "@/lib/cow/map-routes";
import { COW_MAP_WORDS } from "@/lib/cow/terms";
import { fullMapShown } from "@/lib/shared/position-maps";

export function CowMapMenuItem({ wallet, close }: { wallet: string; close?: () => void }) {
  if (!fullMapShown("cow")) return null;
  return (
    <ToolsMenuItem
      item="cow-map"
      icon={<MapIcon size={16} />}
      title={COW_MAP_WORDS.title}
      subtitle={COW_MAP_WORDS.subtitle}
      href={cowMapHref(wallet)}
      internal
      onClick={close}
    />
  );
}
