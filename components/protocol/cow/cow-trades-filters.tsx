"use client";

// The CoW trades' Kind and Date filters (ui-jobs 988), beside the token
// chooser in the Trades box. Until the trades route serves kind and time
// (lib/cow/trades-query.ts `COW_TRADES_SERVER_FILTERS`) both narrow the trades
// loaded on the page; then the page reads them from the server. Kind is the
// shared pill dropdown, its counts the loaded trades' (none once served). Date is the timeline's Date control (timeline-toolbar.tsx):
// the round calendar button at rest, the set pill once a month is chosen, and
// the month grid (TransactionHeatmap, months, one cell) inline under the row,
// in a sheet on a phone. The grid's shades count the whole history from the
// rail answer's months (with the chosen tokens), read once on first open.

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import { FilterDropdown, type FilterOption } from "@/components/shared/filter-dropdown";
import { FilterPill, PILL_ICON_BUTTON } from "@/components/shared/filter-bar/filter-pill";
import { MobileSheet, MobileSheetFilterHeader } from "@/components/shared/mobile-sheet";
import { TransactionHeatmap } from "@/components/shared/transaction-heatmap-lazy";
import { dateRangeLabel } from "@/components/shared/timeline-toolbar";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { COW_DATE_WORDS, COW_KIND_WORDS, COW_MONTHS_HEAVY } from "@/lib/cow/terms";
import { cowMonthRows, cowMonthsRead, COW_RAIL_ROUTES, type CowMonthsRead, type CowRailAnswer } from "@/lib/cow/rail";
import type { CowLoadedFilter } from "@/lib/cow/timeline";
import { COW_TRADES_SERVER_FILTERS } from "@/lib/cow/trades-query";

