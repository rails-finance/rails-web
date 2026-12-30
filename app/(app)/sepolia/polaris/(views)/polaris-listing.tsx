"use client";

// Polaris listing — client half. Holds the presentation config (card / href)
// + the server-driven strategy, and hands them to the shared
// ChainTruthListingPage driver along with the SSR first-paint data from
// page.tsx. The driver owns the toolbar, pagination, debounced search and the
// fetch lifecycle; this file is just the Polaris-specific config.
//
// hrefFor is TWO segments — /sepolia/polaris/<market>/<id> — because the same
// id exists in both markets; keyFor is the same pair.
//
// The search box is tri-modal (address / ENS / CDP number, parsed in
// lib/polaris/search.ts). Naming a holder or a CDP number also relaxes the
// resting status default to every status (lib/polaris/listing-visibility.ts),
// and a holder search dispatches the wallet view — the header pill + recents —
// through the driver's onFilters seam, as Liquity V2 does.
//
// Dollars are the route's, at each market's last indexed oracle price. The
// market board is read at head only for a holder search, whose strip prices
// the wallet with it.

import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { useCallback, useMemo, useRef, useState } from "react";
import type { PolarisPositionSummary } from "@/lib/sources/api/polaris-positions";
import { useWalletContext } from "@/components/nav/wallet-context";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import type { FilterOptionDef } from "@/components/shared/filter-bar/types";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { polarisPositionsTable } from "@/components/protocol/polaris/positions-table";
import { POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { HolderStrip } from "@/components/shared/holder-strip";
import { countPolarisListing, fetchPolarisListingPage } from "@/lib/polaris/listing-fetch";
import { polarisHolderStrip } from "@/lib/polaris/holder-strip";
import { namesHolder, parsePolarisSearch } from "@/lib/polaris/search";
import { polarisCountLine, statusChoice } from "@/lib/polaris/listing-visibility";
import type { PolarisUsdValuation } from "@/lib/sources/api/polaris-positions";
import { polarisUsdSourceNote } from "@/lib/polaris/usd-source-note";
import {
  polarisListDimensions,
  polarisSortOptions,
  POLARIS_LIST_DEFAULTS,
  POLARIS_ITEMS_PER_PAGE,
  type PolarisListFilters,
} from "@/lib/polaris/list-filter-dimensions";
import { HolderKinds, useHolderKinds, type HolderKindPage } from "@/components/shared/holder-kinds";
import {
  POLARIS_DEPOSIT_KIND,
  polarisDepositKind,
  POLARIS_LOAN_KIND,
  polarisLoanKind,
  polarisCdpHref,
  polarisCdpKey,
} from "@/lib/polaris/holder-kinds";
import type { PolarisDepositRow, PolarisLoanRow } from "@/lib/sources/api/polaris-sp-loans";
import { readListQuery } from "@/lib/shared/list-filter";
import { useUrlSearchParams } from "@/lib/shared/use-url-search-params";
import { usePolarisMarkets } from "@/hooks/usePolarisMarkets";

export interface PolarisListingProps {
  initialItems?: PolarisPositionSummary[];
  initialTotal?: number;
  /** Of `initialTotal`, the CDPs the searched wallet passed on (ui-jobs 715). */
  initialPassedOn?: number;
  initialUsd?: PolarisUsdValuation;
  initialKey?: string;
  initialSearch?: string;
}

export function PolarisListing({
  initialItems,
  initialTotal,
  initialPassedOn = 0,
  initialUsd,
  initialKey,
  initialSearch,
}: PolarisListingProps) {
  // The last answer's count of CDPs the searched wallet passed on: the holder
  // strip leaves them out of the wallet's total.
  const passedOn = useRef(initialPassedOn);
  const query = readListQuery(useUrlSearchParams(initialSearch ?? ""));
  const deployment = usePolarisDeployment();
  const otherKinds = useMemo(() => [polarisDepositKind(deployment), polarisLoanKind(deployment)], [deployment]);
  const table = useMemo(() => polarisPositionsTable(deployment), [deployment]);
  const { markets } = usePolarisMarkets(namesHolder(query));

  // The wallet's Earn Pool deposits and Floor Loans, under the rows and
  // counted in the strip (rails-ops TO-DO-stability-pool-deposits §1b).
  const { wallet, reads } = useHolderKinds(otherKinds, query);
  const deposits = reads[POLARIS_DEPOSIT_KIND];
  const loans = reads[POLARIS_LOAN_KIND];

  // The oracle-at-block row each market's USD figures are valued at, for the
  // Size panel's source line; every page carries it.
  const [usd, setUsd] = useState<PolarisUsdValuation | null>(initialUsd ?? null);

  // Market facet options carry the stable's token glyph (matches the card's own
  // chip); the SSR half decodes with the bare options and derives the same key.
  const marketOptions = useMemo<FilterOptionDef[]>(
    () =>
      Object.values(POLARIS_MARKET_CONFIG).map((cfg) => ({
        value: cfg.key,
        label: cfg.stable.symbol,
        icon: (
          <TokenChipIcon
            symbol={cfg.stable.symbol}
            address={deployment.contracts.markets[cfg.key].stable}
            size={20}
            filterable={false}
          />
        ),
      })),
    [deployment],
  );

  // Wallet-view dispatch: when the search names a holder, surface it in the
  // header pill + recents (the listing doubles as the wallet view). ENS is
  // forward-resolved for the pill; listing-fetch.ts resolves it again for the
  // query itself. Guarded by the last identity so a page/sort change (which
  // re-fires onFilters with the same q) doesn't re-dispatch or re-resolve.
  const { setWallets } = useWalletContext();
  const lastIdentityRef = useRef<string | null>(null);
  const onFilters = useCallback(
    (f: PolarisListFilters) => {
      const { ownerAddress, ownerEns } = parsePolarisSearch(f.q);
      const key = (ownerAddress ?? ownerEns ?? "").toLowerCase();
      if (lastIdentityRef.current === key) return;
      lastIdentityRef.current = key;
      if (ownerAddress) {
        const lower = ownerAddress.toLowerCase();
        setWallets([lower], { [lower]: null });
        return;
      }
      if (ownerEns) {
        (async () => {
          try {
            const res = await fetch(`/api/ens/resolve?name=${encodeURIComponent(ownerEns)}`);
            if (!res.ok) return;
            const { address } = (await res.json()) as { address: string | null };
            if (!address) return;
            const lower = address.toLowerCase();
            setWallets([lower], { [lower]: ownerEns });
          } catch {
            /* best-effort — the listing still loads */
          }
        })();
      }
    },
    [setWallets],
  );

  return (
    <>
      <ChainTruthListingPage<PolarisPositionSummary, PolarisListFilters, PolarisUsdValuation | null>
        walletSearch={{
          off: "A whole address or ENS name searched here does not open the wallet page yet.",
          standard: "S11",
        }}
        title="Polaris positions"
        noun="Positions"
        countLine={polarisCountLine}
        basePath={deployment.basePath}
        defaults={POLARIS_LIST_DEFAULTS}
        sortOptions={polarisSortOptions}
        searchPlaceholder="Address, ENS, or position number (usdp:34)"
        table={table}
        hrefFor={(p) => polarisCdpHref(deployment, p)}
        keyFor={polarisCdpKey}
        strategy={serverStrategy<PolarisPositionSummary, PolarisListFilters, PolarisUsdValuation | null>({
          // The valuation is external state, so the Size panel's source line
          // re-renders when the read lands. `u` is undefined when the driver
          // builds the codec dims (server render included): no note then.
          dimensions: (_f, u) => polarisListDimensions(marketOptions, polarisUsdSourceNote(u ?? null)),
          useExternalState: () => usd,
          itemsPerPage: POLARIS_ITEMS_PER_PAGE,
          fetchPage: (filters, page) =>
            fetchPolarisListingPage(deployment, filters, page).then((r) => {
              passedOn.current = r.passedOn;
              if (r.usd) setUsd(r.usd);
              return r;
            }),
          // A draft's total, one row asked, leaving `passedOn` to the applied page.
          countDraft: (f) => countPolarisListing(deployment, f),
        })}
        onFilters={onFilters}
        renderAbove={({ items, total, filters }) => {
          // The strip is a statement about a WALLET, so it mounts only where the
          // page IS that wallet's own set: the search names a holder, the status
          // selection is the relaxed default the middle path gives a holder
          // search, and no facet has narrowed the rows further. Tick a facet and
          // the page becomes a subset of the wallet — the counts under it would
          // then be counts of the subset, said as if they were the wallet's — so
          // the band goes rather than misstate what it is about. It also needs
          // the board read: without a price nothing here can be summed across
          // the two markets, and a stale board is kept as no board at all. It
          // waits for the deposits' and the loans' reads; a failed one leaves
          // its kind unsaid.
          const strip =
            namesHolder(filters.q) &&
            statusChoice(filters) === "all" &&
            filters.market.length === 0 &&
            filters.debt.length === 0 &&
            filters.coll.length === 0 &&
            filters.tx.length === 0 &&
            markets &&
            deposits !== undefined &&
            loans !== undefined ? (
              <HolderStrip
                {...polarisHolderStrip(
                  deployment,
                  items,
                  total,
                  markets,
                  POLARIS_ITEMS_PER_PAGE,
                  passedOn.current,
                  (() => {
                    const { ownerAddress, ownerEns } = parsePolarisSearch(filters.q);
                    return ownerAddress ?? ownerEns;
                  })(),
                  {
                    deposits: deposits === "failed" ? undefined : (deposits as HolderKindPage<PolarisDepositRow>),
                    loans: loans === "failed" ? undefined : (loans as HolderKindPage<PolarisLoanRow>),
                  },
                )}
              />
            ) : null;
          return strip;
        }}
        renderBelow={() => <HolderKinds kinds={otherKinds} reads={reads} wallet={wallet} />}
        initialItems={initialItems}
        initialTotal={initialTotal}
        initialKey={initialKey}
        initialSearch={initialSearch}
      />
      <ProvInspectorLayer />
    </>
  );
}
