// The MakerDAO vault listing fixed to one ilk (/ethereum/makerdao/ilks/<ilk>,
// ui-jobs 893): the directory's registry without its Collateral type facet,
// sorted by debt. The ilk rides every fetch (components/protocol/makerdao/
// makerdao-ilk-page.tsx), never the URL; a typed name, which only the roster
// could turn into ilks, matches nothing here.

import type { SerializableDimension } from "@/lib/shared/list-filter";
import { makerListDimensions, MAKER_LIST_DEFAULTS, type MakerListFilters } from "./list-filter-dimensions";

export const MAKER_ILK_LIST_DEFAULTS: MakerListFilters = { ...MAKER_LIST_DEFAULTS, sortBy: "debt", sortOrder: "desc" };

export function makerIlkDimensions(filters: MakerListFilters): SerializableDimension<MakerListFilters>[] {
  return makerListDimensions(filters, undefined).filter((d) => d.id !== "ilks");
}
