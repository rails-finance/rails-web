"use client";

// One vault roster (rails-ops ui-jobs 407): the rows of one family's vaults
// under one set of controls, drawn as the house table (vault-index-table.tsx,
// V6; ui-jobs 605).
// ----------------------------------------------------------------------------
// Every roster draws the same thing: the listings' toolbar (search, the Asset
// facet and the family's own facets, the preset; below sm the table's sort),
// one flat table the column headers sort, the vaults that hold nothing behind
// one disclosure, and the vaults the read did not answer for listed by name.
// No group per asset: the Asset facet narrows by asset (ui-jobs 605). A family
// supplies its summaries, its facets, its routes and its receipts, and the
// receipts scope this renders inside.
//
// THE PRESET (ui-jobs 485). The roster opens on the vaults people use: a vault
// with a census when it counts 100+ current holders, a Yearn vault the census
// has no row for when the Registry endorses it, any other vault always
// (Maple's pools). A removable
// default chip; `?show=all` lifts it, and an `?asset=` link it would empty
// opens without it. A roster with neither signal has no preset.
//
// THREE RULES THE LAYOUT KEEPS:
//  1. NO CROSS-ASSET ORDER, NO USD. The table's sort (`?sort=`, `?dir=`;
//     vault-index-table.tsx) compares amounts in the asset inside one token
//     only. Two quantities of one token are the only amounts compared.
//  2. AN EMPTY VAULT IS A READING, AN UNREAD ONE IS AN ABSENCE. A vault whose
//     `totalAssets()` answered zero sits behind the trailing disclosure; one
//     whose call did not answer is named as unread, never drawn as a zero.
//  3. THE COUNTS ARE THE READING'S. The facets, the search and the preset narrow
//     which rows are shown, and the counts line says how many of the funded
//     vaults are shown.

