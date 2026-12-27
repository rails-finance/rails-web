"use client";

// Sky Savings listing — client half: the card, the href and the server
// strategy, handed to the shared listing driver. A wallet search (address or
// ENS) names the holder in the header pill, as the other listings do.

import { useCallback, useRef } from "react";
import { useWalletContext } from "@/components/nav/wallet-context";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import { SkySavingsPositionCard } from "@/components/protocol/sky-savings/sky-savings-position-card";
import { SkyGateStatement } from "@/components/protocol/sky-savings/sky-savings-gate-refusal";
import {
  fetchSkyListingPage,
  parseSkySearch,
  SKY_ITEMS_PER_PAGE,
  SKY_LIST_DEFAULTS,
  SkyGateError,
  skyListDimensions,
  skySortOptions,
  type SkyListFilters,
  type SkyListRow,
} from "@/lib/sky-savings/listing";
import { SKY_BASE_PATH, skyPositionHref } from "@/lib/sky-savings/constants";
import { skyCountLine, statusChoice } from "@/lib/sky-savings/listing-visibility";

export interface SkySavingsListingProps {
  initialItems?: SkyListRow[];
  initialTotal?: number;
  initialKey?: string;
  initialSearch?: string;
}

export function SkySavingsListing({ initialItems, initialTotal, initialKey, initialSearch }: SkySavingsListingProps) {
  const { setWallets } = useWalletContext();
  const last = useRef<string | null>(null);
  const onFilters = useCallback(
    (f: SkyListFilters) => {
      const { address, ens } = parseSkySearch(f.q);
      const key = address ?? ens?.toLowerCase() ?? "";
      if (last.current === key) return;
      last.current = key;
      if (address) {
        setWallets([address], { [address]: null });
        return;
      }
      if (ens) {
        (async () => {
          try {
            const res = await fetch(`/api/ens/resolve?name=${encodeURIComponent(ens)}`);
            if (!res.ok) return;
            const { address: a } = (await res.json()) as { address: string | null };
            if (a) setWallets([a.toLowerCase()], { [a.toLowerCase()]: ens });
          } catch {
            /* the listing still loads */
          }
        })();
      }
    },
    [setWallets],
  );

  return (
    <ChainTruthListingPage<SkyListRow, SkyListFilters>
      walletSearch={{
        off: "A whole address or ENS name searched here does not open the wallet page yet.",
        standard: "S11",
      }}
      title="Sky Savings positions"
      noun="positions"
      countLine={skyCountLine}
      basePath={SKY_BASE_PATH}
      defaults={SKY_LIST_DEFAULTS}
      sortOptions={skySortOptions}
      searchPlaceholder="Address or ENS"
      renderCard={(p) => <SkySavingsPositionCard p={p} asOf={p.asOf} surface="listing" />}
      renderAbove={({ items, total, filters }) => {
        const c = items[0]?.counts;
        if (!c) return null;
        const n = (v: number) => v.toLocaleString("en-US");
        // The contracts left out of the whole open list: the holders less its rows.
        const openList = !filters.q && filters.tx.length === 0 && statusChoice(filters) === "open";
        const left = openList && c.excluded > 0 && total <= c.holdersOpen - c.excluded ? c.holdersOpen - total : 0;
        return (
          <p className="mb-3 text-xs leading-relaxed text-rb-500">
            An open position is an address that holds sUSDS now; a closed one held some and holds none. At block{" "}
            {n(c.block)}, {n(c.holdersEver)} addresses had held sUSDS and {n(c.holdersOpen)} held some.
            {left > 0
              ? ` The list leaves out ${n(left)} contracts that hold sUSDS for others, ${c.excludedWords} among them; they open by address. Its ${n(total)} positions are the ${n(c.holdersOpen)} holders less those ${n(left)}.`
              : c.excluded > 0
                ? ` The list leaves out contracts that hold sUSDS for others, ${c.excludedWords} among them; they open by address.`
                : ""}{" "}
            The last check against the contract ran at block {n(c.gateBlock)}.
          </p>
        );
      }}
      hrefFor={(p) => skyPositionHref(p.holder)}
      keyFor={(p) => p.holder}
      strategy={serverStrategy<SkyListRow, SkyListFilters>({
        dimensions: skyListDimensions(),
        itemsPerPage: SKY_ITEMS_PER_PAGE,
        // Text that is neither an address nor a name lists nothing, and the
        // empty page says what the box takes (ui-jobs 906).
        search: { takesId: false },
        fetchPage: (filters, page) => fetchSkyListingPage(filters, page),
        // A draft's total, one row asked (the editors' "Show N", ui-jobs 805).
        countDraft: (filters) =>
          fetchSkyListingPage(filters, 1, undefined, undefined, undefined, 1).then((r) => r.total),
      })}
      onFilters={onFilters}
      renderError={(err) => (err instanceof SkyGateError ? <SkyGateStatement reason={err.reason} gate={null} /> : null)}
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialKey={initialKey}
      initialSearch={initialSearch}
    />
  );
}