const monthStart = (idx: number) => Date.UTC(Math.floor(idx / 12), idx % 12, 1) / 1000;
const monthEnd = (idx: number) => Date.UTC(Math.floor(idx / 12), (idx % 12) + 1, 1) / 1000 - 1;
const monthIdxOf = (ts: number) => {
  const d = new Date(ts * 1000);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

type Months = { key: string } & ({ state: "reading" } | CowMonthsRead);
const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function CowTradesFilters({
  wallet,
  tokens,
  monthsOff = false,
  filter,
  onChange,
  loaded,
  life,
  kindCounts,
  status,
}: {
  wallet: string;
  /** The tokens the list reads (the chosen ones, under Focus the focus's): the grid's months count their trades. */
  tokens: string[];
  /** Nothing in focus: the list is empty and the months are not read. */
  monthsOff?: boolean;
  filter: CowLoadedFilter;
  onChange: (next: CowLoadedFilter) => void;
  /** The loaded trades' times: the span the page holds. */
  loaded: number[];
  /** The wallet's first and last trade (unix seconds): the unshaded grid's span where the months are too heavy. */
  life: [number, number] | null;
  /** The loaded trades by route. */
  kindCounts: Record<string, number>;
  /** The count line, pinned in the phone sheet. */
  status: string | null;
}) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [open, setOpen] = useState(false);
  const key = tokens.join(",");
  const [months, setMonths] = useState<Months | null>(null);

  // The months, read on the panel's first open and again for other tokens. `asked` names the tokens last read
  // for, so the reading state does not restart the read; a failed read is asked again on the next open.
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!open || monthsOff || asked.current === key) return;
    asked.current = key;
    setMonths({ key, state: "reading" });
    fetch(`/api/cow/ethereum/wallet/${wallet}/rail${key ? `?token=${key}` : ""}`)
      .then(async (res) => {
        const read = cowMonthsRead(res.ok, (await res.json()) as (CowRailAnswer & { success: boolean }) | null);
        if (read.state === "failed") throw new Error(String(res.status));
        if (asked.current === key) setMonths({ key, ...read });
      })
      .catch(() => {
        if (asked.current !== key) return;
        asked.current = null;
        setMonths({ key, state: "failed" });
      });
  }, [open, key, wallet, monthsOff]);

  // Escape and a press outside close the inline panel, as the timeline's.
  useEffect(() => {
    if (!open || isPhone) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open, isPhone]);

  const kindOptions: FilterOption[] = COW_RAIL_ROUTES.map((k) => ({
    key: k,
    label: COW_KIND_WORDS[k],
    count: kindCounts[k],
  }));
  const held = useMemo<[number, number] | null>(
    () => (loaded.length ? [Math.min(...loaded), Math.max(...loaded)] : null),
    [loaded],
  );
  const pickMonth = (idx: number) => {
    const r: [number, number] = [monthStart(idx), monthEnd(idx)];
    const same = filter.range && filter.range[0] === r[0] && filter.range[1] === r[1];
    onChange({ ...filter, range: same ? null : r });
    if (isPhone) setOpen(false);
  };
  const clearDate = () => onChange({ ...filter, range: null });
  const label = filter.range ? dateRangeLabel([filter.range[0], filter.range[1]]) : "Dates";

  const grid = monthsOff ? (
    <p className="text-xs text-rb-500" data-cow-months-off="">
      {COW_DATE_WORDS.nothingInFocus}
    </p>
  ) : months == null || months.key !== key || months.state === "reading" ? (
    <p className="text-xs text-rb-500" role="status">
      Reading the months…
    </p>
  ) : months.state === "heavy" ? (
    <>
      {life && (
        <div
          className="grid grid-cols-[auto_repeat(12,minmax(0,1fr))] gap-1 text-[11px] text-rb-500"
          data-cow-months-heavy=""
        >
          <div />
          {MONTH_ABBR.map((m) => (
            <div key={m} className="text-center">
              {m}
            </div>
          ))}
          {cowMonthRows(life[0], life[1]).map((row) => (
            <Fragment key={row.year}>
              <div className="pr-2 text-right tabular-nums">{row.year}</div>
              {row.months.map((c) => {
                const picked = filter.range != null && monthIdxOf(filter.range[0]) === c.idx;
                const name = `${MONTH_ABBR[c.idx % 12]} ${row.year}`;
                return (
                  <button
                    key={c.idx}
                    type="button"
                    disabled={!c.within}
                    aria-label={name}
                    aria-pressed={c.within ? picked : undefined}
                    data-cell-at={monthStart(c.idx)}
                    onClick={() => pickMonth(c.idx)}
                    className={`h-5 rounded-sm ${
                      !c.within
                        ? "bg-transparent"
                        : picked
                          ? "bg-sunken ring-2 ring-rb-500"
                          : "bg-sunken hover:ring-1 hover:ring-rb-400"
                    }`}
                  />
                );
              })}
            </Fragment>
          ))}
        </div>
      )}
      <p className="mt-2 text-xs text-rb-500" data-cow-date-caption="">
        {COW_MONTHS_HEAVY}
      </p>
    </>
  ) : months.state === "failed" ? (
    <p className="text-xs text-rb-500" data-cow-months-failed="">
      The months did not load. Close and reopen to try again.
    </p>
  ) : (
    <>
      <TransactionHeatmap
        events={loaded.map((timestamp) => ({ timestamp }))}
        lifeDays={months.days}
        held={held}
        reachMonth={pickMonth}
        currentMonth={filter.range ? monthIdxOf(filter.range[0]) : null}
        clearPicked={clearDate}
        value={filter.range ? [filter.range[0], filter.range[1]] : null}
        onChange={(next) => (next ? pickMonth(monthIdxOf(next[0])) : clearDate())}
        layout="months"
        chrome="plain"
        select="single"
      />
      <p className="mt-2 text-xs text-rb-500" data-cow-date-caption="">
        {COW_TRADES_SERVER_FILTERS ? COW_DATE_WORDS.caption : COW_DATE_WORDS.captionLoaded}
      </p>
    </>
  );

  return (
    <div className="space-y-2" data-cow-filters="">
      <div className="flex flex-wrap items-center gap-2">
        <FilterDropdown
          label={COW_KIND_WORDS.label}
          variant="pill"
          options={kindOptions}
          selected={filter.kind ?? undefined}
          onSelect={(k) => onChange({ ...filter, kind: (k as CowLoadedFilter["kind"]) ?? null })}
          verbatimLabels
          sheetStatus={status}
          anatomy="L1.3"
        />
        {filter.range == null ? (
          <div className="relative shrink-0" data-filter-pill="Date" data-pill-state="unset" data-anatomy="L1.7">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className={PILL_ICON_BUTTON}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-label="Add Date filter"
              title="Date"
              data-date-control=""
            >
              <CalendarDays className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <FilterPill
            name="Date"
            anatomy="L1.7"
            openData={{ "data-date-control": "" }}
            state="set"
            locked={false}
            label="Date"
            value={label}
            spoken={`Date ${label}`}
            expanded={open}
            onOpen={() => setOpen((o) => !o)}
            onRemove={clearDate}
          />
        )}
      </div>
      {open &&
        (isPhone ? (
          <MobileSheet
            label="Date range"
            mode="live"
            onClose={() => setOpen(false)}
            header={
              <MobileSheetFilterHeader
                label="Date range"
                status={status}
                onReset={filter.range ? clearDate : undefined}
              />
            }
          >
            <div className="px-4 pb-3">{grid}</div>
          </MobileSheet>
        ) : (
          <div data-nav-dropdown="" data-anatomy="L1.8" className="rounded-xl bg-background p-3">
            {grid}
          </div>
        ))}
    </div>
  );
}
