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
// The one interpretation this listing adds is the market board: a SINGLE
// side-fetch of /api/chain/polaris/markets on mount (hooks/usePolarisMarkets.ts),
// which carries both markets' price legs, MCRs,
// mode and rate at one head block. Every row's approximate ratio, floor,
// liquidation price and rate is computed from that one read; nothing is read
// per CDP, so the roster's size is irrelevant and decision 0018 (no scheduled
// per-wallet sweep, risk lives on the position page) is untouched. It sits
// outside the driver's fetch lifecycle, so a page/sort/filter change never
// refetches it — the config simply re-renders when it lands. A `chainStale`
// answer is kept as null: the cards stay dashes rather than state a ratio at
// a price that failed to read.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PolarisPositionSummary } from "@/lib/sources/api/polaris-positions";
import { useWalletContext } from "@/components/nav/wallet-context";
import { ChainTruthListingPage, serverStrategy } from "@/components/shared/chain-truth-listing-page";
import type { FilterOptionDef } from "@/components/shared/filter-bar/types";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { HolderStrip } from "@/components/shared/holder-strip";
import { countPolarisListing, fetchPolarisListingPage } from "@/lib/polaris/listing-fetch";
import { polarisHolderStrip } from "@/lib/polaris/holder-strip";
import { namesHolder, parsePolarisSearch } from "@/lib/polaris/search";
import { polarisCountLine, statusChoice } from "@/lib/polaris/listing-visibility";
import type { PolarisUsdValuation } from "@/lib/sources/api/polaris-positions";
import { polarisUsdSourceNote, type PolarisXauAtHead } from "@/lib/polaris/usd-source-note";
import {
  polarisListDimensions,
  polarisSortOptions,
  POLARIS_LIST_DEFAULTS,
  POLARIS_ITEMS_PER_PAGE,
  type PolarisListFilters,
} from "@/lib/polaris/list-filter-dimensions";
import { POLARIS_BASE_PATH } from "@/lib/polaris/routes";
import { HolderKinds, useHolderKinds, type HolderKindPage } from "@/components/shared/holder-kinds";
import {
  POLARIS_DEPOSITS,
  POLARIS_LOANS,
  polarisCdpCard,
  polarisCdpHref,
  polarisCdpKey,
} from "@/lib/polaris/holder-kinds";
import type { PolarisDepositRow, PolarisLoanRow } from "@/lib/sources/api/polaris-sp-loans";
import { readListQuery } from "@/lib/shared/list-filter";
import { useUrlSearchParams } from "@/lib/shared/use-url-search-params";
import { usePolarisMarkets } from "@/hooks/usePolarisMarkets";

/** The Size panel's source line's inputs: the valuation and the board's gold
 *  price. */
interface PolarisSizeSource {
  usd: PolarisUsdValuation | null;
  xau: PolarisXauAtHead;
}

export interface PolarisListingProps {
  initialItems?: PolarisPositionSummary[];
  initialTotal?: number;
  /** Of `initialTotal`, the CDPs the searched wallet passed on (ui-jobs 715). */
  initialPassedOn?: number;
  initialKey?: string;
  initialSearch?: string;
}

const OTHER_KINDS = [POLARIS_DEPOSITS, POLARIS_LOANS];

export function PolarisListing({
  initialItems,
  initialTotal,
  initialPassedOn = 0,
  initialKey,
  initialSearch,
}: PolarisListingProps) {
  // The last answer's count of CDPs the searched wallet passed on: the holder
  // strip leaves them out of the wallet's total.
  const passedOn = useRef(initialPassedOn);
  const { markets, settled: marketsSettled } = usePolarisMarkets();

  // The wallet's Earn Pool deposits and Floor Loans, under the rows and
  // counted in the strip (rails-ops TO-DO-stability-pool-deposits §1b).
  const { wallet, reads } = useHolderKinds(OTHER_KINDS, readListQuery(useUrlSearchParams(initialSearch ?? "")));
  const deposits = reads[POLARIS_DEPOSITS.id];
  const loans = reads[POLARIS_LOANS.id];

  // The oracle-at-block row each market's USD figures are valued at, for the
  // Size panel's source line. One read on mount; the server values every
  // USD-filtered page at the same latest indexed row.
  const [usd, setUsd] = useState<PolarisUsdValuation | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/polaris/positions?withUsd=1&limit=1");
        if (!res.ok) return;
        const json = (await res.json()) as { usd?: PolarisUsdValuation };
        if (!cancelled && json.usd) setUsd(json.usd);
      } catch {
        /* the line is an aid — the listing still lists */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The board's gold price and whether it is the XAU/USD medianiser's
  // fallback, for the same line (ui-jobs 921).
  const goldBoard = markets?.markets.find((m) => m.market === "goldp")?.price;
  const xauUsd = goldBoard?.xauUsd ?? null;
  const xauFallback = goldBoard?.xauState === "fallback";
  const sizeSource = useMemo<PolarisSizeSource>(
    () => ({ usd, xau: { usd: xauUsd, fallback: xauFallback } }),
    [usd, xauUsd, xauFallback],
  );

  // Market facet options carry the stable's token glyph (matches the card's own
  // chip); the SSR half decodes with the bare options and derives the same key.
  const marketOptions = useMemo<FilterOptionDef[]>(
    () =>
      Object.values(POLARIS_MARKET_CONFIG).map((cfg) => ({
        value: cfg.key,
        label: cfg.stable.symbol,
        icon: <TokenChipIcon symbol={cfg.stable.symbol} address={cfg.stable.address} size={20} filterable={false} />,
      })),
    [],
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
    <ChainTruthListingPage<PolarisPositionSummary, PolarisListFilters, PolarisSizeSource>
      walletSearch={{
        off: "A whole address or ENS name searched here does not open the wallet page yet.",
        standard: "S11",
      }}
      title="Polaris positions"
      noun="Positions"
      countLine={polarisCountLine}
      basePath={POLARIS_BASE_PATH}
      defaults={POLARIS_LIST_DEFAULTS}
      sortOptions={polarisSortOptions}
      searchPlaceholder="Address, ENS, or position number (usdp:34)"
      renderCard={(p) => polarisCdpCard(p, markets, !marketsSettled)}
      hrefFor={polarisCdpHref}
      keyFor={polarisCdpKey}
      strategy={serverStrategy<PolarisPositionSummary, PolarisListFilters, PolarisSizeSource>({
        // The valuation is external state, so the Size panel's source line
        // re-renders when the read lands. `u` is undefined when the driver
        // builds the codec dims (server render included): no note then.
        dimensions: (_f, u) => polarisListDimensions(marketOptions, u ? polarisUsdSourceNote(u.usd, u.xau) : null),
        useExternalState: () => sizeSource,
        itemsPerPage: POLARIS_ITEMS_PER_PAGE,
        fetchPage: (filters, page) =>
          fetchPolarisListingPage(filters, page).then((r) => {
            passedOn.current = r.passedOn;
            return r;
          }),
        // A draft's total, one row asked, leaving `passedOn` to the applied page.
        countDraft: countPolarisListing,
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
      renderBelow={() => <HolderKinds kinds={OTHER_KINDS} reads={reads} wallet={wallet} />}
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialKey={initialKey}
      initialSearch={initialSearch}
    />
  );
}
