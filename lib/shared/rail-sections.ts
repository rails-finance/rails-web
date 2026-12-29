// The pages of an explorer as its heading's panel lists them (rail-header.tsx,
// ui-jobs 854, 1285).

import { explorerChains, explorerSections, subPageForPathname, type ProtocolEntry } from "@/lib/shared/protocols";

/** Which surface of the rail is being looked at — decides the lit slot. */
export type RailVenue = "listing" | "subPage" | "info";

export interface Section {
  href: string;
  name: string;
  current: boolean;
}

/** The explorer's sections and its other launched chains (ui-jobs 854), the
 *  open one marked. */
export function railSections(entry: ProtocolEntry, venue: RailVenue, pathname: string | null) {
  // An explorer with no position listing redirects its own route to its first
  // sub-page (/ethereum/yearn), so that sub-page is current
  // while the redirect lands.
  const litSubPage =
    venue === "subPage"
      ? subPageForPathname(entry, pathname)
      : venue === "listing" && entry.positionListing === false
        ? entry.subPages[0]
        : undefined;
  // The menu's entries (explorerSections, lib/shared/protocols.ts): a front
  // door is never current, as it draws no rail header.
  const all = explorerSections(entry);
  const isCurrent = (x: (typeof all)[number]) =>
    x.kind === "listing"
      ? venue === "listing"
      : x.kind === "info"
        ? venue === "info"
        : x.kind === "subPage" && x.sub === litSubPage;
  const sections: Section[] = all.map((x) => ({ href: x.href, name: x.name, current: isCurrent(x) }));
  return { sections, chains: explorerChains(entry, all.find(isCurrent)) };
}
