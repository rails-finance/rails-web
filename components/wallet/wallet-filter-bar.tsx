"use client";

// The wallet page's filter bar (W8, ui-jobs 738): the listings' toolbar (N1)
// with no search, a Status pill and a Kind pill, each drawn where it offers more
// than one option. They narrow the positions already read.

import { ListToolbar } from "@/components/shared/filter-bar/list-toolbar";
import {
  kindDimension,
  statusDimension,
  walletHref,
  type WalletKind,
  type WalletPillFilters,
  type WalletStatus,
} from "@/lib/wallet/wallet-filters";
import { withSearchedName } from "@/lib/wallet/searched-name";
import { useSearchedName } from "@/components/wallet/searched-name-context";

export function WalletFilterBar({
  address,
  protocol,
  vault,
  statuses,
  offered,
  kinds,
  setKinds,
  status,
  setStatus,
  shown,
  countFor,
}: {
  address: string;
  protocol?: string;
  /** `?vault=`, kept in the page's address (ui-jobs 856). */
  vault?: string;
  /** The statuses the positions read take: the Status pill's options. */
  statuses: WalletStatus[];
  /** The kinds the positions read take: the Kind pill's options. */
  offered: WalletKind[];
  kinds: WalletKind[];
  setKinds: (k: WalletKind[]) => void;
  status?: WalletStatus;
  setStatus: (s: WalletStatus | undefined) => void;
  /** The positions drawn under the selection. */
  shown: number;
  /** The positions a staged Status and Kind would draw, from the cards read. */
  countFor: (kinds: WalletKind[], status: WalletStatus | undefined) => number;
}) {
  // A pill with one option chooses nothing and is left out, whatever the URL
  // chose (Miles, 21 Nov 2026); with none left, the bar is.
  const dims = [
    ...(statuses.length > 1 ? [statusDimension<WalletPillFilters>()] : []),
    ...(offered.length > 1 ? [kindDimension<WalletPillFilters>(offered)] : []),
  ];
  const searchedName = useSearchedName();
  if (dims.length === 0) return null;
  const filters: WalletPillFilters = { q: "", sortBy: "risk", sortOrder: "asc", kinds, status };
  return (
    <div data-wallet-filters="" data-anatomy="W8" data-prov-exempt="" className="-mb-6">
      <ListToolbar<WalletPillFilters>
        dimensions={dims}
        filters={filters}
        search={false}
        sortOptions={[]}
        count={{ total: shown, noun: "positions" }}
        // "Show 2 positions" for a staged Status or Kind (ui-jobs 801).
        countFor={(draft) => countFor(draft.kinds as WalletKind[], draft.status as WalletStatus | undefined)}
        onChange={(next) => {
          const k = next.kinds as WalletKind[];
          const s = next.status as WalletStatus | undefined;
          setKinds(k);
          setStatus(s);
          window.history.replaceState(
            null,
            "",
            withSearchedName(walletHref(address, protocol, k, s, vault), searchedName),
          );
        }}
      />
    </div>
  );
}