import { TryAgainLine } from "@/components/shared/try-again-line";
import { ScopeNote, useScopedRows } from "@/components/shared/asset-scope-note";
import { assetParamNames, vaultHasAsset } from "@/lib/vaults/asset-param";
import { assetKey } from "@/lib/shared/asset-family";
import { useCallback, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { isoSeconds, RosterReadStamp } from "@/components/vaults/roster-read-stamp";
import { InfoDisclosureTrigger } from "@/components/shared/info-disclosure";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { ListToolbar } from "@/components/shared/filter-bar/list-toolbar";
import type { FilterDimension } from "@/components/shared/filter-bar/types";
import { DisclosureChevron } from "@/components/shared/expand-chevron";
import type { VaultRowReceipts } from "@/components/vaults/vault-heads";
import { VaultIndexTable, useVaultIndexSort } from "@/components/vaults/vault-index-table";
import type { ChainId } from "@/lib/shared/chains";
import type { BaseListFilters } from "@/lib/shared/list-filter";
import { notifyUrlChanged, useUrlSearchParams } from "@/lib/shared/use-url-search-params";
import { INLINE_LINK, PAGE_LINK } from "@/lib/shared/ui-grammar";
import { PRESET_NOTE, vaultRosterShownProv } from "@/lib/vaults/roster-provenance";
import { shortAddress } from "@/lib/shared/vault-amount-text";
import { vaultDisplayName, type VaultSummary } from "@/lib/vaults/summary";
import type { VaultYield } from "@/lib/vaults/yield";
import { ROSTER_HOLDERS_MIN, inRosterPreset } from "@/lib/vaults/roster-preset";
import { rosterWalletHref, rosterWalletKind, vaultMatchesQuery } from "@/lib/vaults/roster-wallet";

const n = (v: number) => v.toLocaleString("en-US");
const ZERO = BigInt(0);

/** A count with its receipt where the roster states one. */
const withProv = (info: Provenance | undefined, text: string) => (info ? <Prov info={info}>{text}</Prov> : text);

/** One facet beyond Asset: a dimension every vault has one value on. */
export interface VaultRosterFacet {
  id: string;
  label: string;
  valueOf: (v: VaultSummary) => string;
  labelOf: (value: string) => string;
  /** The options' order; absent, by count then label. */
  order?: readonly string[];
}

type Filters = Record<string, string[]>;

/** What the roster states above its rows: the read stamp. A family roster
 *  opens on its read stamp alone (ui-jobs 771): its words and counts are on
 *  its vaults info page, which the rail's (i) reaches. */
export interface VaultRosterHead {
  /** The intro drawer's body (standards/explanation-copy-charter.md §8a);
   *  null draws no (i) and no drawer. */
  drawer: ReactNode;
}

/** The roster's name (`data-prov-scope`). */
export const ROSTER_SCOPE = "vault-roster";

const rawOf = (v: VaultSummary) => BigInt(v.totalAssets?.raw ?? "0");

/** Has the vault a signal the preset reads: a census, else Yearn's endorsement. */
const hasSignal = (v: VaultSummary) => v.census != null || v.family === "yearn-v3";

/** The toolbar's state: the facets and the search held here, the preset and
 *  the table's sort read from the URL. */
interface RosterFilters extends BaseListFilters {
  facets: Filters;
  show: string[];
}

export function VaultRoster({
  vaults: allVaults,
  yieldOf,
  chainId,
  blockNumber,
  chainStale,
  skel,
  facets,
  hrefOf,
  holdersHrefOf,
  receiptsOf,
  hooksOf,
  emptyCountProv,
  head,
  initialSearch = "",
  readTime,
  kindOf,
}: {
  vaults: readonly VaultSummary[];
  /** Decision 0047's figure for a vault. */
  yieldOf: (v: VaultSummary) => VaultYield | undefined;
  chainId: ChainId;
  /** The block every row was read at. */
  blockNumber: number;
  chainStale: boolean;
  /** The `data-skel-section` prefix the family's skeleton records. */
  skel: "directory" | "roster";
  facets: readonly VaultRosterFacet[];
  hrefOf: (v: VaultSummary) => string;
  holdersHrefOf: ((v: VaultSummary) => string | null) | null;
  receiptsOf: (v: VaultSummary) => VaultRowReceipts;
  hooksOf?: (v: VaultSummary) => Record<string, string>;
  /** The empty count's receipt; absent, the count states none (ui-jobs 538). */
  emptyCountProv?: (
    count: number,
    rest: {
      /** Vaults listed: the roster's, or those in Focus. */
      listed: number;
      funded: number;
      unread: number;
    },
  ) => Provenance;
  head: VaultRosterHead;
  /** The query string the page was served with: the preset, the sort and
   *  `?asset=` on first paint, before the roster reads the live URL. */
  initialSearch?: string;
  /** The read block's time, seconds (rails-server's stamp); else the loader's
   *  read time. */
  readTime?: number | null;
  /** The Kind cell's words; absent, the family's kind. */
  kindOf?: (v: VaultSummary) => string;
}) {
  const [introOpen, setIntroOpen] = useState(false);
  // `?asset=` on arrival (ui-jobs 482, 776: the /vaults overview passes it
  // on): the Asset facet's values of the vaults it names; a name with none is
  // dropped.
  const [arrivalFilters] = useState<Filters>((): Filters => {
    const names = assetParamNames(new URLSearchParams(initialSearch).get("asset"));
    if (names.size === 0) return {};
    const values = [...new Set(allVaults.filter((v) => vaultHasAsset(v, names)).map((v) => v.asset.address))];
    return values.length > 0 ? { asset: values } : {};
  });
  const [filters, setFilters] = useState<Filters>(arrivalFilters);
  const [emptyOpen, setEmptyOpen] = useState(false);
  const [query, setQuery] = useState("");

  // Focus (ui-jobs 557): the vaults whose share token or asset is in focus.
  const scoped = useScopedRows(
    allVaults as VaultSummary[],
    (v) => [assetKey(chainId, v.address), assetKey(chainId, v.asset.address)],
    () => chainId,
  );
  const vaults = scoped.rows;
  const funded = useMemo(() => vaults.filter((v) => v.totalAssets != null && rawOf(v) > ZERO), [vaults]);
  const emptyRows = useMemo(() => vaults.filter((v) => v.totalAssets != null && rawOf(v) === ZERO), [vaults]);
  const unread = useMemo(() => vaults.filter((v) => v.totalAssets == null), [vaults]);

  // Facet universes come from the whole reading, so an option never vanishes
  // because another facet hid its rows.
  const all = useMemo<VaultRosterFacet[]>(
    () => [
      {
        id: "asset",
        label: "Asset",
        valueOf: (v) => v.asset.address,
        labelOf: (a) => vaults.find((v) => v.asset.address === a)?.asset.symbol ?? shortAddress(a),
      },
      ...facets,
    ],
    [vaults, facets],
  );

  // ── the preset and the sort: what this roster has the signals for ──────────
  const withCensus = useMemo(() => vaults.some((v) => v.census != null), [vaults]);
  // Endorsement decides only for a Yearn vault the census has no row for.
  const withYearn = useMemo(() => vaults.some((v) => v.family === "yearn-v3" && v.census == null), [vaults]);
  const presetParts = [
    ...(withCensus ? [`${ROSTER_HOLDERS_MIN}+ holders`] : []),
    ...(withYearn ? [withCensus || vaults.some((v) => v.family !== "yearn-v3") ? "Yearn endorsed" : "Endorsed"] : []),
  ];
  const presetLabel = presetParts.join(" · ");
  const hasPreset = presetParts.length > 0 && vaults.some(hasSignal);
  // An `?asset=` link keeps the preset, unless the preset would leave one of
  // the assets it asked for with no funded vault.
  const [arrivalShow] = useState<"used" | "all">(() => {
    for (const [id, values] of Object.entries(arrivalFilters)) {
      const f = all.find((x) => x.id === id);
      if (!f) continue;
      for (const value of values) {
        const asked = funded.filter((v) => f.valueOf(v) === value);
        if (asked.length > 0 && !asked.some(inRosterPreset)) return "all";
      }
    }
    return "used";
  });
  // The preset lives in the URL (`?show=`), written only off its default, and
  // the table's sort in `?sort=` and `?dir=` (useVaultIndexSort); every other
  // param is left as it came.
  const sp = useUrlSearchParams(initialSearch);
  const showParam = sp.get("show");
  const show: "used" | "all" = !hasPreset
    ? "all"
    : showParam === "all" || showParam === "used"
      ? showParam
      : arrivalShow;
  // Below sm the table stacks as cards (D6) and its headers are hidden: the
  // toolbar draws its sort.
  const { mobileSort } = useVaultIndexSort(initialSearch);
  /** The facets. The first change takes `?asset=` out of the URL, so a
   *  reload, Back or a copied link does not bring back a filter the reader
   *  removed. */
  const setFacets = useCallback((next: Filters) => {
    setFilters(next);
    const p = new URLSearchParams(window.location.search);
    if (!p.has("asset")) return;
    p.delete("asset");
    const qs = p.toString().replace(/%2C/gi, ",");
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    notifyUrlChanged();
  }, []);

  const writeShow = useCallback(
    (next: string) => {
      const p = new URLSearchParams(window.location.search);
      if (next === arrivalShow) p.delete("show");
      else p.set("show", next);
      const qs = p.toString().replace(/%2C/gi, ",");
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
      notifyUrlChanged();
    },
    [arrivalShow],
  );

  const state: RosterFilters = {
    q: query,
    sortBy: mobileSort.sortBy,
    sortOrder: mobileSort.sortOrder,
    facets: filters,
    show: [show],
  };
  const onToolbar = (next: RosterFilters) => {
    if (next.q !== query) setQuery(next.q);
    if (next.facets !== filters) setFacets(next.facets);
    const nextShow = next.show[0] ?? arrivalShow;
    if (nextShow !== show) writeShow(nextShow);
  };

  const dimensions = useMemo<FilterDimension<RosterFilters>[]>(() => {
    const facetDims = all.map((f) => {
      const counts = new Map<string, number>();
      for (const v of vaults) counts.set(f.valueOf(v), (counts.get(f.valueOf(v)) ?? 0) + 1);
      const values = f.order
        ? f.order.filter((o) => counts.has(o))
        : [...counts.keys()].sort(
            (a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || f.labelOf(a).localeCompare(f.labelOf(b), "en-US"),
          );
      return {
        id: f.id,
        label: f.label,
        group: f.label,
        cardinality: "multi" as const,
        options: values.map((value) => ({ value, label: f.labelOf(value), meta: n(counts.get(value) ?? 0) })),
        get: (s: RosterFilters) => s.facets[f.id] ?? [],
        set: (s: RosterFilters, chosen: string[]) => ({ ...s, facets: { ...s.facets, [f.id]: chosen } }),
      };
    });
    if (!hasPreset) return facetDims;
    const preset: FilterDimension<RosterFilters> = {
      id: "show",
      label: "Shown",
      group: "Shown",
      cardinality: "single",
      options: [
        { value: "used", label: presetLabel },
        { value: "all", label: "Every vault" },
      ],
      get: (s) => s.show,
      set: (s, v) => ({ ...s, show: v.length > 0 ? v : [arrivalShow] }),
      defaultValues: () => [arrivalShow],
      defaultChip: (s) => (s.show[0] === "used" ? presetLabel : null),
      clearDefault: (s) => ({ ...s, show: ["all"] }),
      chipLabel: (v) => (v[0] === "all" ? "Every vault" : presetLabel),
    };
    return [...facetDims, preset];
  }, [all, vaults, hasPreset, presetLabel, arrivalShow]);

  // A substring over what the row prints: the live name, the catalogue's
  // snapshot, the symbol and the address. It narrows the reading already in
  // the document and makes no request.
  const needle = query.trim().toLowerCase();
  const presetOn = show === "used";
  /** The filter for a selection: the shown rows, and the phone sheet's staged
   *  count. */
  const passesFor = (s: RosterFilters) => {
    const want = s.q.trim().toLowerCase();
    const preset = (s.show[0] ?? arrivalShow) === "used";
    return (v: VaultSummary) =>
      (!preset || inRosterPreset(v)) &&
      all.every((f) => (s.facets[f.id]?.length ?? 0) === 0 || s.facets[f.id].includes(f.valueOf(v))) &&
      vaultMatchesQuery(v, want);
  };
  const passes = passesFor(state);

  // A wallet typed into the vault search (ui-jobs 906, V6.1): where it matches
  // no vault of the roster, whatever the facets and Focus, one line says the roster
  // searches vaults and links the wallet's page. ↓ in the field moves focus to
  // the link, Enter opens it, as on the Pendle roster's wallet row (N1.1).
  const typed = query.trim();
  const wallet = rosterWalletKind(typed, allVaults);
  const onSearchKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (wallet == null || (e.key !== "ArrowDown" && e.key !== "Enter")) return;
    e.preventDefault();
    const link = document.querySelector<HTMLAnchorElement>("[data-vault-wallet-row] a");
    if (e.key === "ArrowDown") link?.focus();
    else link?.click();
  };
  const filtering = presetOn || needle !== "" || Object.values(filters).some((x) => x.length > 0);

  const fundedShown = useMemo(() => funded.filter(passes), [funded, filters, needle, presetOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const emptyShown = useMemo(
    () =>
      emptyRows
        .filter(passes)
        .sort(
          (a, b) =>
            a.asset.symbol.localeCompare(b.asset.symbol, "en-US") ||
            (vaultDisplayName(a) ?? a.address).localeCompare(vaultDisplayName(b) ?? b.address, "en-US") ||
            a.address.localeCompare(b.address),
        ),
    [emptyRows, filters, needle, presetOn], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // The criteria the counts line's receipt names.
  const criteria = [
    ...(presetOn ? [`${presetParts.join(" or ")} ${PRESET_NOTE}`] : []),
    ...all
      .filter((f) => (filters[f.id]?.length ?? 0) > 0)
      .map((f) => `${f.label}: ${filters[f.id].map(f.labelOf).join(", ")}`),
    ...(needle !== "" ? [`search “${query.trim()}”`] : []),
  ];
  const countNode = (
    <span data-figure="shown-count" data-shown={fundedShown.length} data-funded={funded.length}>
      <Prov info={vaultRosterShownProv(fundedShown.length, funded.length, criteria)}>
        {filtering
          ? `${n(fundedShown.length)} of ${n(funded.length)} funded vaults`
          : `${n(funded.length)} funded ${funded.length === 1 ? "vault" : "vaults"}`}
      </Prov>
    </span>
  );

  // The shown rows in the house table (V6, ui-jobs 605), which sorts them.
  const table = (rows: VaultSummary[], part: "funded" | "empty") => (
    <VaultIndexTable
      rows={rows}
      part={part}
      initialSearch={initialSearch}
      yieldOf={yieldOf}
      receiptsOf={receiptsOf}
      kindOf={kindOf}
      hrefOf={hrefOf}
      holdersHrefOf={holdersHrefOf ?? (() => null)}
      hooksOf={hooksOf ?? (() => ({}))}
    />
  );

  const atBlock = "at this block";

  const intro = (
    <section className="mb-5" data-skel-section={`${skel}-denominator`}>
      {!chainStale && (
        // The block is the anchor every receipt below names, so the line
        // carries the coverage exemption the tripwire reads.
        <div
          className="flex items-center gap-1 text-[11px] text-rb-500"
          data-directory-block={blockNumber}
          data-prov-exempt
        >
          {head.drawer != null && (
            <InfoDisclosureTrigger
              open={introOpen}
              onToggle={() => setIntroOpen((o) => !o)}
              label="about these vaults"
              ariaControls="vault-roster-intro"
            />
          )}
          <span className="ml-auto flex items-center gap-1">
            <RosterReadStamp
              reads={[
                {
                  label: "this roster",
                  block: blockNumber,
                  at: readTime ?? isoSeconds(vaults.find((v) => v.readAt.block === blockNumber)?.readAt.timestamp),
                },
              ]}
            />
          </span>
        </div>
      )}
      {head.drawer != null && (
        <div
          id="vault-roster-intro"
          data-intro-drawer
          hidden={!introOpen}
          className="mt-2 max-w-3xl space-y-2 rounded-xl bg-raised px-3 py-3 text-[12px] leading-relaxed text-rb-500"
        >
          {head.drawer}
        </div>
      )}
    </section>
  );

  if (chainStale) {
    return (
      <>
        {intro}
        <section className="mb-6" data-skel-section={`${skel}-stale`}>
          <p className="max-w-3xl text-[13px] leading-relaxed text-rb-500">
            <TryAgainLine>
              The vaults could not be read from chain just now, so no figure is stated for any of them.
            </TryAgainLine>
          </p>
        </section>
      </>
    );
  }

  return (
    <>
      {intro}
      <ScopeNote scoped={scoped} noun={["vault", "vaults"]} className="mb-2" />
      {/* ── the listings' toolbar: search, facets and preset, sort ──────── */}
      <ListToolbar
        dimensions={dimensions}
        filters={state}
        onChange={onToolbar}
        sortOptions={[]}
        searchPlaceholder="Vault name, symbol or address"
        countNode={countNode}
        sheetCount={{ total: fundedShown.length, noun: "funded vaults" }}
        countFor={(draft) => funded.filter(passesFor(draft)).length}
        mobileSort={mobileSort}
        skel={`${skel}-facets`}
        onSearchKeyDown={onSearchKeyDown}
      />

      {/* ── the funded vaults, one flat table ───────────────────────────── */}
      <div data-skel-section={`${skel}-groups`} data-filters-results="">
        {wallet ? (
          <p className="mb-6 text-[13px] text-rb-500" data-anatomy="V6.1" data-vault-wallet-row={wallet}>
            This roster searches vaults.{" "}
            <Link href={rosterWalletHref(typed)} className={INLINE_LINK}>
              View {wallet === "ens" ? typed : shortAddress(typed)}’s wallet
            </Link>
          </p>
        ) : fundedShown.length === 0 ? (
          <p className="mb-6 text-[13px] text-rb-500">
            {blockNumber > 0 ? `No funded vault matches at block ${n(blockNumber)}.` : "No funded vault matches."}
          </p>
        ) : (
          table(fundedShown, "funded")
        )}
      </div>

      {/* ── the vaults that hold nothing: a reading, behind one disclosure ── */}
      {emptyRows.length > 0 && (!presetOn || emptyShown.length > 0) && (
        <section className="mb-6" data-skel-section={`${skel}-empty`} data-empty-group data-filters-results="">
          <button
            type="button"
            onClick={() => setEmptyOpen((o) => !o)}
            aria-expanded={emptyOpen}
            className="group/empty flex cursor-pointer items-center gap-2 rounded-sm text-left text-sm font-semibold text-foreground underline-offset-2 hover:underline"
          >
            <DisclosureChevron isOpen={emptyOpen} />
            <span data-figure="empty-count">
              {withProv(
                emptyCountProv?.(emptyRows.length, {
                  listed: vaults.length,
                  funded: funded.length,
                  unread: unread.length,
                }),
                emptyRows.length === 1
                  ? `1 vault holds nothing ${atBlock}`
                  : `${n(emptyRows.length)} vaults hold nothing ${atBlock}`,
              )}
            </span>
            {filtering && emptyShown.length !== emptyRows.length && (
              <span className="text-[12px] font-normal text-rb-500">· {n(emptyShown.length)} shown</span>
            )}
          </button>
          {emptyOpen && (
            <div className="mt-3 flex flex-col gap-3" data-empty-rows>
              {emptyShown.length === 0 ? (
                <p className="text-[13px] text-rb-500">No empty vault matches.</p>
              ) : (
                table(emptyShown, "empty")
              )}
            </div>
          )}
        </section>
      )}

      {/* ── the vaults the read did not answer for: an absence, named ────── */}
      {unread.length > 0 && (
        <section className="mb-6" data-skel-section={`${skel}-unread`} data-unread-group>
          <h2 className="text-sm font-semibold text-foreground">
            {unread.length === 1
              ? `1 vault could not be read ${atBlock}`
              : `${n(unread.length)} vaults could not be read ${atBlock}`}
          </h2>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
            {unread.map((v) => (
              <li
                key={v.address}
                data-vault-row={v.address}
                data-group="unread"
                data-asset={v.asset.address}
                data-total-assets-raw=""
                data-share-price-raw={v.sharePrice?.raw ?? ""}
                {...hooksOf?.(v)}
              >
                <Link href={hrefOf(v)} className={PAGE_LINK} prefetch={false}>
                  {vaultDisplayName(v) ?? shortAddress(v.address)}{" "}
                  <span className="font-mono font-normal">{shortAddress(v.address)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
